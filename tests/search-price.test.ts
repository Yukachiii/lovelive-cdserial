import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { normalizeForSearch, tokenizeQuery, matchesAll, buildHaystack } from '../src/lib/normalize.ts';
import { loadDataset } from '../src/lib/load-data.ts';
import { buildComparisonGroups } from '../src/lib/price.ts';
import { summarizeSerialStatus } from '../src/lib/dataset.ts';

const SAMPLE = resolve(import.meta.dirname, 'fixtures/sample-data');

test('検索正規化: 全角半角・大文字小文字・カナかな・記号を吸収する', () => {
  assert.equal(normalizeForSearch('ＬＡＣＭ－２４０００'), 'lacm24000');
  assert.equal(normalizeForSearch('Liella!'), 'liella');
  assert.equal(normalizeForSearch('スーパースター!!'), normalizeForSearch('すーぱーすたー'));
  assert.equal(normalizeForSearch('ｱｸｱ'), 'あくあ');
});

test('検索: 全キーワードを含むものだけ一致', () => {
  const hay = buildHaystack(['ラブライブ！サンシャイン!!', 'Aqours', 'LACM-24000']);
  assert.ok(matchesAll(hay, tokenizeQuery('aqours lacm24000')));
  assert.ok(matchesAll(hay, tokenizeQuery('サンシャイン　ＡＱＯＵＲＳ')));
  assert.ok(!matchesAll(hay, tokenizeQuery('aqours liella')));
  assert.deepEqual(tokenizeQuery('   '), []);
});

test('価格比較: 応募条件ごとにグループ化し、条件の異なる商品を比較しない', () => {
  const ds = loadDataset(SAMPLE);
  const groups = buildComparisonGroups(ds, 'ent-sample-1st-live-serial-1');
  assert.equal(groups.length, 2, '単品（初回封入・1口）とまとめ買い（店舗・3口）の2グループ');

  const single = groups[0]!;
  assert.equal(single.bundle, false);
  assert.equal(single.entriesPerUnit, 1);
  // 全形態対象の商品は形態ごとに展開される: 1430, 2750 (+1320 の別商品)
  assert.deepEqual(single.options.map((o) => o.totalPrice), [1320, 1430, 2750]);
  assert.deepEqual(single.options.map((o) => o.isCheapest), [true, false, false]);

  const bundle = groups[1]!;
  assert.equal(bundle.bundle, true);
  assert.equal(bundle.entriesPerUnit, 3);
  assert.equal(bundle.options.length, 1);
  assert.equal(bundle.options[0]!.totalPrice, 2750 + 1320);
  assert.equal(bundle.options[0]!.pricePerEntry, Math.ceil(4070 / 3));
  assert.equal(bundle.options[0]!.isCheapest, false, '選択肢が1つだけのグループでは最安表示しない');
});

test('価格比較: 応募口数が不明なものは独立グループになり、価格不明は末尾', () => {
  const ds = loadDataset(SAMPLE);
  const groups = buildComparisonGroups(ds, 'ent-sample-release-event');
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.entriesPerUnit, null);
  assert.match(groups[0]!.conditions.join(' '), /不明/);
});

test('逆引き: イベントから対象商品、商品からイベントを辿れる', () => {
  const ds = loadDataset(SAMPLE);
  const products = (ds.productsByEvent.get('evt-sample-1st-live') ?? []).map((p) => p.id).sort();
  assert.deepEqual(products, ['prd-sample-1st-single', 'prd-sample-unit-single']);
  const events = (ds.eventsByProduct.get('prd-sample-1st-single') ?? []).map((e) => e.id).sort();
  assert.deepEqual(events, ['evt-sample-1st-live', 'evt-sample-release-event']);
  assert.equal((ds.performancesByEvent.get('evt-sample-1st-live') ?? []).length, 2);
});

test('シリアル状態の要約: not_listed を absent と同一視しない', () => {
  const ds = loadDataset(SAMPLE);
  assert.equal(summarizeSerialStatus(ds.productsById.get('prd-sample-live-bd')!), 'not_listed');
  assert.equal(summarizeSerialStatus(ds.productsById.get('prd-sample-acrylic')!), 'confirmed_absent');
  assert.equal(summarizeSerialStatus(ds.productsById.get('prd-sample-photobook')!), 'unchecked');
});
