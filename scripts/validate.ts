#!/usr/bin/env node
// データ検証 CLI
//   npm run validate                         … data/ と config/ を検証
//   npm run validate -- --json               … 結果をJSONで出力（AIエージェント向け）
//   npm run validate -- --strict             … 警告もエラー扱い
//   npm run validate -- --data-dir <dir>     … 別ディレクトリ（テスト用データ等）を検証
// 終了コード: 0=成功 / 1=エラーあり

import { resolve, join } from 'node:path';
import { validateData, type Issue } from './lib/validation.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const rootDir = resolve(import.meta.dirname, '..');
const customDataDir = option('--data-dir');
const dataDir = customDataDir ? resolve(process.cwd(), customDataDir) : join(rootDir, 'data');
// 別データディレクトリ指定時は config/ の検証を行わない（参照先シリーズが異なるため）
const configOpt = option('--config-dir');
const configDir = configOpt ? resolve(process.cwd(), configOpt) : customDataDir ? null : join(rootDir, 'config');

const result = validateData({ dataDir, rootDir, configDir });
const strict = flag('--strict');
const errors = result.issues.filter((i) => i.level === 'error' || (strict && i.level === 'warning'));
const warnings = result.issues.filter((i) => i.level === 'warning' && !strict);

if (flag('--json')) {
  process.stdout.write(
    JSON.stringify({ ok: errors.length === 0, fileCount: result.fileCount, counts: result.counts, errors, warnings }, null, 2) + '\n',
  );
  process.exit(errors.length ? 1 : 0);
}

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const red = (s: string) => (color ? `\x1b[31m${s}\x1b[0m` : s);
const yellow = (s: string) => (color ? `\x1b[33m${s}\x1b[0m` : s);
const green = (s: string) => (color ? `\x1b[32m${s}\x1b[0m` : s);
const dim = (s: string) => (color ? `\x1b[2m${s}\x1b[0m` : s);

function printGroup(list: Issue[], mark: string, paint: (s: string) => string) {
  const byFile = new Map<string, Issue[]>();
  for (const i of list) {
    const arr = byFile.get(i.file) ?? [];
    arr.push(i);
    byFile.set(i.file, arr);
  }
  for (const [file, items] of [...byFile.entries()].sort()) {
    console.log(paint(`${mark} ${file}`));
    for (const i of items) console.log(`    ${i.path ? `${i.path}: ` : ''}${i.message} ${dim(`[${i.code}]`)}`);
  }
}

console.log(`データディレクトリ: ${dataDir}`);
console.log(
  dim(
    `読み込み: ${result.fileCount}ファイル（シリーズ${result.counts.series} / アーティスト${result.counts.artists} / 商品${result.counts.products} / 特典${result.counts.benefits} / イベント${result.counts.events} / 公演${result.counts.performances} / 抽選受付${result.counts.entries} / ソース${result.counts.sources}）`,
  ),
);
if (warnings.length) {
  console.log('');
  printGroup(warnings, '⚠', yellow);
}
if (errors.length) {
  console.log('');
  printGroup(errors, '✖', red);
  console.log('');
  console.log(red(`検証失敗: エラー ${errors.length}件 / 警告 ${warnings.length}件`));
  console.log('エラーを修正するまで commit / push しないでください。');
  process.exit(1);
}
console.log('');
console.log(green(`検証成功: エラー 0件 / 警告 ${warnings.length}件`));
