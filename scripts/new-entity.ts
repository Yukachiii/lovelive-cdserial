#!/usr/bin/env node
// 新規データの雛形 JSON を作成する。
//   npm run new -- <種別> <ID>
//   例: npm run new -- product prd-liella-7th-single
//       npm run new -- entry ent-liella-7th-live-serial-1
// 種別: series | artist | product | benefit | event | performance | entry | source
// 既存ファイルは上書きしない。雛形の null / 空配列は「未確認・未発表」を意味するので、判明した値だけを埋めること。
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const [kind, id] = process.argv.slice(2);

function nowJst(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00+09:00`;
}
const now = nowJst();
const today = now.slice(0, 10);
const ver = { status: 'official', note: null };

const templates: Record<string, { dir: string; prefix: string; make: (id: string) => object }> = {
  series: {
    dir: 'series',
    prefix: 'ser-',
    make: (id) => ({ id, name: '', shortName: '', kind: 'main', color: '#888888', officialUrl: null, parentSeriesId: null, order: 100, active: true, description: null, sourceIds: [], lastCheckedAt: now }),
  },
  artist: {
    dir: 'artists',
    prefix: 'art-',
    make: (id) => ({ id, name: '', type: 'group', seriesIds: [], parentArtistIds: [], officialUrl: null, sourceIds: [], lastCheckedAt: now }),
  },
  product: {
    dir: 'products',
    prefix: 'prd-',
    make: (id) => ({
      id,
      title: '',
      category: 'cd',
      seriesIds: [],
      artistIds: [],
      releaseDate: null,
      releaseDateNote: null,
      label: null,
      officialUrl: null,
      editions: [{ id: `${id}--regular`, name: '通常盤', catalogNumber: null, jan: null, priceTaxIncluded: null }],
      serialCheck: { status: 'unchecked', checkedAt: null, sourceIds: [], note: null },
      sourceIds: [],
      lastCheckedAt: now,
      notes: null,
      verification: ver,
    }),
  },
  benefit: {
    dir: 'benefits',
    prefix: 'ben-',
    make: (id) => ({
      id,
      name: '',
      type: 'live_ticket_lottery',
      acquisitions: [{ items: [{ productId: 'prd-', editionId: null }], mode: 'any', inclusion: 'unknown', stores: null, entriesPerUnit: null, note: null }],
      entryIds: [],
      eventIds: [],
      usagePeriodStart: null,
      usagePeriodEnd: null,
      usageConditions: [],
      sourceIds: [],
      recordedAt: today,
      lastCheckedAt: now,
      notes: null,
      verification: ver,
    }),
  },
  event: {
    dir: 'events',
    prefix: 'evt-',
    make: (id) => ({ id, name: '', type: 'live', seriesIds: [], artistIds: [], startDate: null, endDate: null, officialUrl: null, sourceIds: [], lastCheckedAt: now, notes: null, verification: ver }),
  },
  performance: {
    dir: 'performances',
    prefix: 'prf-',
    make: (id) => ({ id, eventId: 'evt-', name: '', order: 1, date: null, openAt: null, startAt: null, venue: null, sourceIds: [], lastCheckedAt: now, notes: null }),
  },
  entry: {
    dir: 'entries',
    prefix: 'ent-',
    make: (id) => ({
      id,
      eventId: 'evt-',
      name: '',
      method: 'product_serial',
      performanceScope: 'unknown',
      performanceIds: [],
      applicationStart: null,
      applicationStartNote: null,
      applicationEnd: null,
      applicationEndNote: null,
      resultAt: null,
      resultNote: null,
      paymentStart: null,
      paymentEnd: null,
      paymentNote: null,
      applicationUrl: null,
      conditions: [],
      maxPerformances: null,
      ticketLimit: null,
      statusOverride: null,
      sourceIds: [],
      lastCheckedAt: now,
      notes: null,
      verification: ver,
    }),
  },
  source: {
    dir: 'sources',
    prefix: 'src-',
    make: (id) => ({ id, url: 'https://', title: '', publisher: '', kind: 'official_news', official: true, seriesIds: [], publishedAt: null, lastCheckedAt: now, summary: '' }),
  },
};

const t = kind ? templates[kind] : undefined;
if (!t || !id) {
  console.error('使い方: npm run new -- <種別> <ID>');
  console.error(`種別: ${Object.keys(templates).join(' | ')}`);
  process.exit(1);
}
if (!id.startsWith(t.prefix) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
  console.error(`IDは "${t.prefix}" で始まる小文字英数字とハイフンにしてください（例: ${t.prefix}example-id）`);
  process.exit(1);
}
const dir = join(root, 'data', t.dir);
const file = join(dir, `${id}.json`);
if (existsSync(file)) {
  console.error(`既に存在します: data/${t.dir}/${id}.json（既存データは編集してください）`);
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
writeFileSync(file, JSON.stringify(t.make(id), null, 2) + '\n');
console.log(`作成しました: data/${t.dir}/${id}.json`);
console.log('空欄を埋めたあと npm run validate で検証してください。');
