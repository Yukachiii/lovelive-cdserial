# ラブライブ！シリーズ シリアル情報データベース（非公式）

ラブライブ！シリーズの商品に付属するシリアルコード・抽選申込券・購入特典と、それで応募できるイベント・抽選受付の情報を一元管理し、検索できる**非公式ファンサイト**です。

- 「このCDには何のシリアルが付いている？」「このライブに応募するには何を買えばいい？」「今受付中の抽選は？締切は？」「同じ受付に応募できる一番安い商品は？」に答えることを目的としています。
- 実際のシリアルコード文字列は収集・保存・公開しません。
- 公式・権利者とは無関係です。公式ロゴ・画像は使用しません。

## 構成

| 項目 | 内容 |
|---|---|
| サイト | [Astro](https://astro.build/)（静的サイト生成）＋ TypeScript。検索・絞り込み・受付状態の判定はクライアントサイドで実行 |
| データ | `data/` 配下の JSON（1ファイル1エンティティ）。外部DB・バックエンド不要 |
| 検証 | JSON Schema（Ajv）＋参照整合性・日時などの独自チェック |
| 公開 | GitHub Pages（GitHub Actions で main への push 時に自動デプロイ） |
| 依存 | `astro`, `ajv`, `ajv-formats`（開発時のみ `typescript`, `@types/node`） |

```
src/                  サイト本体
  lib/                データ処理（型・日時・受付状態・検索正規化・価格比較）※サイトとNodeで共用
  pages/ components/ layouts/ scripts/ styles/
data/                 公開データ（series / artists / products / benefits / events / performances / entries / sources）
schemas/              JSON Schema
scripts/              検証 CLI・Muse 用スクリプト
config/               site.json（サイト設定）/ monitor-targets.json（監視対象URL）
docs/                 データ仕様・ID規則・運用手順
tests/                テスト、fixtures/sample-data（動作確認用の架空データ）
.github/              CI/CD ワークフロー、Issue テンプレート
AGENTS.md             AIエージェント（Muse）向け作業規約
```

## 開発

Node.js 24 以上が必要です（TypeScript のスクリプトを Node の型除去機能で直接実行します）。

```bash
npm ci
npm run dev            # http://localhost:4321/
npm run validate       # データ検証
npm test               # テスト（node:test）
npm run typecheck      # 型チェック
npm run build          # dist/ に静的サイトを出力
npm run preview        # ビルド結果の確認
npm run check          # validate + test + build
```

架空のサンプルデータで画面を確認する場合（公開データとは分離されています）:

```bash
npm run dev:sample
npm run build:sample   # dist-sample/ に出力
```

サブパス配下（GitHub Pages のプロジェクトサイト）での動作確認:

```bash
BASE_PATH=/lovelive-cdserial npm run build && npm run preview
```

## データの更新

JSON ファイルを追加・編集して main に push するだけでサイトに反映されます。サイトのコード変更は不要です。

- 手順: [docs/muse-workflow.md](docs/muse-workflow.md)
- データ仕様: [docs/data-spec.md](docs/data-spec.md)
- ID 命名規則: [docs/id-rules.md](docs/id-rules.md)
- AIエージェント向け規約: [AGENTS.md](AGENTS.md)

```bash
npm run muse:preflight                       # 最新化・作業状態の確認
npm run new -- product prd-example           # 雛形作成
npm run validate
npm run muse:publish -- -m "data: ○○を追加"   # 検証 → commit → push（main 直接）
```

受付状態（受付前・受付中・終了・残り時間）は閲覧時にブラウザで計算されるため、時間の経過だけでは再ビルドは不要です。

## 公開（GitHub Pages）の初期設定 — 運営者が行う作業

1. GitHub にリポジトリを作成し、このディレクトリを push する
   ```bash
   git remote add origin https://github.com/<owner>/<repo>.git
   git push -u origin main
   ```
2. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする
3. （任意）**Settings → Environments → github-pages** のデプロイ対象ブランチが `main` になっていることを確認
4. main への push で `.github/workflows/deploy.yml` が実行され、`https://<owner>.github.io/<repo>/` に公開される
   - `site` / `base` は `actions/configure-pages` の出力から自動設定されます（独自ドメインでも可）
5. Issue テンプレート（情報提供・訂正）へのリンクは `GITHUB_REPOSITORY` から自動生成されます。別リポジトリを窓口にする場合は `config/site.json` の `repository` に `owner/repo` を設定してください
6. Muse の実行環境に、main へ push できる認証情報（Deploy key または fine-grained token、権限は Contents: Read and write）と `git config user.name / user.email` を設定する
7. （推奨）**Settings → Branches** で main への force push を禁止するルールを設定する（直接 push は許可）

### ワークフロー

| ファイル | トリガー | 内容 |
|---|---|---|
| `deploy.yml` | main への push / 手動 | 依存関係インストール → データ検証 → テスト → 型チェック → ビルド → Pages デプロイ。失敗時はデプロイせず既存サイトを維持。`concurrency: pages` で同時デプロイを直列化 |
| `check.yml` | main 以外への push | 同じ検証・ビルド（デプロイなし） |

定期的な情報収集は GitHub Actions では行いません（Muse が担当）。

## ライセンス・権利

掲載している商品名・作品名等の権利は各権利者に帰属します。当サイトは事実情報のみを掲載し、公式の画像・ロゴ・文章の転載は行いません。
