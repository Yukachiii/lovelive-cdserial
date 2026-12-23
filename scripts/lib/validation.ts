// データ検証の本体。scripts/validate.ts（CLI）とテストから呼び出す。
// エラーは「ファイル・項目パス・内容」を必ず含め、AIエージェントが修正箇所を特定できるようにする。

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createRequire } from 'node:module';
import type { ErrorObject, ValidateFunction } from 'ajv';
import { loadFiles, toRaw, ENTITY_DIRS, type LoadedFile } from '../../src/lib/load-data.ts';
import { parseTimeRange, compareRanges, hasJstOffset, isDateOnly, type TimeRange } from '../../src/lib/datetime.ts';
import { buildDataset, effectiveSerialCheck } from '../../src/lib/dataset.ts';
import type { EntityKind, RawDataset } from '../../src/lib/types.ts';

const require = createRequire(import.meta.url);
const Ajv2020 = require('ajv/dist/2020').default as typeof import('ajv').default;
const addFormats = require('ajv-formats').default as (ajv: unknown) => void;

export type IssueLevel = 'error' | 'warning';

export interface Issue {
  level: IssueLevel;
  code: string;
  file: string;
  path: string | null;
  message: string;
}

export interface ValidateOptions {
  dataDir: string;
  rootDir: string;
  schemaDir?: string;
  configDir?: string | null;
  /** 現在時刻（テスト用） */
  now?: number;
}

export interface ValidationResult {
  issues: Issue[];
  fileCount: number;
  counts: Record<EntityKind, number>;
}

// ---------------------------------------------------------------------------
// JSON Schema
// ---------------------------------------------------------------------------

function createAjv(schemaDir: string) {
  const ajv = new Ajv2020({ allErrors: true, verbose: true, strict: true, strictRequired: false });
  addFormats(ajv);
  for (const f of readdirSync(schemaDir).filter((n) => n.endsWith('.schema.json'))) {
    const schema = JSON.parse(readFileSync(join(schemaDir, f), 'utf8'));
    ajv.addSchema(schema, f);
  }
  return ajv;
}

function jsonPath(instancePath: string): string {
  if (!instancePath) return '(ルート)';
  return instancePath
    .split('/')
    .slice(1)
    .map((seg) => seg.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((acc, seg) => (/^\d+$/.test(seg) ? `${acc}[${seg}]` : acc ? `${acc}.${seg}` : seg), '');
}

function describeAjvError(e: ErrorObject): string {
  const p = e.params as Record<string, unknown>;
  switch (e.keyword) {
    case 'required':
      return `必須項目 "${p.missingProperty}" がありません（不明な場合も null を明記してください）`;
    case 'additionalProperties':
      return `スキーマにない項目 "${p.additionalProperty}" があります`;
    case 'enum':
      return `値 ${JSON.stringify(e.data)} は使用できません。許可される値: ${(p.allowedValues as unknown[]).map((v) => JSON.stringify(v)).join(', ')}`;
    case 'pattern': {
      const s = e.parentSchema as { description?: string } | undefined;
      return `形式が不正です: ${JSON.stringify(e.data)}（期待する形式: ${s?.description ?? p.pattern}）`;
    }
    case 'format':
      return `${p.format === 'uri' ? 'URL' : String(p.format)}の形式が不正です: ${JSON.stringify(e.data)}`;
    case 'type':
      return `型が不正です（期待: ${p.type}、実際: ${JSON.stringify(e.data)}）`;
    case 'minItems':
      return `少なくとも${p.limit}件の要素が必要です`;
    case 'uniqueItems':
      return `配列に重複した値があります（${p.j}番目と${p.i}番目）`;
    case 'minimum':
    case 'maximum':
      return `数値が範囲外です（${e.message}、値: ${JSON.stringify(e.data)}）`;
    case 'minLength':
      return '空文字は使用できません（不明な場合は null）';
    case 'maxLength':
      return `文字数が上限（${p.limit}文字）を超えています。公式文章の転載ではなく要約を記載してください`;
    case 'oneOf':
      return `値が不正です: ${JSON.stringify(e.data)}`;
    case 'propertyNames':
      return `キー名 ${JSON.stringify(p.propertyName)} は使用できません`;
    default:
      return e.message ?? `スキーマ違反（${e.keyword}）`;
  }
}

/** oneOf(型|null) による冗長なエラーを整理する */
function simplifyAjvErrors(errors: ErrorObject[]): ErrorObject[] {
  const hasSpecific = new Set(
    errors.filter((e) => e.keyword !== 'oneOf' && !(e.keyword === 'type' && (e.params as { type?: string }).type === 'null')).map((e) => e.instancePath),
  );
  const seen = new Set<string>();
  const out: ErrorObject[] = [];
  for (const e of errors) {
    if (e.keyword === 'type' && (e.params as { type?: string }).type === 'null') continue;
    if (e.keyword === 'oneOf' && hasSpecific.has(e.instancePath)) continue;
    if (e.keyword === 'propertyNames' && errors.some((x) => x !== e && x.instancePath === e.instancePath && x.keyword !== 'propertyNames')) continue;
    const key = `${e.instancePath}|${e.keyword}|${JSON.stringify(e.params)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------

/** 実際のシリアルコードらしき文字列（例: ABCD-EFGH-IJKL）。保存禁止 */
const SERIAL_LIKE_RE = /\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{4,5}(?:-[A-Z0-9]{4,5}){2,}\b/;
const LONG_TOKEN_RE = /\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{16,}\b/;

export function validateData(opts: ValidateOptions): ValidationResult {
  const { dataDir, rootDir } = opts;
  const schemaDir = opts.schemaDir ?? join(rootDir, 'schemas');
  const now = opts.now ?? Date.now();
  const issues: Issue[] = [];
  const add = (level: IssueLevel, code: string, file: string, path: string | null, message: string) =>
    issues.push({ level, code, file, path, message });

  const ajv = createAjv(schemaDir);
  const validators = new Map<EntityKind, ValidateFunction>();
  for (const spec of ENTITY_DIRS) validators.set(spec.kind, ajv.getSchema(spec.schema)!);

  if (!existsSync(dataDir)) {
    add('error', 'data-dir-missing', dataDir, null, `データディレクトリが見つかりません: ${dataDir}`);
    return { issues, fileCount: 0, counts: countBy([]) };
  }

  const files = loadFiles(dataDir, rootDir);
  const fileOf = new Map<object, string>();
  const schemaValid = new Set<object>();

  // 1. 構文・スキーマ・ファイル名
  for (const f of files) {
    if (f.unexpected) {
      add('error', 'unexpected-file', f.file, null, 'JSON以外のファイルは配置できません（拡張子 .json のみ）');
      continue;
    }
    if (f.parseError) {
      add('error', 'json-syntax', f.file, null, f.parseError);
      continue;
    }
    const data = f.data as Record<string, unknown>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      add('error', 'not-object', f.file, null, '1ファイルには1件のエンティティ（JSONオブジェクト）を記述してください');
      continue;
    }
    fileOf.set(data, f.file);
    const validate = validators.get(f.kind)!;
    if (!validate(data)) {
      for (const e of simplifyAjvErrors(validate.errors ?? [])) {
        add('error', `schema-${e.keyword}`, f.file, jsonPath(e.instancePath), describeAjvError(e));
      }
    } else {
      schemaValid.add(data);
    }
    const id = data.id;
    const expected = `${id}.json`;
    if (typeof id === 'string' && basename(f.file) !== expected) {
      add('error', 'filename-mismatch', f.file, 'id', `ファイル名はIDと一致させてください（期待: ${expected}）`);
    }
    scanSerialLike(data, f.file, '', add);
  }

  // 2. ID重複
  const raw = toRaw(files.filter((f) => f.data && typeof f.data === 'object' && !Array.isArray(f.data)));
  checkDuplicates(raw, fileOf, add);

  // 以降の整合性チェックはスキーマに適合したデータのみ対象（型が保証されないため）
  const valid: RawDataset = {
    series: raw.series.filter((x) => schemaValid.has(x)),
    artists: raw.artists.filter((x) => schemaValid.has(x)),
    products: raw.products.filter((x) => schemaValid.has(x)),
    benefits: raw.benefits.filter((x) => schemaValid.has(x)),
    events: raw.events.filter((x) => schemaValid.has(x)),
    performances: raw.performances.filter((x) => schemaValid.has(x)),
    entries: raw.entries.filter((x) => schemaValid.has(x)),
    sources: raw.sources.filter((x) => schemaValid.has(x)),
  };
  // 参照先の存在判定には、スキーマ不適合でもIDを持つものを含める（二重エラーを避ける）
  const ids = collectIds(raw);

  checkReferences(valid, ids, fileOf, add);
  checkDates(valid, fileOf, add, now);
  checkSerialConsistency(valid, fileOf, add);
  checkUsage(valid, fileOf, add);

  // 3. 設定ファイル
  const configDir = opts.configDir === undefined ? join(rootDir, 'config') : opts.configDir;
  if (configDir) checkConfig(ajv, configDir, rootDir, ids, add);

  return { issues, fileCount: files.length, counts: countBy(files) };
}

function countBy(files: LoadedFile[]): Record<EntityKind, number> {
  const c = { series: 0, artists: 0, products: 0, benefits: 0, events: 0, performances: 0, entries: 0, sources: 0 } as Record<EntityKind, number>;
  for (const f of files) if (f.data) c[f.kind]++;
  return c;
}

type AddFn = (level: IssueLevel, code: string, file: string, path: string | null, message: string) => void;

function scanSerialLike(value: unknown, file: string, path: string, add: AddFn) {
  if (typeof value === 'string') {
    if (/^https?:\/\//.test(value)) return;
    if (SERIAL_LIKE_RE.test(value) || LONG_TOKEN_RE.test(value)) {
      add('error', 'serial-like-string', file, path || null, `実際のシリアルコードと思われる文字列が含まれています。シリアルコードの文字列は保存できません: ${JSON.stringify(value.slice(0, 60))}`);
    }
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => scanSerialLike(v, file, `${path}[${i}]`, add));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'id' || k.endsWith('Id') || k.endsWith('Ids') || k === 'jan' || k === 'catalogNumber' || k === '$schema') continue;
      scanSerialLike(v, file, path ? `${path}.${k}` : k, add);
    }
  }
}

interface IdIndex {
  series: Set<string>;
  artists: Set<string>;
  products: Set<string>;
  editions: Map<string, string>; // editionId -> productId
  benefits: Set<string>;
  events: Set<string>;
  performances: Map<string, string>; // performanceId -> eventId
  entries: Map<string, string>; // entryId -> eventId
  sources: Set<string>;
}

function idOf(x: unknown): string | null {
  return x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string' ? (x as { id: string }).id : null;
}

function collectIds(raw: RawDataset): IdIndex {
  const set = (arr: unknown[]) => new Set(arr.map(idOf).filter((x): x is string => !!x));
  const editions = new Map<string, string>();
  for (const p of raw.products) {
    const pid = idOf(p);
    const eds = (p as { editions?: unknown }).editions;
    if (pid && Array.isArray(eds)) for (const e of eds) {
      const eid = idOf(e);
      if (eid) editions.set(eid, pid);
    }
  }
  const performances = new Map<string, string>();
  for (const pf of raw.performances) {
    const id = idOf(pf);
    if (id) performances.set(id, String((pf as { eventId?: unknown }).eventId));
  }
  const entries = new Map<string, string>();
  for (const en of raw.entries) {
    const id = idOf(en);
    if (id) entries.set(id, String((en as { eventId?: unknown }).eventId));
  }
  return {
    series: set(raw.series),
    artists: set(raw.artists),
    products: set(raw.products),
    editions,
    benefits: set(raw.benefits),
    events: set(raw.events),
    performances,
    entries,
    sources: set(raw.sources),
  };
}

function checkDuplicates(raw: RawDataset, fileOf: Map<object, string>, add: AddFn) {
  for (const spec of ENTITY_DIRS) {
    const seen = new Map<string, string>();
    for (const item of raw[spec.kind] as object[]) {
      const id = idOf(item);
      if (!id) continue;
      const file = fileOf.get(item) ?? '?';
      const prev = seen.get(id);
      if (prev) add('error', 'duplicate-id', file, 'id', `${spec.label}ID "${id}" が重複しています（既存: ${prev}）`);
      else seen.set(id, file);
    }
  }
  // 形態IDは全商品を通して一意
  const editionSeen = new Map<string, string>();
  for (const p of raw.products) {
    const file = fileOf.get(p) ?? '?';
    const pid = idOf(p);
    const eds = (p as { editions?: unknown }).editions;
    if (!Array.isArray(eds)) continue;
    eds.forEach((e, i) => {
      const eid = idOf(e);
      if (!eid) return;
      if (pid && !eid.startsWith(`${pid}--`)) {
        add('error', 'edition-id-prefix', file, `editions[${i}].id`, `形態IDは "${pid}--<形態スラッグ>" の形式にしてください（現在: ${eid}）`);
      }
      const prev = editionSeen.get(eid);
      if (prev) add('error', 'duplicate-id', file, `editions[${i}].id`, `形態ID "${eid}" が重複しています（既存: ${prev}）`);
      else editionSeen.set(eid, file);
    });
  }
}

function checkReferences(ds: RawDataset, ids: IdIndex, fileOf: Map<object, string>, add: AddFn) {
  const ref = (item: object, path: string, value: string | null | undefined, set: { has(k: string): boolean }, label: string) => {
    if (value === null || value === undefined) return;
    if (!set.has(value)) add('error', 'unknown-reference', fileOf.get(item) ?? '?', path, `存在しない${label}IDを参照しています: "${value}"`);
  };
  const refs = (item: object, path: string, values: string[] | undefined, set: { has(k: string): boolean }, label: string) =>
    (values ?? []).forEach((v, i) => ref(item, `${path}[${i}]`, v, set, label));

  for (const s of ds.series) {
    ref(s, 'parentSeriesId', s.parentSeriesId, ids.series, 'シリーズ');
    if (s.parentSeriesId === s.id) add('error', 'self-reference', fileOf.get(s)!, 'parentSeriesId', '自分自身を親シリーズにできません');
    refs(s, 'sourceIds', s.sourceIds, ids.sources, '情報ソース');
  }
  for (const a of ds.artists) {
    refs(a, 'seriesIds', a.seriesIds, ids.series, 'シリーズ');
    refs(a, 'parentArtistIds', a.parentArtistIds, ids.artists, 'アーティスト');
    refs(a, 'sourceIds', a.sourceIds, ids.sources, '情報ソース');
  }
  for (const p of ds.products) {
    refs(p, 'seriesIds', p.seriesIds, ids.series, 'シリーズ');
    refs(p, 'artistIds', p.artistIds, ids.artists, 'アーティスト');
    refs(p, 'sourceIds', p.sourceIds, ids.sources, '情報ソース');
    refs(p, 'serialCheck.sourceIds', p.serialCheck.sourceIds, ids.sources, '情報ソース');
    p.editions.forEach((e, i) => {
      if (e.serialCheck) refs(p, `editions[${i}].serialCheck.sourceIds`, e.serialCheck.sourceIds, ids.sources, '情報ソース');
    });
  }
  for (const b of ds.benefits) {
    const file = fileOf.get(b)!;
    b.acquisitions.forEach((a, ai) =>
      a.items.forEach((it, ii) => {
        const path = `acquisitions[${ai}].items[${ii}]`;
        ref(b, `${path}.productId`, it.productId, ids.products, '商品');
        if (it.editionId) {
          const owner = ids.editions.get(it.editionId);
          if (!owner) add('error', 'unknown-reference', file, `${path}.editionId`, `存在しない形態IDを参照しています: "${it.editionId}"`);
          else if (owner !== it.productId)
            add('error', 'edition-product-mismatch', file, `${path}.editionId`, `形態 "${it.editionId}" は商品 "${owner}" のものです（productId: "${it.productId}" と不一致）`);
        }
      }),
    );
    refs(b, 'entryIds', b.entryIds, ids.entries, '抽選受付');
    refs(b, 'eventIds', b.eventIds, ids.events, 'イベント');
    refs(b, 'sourceIds', b.sourceIds, ids.sources, '情報ソース');
  }
  for (const e of ds.events) {
    refs(e, 'seriesIds', e.seriesIds, ids.series, 'シリーズ');
    refs(e, 'artistIds', e.artistIds, ids.artists, 'アーティスト');
    refs(e, 'sourceIds', e.sourceIds, ids.sources, '情報ソース');
  }
  for (const pf of ds.performances) {
    ref(pf, 'eventId', pf.eventId, ids.events, 'イベント');
    refs(pf, 'artistIds', pf.artistIds, ids.artists, 'アーティスト');
    refs(pf, 'sourceIds', pf.sourceIds, ids.sources, '情報ソース');
  }
  for (const en of ds.entries) {
    const file = fileOf.get(en)!;
    ref(en, 'eventId', en.eventId, ids.events, 'イベント');
    en.performanceIds.forEach((pid, i) => {
      const ev = ids.performances.get(pid);
      if (ev === undefined) add('error', 'unknown-reference', file, `performanceIds[${i}]`, `存在しない公演IDを参照しています: "${pid}"`);
      else if (ev !== en.eventId)
        add('error', 'performance-event-mismatch', file, `performanceIds[${i}]`, `公演 "${pid}" はイベント "${ev}" のものです（この受付のイベント: "${en.eventId}"）`);
    });
    if (en.performanceScope === 'listed' && en.performanceIds.length === 0)
      add('error', 'performance-scope', file, 'performanceIds', 'performanceScope が "listed" の場合は performanceIds を1件以上指定してください');
    if (en.performanceScope !== 'listed' && en.performanceIds.length > 0)
      add('error', 'performance-scope', file, 'performanceScope', 'performanceIds を指定する場合は performanceScope を "listed" にしてください');
    refs(en, 'sourceIds', en.sourceIds, ids.sources, '情報ソース');
  }
  for (const s of ds.sources) refs(s, 'seriesIds', s.seriesIds, ids.series, 'シリーズ');
}

function checkDates(ds: RawDataset, fileOf: Map<object, string>, add: AddFn, now: number) {
  const DAY = 24 * 3600 * 1000;
  const check = (item: object, path: string, value: string | null | undefined): TimeRange | null => {
    if (!value) return null;
    const r = parseTimeRange(value);
    const file = fileOf.get(item) ?? '?';
    if (!r) {
      add('error', 'invalid-date', file, path, `存在しない日付・時刻です: ${JSON.stringify(value)}`);
      return null;
    }
    if (!hasJstOffset(value)) add('warning', 'non-jst-offset', file, path, `日本時間（+09:00）以外のオフセットです: ${value}（海外公演など意図的な場合は無視可）`);
    return r;
  };
  const order = (item: object, aPath: string, a: TimeRange | null, bPath: string, b: TimeRange | null, level: IssueLevel = 'error') => {
    if (a && b && compareRanges(a, b) === 1) {
      add(level, 'date-order', fileOf.get(item) ?? '?', bPath, `${bPath}（${b.raw}）が ${aPath}（${a.raw}）より前になっています`);
    }
  };
  const notFuture = (item: object, path: string, value: string | null | undefined) => {
    const r = check(item, path, value);
    if (r && r.lower > now + DAY) add('error', 'checked-in-future', fileOf.get(item) ?? '?', path, `確認日時が未来になっています: ${value}`);
  };

  for (const s of ds.series) notFuture(s, 'lastCheckedAt', s.lastCheckedAt);
  for (const a of ds.artists) notFuture(a, 'lastCheckedAt', a.lastCheckedAt);
  for (const p of ds.products) {
    check(p, 'releaseDate', p.releaseDate);
    notFuture(p, 'lastCheckedAt', p.lastCheckedAt);
    notFuture(p, 'serialCheck.checkedAt', p.serialCheck.checkedAt);
    p.editions.forEach((e, i) => {
      check(p, `editions[${i}].releaseDate`, e.releaseDate);
      if (e.serialCheck) notFuture(p, `editions[${i}].serialCheck.checkedAt`, e.serialCheck.checkedAt);
    });
  }
  for (const b of ds.benefits) {
    const s = check(b, 'usagePeriodStart', b.usagePeriodStart);
    const e = check(b, 'usagePeriodEnd', b.usagePeriodEnd);
    order(b, 'usagePeriodStart', s, 'usagePeriodEnd', e);
    notFuture(b, 'recordedAt', b.recordedAt);
    notFuture(b, 'lastCheckedAt', b.lastCheckedAt);
  }
  const eventRanges = new Map<string, { s: TimeRange | null; e: TimeRange | null }>();
  for (const ev of ds.events) {
    const s = check(ev, 'startDate', ev.startDate);
    const e = check(ev, 'endDate', ev.endDate);
    order(ev, 'startDate', s, 'endDate', e);
    eventRanges.set(ev.id, { s, e });
    notFuture(ev, 'lastCheckedAt', ev.lastCheckedAt);
  }
  for (const pf of ds.performances) {
    const d = check(pf, 'date', pf.date);
    const open = check(pf, 'openAt', pf.openAt);
    const start = check(pf, 'startAt', pf.startAt);
    order(pf, 'openAt', open, 'startAt', start);
    const file = fileOf.get(pf)!;
    if (d && start && compareRanges(start, d) !== 0)
      add('error', 'date-mismatch', file, 'startAt', `開演日時（${pf.startAt}）が公演日（${pf.date}）と一致しません`);
    const er = eventRanges.get(pf.eventId);
    if (d && er) {
      if (er.s && compareRanges(d, er.s) === -1) add('warning', 'outside-event-range', file, 'date', `公演日がイベント開始日（${er.s.raw}）より前です`);
      if (er.e && compareRanges(d, er.e) === 1) add('warning', 'outside-event-range', file, 'date', `公演日がイベント終了日（${er.e.raw}）より後です`);
    }
    if (!pf.date && (pf.openAt || pf.startAt)) add('error', 'date-missing', file, 'date', '開場・開演日時がある場合は date も指定してください');
    notFuture(pf, 'lastCheckedAt', pf.lastCheckedAt);
  }
  for (const en of ds.entries) {
    const s = check(en, 'applicationStart', en.applicationStart);
    const e = check(en, 'applicationEnd', en.applicationEnd);
    const r = check(en, 'resultAt', en.resultAt);
    const ps = check(en, 'paymentStart', en.paymentStart);
    const pe = check(en, 'paymentEnd', en.paymentEnd);
    order(en, 'applicationStart', s, 'applicationEnd', e);
    order(en, 'applicationEnd', e, 'resultAt', r);
    order(en, 'paymentStart', ps, 'paymentEnd', pe);
    order(en, 'resultAt', r, 'paymentStart', ps, 'warning');
    notFuture(en, 'lastCheckedAt', en.lastCheckedAt);
    if (s && e && !s.dateOnly && !e.dateOnly && s.lower === e.lower)
      add('warning', 'zero-length', fileOf.get(en)!, 'applicationEnd', '受付開始と締切が同時刻です');
    // 時期の情報がメモ欄にだけ書かれていないか（画面では「未発表」と表示されてしまう）
    const file = fileOf.get(en)!;
    const notes = en.notes ?? '';
    if (!en.resultAt && !en.resultNote && /(当選|当落|抽選結果)[^。]*(発表|通知|予定|上旬|中旬|下旬|頃)/.test(notes))
      add('warning', 'move-to-note', file, 'resultNote', 'notes に当落発表の時期が書かれています。resultNote に移してください（日時に変換しないこと）');
    if (!en.paymentStart && !en.paymentEnd && !en.paymentNote && /入金[^。]*(期間|予定|上旬|中旬|下旬|頃|案内)/.test(notes) && !/確認できず|記載なし/.test(notes))
      add('warning', 'move-to-note', file, 'paymentNote', 'notes に入金期間の情報が書かれています。paymentNote に移してください');
    // 日付のみの値に 23:59 等を補完していないか（ヒューリスティック・警告）
    if (en.applicationEnd && !isDateOnly(en.applicationEnd) && /T23:59:59/.test(en.applicationEnd))
      add('warning', 'suspicious-time', fileOf.get(en)!, 'applicationEnd', '23:59:59 は公式表記どおりですか？時刻が不明な場合は日付のみ（YYYY-MM-DD）で記録してください');
  }
  for (const s of ds.sources) {
    check(s, 'publishedAt', s.publishedAt);
    notFuture(s, 'lastCheckedAt', s.lastCheckedAt);
  }
}

function checkSerialConsistency(ds: RawDataset, fileOf: Map<object, string>, add: AddFn) {
  const dataset = buildDataset(ds);
  for (const b of ds.benefits) {
    const file = fileOf.get(b)!;
    b.acquisitions.forEach((a, ai) =>
      a.items.forEach((it, ii) => {
        const product = dataset.productsById.get(it.productId);
        if (!product) return;
        const editions = it.editionId ? product.editions.filter((e) => e.id === it.editionId) : product.editions;
        for (const ed of editions) {
          const sc = effectiveSerialCheck(product, ed);
          const byType = sc.byBenefitType?.[b.type];
          if (sc.status === 'confirmed_absent' || byType === 'confirmed_absent') {
            add('error', 'serial-contradiction', file, `acquisitions[${ai}].items[${ii}]`,
              `商品形態 "${ed.id}" はシリアル「付属なし（confirmed_absent）」ですが、この特典の対象になっています。どちらかを修正してください`);
          }
        }
      }),
    );
    if (b.acquisitions.some((a) => a.mode === 'all' && a.items.length < 2 && (a.items[0]?.quantity ?? 1) < 2))
      add('warning', 'bundle-single-item', file, 'acquisitions', 'mode "all"（まとめ買い）なのに対象が1点のみです。単品購入なら mode "any" にしてください');
  }
  for (const p of ds.products) {
    const file = fileOf.get(p)!;
    const hasBenefit = (dataset.benefitsByProduct.get(p.id) ?? []).length > 0;
    const statuses = [p.serialCheck.status, ...p.editions.map((e) => e.serialCheck?.status).filter(Boolean)];
    if (statuses.includes('confirmed_present') && !hasBenefit)
      add('warning', 'present-without-benefit', file, 'serialCheck.status', 'シリアル付属ありですが、この商品を対象とする特典（data/benefits）が登録されていません');
    if (hasBenefit && p.serialCheck.status === 'unchecked' && !p.editions.some((e) => e.serialCheck))
      add('warning', 'benefit-but-unchecked', file, 'serialCheck.status', '特典が登録されていますが serialCheck.status が unchecked のままです');
    const checkSc = (path: string, sc: { status: string; checkedAt: string | null; sourceIds: string[] }) => {
      if (sc.status !== 'unchecked' && !sc.checkedAt) add('error', 'serial-check-missing-date', file, `${path}.checkedAt`, `確認状態が ${sc.status} の場合は確認日時が必要です`);
      if ((sc.status === 'confirmed_present' || sc.status === 'confirmed_absent') && sc.sourceIds.length === 0)
        add('error', 'serial-check-missing-source', file, `${path}.sourceIds`, `確認状態が ${sc.status} の場合は根拠となる情報ソースが必要です`);
    };
    checkSc('serialCheck', p.serialCheck);
    p.editions.forEach((e, i) => e.serialCheck && checkSc(`editions[${i}].serialCheck`, e.serialCheck));
  }
}

function checkUsage(ds: RawDataset, fileOf: Map<object, string>, add: AddFn) {
  const used = new Set<string>();
  const mark = (ids?: string[]) => ids?.forEach((i) => used.add(i));
  for (const s of ds.series) mark(s.sourceIds);
  for (const a of ds.artists) mark(a.sourceIds);
  for (const p of ds.products) {
    mark(p.sourceIds);
    mark(p.serialCheck.sourceIds);
    p.editions.forEach((e) => mark(e.serialCheck?.sourceIds));
  }
  for (const x of [...ds.benefits, ...ds.events, ...ds.performances, ...ds.entries]) mark(x.sourceIds);
  for (const s of ds.sources) {
    if (!used.has(s.id)) add('warning', 'unused-source', fileOf.get(s)!, 'id', 'どのデータからも参照されていない情報ソースです');
    if (/^http:\/\//.test(s.url)) add('warning', 'insecure-url', fileOf.get(s)!, 'url', 'https のURLがあればそちらを使用してください');
  }
  const benefitEntries = new Set(ds.benefits.flatMap((b) => b.entryIds));
  for (const en of ds.entries) {
    if ((en.method === 'product_serial' || en.method === 'application_ticket') && !benefitEntries.has(en.id))
      add('warning', 'entry-without-benefit', fileOf.get(en)!, 'method', '商品購入が必要な受付ですが、この受付を参照する特典（benefits の entryIds）がありません');
  }
}

function checkConfig(ajv: InstanceType<typeof Ajv2020>, configDir: string, rootDir: string, ids: IdIndex, add: AddFn) {
  const path = join(configDir, 'monitor-targets.json');
  if (!existsSync(path)) return;
  const file = path.slice(rootDir.length + 1).split('\\').join('/');
  let data: { targets?: Array<{ id: string; seriesIds: string[] }> };
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    add('error', 'json-syntax', file, null, `JSON構文エラー: ${(e as Error).message}`);
    return;
  }
  const validate = ajv.getSchema('monitor-targets.schema.json')!;
  if (!validate(data)) {
    for (const e of simplifyAjvErrors(validate.errors ?? [])) add('error', `schema-${e.keyword}`, file, jsonPath(e.instancePath), describeAjvError(e));
    return;
  }
  const seen = new Set<string>();
  data.targets?.forEach((t, i) => {
    if (seen.has(t.id)) add('error', 'duplicate-id', file, `targets[${i}].id`, `監視対象ID "${t.id}" が重複しています`);
    seen.add(t.id);
    t.seriesIds.forEach((s, j) => {
      if (!ids.series.has(s)) add('error', 'unknown-reference', file, `targets[${i}].seriesIds[${j}]`, `存在しないシリーズIDを参照しています: "${s}"`);
    });
  });
}
