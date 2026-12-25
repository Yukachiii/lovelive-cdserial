// @ts-check
import { defineConfig } from 'astro/config';

// GitHub Pages のプロジェクトサイト（https://<owner>.github.io/<repo>/）でも動作するよう、
// site / base を環境変数から決定する。
//   SITE_URL  … 例: https://owner.github.io        （GitHub Actions では actions/configure-pages の出力を使用）
//   BASE_PATH … 例: /lovelive-cdserial            （ルート公開なら / ）
// 未指定時は GITHUB_REPOSITORY（owner/repo）から推定し、それもなければローカル用に / とする。
const repo = process.env.GITHUB_REPOSITORY ?? '';
const [owner, name] = repo.split('/');
const isUserSite = !!name && name.toLowerCase() === `${owner?.toLowerCase()}.github.io`;

const site = process.env.SITE_URL || (owner ? `https://${owner.toLowerCase()}.github.io` : 'http://localhost:4321');
const base = process.env.BASE_PATH ?? (name && !isUserSite ? `/${name}` : '/');

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  // data-astro-prefetch を付けたリンクの移動先を先読みする（タブの切り替えを速くする）
  prefetch: { prefetchAll: false, defaultStrategy: 'tap' },
});
