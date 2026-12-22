#!/usr/bin/env node
// 架空のサンプルデータ（tests/fixtures/sample-data）でサイトをビルド・起動する。
//   npm run build:sample   → dist-sample/ に出力
//   npm run dev:sample
// 公開データ（data/）とは完全に分離されている。
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const [cmd, ...rest] = process.argv.slice(2);
if (!cmd) {
  console.error('使い方: node scripts/with-sample-data.ts <astro コマンド...>');
  process.exit(1);
}
const args = [...rest];
if (rest[0] === 'build' && !rest.includes('--outDir')) args.push('--outDir', 'dist-sample');

const astroBin = resolve(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
const result = spawnSync(process.execPath, [astroBin, ...args], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, DATA_DIR: 'tests/fixtures/sample-data' },
});
process.exit(result.status ?? 1);
