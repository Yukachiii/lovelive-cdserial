#!/usr/bin/env node
// 作業開始前の安全確認と最新化（Muse 用）
//   npm run muse:preflight
// 1. main ブランチ・途中の merge/rebase がないことを確認
// 2. 未コミットの変更がないことを確認（あれば停止。他者の変更を壊さない）
// 3. origin/main を fetch し、fast-forward でのみ取り込む（分岐していたら停止）
// 4. 現在のデータを検証
import { git, assertOnMain, assertNoOperationInProgress, changedPaths, hasRemote, aheadBehind, npmRun, stop, main, REMOTE, BRANCH } from './lib/git.ts';

main(() => {
  assertNoOperationInProgress();
  assertOnMain();

  const changes = changedPaths();
  if (changes.length) {
    stop(
      `未コミットの変更があります。内容を確認し、自分の作業でなければ人間の運営者に確認してください（破棄・上書きはしません）:\n${changes.map((c) => `  ${c.status} ${c.path}`).join('\n')}`,
    );
  }

  if (hasRemote()) {
    console.log(`▶ git fetch ${REMOTE} ${BRANCH}`);
    git(['fetch', REMOTE, BRANCH]);
    const { ahead, behind } = aheadBehind();
    if (ahead > 0 && behind > 0) {
      stop(`ローカルと ${REMOTE}/${BRANCH} が分岐しています（ローカル独自 ${ahead}件 / リモート独自 ${behind}件）。人間の運営者に確認してください。`);
    }
    if (ahead > 0) {
      console.log(`⚠ 未pushのローカルコミットが ${ahead}件あります。前回の作業が push 前に停止した可能性があります。git log で内容を確認してください。`);
    }
    if (behind > 0) {
      console.log(`▶ git merge --ff-only ${REMOTE}/${BRANCH}（${behind}件取り込み）`);
      git(['merge', '--ff-only', `${REMOTE}/${BRANCH}`]);
    } else {
      console.log('✔ 最新です');
    }
  } else {
    console.log(`⚠ リモート ${REMOTE} が未設定のため fetch を省略しました`);
  }

  if (!npmRun('validate')) stop('現在のデータに検証エラーがあります。修正してから作業を始めてください。');
  console.log('\n✔ 作業を開始できます');
});
