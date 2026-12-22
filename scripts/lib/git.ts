// Muse 用 git 操作の共通処理。破壊的な操作（force push / reset --hard / checkout -- / clean）は一切行わない。
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const BRANCH = 'main';
export const REMOTE = 'origin';

/** Muse が編集してよいパス（前方一致） */
export const MUSE_ALLOWED_PATHS = ['data/', 'config/monitor-targets.json'];

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function git(args: string[], opts: { allowFail?: boolean } = {}): RunResult {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  // 先頭の空白は git status --porcelain の状態欄の一部なので削らない（末尾のみ除去）
  const res = { code: r.status ?? 1, stdout: (r.stdout ?? '').replace(/\s+$/, ''), stderr: (r.stderr ?? '').trim() };
  if (res.code !== 0 && !opts.allowFail) {
    throw new StopError(`git ${args.join(' ')} が失敗しました:\n${res.stderr || res.stdout}`);
  }
  return res;
}

export function npmRun(script: string): boolean {
  console.log(`\n▶ npm run ${script}`);
  const npmCli = process.env.npm_execpath;
  const r = npmCli
    ? spawnSync(process.execPath, [npmCli, 'run', script], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('npm', ['run', script], { cwd: ROOT, stdio: 'inherit', shell: true });
  return r.status === 0;
}

export class StopError extends Error {}

export function stop(message: string): never {
  throw new StopError(message);
}

/** 進行中の merge / rebase / cherry-pick がないか */
export function assertNoOperationInProgress() {
  const gitDir = git(['rev-parse', '--git-dir']).stdout;
  const abs = resolve(ROOT, gitDir);
  for (const marker of ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    if (existsSync(join(abs, marker))) {
      stop(`git の ${marker} が残っています（merge/rebase 等が途中）。人間の運営者に確認してください。自動で中断・破棄はしません。`);
    }
  }
}

export function assertOnMain() {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout;
  if (branch !== BRANCH) stop(`現在のブランチが ${branch} です。${BRANCH} ブランチで作業してください（自動では切り替えません）。`);
}

export function hasRemote(): boolean {
  return git(['remote'], { allowFail: true }).stdout.split('\n').includes(REMOTE);
}

/** git status --porcelain の各行からパスを取り出す */
export function changedPaths(): { status: string; path: string }[] {
  const out = git(['status', '--porcelain=v1', '-uall']).stdout;
  if (!out) return [];
  return out.split('\n').map((line) => {
    const status = line.slice(0, 2);
    let path = line.slice(3);
    if (path.includes(' -> ')) path = path.split(' -> ')[1] ?? path;
    return { status, path: path.replace(/^"|"$/g, '') };
  });
}

export function isAllowed(path: string): boolean {
  return MUSE_ALLOWED_PATHS.some((p) => path === p || path.startsWith(p));
}

/** ローカルと origin/main の差（ahead, behind） */
export function aheadBehind(): { ahead: number; behind: number } {
  const r = git(['rev-list', '--left-right', '--count', `HEAD...${REMOTE}/${BRANCH}`], { allowFail: true });
  if (r.code !== 0) return { ahead: 0, behind: 0 };
  const [a, b] = r.stdout.split(/\s+/).map(Number);
  return { ahead: a ?? 0, behind: b ?? 0 };
}

export function main(fn: () => void) {
  try {
    fn();
  } catch (e) {
    if (e instanceof StopError) {
      console.error(`\n■ 停止しました: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
}
