// data/ 配下の JSON を読み込む（Node 専用: ビルド時と検証スクリプトで使用）。
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { EntityKind, RawDataset } from './types.ts';
import { buildDataset, type Dataset } from './dataset.ts';

export interface EntityDirSpec {
  kind: EntityKind;
  dir: string;
  schema: string;
  label: string;
}

/** エンティティ種別とディレクトリ・スキーマの対応 */
export const ENTITY_DIRS: EntityDirSpec[] = [
  { kind: 'series', dir: 'series', schema: 'series.schema.json', label: 'シリーズ' },
  { kind: 'artists', dir: 'artists', schema: 'artist.schema.json', label: 'アーティスト' },
  { kind: 'products', dir: 'products', schema: 'product.schema.json', label: '商品' },
  { kind: 'benefits', dir: 'benefits', schema: 'benefit.schema.json', label: '特典' },
  { kind: 'events', dir: 'events', schema: 'event.schema.json', label: 'イベント' },
  { kind: 'performances', dir: 'performances', schema: 'performance.schema.json', label: '公演' },
  { kind: 'entries', dir: 'entries', schema: 'entry.schema.json', label: '抽選受付' },
  { kind: 'sources', dir: 'sources', schema: 'source.schema.json', label: '情報ソース' },
];

export interface LoadedFile {
  kind: EntityKind;
  /** リポジトリルートからの相対パス（/ 区切り） */
  file: string;
  data?: unknown;
  parseError?: string;
  /** JSON 以外の想定外ファイル */
  unexpected?: boolean;
}

const IGNORED_FILES = new Set(['.gitkeep', 'README.md', '.DS_Store']);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

/** JSON.parse のエラーから行・列を推定する */
function describeParseError(text: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const m = /position (\d+)/.exec(msg);
  if (m) {
    const pos = Number(m[1]);
    const before = text.slice(0, pos);
    const line = before.split('\n').length;
    const col = pos - before.lastIndexOf('\n');
    return `JSON構文エラー（${line}行${col}列付近）: ${msg}`;
  }
  return `JSON構文エラー: ${msg}`;
}

export function loadFiles(dataDir: string, rootDir: string = process.cwd()): LoadedFile[] {
  const files: LoadedFile[] = [];
  for (const spec of ENTITY_DIRS) {
    const dir = join(dataDir, spec.dir);
    for (const abs of walk(dir)) {
      const base = abs.split(sep).pop() ?? '';
      if (IGNORED_FILES.has(base)) continue;
      const file = toPosix(relative(rootDir, abs));
      if (!base.endsWith('.json')) {
        files.push({ kind: spec.kind, file, unexpected: true });
        continue;
      }
      let text = readFileSync(abs, 'utf8');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      try {
        files.push({ kind: spec.kind, file, data: JSON.parse(text) });
      } catch (e) {
        files.push({ kind: spec.kind, file, parseError: describeParseError(text, e) });
      }
    }
  }
  return files;
}

export function emptyRaw(): RawDataset {
  return { series: [], artists: [], products: [], benefits: [], events: [], performances: [], entries: [], sources: [] };
}

/** 読み込み済みファイルから RawDataset を組み立てる（構文エラーのファイルは除外） */
export function toRaw(files: LoadedFile[]): RawDataset {
  const raw = emptyRaw();
  for (const f of files) {
    if (f.data && typeof f.data === 'object') (raw[f.kind] as unknown[]).push(f.data);
  }
  return raw;
}

/** ビルド用: 読み込み失敗があれば例外 */
export function loadDataset(dataDir: string): Dataset {
  const files = loadFiles(dataDir);
  const broken = files.filter((f) => f.parseError);
  if (broken.length) {
    throw new Error(`データの読み込みに失敗しました:\n${broken.map((f) => `  ${f.file}: ${f.parseError}`).join('\n')}`);
  }
  return buildDataset(toRaw(files));
}
