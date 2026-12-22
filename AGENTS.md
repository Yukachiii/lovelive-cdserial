# AGENTS.md — AIエージェント向け作業規約

このリポジトリは「ラブライブ！シリーズ シリアル情報データベース（非公式ファンサイト）」です。
データ（`data/*.json`）を更新すると、`main` への push を契機に GitHub Actions が検証・ビルドし、GitHub Pages に公開されます。

## 役割

- **Muse（情報収集担当エージェント）**: 公式情報の収集・監視と、データ（JSON）の作成・更新・commit・push のみを担当します。
- サイト本体（コード・スキーマ・ワークフロー）の変更は人間の運営者が行います。

## Muse が編集してよい範囲

| パス | 内容 |
|---|---|
| `data/**/*.json` | すべてのデータ（シリーズ・アーティスト・商品・特典・イベント・公演・抽選受付・ソース） |
| `config/monitor-targets.json` | 監視対象URL |

## Muse が編集してはいけない範囲

`src/`, `schemas/`, `scripts/`, `tests/`（fixtures を含む）, `docs/`, `config/site.json`, `.github/`, `package.json`, `package-lock.json`, `astro.config.mjs`, `tsconfig.json`, `AGENTS.md`, `README.md`, その他ルートの設定ファイル。
スキーマに表現できない情報が必要になった場合は、データに無理に押し込まず運営者に報告してください。
`npm run muse:publish` は範囲外の変更を検知すると停止します。

## 絶対に守ること

1. **実際のシリアルコード文字列を収集・保存・公開しない。**
2. **事実確認できない情報を確定情報として登録しない。** 未確認の場合は `verification.status: "unverified"`、不明な値は `null`。推測で補完しない。
3. **公式情報に記載がないことを「付属なし」と扱わない。** 記載なしは `not_listed`、付属しないと明記されている場合のみ `confirmed_absent`。
4. **時刻を捏造しない。** 日付しか分からなければ `YYYY-MM-DD`。時刻ありは `+09:00` 付き ISO 8601。
5. **公式サイトの文章を大量に転載しない。** 事実だけを構造化し、要約は短く。
6. **一度公開した ID を変更しない。**
7. **検証（`npm run validate`）が失敗した状態で commit / push しない。**
8. **Git の破壊的操作をしない**: force push、`reset --hard`、他者の変更の破棄、`clean`、履歴改変、`stash drop`。既存の未コミット変更や競合を見つけたら、触らずに停止して報告する。
9. Pull Request は作らない。`main` へ直接 push する（`npm run muse:publish` を使用）。

## 作業手順（要約）

```bash
npm run muse:preflight                         # 最新化・作業状態の確認（問題があれば停止）
npm run new -- <種別> <ID>                      # 雛形作成（series|artist|product|benefit|event|performance|entry|source）
npm run validate                               # 検証（エラーはファイル名・項目パス付きで表示）
git diff                                       # 差分確認
npm run muse:publish -- -m "data: <要約>"       # validate/test/build → commit → push
```

詳細は以下を必ず読んでから作業してください。

- [docs/muse-workflow.md](docs/muse-workflow.md) — 登録・更新・訂正・削除の手順、情報ソースの優先順位、監視対象
- [docs/data-spec.md](docs/data-spec.md) — データ仕様（全項目の意味、日時・シリアル状態のルール、検証内容）
- [docs/id-rules.md](docs/id-rules.md) — ID 命名規則と重複判定
- `schemas/*.schema.json` — 正式なスキーマ
- `tests/fixtures/sample-data/` — 記入例（**架空データ**。`data/` にコピーしないこと）

## コマンド一覧

| コマンド | 内容 |
|---|---|
| `npm run validate` | データ検証（`-- --json` で機械可読出力、`-- --strict` で警告もエラー扱い） |
| `npm test` | テスト |
| `npm run build` | 静的サイトのビルド（`dist/`） |
| `npm run dev` | 開発サーバー（http://localhost:4321/） |
| `npm run new -- <種別> <ID>` | データの雛形作成 |
| `npm run muse:preflight` | 作業開始前の安全確認と最新化 |
| `npm run muse:publish -- -m "data: ..."` | 検証して commit・push（`--dry-run` で確認のみ） |

## コードを変更するエージェント（運営者の依頼時のみ）向けメモ

- `src/lib/*.ts` はサイト（Vite）と Node（型除去実行, Node 24）の両方から読み込まれる。`enum` などの型除去できない構文は使わず、相対 import には `.ts` 拡張子を付ける。
- 受付状態は `src/lib/status.ts` で閲覧時に計算する。ビルド時刻に依存した表示を追加しない。
- スキーマを変更したら `src/lib/types.ts`、`docs/data-spec.md`、`scripts/new-entity.ts`、サンプルデータ、テストも更新する。
- 変更後は `npm run validate && npm test && npm run typecheck && npm run build` を通す。
