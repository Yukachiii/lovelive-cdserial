// 列挙値の日本語ラベル
import type { BenefitType, EventType, Inclusion, ProductCategory, SerialStatus, Entry, Source, Artist } from './types.ts';

export const SERIAL_STATUS_LABELS: Record<SerialStatus, string> = {
  confirmed_present: 'シリアル付属あり（確認済み）',
  confirmed_absent: 'シリアル付属なし（公式に明記）',
  not_listed: '公式情報に記載なし',
  unchecked: '未調査',
};

export const SERIAL_STATUS_SHORT: Record<SerialStatus, string> = {
  confirmed_present: '付属あり',
  confirmed_absent: '付属なし',
  not_listed: '記載なし',
  unchecked: '未調査',
};

export const SERIAL_STATUS_DESCRIPTIONS: Record<SerialStatus, string> = {
  confirmed_present: '公式情報でシリアル・応募券の付属が確認できた状態です。',
  confirmed_absent: '公式情報で「付属しない」ことが明示されている状態です。',
  not_listed: '確認した公式情報にシリアルについての記載がない状態です。付属しないとは限りません。',
  unchecked: 'まだ調査していない状態です。',
};

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  cd: 'CD',
  bd_dvd: 'Blu-ray・DVD',
  book: '書籍・雑誌',
  goods: 'グッズ',
  game: 'ゲーム関連',
  other: 'その他',
};

export const BENEFIT_TYPE_LABELS: Record<BenefitType, string> = {
  live_ticket_lottery: 'ライブチケット先行抽選申込券',
  release_event: 'リリースイベント応募券',
  talk_event: 'トークイベント応募券',
  handover_signing: 'お渡し会・サイン会応募券',
  game_item: 'ゲーム内アイテム交換シリアル',
  digital_content: 'デジタルコンテンツ交換シリアル',
  store_limited: '店舗限定応募券',
  campaign: 'キャンペーン応募券',
  multi_purchase: '複数商品連動購入特典',
  other: 'その他のシリアル関連特典',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  live: 'ライブ',
  release_event: 'リリースイベント',
  talk_event: 'トークイベント',
  handover_signing: 'お渡し会・サイン会',
  screening: '上映会',
  online: 'オンラインイベント',
  exhibition: '展示・催事',
  other: 'その他',
};

export const INCLUSION_LABELS: Record<Inclusion, string> = {
  all_copies: '全数封入',
  first_press: '初回生産分のみ封入',
  limited_edition: '限定盤のみ',
  store_bonus: '特定店舗の購入特典',
  purchase_bonus: '購入者特典',
  campaign: 'キャンペーン',
  unknown: '封入条件不明',
};

export const ENTRY_METHOD_LABELS: Record<Entry['method'], string> = {
  product_serial: '商品封入シリアル',
  application_ticket: '応募券・店舗特典',
  membership: '会員先行',
  open: 'どなたでも応募可',
  other: 'その他',
};

export const SOURCE_KIND_LABELS: Record<Source['kind'], string> = {
  official_site: '公式サイト',
  official_news: '公式ニュース',
  official_sns: '公式SNS',
  label: 'レーベル',
  ticket_site: 'チケットサイト',
  store: '販売店',
  game: 'ゲーム公式',
  press: '報道',
  other: 'その他',
};

export const ARTIST_TYPE_LABELS: Record<Artist['type'], string> = {
  group: 'グループ',
  unit: 'ユニット',
  solo: 'ソロ',
  cast: 'キャスト',
  band: 'バンド',
  other: 'その他',
};
