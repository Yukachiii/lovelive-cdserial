# ID 命名規則

## 基本

- 使える文字: **半角小文字英数字とハイフン**（`^[a-z0-9]+(-[a-z0-9]+)*$`）。日本語・大文字・アンダースコア・連続ハイフン不可（形態IDの `--` 区切りのみ例外）。
- 種別ごとの接頭辞を必ず付ける: `ser-` `art-` `prd-` `ben-` `evt-` `prf-` `ent-` `src-`
- ファイル名は `<ID>.json`。
- **一度公開した ID は変更しない**。商品名・イベント名・発売日が変わっても ID はそのまま使い続けます（URL が変わり、共有されたリンクが切れるため）。
- 推測しやすく、重複しにくい名前にする。迷ったら具体的にする。

## 種別ごとの推奨形式

| 種別 | 形式 | 例 |
|---|---|---|
| シリーズ | `ser-<作品略称>` | `ser-lovelive`, `ser-sunshine`, `ser-nijigasaki`, `ser-superstar`, `ser-hasunosora` |
| アーティスト | `art-<名前のローマ字/英字>` | `art-aqours`, `art-liella`, `art-cerise-bouquet` |
| 商品 | `prd-<アーティスト>-<作品を特定する語>` | `prd-liella-7th-single`, `prd-hasunosora-movie-bloom-garden-party-bd` |
| 形態 | `<商品ID>--<形態>` | `prd-liella-7th-single--regular`, `--limited`, `--first-press`, `--bd`, `--dvd`, `--set` |
| 特典 | `ben-<商品or企画>-<用途>` | `ben-liella-7th-single-6th-live-serial` |
| イベント | `evt-<アーティスト>-<イベント略称>` | `evt-liella-6th-live`, `evt-lovelive-15th-fes` |
| 公演 | `<イベントIDのevt-をprf-に>-<公演>` | `prf-liella-6th-live-tokyo-day1` |
| 抽選受付 | `<イベントIDのevt-をent-に>-<受付>` | `ent-liella-6th-live-serial-1`, `ent-liella-6th-live-serial-2` |
| ソース | `src-<発信元>-<内容>` | `src-lovelive-news-20261201-liella-live`, `src-lantis-lacm-24600` |

補足:
- タイトルが未発表の商品は `prd-<アーティスト>-<種類>-<発売年月>`（例: `prd-aqours-single-202703`）のように付け、タイトル判明後も ID は変えません。
- 品番が判明している場合、ソース ID に品番を含めると重複判定に便利です。
- 同名イベントが複数年ある場合は年を含めます（`evt-nijigasaki-fan-meeting-2027`）。

## 重複データの判定方法

新規登録の前に、必ず既存データを検索してください。

1. **品番**（`catalogNumber`）・**JAN** で検索（最も確実）
   - 例: `grep -r "LACM-24600" data/` または `npm run validate` 後にサイトの商品検索で品番検索
2. **公式商品ページURL / 公式イベントページURL**（`officialUrl`）で検索
3. 名称の一部（表記ゆれに注意: 全角半角、「!」「！」、スペース）で検索
4. イベントは「シリーズ＋開催日＋会場」、抽選受付は「イベント＋受付期間＋名称（第○弾）」で照合

同一と判断したら新規作成せず既存ファイルを更新します。判断に迷う場合は `verification.status: "unverified"` で登録せず、作業を保留して人間の運営者に確認します。
