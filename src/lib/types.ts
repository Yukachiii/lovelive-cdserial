// データ型定義。schemas/*.schema.json と一致させること。
// このファイルはサイト（Vite）と Node のスクリプト（型除去実行）の両方から読み込まれるため、
// enum や namespace など「型除去できない構文」は使用しない。

export type SerialStatus = 'confirmed_present' | 'confirmed_absent' | 'not_listed' | 'unchecked';

export type BenefitType =
  | 'live_ticket_lottery'
  | 'release_event'
  | 'talk_event'
  | 'handover_signing'
  | 'game_item'
  | 'digital_content'
  | 'store_limited'
  | 'campaign'
  | 'multi_purchase'
  | 'other';

export type ProductCategory = 'cd' | 'bd_dvd' | 'book' | 'goods' | 'game' | 'other';
export type EventType =
  | 'live'
  | 'release_event'
  | 'talk_event'
  | 'handover_signing'
  | 'screening'
  | 'online'
  | 'exhibition'
  | 'other';

export interface SerialCheck {
  status: SerialStatus;
  checkedAt: string | null;
  sourceIds: string[];
  note: string | null;
  byBenefitType?: Partial<Record<BenefitType, SerialStatus>>;
}

export interface Verification {
  status: 'official' | 'unverified';
  note?: string | null;
}

export interface Series {
  id: string;
  name: string;
  nameKana?: string;
  aliases?: string[];
  shortName: string;
  kind: 'main' | 'spinoff' | 'joint' | 'other';
  color: string;
  officialUrl: string | null;
  parentSeriesId: string | null;
  order: number;
  active: boolean;
  description?: string | null;
  sourceIds: string[];
  lastCheckedAt: string;
}

export interface Artist {
  id: string;
  name: string;
  nameKana?: string;
  aliases?: string[];
  type: 'group' | 'unit' | 'solo' | 'cast' | 'band' | 'other';
  seriesIds: string[];
  parentArtistIds: string[];
  order?: number;
  officialUrl: string | null;
  sourceIds: string[];
  lastCheckedAt: string;
}

export interface Edition {
  id: string;
  name: string;
  catalogNumber: string | null;
  jan: string | null;
  priceTaxIncluded: number | null;
  releaseDate?: string | null;
  limited?: boolean;
  serialCheck?: SerialCheck;
  notes?: string | null;
}

export interface Product {
  id: string;
  title: string;
  titleKana?: string;
  aliases?: string[];
  category: ProductCategory;
  seriesIds: string[];
  artistIds: string[];
  releaseDate: string | null;
  releaseDateNote: string | null;
  label: string | null;
  officialUrl: string | null;
  editions: Edition[];
  serialCheck: SerialCheck;
  sourceIds: string[];
  lastCheckedAt: string;
  notes: string | null;
  verification: Verification;
}

export interface AcquisitionItem {
  productId: string;
  editionId: string | null;
  quantity?: number;
}

export type Inclusion =
  | 'all_copies'
  | 'first_press'
  | 'limited_edition'
  | 'store_bonus'
  | 'purchase_bonus'
  | 'campaign'
  | 'unknown';

export interface Acquisition {
  items: AcquisitionItem[];
  mode: 'any' | 'all';
  inclusion: Inclusion;
  stores: string[] | null;
  entriesPerUnit: number | null;
  note: string | null;
}

export interface Benefit {
  id: string;
  name: string;
  type: BenefitType;
  acquisitions: Acquisition[];
  entryIds: string[];
  eventIds: string[];
  usagePeriodStart: string | null;
  usagePeriodEnd: string | null;
  usageConditions: string[];
  sourceIds: string[];
  recordedAt: string;
  lastCheckedAt: string;
  notes: string | null;
  verification: Verification;
}

export interface Event {
  id: string;
  name: string;
  nameKana?: string;
  aliases?: string[];
  type: EventType;
  seriesIds: string[];
  artistIds: string[];
  performersNote?: string | null;
  startDate: string | null;
  endDate: string | null;
  officialUrl: string | null;
  sourceIds: string[];
  lastCheckedAt: string;
  notes: string | null;
  verification: Verification;
}

export interface Venue {
  name: string;
  prefecture: string | null;
  online?: boolean;
}

export interface Performance {
  id: string;
  eventId: string;
  name: string;
  order?: number;
  date: string | null;
  openAt: string | null;
  startAt: string | null;
  venue: Venue | null;
  artistIds?: string[];
  sourceIds: string[];
  lastCheckedAt: string;
  notes: string | null;
}

export interface Entry {
  id: string;
  eventId: string;
  name: string;
  method: 'product_serial' | 'application_ticket' | 'membership' | 'open' | 'other';
  performanceScope: 'all' | 'listed' | 'unknown';
  performanceIds: string[];
  applicationStart: string | null;
  applicationEnd: string | null;
  resultAt: string | null;
  paymentStart: string | null;
  paymentEnd: string | null;
  /** 日時が未発表でも時期・条件だけ発表されている場合の補足（公式の表現どおり。日時に変換しない） */
  applicationStartNote?: string | null;
  applicationEndNote?: string | null;
  resultNote?: string | null;
  paymentNote?: string | null;
  applicationUrl: string | null;
  conditions: string[];
  maxPerformances: number | null;
  ticketLimit: number | null;
  ticketLimitNote?: string | null;
  statusOverride: 'closed' | 'suspended' | null;
  statusNote?: string | null;
  sourceIds: string[];
  lastCheckedAt: string;
  notes: string | null;
  verification: Verification;
}

export interface Source {
  id: string;
  url: string;
  title: string;
  publisher: string;
  kind: 'official_site' | 'official_news' | 'official_sns' | 'label' | 'ticket_site' | 'store' | 'game' | 'press' | 'other';
  official: boolean;
  seriesIds: string[];
  publishedAt: string | null;
  lastCheckedAt: string;
  summary: string;
  status?: 'active' | 'gone';
}

export interface RawDataset {
  series: Series[];
  artists: Artist[];
  products: Product[];
  benefits: Benefit[];
  events: Event[];
  performances: Performance[];
  entries: Entry[];
  sources: Source[];
}

export type EntityKind = keyof RawDataset;
