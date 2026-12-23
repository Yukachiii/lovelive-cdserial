# データ更新の運用手順（Muse 向け）

Muse（情報収集担当AIエージェント）は、ローカルにクローンしたリポジトリの `data/` 配下の JSON を直接編集し、`main` へ直接 push します。Pull Request は使いません。
サイト本体のコードを変更する必要はありません。JSON を追加・更新するだけでサイトに反映されます。

関連資料: [データ仕様書](data-spec.md) / [ID命名規則](id-rules.md) / 記入例 `tests/fixtures/sample-data/`

## 0. 標準フロー（毎回）

```bash
npm ci                     # 初回・package-lock.json 更新時のみ
npm run muse:preflight     # 1〜2. 最新化と作業状態の確認（未コミット変更・分岐があれば停止）
#   3. config/monitor-targets.json の監視対象を巡回して公式情報を収集
#   4. data/ の JSON を新規作成・更新（npm run new -- <種別> <ID> で雛形作成）
npm run validate           # 5. データ検証（エラー0になるまで修正）
git diff                   # 7. 差分を自分で確認
npm run muse:publish -- -m "data: <変更内容の要約>"
#   6〜9. validate / test / build を再実行 → commit → main へ push
#   10. push 後、GitHub Actions が検証・ビルド・デプロイ
```

`muse:publish` は以下の場合に**何もせず停止**します。停止したらメッセージに従い、解決できなければ人間の運営者に報告してください。

- 検証・テスト・ビルドの失敗（commit しない）
- `data/` と `config/monitor-targets.json` 以外の変更が含まれる
- main 以外のブランチ、merge/rebase の途中
- リモートとの衝突（rebase は自動で中止して元に戻す。ローカルコミットは残る）
- push の拒否

**禁止事項**: `git push --force`、`git reset --hard`、`git checkout -- <file>` / `git restore` による他者の変更の破棄、`git clean`、`git stash drop`、履歴の書き換え。既存の未コミット変更を見つけたら触らずに停止します。

コミットメッセージは `data: ` で始め、何を追加・更新したかを日本語で簡潔に書きます。
例: `data: Liella! 7thシングルと6thライブ シリアル先行（第1弾）を追加` / `data: 蓮ノ空 武道館公演 第2次先行の当落発表日を更新`

## 1. 情報ソースの優先順位

1. **権利元の公式サイト・公式ニュース**（lovelive-anime.jp 等）
2. **レーベル・メーカーの公式ページ**（ランティス、バンダイナムコミュージックライブ等）
3. **公式のチケット受付ページ**（公式サイトからリンクされた e+、ローチケ、アソビストア等の受付ページ）
4. **公式SNS**（公式 X アカウントの投稿）
5. 公式通販・販売店の商品ページ（店舗特典の情報に限る）
6. 報道・ニュースサイト（**単独では根拠にしない**。登録する場合は `verification.status: "unverified"`）

- ファンのSNS投稿・まとめサイト・掲示板は根拠にしません。
- 情報が食い違う場合は上位のソースを採用し、`notes` に食い違いを記録します。
- 情報ソースごとに `data/sources/` にファイルを作り、`summary` に「何が確認できたか」を要約します（転載禁止）。

## 2. 新規商品の登録手順

1. 重複確認（[ID命名規則](id-rules.md#重複データの判定方法)）。品番・公式URLで `data/` を検索。
2. 情報ソースを登録: `npm run new -- source src-...` → URL・タイトル・運営元・要約を記入。
3. 商品を登録: `npm run new -- product prd-...`
   - `seriesIds`・`artistIds` は既存の ID を使用（なければ先に series / artist を登録）。
   - 形態ごとに `editions` を作成。品番・JAN・税込価格が未発表なら `null`。
   - `serialCheck`: 公式にシリアル記載あり → `confirmed_present`、付属しないと明記 → `confirmed_absent`、記載なし → `not_listed`、未調査 → `unchecked`。
4. シリアル・応募特典がある場合は特典を登録: `npm run new -- benefit ben-...`
   - `acquisitions` に対象商品・形態、封入条件（初回生産分のみ等）、店舗限定、1点あたりの口数を記入。
   - 応募先の抽選受付が登録済みなら `entryIds` に追加。まだ受付情報が発表されていなければ `entryIds: []` のまま、`eventIds` にイベントを入れる（イベントも未発表なら空）。
   - `recordedAt` は今日の日付。
5. `npm run validate` → `npm run muse:publish -- -m "data: ..."`

## 3. 新規イベント・抽選受付の登録手順

1. 重複確認（イベント名・開催日・会場・公式URL）。
2. ソース登録 → `npm run new -- event evt-...`
   - 合同イベントは `seriesIds` に全シリーズを指定。
3. 公演ごとに `npm run new -- performance prf-...`（`eventId` を設定）。開場・開演時刻が未発表なら `null`。
4. 抽選受付ごとに `npm run new -- entry ent-...`
   - 第1弾・第2弾、公演別の受付は別ファイル。
   - `performanceScope`: 全公演なら `all`、一部なら `listed` と `performanceIds`、未発表なら `unknown`。
   - 受付期間・当落発表・入金期間は公式記載どおり。時刻がなければ日付のみ。
   - 「2月上旬予定」など時期だけの発表は、日時欄は `null` にして `resultNote` などの補足欄に公式の表現どおり書く（日付に変換しない。`notes` ではなく補足欄に書く）。
   - `method` が `product_serial` / `application_ticket` の場合、対応する特典（benefit）の `entryIds` にこの受付IDを追加する。
5. 検証 → publish。

## 4. 既存情報の更新手順

- 値が判明・変更されたら該当項目を更新し、`lastCheckedAt`（と必要なら `serialCheck.checkedAt`）を確認日時に更新します。
- 情報を再確認して変化がなかった場合も、`lastCheckedAt` を更新してかまいません。
- 根拠となる新しいソースを追加した場合は `sourceIds` に追加します（古いソースは削除しない）。
- `recordedAt`（特典の初回登録日）と ID は変更しません。
- 未確認情報が公式で確認できたら `verification.status` を `"official"` にし、`note` を `null` にします。

## 5. 訂正・削除の運用規則

- **誤りの訂正**: 該当項目を正しい値に修正し、`notes` に必要なら「2026/12/22 受付締切を訂正（旧: 12/24）」のように記録します。コミットメッセージにも訂正である旨を書きます（`data: 訂正 ...`）。
- **公式による変更（延期・会場変更など）**: 値を更新し、`notes` に変更の事実を記録します。
- **受付の早期終了・中止**: `statusOverride` を `"closed"` / `"suspended"` にし、`statusNote` に理由を記入します。日時は公式発表の元の値のまま残します。
- **イベント中止**: イベントは削除せず `notes` に中止を記録し、関連する受付は `statusOverride: "suspended"` または `"closed"`。
- **終了済みの情報は削除しない**（アーカイブとして残す）。
- **削除してよいのは**: 重複して登録したデータ（参照を統合元IDに付け替えてから削除）、明らかに誤って登録した存在しない商品・イベント。削除時は、そのIDを参照している他ファイルがないことを `npm run validate` で確認します。
- **リンク切れのソース**: 削除せず `status: "gone"` にします。
- シリアルコードの文字列や個人情報が誤って混入した場合は、直ちに該当箇所を削除して push し、人間の運営者に報告します（Git履歴からの除去は運営者が判断します）。

## 6. 監視対象URL（config/monitor-targets.json）

Muse が定期的に確認する公式ページの一覧です。`priority`（high/normal/low）と `checkFrequency`（daily/weekly/monthly）を目安に巡回します。
新しいシリーズ・公式ページが見つかったら追加し、廃止されたページは `enabled: false` にします。このファイルは Muse が編集できます。

## 7. 新しいシリーズ・グループの追加

コードの変更は不要です。

1. `npm run new -- series ser-...`（`color` はサイト上の識別色。公式ロゴ画像などは使わない）
2. `npm run new -- artist art-...`（`seriesIds` に新シリーズ、ユニットは `parentArtistIds`）
3. `config/monitor-targets.json` に公式サイトのニュースページ等を追加
4. 検証 → publish

## 8. よくある検証エラーと対処

| コード | 対処 |
|---|---|
| `schema-required` | 必須項目を追加（不明なら `null`） |
| `schema-additionalProperties` | スキーマにない項目名。スペルを確認するか `notes` に書く |
| `schema-enum` | 許可された値（エラーに列挙）から選ぶ |
| `schema-pattern` | ID・日時・JAN の形式を確認 |
| `filename-mismatch` | ファイル名を `<ID>.json` に |
| `unknown-reference` | 参照先IDの綴り、または参照先ファイルの作成漏れ |
| `edition-product-mismatch` | `editionId` が `productId` の商品の形態か確認 |
| `date-order` | 開始・終了などの前後関係を確認 |
| `serial-contradiction` | 「付属なし」の商品が特典対象。どちらかが誤り |
| `serial-like-string` | シリアルコードらしき文字列を削除 |
