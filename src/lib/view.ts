// 画面表示用の組み立て（ビルド時に使用）。イベント → 抽選受付 → 必要な商品 の順で見せるための補助。
import type { Dataset } from './dataset.ts';
import type { Entry, Event } from './types.ts';
import { buildComparisonGroups, type ComparisonGroup, type PurchaseOption } from './price.ts';
import { jstParts, parseTimeRange } from './datetime.ts';
import { buildHaystack } from './normalize.ts';

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const pad = (n: number) => String(n).padStart(2, '0');

/** 日時を「月/日・曜日・時刻」に分解（JST）。時刻不明なら time は null */
export function whenParts(value: string | null | undefined): { y: number; md: string; wd: string; time: string | null } | null {
  const r = parseTimeRange(value);
  if (!r) return null;
  const p = jstParts(r.lower);
  return { y: p.y, md: `${p.m}/${p.d}`, wd: WD[p.wd] ?? '', time: r.dateOnly ? null : `${pad(p.hh)}:${pad(p.mi)}` };
}

export interface NeedLine {
  /** 条件の短い説明（単品購入・初回生産分のみ封入 など） */
  condition: string;
  /** 一番安い買い方 */
  option: PurchaseOption;
  /** 同じ条件で選べる買い方の数 */
  choices: number;
  entriesText: string;
}

/** 抽選受付に応募するために必要な商品の要約（条件グループごとに最安の買い方を1つ） */
export function needSummary(ds: Dataset, entryId: string): { groups: ComparisonGroup[]; lines: NeedLine[] } {
  const groups = buildComparisonGroups(ds, entryId);
  const lines: NeedLine[] = [];
  for (const g of groups) {
    const option = g.options[0];
    if (!option) continue;
    const unit = g.bundle ? 'セット' : '点';
    lines.push({
      condition: g.label,
      option,
      choices: g.options.length,
      entriesText: g.entriesPerUnit === null ? '応募口数は公式記載なし' : `1${unit}で${g.entriesPerUnit}口`,
    });
  }
  return { groups, lines };
}

/** 買い方1つを文字列に（商品名（形態）＋…） */
export function optionText(o: PurchaseOption): string {
  return o.lines
    .map((l) => `${l.product.title}${l.edition && l.product.editions.length > 1 ? `（${l.edition.name}）` : ''}${l.quantity > 1 ? ` ×${l.quantity}` : ''}`)
    .join(' ＋ ');
}

/** 受付状態の計算に使う属性（閲覧時にブラウザで計算する） */
export function timingAttrs(en: Entry): Record<string, string> {
  return {
    'data-start': en.applicationStart ?? '',
    'data-end': en.applicationEnd ?? '',
    'data-override': en.statusOverride ?? '',
    'data-start-note': en.applicationStartNote ?? '',
    'data-end-note': en.applicationEndNote ?? '',
  };
}

export function eventVenues(ds: Dataset, event: Event): string[] {
  return [...new Set((ds.performancesByEvent.get(event.id) ?? []).map((p) => p.venue?.name).filter((v): v is string => !!v))];
}

/** イベントの検索用文字列（対象商品の名前・品番でも引ける） */
export function eventHaystack(ds: Dataset, event: Event): string {
  const artists = event.artistIds.map((id) => ds.artistsById.get(id)).filter((a) => !!a);
  const series = event.seriesIds.map((id) => ds.seriesById.get(id)).filter((s) => !!s);
  const performances = ds.performancesByEvent.get(event.id) ?? [];
  const entries = ds.entriesByEvent.get(event.id) ?? [];
  const products = ds.productsByEvent.get(event.id) ?? [];
  return buildHaystack([
    event.name,
    event.nameKana,
    ...(event.aliases ?? []),
    event.performersNote,
    ...artists.flatMap((a) => [a.name, a.nameKana, ...(a.aliases ?? [])]),
    ...series.flatMap((s) => [s.name, s.shortName, ...(s.aliases ?? [])]),
    ...performances.flatMap((p) => [p.name, p.venue?.name, p.venue?.prefecture]),
    ...entries.map((e) => e.name),
    ...products.flatMap((p) => [p.title, ...p.editions.map((e) => e.catalogNumber)]),
  ]);
}

export function eventPeriod(event: Event): string {
  const s = whenParts(event.startDate);
  const e = whenParts(event.endDate);
  if (!s) return '開催日未発表';
  const a = `${s.y}/${s.md}(${s.wd})`;
  if (!e || event.endDate === event.startDate) return a;
  return `${a}〜${e.md}(${e.wd})`;
}
