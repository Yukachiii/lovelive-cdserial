// 生データから参照・逆参照のインデックスを構築する。
// 関連は「子が親を指す」一方向で保存し（Performance→Event, Entry→Event, Benefit→Product/Entry）、
// 逆方向（Event→Entries, Product→Benefits など）はここで導出する。データの二重管理を避けるため。

import type { Benefit, Edition, Entry, Event, Performance, Product, RawDataset, SerialCheck, SerialStatus } from './types.ts';
import { sortKey } from './datetime.ts';

export interface Dataset extends RawDataset {
  seriesById: Map<string, RawDataset['series'][number]>;
  artistsById: Map<string, RawDataset['artists'][number]>;
  productsById: Map<string, Product>;
  editionsById: Map<string, { product: Product; edition: Edition }>;
  benefitsById: Map<string, Benefit>;
  eventsById: Map<string, Event>;
  performancesById: Map<string, Performance>;
  entriesById: Map<string, Entry>;
  sourcesById: Map<string, RawDataset['sources'][number]>;

  performancesByEvent: Map<string, Performance[]>;
  entriesByEvent: Map<string, Entry[]>;
  benefitsByProduct: Map<string, Benefit[]>;
  benefitsByEntry: Map<string, Benefit[]>;
  benefitsByEvent: Map<string, Benefit[]>;
  eventsByProduct: Map<string, Event[]>;
  productsByEvent: Map<string, Product[]>;
  productsByEntry: Map<string, Product[]>;
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  const m = new Map<string, T>();
  for (const it of items) m.set(it.id, it);
  return m;
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const arr = m.get(k);
  if (arr) {
    if (!arr.includes(v)) arr.push(v);
  } else m.set(k, [v]);
}

export function buildDataset(raw: RawDataset): Dataset {
  const productsById = byId(raw.products);
  const entriesById = byId(raw.entries);
  const eventsById = byId(raw.events);

  const editionsById = new Map<string, { product: Product; edition: Edition }>();
  for (const p of raw.products) for (const e of p.editions) editionsById.set(e.id, { product: p, edition: e });

  const performancesByEvent = new Map<string, Performance[]>();
  for (const pf of raw.performances) push(performancesByEvent, pf.eventId, pf);
  for (const list of performancesByEvent.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (sortKey(a.date) ?? Infinity) - (sortKey(b.date) ?? Infinity));
  }

  const entriesByEvent = new Map<string, Entry[]>();
  for (const en of raw.entries) push(entriesByEvent, en.eventId, en);
  for (const list of entriesByEvent.values()) {
    list.sort((a, b) => (sortKey(a.applicationStart) ?? Infinity) - (sortKey(b.applicationStart) ?? Infinity));
  }

  const benefitsByProduct = new Map<string, Benefit[]>();
  const benefitsByEntry = new Map<string, Benefit[]>();
  const benefitsByEvent = new Map<string, Benefit[]>();
  const eventsByProduct = new Map<string, Event[]>();
  const productsByEvent = new Map<string, Product[]>();
  const productsByEntry = new Map<string, Product[]>();

  for (const b of raw.benefits) {
    const productIds = new Set<string>();
    for (const a of b.acquisitions) for (const it of a.items) productIds.add(it.productId);
    const eventIds = new Set<string>(b.eventIds);
    for (const enId of b.entryIds) {
      push(benefitsByEntry, enId, b);
      const en = entriesById.get(enId);
      if (en) eventIds.add(en.eventId);
    }
    for (const evId of eventIds) push(benefitsByEvent, evId, b);
    for (const pid of productIds) {
      push(benefitsByProduct, pid, b);
      const product = productsById.get(pid);
      if (!product) continue;
      for (const evId of eventIds) {
        const ev = eventsById.get(evId);
        if (ev) {
          push(eventsByProduct, pid, ev);
          push(productsByEvent, evId, product);
        }
      }
      for (const enId of b.entryIds) push(productsByEntry, enId, product);
    }
  }

  return {
    ...raw,
    seriesById: byId(raw.series),
    artistsById: byId(raw.artists),
    productsById,
    editionsById,
    benefitsById: byId(raw.benefits),
    eventsById,
    performancesById: byId(raw.performances),
    entriesById,
    sourcesById: byId(raw.sources),
    performancesByEvent,
    entriesByEvent,
    benefitsByProduct,
    benefitsByEntry,
    benefitsByEvent,
    eventsByProduct,
    productsByEvent,
    productsByEntry,
  };
}

/** 形態の実効シリアル確認状態（形態の指定がなければ商品のものを継承） */
export function effectiveSerialCheck(product: Product, edition?: Edition | null): SerialCheck {
  return edition?.serialCheck ?? product.serialCheck;
}

/**
 * 商品全体のシリアル状態の要約。
 * いずれかの形態で confirmed_present があれば present、すべて absent なら absent、
 * それ以外は商品レベルの状態を採用する。
 */
export function summarizeSerialStatus(product: Product): SerialStatus {
  const statuses = product.editions.map((e) => effectiveSerialCheck(product, e).status);
  if (product.serialCheck.status === 'confirmed_present' || statuses.includes('confirmed_present')) return 'confirmed_present';
  if (statuses.length > 0 && statuses.every((s) => s === 'confirmed_absent')) return 'confirmed_absent';
  if (statuses.includes('not_listed') || product.serialCheck.status === 'not_listed') return 'not_listed';
  return product.serialCheck.status;
}

/** 発売日（形態の最早発売日も考慮） */
export function productReleaseDate(product: Product): string | null {
  const dates = [product.releaseDate, ...product.editions.map((e) => e.releaseDate ?? null)].filter(
    (d): d is string => typeof d === 'string',
  );
  if (dates.length === 0) return null;
  return dates.sort()[0] ?? null;
}

/** 形態の最安価格（不明は null） */
export function productMinPrice(product: Product): number | null {
  const prices = product.editions.map((e) => e.priceTaxIncluded).filter((p): p is number => typeof p === 'number');
  return prices.length ? Math.min(...prices) : null;
}

export function productMaxPrice(product: Product): number | null {
  const prices = product.editions.map((e) => e.priceTaxIncluded).filter((p): p is number => typeof p === 'number');
  return prices.length ? Math.max(...prices) : null;
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '価格未発表';
  return `${price.toLocaleString('ja-JP')}円`;
}
