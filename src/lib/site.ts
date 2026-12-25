// サイト（ビルド時）専用のヘルパー
import { resolve } from 'node:path';
import siteConfig from '../../config/site.json' with { type: 'json' };
import { loadDataset } from './load-data.ts';
import type { Dataset } from './dataset.ts';

export const config = siteConfig;

let cached: Dataset | null = null;

/** データセットを読み込む。DATA_DIR 環境変数で読み込み元を切り替え可能（架空データでの動作確認用） */
export function getData(): Dataset {
  if (!cached) {
    const dir = resolve(process.cwd(), process.env.DATA_DIR || 'data');
    cached = loadDataset(dir);
  }
  return cached;
}

export const isSampleData = (): boolean => !!process.env.DATA_DIR && process.env.DATA_DIR !== 'data';

/** base パスを考慮したサイト内URL（末尾スラッシュ付き） */
export function url(path = '/'): string {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  const withSlash = /[?#]/.test(p) || /\.[a-z0-9]+$/i.test(p) || p.endsWith('/') ? p : `${p}/`;
  return `${base}${withSlash}`;
}

export const productUrl = (id: string) => url(`/products/${id}/`);
export const eventUrl = (id: string) => url(`/events/${id}/`);
export const entryUrl = (id: string) => url(`/entries/${id}/`);
export const seriesUrl = (id: string) => url(`/series/${id}/`);

/** GitHub リポジトリ（owner/repo）。config/site.json の repository、なければ GITHUB_REPOSITORY */
export function repository(): string | null {
  return siteConfig.repository || process.env.GITHUB_REPOSITORY || null;
}

/** 情報訂正・情報提供用の Issue 作成URL */
export function issueUrl(kind: 'correction' | 'submission', target?: { type: string; id: string; name: string }): string | null {
  const repo = repository();
  if (!repo) return null;
  const params = new URLSearchParams();
  params.set('template', kind === 'correction' ? 'correction.yml' : 'information.yml');
  if (target) {
    params.set('title', `[${kind === 'correction' ? '訂正' : '情報提供'}] ${target.name}`);
    params.set('target', `${target.type}: ${target.id}`);
  }
  return `https://github.com/${repo}/issues/new?${params.toString()}`;
}

export function repoUrl(): string | null {
  const repo = repository();
  return repo ? `https://github.com/${repo}` : null;
}

/** 連絡先の X（旧Twitter）アカウント。config/site.json の contact.x（@ なしのID） */
export function xContact(): { handle: string; url: string } | null {
  const id = (siteConfig.contact as { x?: string | null }).x;
  return id ? { handle: `@${id}`, url: `https://x.com/${id}` } : null;
}
