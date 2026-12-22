// 列挙値 → 線画アイコン名の対応（src/components/Glyph.astro）
import type { BenefitType, Entry, EventType, ProductCategory } from './types.ts';

export const CATEGORY_GLYPH: Record<ProductCategory, string> = {
  cd: 'cd',
  bd_dvd: 'bd',
  book: 'book',
  goods: 'goods',
  game: 'game',
  other: 'tag',
};

export const BENEFIT_GLYPH: Record<BenefitType, string> = {
  live_ticket_lottery: 'ticket',
  release_event: 'mic',
  talk_event: 'speech',
  handover_signing: 'pen',
  game_item: 'game',
  digital_content: 'phone',
  store_limited: 'shop',
  campaign: 'envelope',
  multi_purchase: 'stack',
  other: 'tag',
};

export const EVENT_GLYPH: Record<EventType, string> = {
  live: 'penlight',
  release_event: 'mic',
  talk_event: 'speech',
  handover_signing: 'pen',
  screening: 'film',
  online: 'monitor',
  exhibition: 'frame',
  other: 'tag',
};

export const ENTRY_METHOD_GLYPH: Record<Entry['method'], string> = {
  product_serial: 'ticket',
  application_ticket: 'ticket',
  membership: 'card',
  open: 'envelope',
  other: 'tag',
};
