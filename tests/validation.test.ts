import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { validateData, type Issue } from '../scripts/lib/validation.ts';

const ROOT = resolve(import.meta.dirname, '..');
const SAMPLE = join(ROOT, 'tests/fixtures/sample-data');
const NOW = new Date('2026-12-22T12:00:00+09:00').getTime();

function run(dataDir: string, configDir: string | null = null) {
  return validateData({ dataDir, rootDir: ROOT, configDir, now: NOW });
}
const errors = (issues: Issue[]) => issues.filter((i) => i.level === 'error');

/** サンプルデータを一時ディレクトリに複製し、変更を加えて検証する */
function withMutation(mutate: (dir: string) => void): Issue[] {
  const dir = mkdtempSync(join(tmpdir(), 'llserial-'));
  try {
    cpSync(SAMPLE, dir, { recursive: true });
    mutate(dir);
    return run(dir).issues;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function edit(dir: string, rel: string, fn: (o: any) => void) {
  const p = join(dir, rel);
  const o = JSON.parse(readFileSync(p, 'utf8'));
  fn(o);
  writeFileSync(p, JSON.stringify(o, null, 2));
}
function expectCode(issues: Issue[], code: string, fileIncludes?: string) {
  const hit = issues.find((i) => i.level === 'error' && i.code === code && (!fileIncludes || i.file.includes(fileIncludes)));
  assert.ok(hit, `エラー ${code} が報告されること。実際: ${JSON.stringify(errors(issues), null, 1)}`);
  assert.ok(hit.file.length > 0 && hit.message.length > 0, 'ファイル名とメッセージを含むこと');
  return hit;
}

test('サンプルデータはエラー・警告なしで通る', () => {
  const r = run(SAMPLE);
  assert.deepEqual(r.issues, []);
  assert.equal(r.counts.products, 5);
});

test('公開データ（data/）と設定（config/）がエラーなしで通る', () => {
  const r = validateData({ dataDir: join(ROOT, 'data'), rootDir: ROOT });
  assert.deepEqual(errors(r.issues), []);
});

test('JSON構文エラーを行番号付きで報告', () => {
  const issues = withMutation((d) => writeFileSync(join(d, 'products/prd-sample-acrylic.json'), '{\n  "id": "prd-sample-acrylic",\n  oops\n}'));
  const e = expectCode(issues, 'json-syntax', 'prd-sample-acrylic.json');
  assert.match(e.message, /行/);
});

test('スキーマ違反: 必須項目欠落・不正な列挙値・価格形式・URL形式', () => {
  const issues = withMutation((d) =>
    edit(d, 'products/prd-sample-acrylic.json', (o) => {
      delete o.releaseDate;
      o.category = 'cassette';
      o.editions[0].priceTaxIncluded = '1650円';
      o.officialUrl = 'example.com/no-scheme';
      o.serialCheck.status = 'maybe';
    }),
  );
  const e1 = expectCode(issues, 'schema-required');
  assert.match(e1.message, /releaseDate/);
  const e2 = expectCode(issues, 'schema-enum');
  assert.match(e2.message, /cassette/);
  assert.ok(issues.some((i) => i.path === 'editions[0].priceTaxIncluded'), '価格のパスが特定できること');
  assert.ok(issues.some((i) => i.path === 'officialUrl'), 'URLのパスが特定できること');
  assert.ok(issues.some((i) => i.path === 'serialCheck.status'));
});

test('ファイル名とIDの不一致', () => {
  const issues = withMutation((d) => renameSync(join(d, 'events/evt-sample-release-event.json'), join(d, 'events/evt-wrong-name.json')));
  expectCode(issues, 'filename-mismatch', 'evt-wrong-name.json');
});

test('ID重複（サブディレクトリ間）', () => {
  const issues = withMutation((d) => cpSync(join(d, 'series/ser-sample.json'), join(d, 'series/sub/ser-sample.json'), { recursive: true }));
  expectCode(issues, 'duplicate-id');
});

test('存在しないシリーズ・商品・イベントへの参照', () => {
  const issues = withMutation((d) => {
    edit(d, 'products/prd-sample-acrylic.json', (o) => (o.seriesIds = ['ser-unknown']));
    edit(d, 'benefits/ben-sample-game-item.json', (o) => (o.acquisitions[0].items[0].productId = 'prd-unknown'));
    edit(d, 'entries/ent-sample-release-event.json', (o) => (o.eventId = 'evt-unknown'));
  });
  const refs = errors(issues).filter((i) => i.code === 'unknown-reference');
  assert.ok(refs.some((i) => i.message.includes('ser-unknown') && i.file.includes('prd-sample-acrylic')));
  assert.ok(refs.some((i) => i.message.includes('prd-unknown')));
  assert.ok(refs.some((i) => i.message.includes('evt-unknown')));
});

test('形態IDが別商品のもの / 公演が別イベントのもの', () => {
  const issues = withMutation((d) => {
    edit(d, 'benefits/ben-sample-game-item.json', (o) => (o.acquisitions[0].items[0].editionId = 'prd-sample-unit-single--regular'));
    edit(d, 'performances/prf-sample-1st-live-day2.json', (o) => (o.eventId = 'evt-sample-release-event'));
  });
  expectCode(issues, 'edition-product-mismatch');
  expectCode(issues, 'performance-event-mismatch');
});

test('日時の前後関係・存在しない日付', () => {
  const issues = withMutation((d) =>
    edit(d, 'entries/ent-sample-1st-live-serial-1.json', (o) => {
      o.applicationEnd = '2026-12-01T23:59:00+09:00'; // 開始(12/10)より前
      o.resultAt = '2026-02-30';
    }),
  );
  expectCode(issues, 'date-order');
  expectCode(issues, 'invalid-date');
});

test('日時の形式（オフセットなし・区切り違い）', () => {
  const issues = withMutation((d) =>
    edit(d, 'entries/ent-sample-1st-live-serial-1.json', (o) => {
      o.paymentStart = '2026-12-25 12:00';
      o.paymentEnd = '2026-12-25T12:00:00';
    }),
  );
  assert.ok(issues.some((i) => i.path === 'paymentStart' && i.code.startsWith('schema')));
  assert.ok(issues.some((i) => i.path === 'paymentEnd' && i.code.startsWith('schema')));
});

test('確認日時が未来', () => {
  const issues = withMutation((d) => edit(d, 'sources/src-sample-news.json', (o) => (o.lastCheckedAt = '2030-01-01T00:00:00+09:00')));
  expectCode(issues, 'checked-in-future');
});

test('シリアル付属なし(confirmed_absent)の商品を特典対象にすると矛盾エラー', () => {
  const issues = withMutation((d) =>
    edit(d, 'benefits/ben-sample-game-item.json', (o) => (o.acquisitions[0].items = [{ productId: 'prd-sample-acrylic', editionId: null }])),
  );
  expectCode(issues, 'serial-contradiction');
});

test('シリアルコードらしき文字列の保存を拒否', () => {
  const issues = withMutation((d) => edit(d, 'benefits/ben-sample-game-item.json', (o) => (o.notes = '例: AB12-CD34-EF56-GH78')));
  expectCode(issues, 'serial-like-string');
});

test('スキーマにない項目（serialCode 等）を拒否', () => {
  const issues = withMutation((d) => edit(d, 'benefits/ben-sample-game-item.json', (o) => (o.serialCode = 'x')));
  const e = expectCode(issues, 'schema-additionalProperties');
  assert.match(e.message, /serialCode/);
});

test('JSON以外のファイルを拒否', () => {
  const issues = withMutation((d) => writeFileSync(join(d, 'products/memo.txt'), 'x'));
  expectCode(issues, 'unexpected-file');
});

test('当落発表の時期が notes にだけ書かれていると警告（resultNote へ移す）', () => {
  const issues = withMutation((d) =>
    edit(d, 'entries/ent-sample-1st-live-old.json', (o) => {
      o.resultAt = null;
      o.notes = '当選発表は2026年10月下旬予定。';
    }),
  );
  assert.ok(issues.some((i) => i.level === 'warning' && i.code === 'move-to-note' && i.path === 'resultNote'));
});
