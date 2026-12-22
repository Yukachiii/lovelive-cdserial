import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTimeRange, formatJst, isValidDateValue, compareRanges, formatRemaining, jstDateString } from '../src/lib/datetime.ts';
import { computeEntryStatus, aggregateStatus } from '../src/lib/status.ts';

const at = (iso: string) => new Date(iso).getTime();

test('日付のみの値はJSTのその日全体として扱う（時刻を補完しない）', () => {
  const r = parseTimeRange('2026-12-25')!;
  assert.equal(r.dateOnly, true);
  assert.equal(r.lower, at('2026-12-25T00:00:00+09:00'));
  assert.equal(r.upper, at('2026-12-26T00:00:00+09:00') - 1);
  assert.equal(formatJst('2026-12-25'), '2026/12/25(金)');
});

test('オフセット付き日時を正しく解釈し、JSTで表示する', () => {
  const r = parseTimeRange('2026-12-25T23:59:00+09:00')!;
  assert.equal(r.dateOnly, false);
  assert.equal(r.lower, at('2026-12-25T14:59:00Z'));
  assert.equal(formatJst('2026-12-25T23:59:00+09:00'), '2026/12/25(金) 23:59');
  // 海外オフセットもJSTに換算
  assert.equal(formatJst('2026-12-25T10:00:00-08:00'), '2026/12/26(土) 03:00');
});

test('存在しない日付・不正な形式を拒否する', () => {
  assert.equal(isValidDateValue('2026-02-30'), false);
  assert.equal(isValidDateValue('2026-13-01'), false);
  assert.equal(isValidDateValue('2026-12-25T25:00:00+09:00'), false);
  assert.equal(isValidDateValue('2026-12-25T12:00:00'), false, 'オフセットなしの日時は不可');
  assert.equal(isValidDateValue('2026/12/25'), false);
  assert.equal(isValidDateValue('2028-02-29'), true);
  assert.equal(isValidDateValue('2026-12-25T24:00:00+09:00'), true);
});

test('compareRanges: 日付のみと日時の重なりは判定不能(0)', () => {
  const d = parseTimeRange('2026-12-25')!;
  assert.equal(compareRanges(parseTimeRange('2026-12-25T12:00:00+09:00')!, d), 0);
  assert.equal(compareRanges(parseTimeRange('2026-12-26T00:00:00+09:00')!, d), 1);
  assert.equal(compareRanges(parseTimeRange('2026-12-24T23:59:00+09:00')!, d), -1);
});

test('jstDateString はUTCではなくJSTの日付を返す', () => {
  assert.equal(jstDateString(at('2026-12-24T15:30:00Z')), '2026-12-25');
});

test('formatRemaining', () => {
  assert.equal(formatRemaining(3 * 86400000 + 5 * 3600000), 'あと3日5時間');
  assert.equal(formatRemaining(2 * 3600000 + 10 * 60000), 'あと2時間10分');
  assert.equal(formatRemaining(45 * 60000), 'あと45分');
  assert.equal(formatRemaining(-1), '締切済み');
});

const entry = (s: string | null, e: string | null, o: 'closed' | 'suspended' | null = null) => ({
  applicationStart: s,
  applicationEnd: e,
  statusOverride: o,
});

test('受付状態: 開始前 → 受付中 → 終了 と時刻に応じて変化する', () => {
  const en = entry('2026-12-10T12:00:00+09:00', '2026-12-25T23:59:00+09:00');
  assert.equal(computeEntryStatus(en, at('2026-12-10T11:59:59+09:00')).status, 'upcoming');
  const open = computeEntryStatus(en, at('2026-12-10T12:00:00+09:00'));
  assert.equal(open.status, 'open');
  assert.equal(open.closingSoon, false);
  const soon = computeEntryStatus(en, at('2026-12-24T23:59:00+09:00'));
  assert.equal(soon.status, 'open');
  assert.equal(soon.closingSoon, true);
  assert.equal(soon.detail, 'あと1日0時間');
  assert.equal(computeEntryStatus(en, at('2026-12-25T23:59:00+09:00')).status, 'open');
  assert.equal(computeEntryStatus(en, at('2026-12-25T23:59:01+09:00')).status, 'closed');
});

test('受付状態: 日時がすべて未発表なら受付期間未発表', () => {
  assert.equal(computeEntryStatus(entry(null, null), Date.now()).status, 'unannounced');
});

test('受付状態: 時刻不明の場合は無理に判定しない', () => {
  // 開始日のみ判明・当日 → 要確認
  assert.equal(computeEntryStatus(entry('2026-12-10', null), at('2026-12-10T15:00:00+09:00')).status, 'uncertain');
  // 開始未発表・締切のみ判明 → 要確認
  assert.equal(computeEntryStatus(entry(null, '2026-12-25T23:59:00+09:00'), at('2026-12-20T00:00:00+09:00')).status, 'uncertain');
  // 締切日のみ判明（時刻なし）・前日 → 受付中（時刻未発表の注記）
  const r = computeEntryStatus(entry('2026-12-10T12:00:00+09:00', '2026-12-25'), at('2026-12-24T12:00:00+09:00'));
  assert.equal(r.status, 'open');
  assert.equal(r.remainingMs, null);
  assert.match(r.detail ?? '', /時刻未発表/);
  // 締切日当日 → 要確認
  assert.equal(computeEntryStatus(entry('2026-12-10T12:00:00+09:00', '2026-12-25'), at('2026-12-25T20:00:00+09:00')).status, 'uncertain');
  // 締切日翌日 → 終了
  assert.equal(computeEntryStatus(entry('2026-12-10T12:00:00+09:00', '2026-12-25'), at('2026-12-26T00:00:00+09:00')).status, 'closed');
});

test('受付状態: 手動の終了・停止が優先される', () => {
  const now = at('2026-12-15T00:00:00+09:00');
  assert.equal(computeEntryStatus(entry('2026-12-10T12:00:00+09:00', '2026-12-25T23:59:00+09:00', 'closed'), now).status, 'closed');
  assert.equal(computeEntryStatus(entry('2026-12-10T12:00:00+09:00', '2026-12-25T23:59:00+09:00', 'suspended'), now).status, 'suspended');
});

test('aggregateStatus: 受付中を最優先', () => {
  assert.equal(aggregateStatus(['closed', 'upcoming', 'open']), 'open');
  assert.equal(aggregateStatus(['closed', 'unannounced']), 'unannounced');
  assert.equal(aggregateStatus([]), null);
});
