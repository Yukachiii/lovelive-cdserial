#!/usr/bin/env node
// データ更新を検証して commit・push する（Muse 用）
//   npm run muse:publish -- -m "data: Liella! 7thシングルを追加"
//   npm run muse:publish -- -m "..." --dry-run      … commit/push せず確認だけ
//
// 手順:
//  1. main ブランチ・途中の merge/rebase がないことを確認
//  2. 変更ファイルが Muse の編集可能範囲（data/, config/monitor-targets.json）に限られることを確認
//  3. npm run validate / npm test / npm run build（失敗したら停止。commit しない）
//  4. 差分の概要を表示して commit（対象パスのみ add）
//  5. origin/main が進んでいれば rebase で取り込み、衝突したら rebase を中止して停止
//     （ローカルコミットは残るので作業は失われない）。取り込み後に再検証
//  6. git push origin main（force push は行わない。拒否されたら停止）
import { git, assertOnMain, assertNoOperationInProgress, changedPaths, isAllowed, hasRemote, aheadBehind, npmRun, stop, main, REMOTE, BRANCH, MUSE_ALLOWED_PATHS } from './lib/git.ts';

const args = process.argv.slice(2);
const mi = args.indexOf('-m');
const message = mi >= 0 ? args[mi + 1] : undefined;
const dryRun = args.includes('--dry-run');
const skipBuild = args.includes('--skip-build');

main(() => {
  if (!message || !message.trim()) stop('コミットメッセージを -m "data: ..." で指定してください');
  if (!/^data(\(.+\))?: /.test(message)) stop('コミットメッセージは "data: " で始めてください（例: data: 蓮ノ空 武道館公演のシリアル先行を追加）');

  assertNoOperationInProgress();
  assertOnMain();

  const changes = changedPaths();
  if (changes.length === 0) {
    const { ahead } = hasRemote() ? aheadBehind() : { ahead: 0 };
    if (ahead === 0) stop('変更がありません');
    console.log(`未pushのコミットが ${ahead}件あります。検証後に push します。`);
  }
  const outside = changes.filter((c) => !isAllowed(c.path));
  if (outside.length) {
    stop(
      `Muse の編集可能範囲（${MUSE_ALLOWED_PATHS.join(', ')}）外の変更があります。サイト本体の変更は人間の運営者が行います:\n${outside.map((c) => `  ${c.status} ${c.path}`).join('\n')}`,
    );
  }
  const staged = changes.filter((c) => c.status[0] !== ' ' && c.status[0] !== '?');
  if (staged.length) console.log(`(注) 既にステージ済みの変更 ${staged.length}件も含めて commit します`);

  if (!npmRun('validate')) stop('データ検証に失敗しました。エラーを修正してください（commit していません）');
  if (!npmRun('test')) stop('テストに失敗しました（commit していません）');
  if (!skipBuild && !npmRun('build')) stop('ビルドに失敗しました（commit していません）');

  if (changes.length) {
    console.log('\n▶ 変更内容');
    for (const c of changes) console.log(`  ${c.status} ${c.path}`);
    const stat = git(['diff', '--stat']).stdout;
    if (stat) console.log(stat);
  }

  if (dryRun) {
    console.log('\n✔ --dry-run のため commit / push は行いません');
    return;
  }

  if (changes.length) {
    git(['add', '--', ...changes.map((c) => c.path)]);
    git(['commit', '-m', message]);
    console.log(`✔ commit: ${git(['log', '-1', '--format=%h %s']).stdout}`);
  }

  if (!hasRemote()) {
    console.log(`⚠ リモート ${REMOTE} が未設定のため push を省略しました`);
    return;
  }

  git(['fetch', REMOTE, BRANCH]);
  const { behind } = aheadBehind();
  if (behind > 0) {
    console.log(`▶ ${REMOTE}/${BRANCH} に新しいコミットが ${behind}件あるため rebase で取り込みます`);
    const r = git(['rebase', `${REMOTE}/${BRANCH}`], { allowFail: true });
    if (r.code !== 0) {
      git(['rebase', '--abort'], { allowFail: true });
      stop(
        `rebase で衝突しました。rebase は中止し、元の状態（あなたのコミットはローカルに残っています）に戻しました。\n` +
          `同じファイルを他者が更新しています。npm run muse:preflight は分岐を検知して停止するため、人間の運営者に解決を依頼してください。\n${r.stdout}\n${r.stderr}`,
      );
    }
    if (!npmRun('validate') || !npmRun('test')) {
      stop('取り込み後のデータ検証に失敗しました。push していません。エラーを修正して再実行してください');
    }
  }

  console.log(`▶ git push ${REMOTE} ${BRANCH}`);
  const p = git(['push', REMOTE, `HEAD:${BRANCH}`], { allowFail: true });
  if (p.code !== 0) {
    stop(`push が拒否されました（force push はしません）。少し待ってから npm run muse:publish -- -m "${message}" を再実行してください:\n${p.stderr}`);
  }
  console.log('\n✔ push しました。GitHub Actions で検証・ビルド・デプロイが実行されます');
});
