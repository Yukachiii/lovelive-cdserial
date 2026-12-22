// 抽選受付ごとの価格比較。
//
// 方針: 「同じ条件で応募できる購入方法」だけを同じグループにまとめ、グループ内でのみ価格を比較する。
// グループのキー:
//   - 購入形態（単品購入 or 複数商品まとめ買い）
//   - 特典種別
//   - 封入条件（全数/初回生産分/限定盤/店舗特典…）
//   - 対象店舗
//   - 1購入あたりの応募口数（不明なら独立したグループ）
// 条件の異なるグループ同士は比較・順位付けしない。

import type { Dataset } from './dataset.ts';
import type { Acquisition, Benefit, Edition, Product } from './types.ts';
import { BENEFIT_TYPE_LABELS, INCLUSION_LABELS } from './labels.ts';

export interface PurchaseLine {
  product: Product;
  edition: Edition | null;
  quantity: number;
  unitPrice: number | null;
}

export interface PurchaseOption {
  benefit: Benefit;
  acquisition: Acquisition;
  lines: PurchaseLine[];
  /** 税込合計（いずれか不明なら null） */
  totalPrice: number | null;
  /** 1口あたり（口数が判明している場合のみ） */
  pricePerEntry: number | null;
  isCheapest: boolean;
}

export interface ComparisonGroup {
  key: string;
  label: string;
  conditions: string[];
  bundle: boolean;
  entriesPerUnit: number | null;
  options: PurchaseOption[];
}

function lineFor(product: Product, edition: Edition | null, quantity: number): PurchaseLine {
  const unitPrice = edition ? edition.priceTaxIncluded : product.editions.length === 1 ? (product.editions[0]?.priceTaxIncluded ?? null) : null;
  const ed = edition ?? (product.editions.length === 1 ? (product.editions[0] ?? null) : null);
  return { product, edition: ed, quantity, unitPrice };
}

function total(lines: PurchaseLine[]): number | null {
  let sum = 0;
  for (const l of lines) {
    if (l.unitPrice === null) return null;
    sum += l.unitPrice * l.quantity;
  }
  return sum;
}

function groupKey(benefit: Benefit, a: Acquisition): string {
  const stores = a.stores ? [...a.stores].sort().join('|') : '*';
  return [a.mode === 'all' ? 'bundle' : 'single', benefit.type, a.inclusion, stores, a.entriesPerUnit ?? 'unknown'].join('::');
}

function groupConditions(benefit: Benefit, a: Acquisition): string[] {
  const c: string[] = [];
  c.push(BENEFIT_TYPE_LABELS[benefit.type]);
  c.push(a.mode === 'all' ? '対象商品をすべて購入（複数商品連動）' : '対象商品のいずれか1点を購入');
  c.push(INCLUSION_LABELS[a.inclusion]);
  c.push(a.stores ? `対象店舗: ${a.stores.join('、')}` : '店舗指定なし');
  c.push(a.entriesPerUnit === null ? '応募口数: 公式記載なし・不明' : `1${a.mode === 'all' ? 'セット' : '点'}につき${a.entriesPerUnit}口`);
  return c;
}

/** 抽選受付に応募できる購入方法を、条件ごとのグループに分けて返す */
export function buildComparisonGroups(ds: Dataset, entryId: string): ComparisonGroup[] {
  const benefits = ds.benefitsByEntry.get(entryId) ?? [];
  const groups = new Map<string, ComparisonGroup>();

  for (const benefit of benefits) {
    for (const a of benefit.acquisitions) {
      const optionLines: PurchaseLine[][] = [];
      if (a.mode === 'any') {
        for (const it of a.items) {
          const product = ds.productsById.get(it.productId);
          if (!product) continue;
          const qty = it.quantity ?? 1;
          if (it.editionId) {
            const ed = product.editions.find((e) => e.id === it.editionId) ?? null;
            optionLines.push([lineFor(product, ed, qty)]);
          } else {
            // 全形態が対象 → 形態ごとに別の選択肢として展開
            for (const ed of product.editions) optionLines.push([lineFor(product, ed, qty)]);
          }
        }
      } else {
        const lines: PurchaseLine[] = [];
        for (const it of a.items) {
          const product = ds.productsById.get(it.productId);
          if (!product) continue;
          const ed = it.editionId ? (product.editions.find((e) => e.id === it.editionId) ?? null) : null;
          lines.push(lineFor(product, ed, it.quantity ?? 1));
        }
        if (lines.length) optionLines.push(lines);
      }

      const key = groupKey(benefit, a);
      let g = groups.get(key);
      if (!g) {
        const conditions = groupConditions(benefit, a);
        g = {
          key,
          label: `${a.mode === 'all' ? '複数商品まとめ買い' : '単品購入'}・${INCLUSION_LABELS[a.inclusion]}${a.stores ? '（店舗限定）' : ''}`,
          conditions,
          bundle: a.mode === 'all',
          entriesPerUnit: a.entriesPerUnit,
          options: [],
        };
        groups.set(key, g);
      }
      for (const lines of optionLines) {
        const t = total(lines);
        g.options.push({
          benefit,
          acquisition: a,
          lines,
          totalPrice: t,
          pricePerEntry: t !== null && a.entriesPerUnit ? Math.ceil(t / a.entriesPerUnit) : null,
          isCheapest: false,
        });
      }
    }
  }

  const result = [...groups.values()];
  for (const g of result) {
    g.options.sort((x, y) => {
      if (x.totalPrice === null && y.totalPrice === null) return 0;
      if (x.totalPrice === null) return 1;
      if (y.totalPrice === null) return -1;
      return x.totalPrice - y.totalPrice;
    });
    const known = g.options.filter((o) => o.totalPrice !== null);
    if (known.length >= 1 && g.options.length >= 2) {
      const min = known[0]!.totalPrice;
      for (const o of known) if (o.totalPrice === min) o.isCheapest = true;
    }
  }
  // 単品 → まとめ買い、口数判明 → 不明 の順
  result.sort((a, b) => Number(a.bundle) - Number(b.bundle) || Number(a.entriesPerUnit === null) - Number(b.entriesPerUnit === null));
  return result;
}
