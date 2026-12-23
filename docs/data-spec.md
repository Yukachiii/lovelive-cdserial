# データ仕様書

このサイトのデータはすべて `data/` 配下の JSON ファイルです。**1ファイル = 1エンティティ**、ファイル名は `<ID>.json` です。
スキーマ（正式な定義）は `schemas/*.schema.json`、TypeScript の型は `src/lib/types.ts` にあります。
記入例は `tests/fixtures/sample-data/`（架空データ）を参照してください。

## 1. エンティティと関連

```
Series（シリーズ） ◀── Artist.seriesIds / Product.seriesIds / Event.seriesIds
Artist（グループ等） ◀── Product.artistIds / Event.artistIds / Performance.artistIds
Product（商品）
  └ editions[]（Edition: 商品形態）  … 商品ファイルの中に記述
Benefit（特典） ──▶ Product / Edition（acquisitions[].items[]）
                ──▶ Entry（entryIds）, Event（eventIds）
Event（イベント） ◀── Performance.eventId / Entry.eventId
Performance（公演）
Entry（抽選受付） ──▶ Performance（performanceIds）
Source（情報ソース） ◀── 各エンティティの sourceIds
```

- 関連は**子が親を指す一方向**で保存します。逆方向（イベント→抽選受付、商品→特典、イベント→対象商品など）はビルド時に自動で導出されます。
  - 例: イベントの抽選受付一覧は、`entries/*.json` のうち `eventId` がそのイベントのものを集めて表示します。イベント側に抽選受付IDを書く必要はありません。
  - 例: 商品の特典一覧は、`benefits/*.json` のうち `acquisitions` にその商品を含むものを集めます。
- 商品とイベントは **特典（Benefit）を介して多対多** で結ばれます（商品 ─ 特典 ─ 抽選受付 ─ イベント）。
- 合同イベントは `Event.seriesIds` に複数のシリーズを指定します。
- 同一イベント内の複数の抽選受付（第1弾・第2弾、公演別など）は、それぞれ別の Entry ファイルにします。

| ディレクトリ | エンティティ | ID接頭辞 | スキーマ |
|---|---|---|---|
| `data/series/` | Series | `ser-` | `series.schema.json` |
| `data/artists/` | Artist | `art-` | `artist.schema.json` |
| `data/products/` | Product（＋Edition） | `prd-`（形態は `<商品ID>--<形態>`） | `product.schema.json` |
| `data/benefits/` | Benefit | `ben-` | `benefit.schema.json` |
| `data/events/` | Event | `evt-` | `event.schema.json` |
| `data/performances/` | Performance | `prf-` | `performance.schema.json` |
| `data/entries/` | Entry | `ent-` | `entry.schema.json` |
| `data/sources/` | Source | `src-` | `source.schema.json` |

各ディレクトリ内はサブディレクトリで整理してもかまいません（例: `data/products/2026/`）。ID の一意性はディレクトリをまたいで検証されます。

## 2. 共通ルール

- **必須項目は省略不可**。値が不明・未発表の場合は `null`（配列は `[]`）を明記します。推測で埋めないでください。
- スキーマにない項目は追加できません（検証エラー）。
- **実際のシリアルコード文字列は絶対に保存しない**（`ABCD-1234-EFGH` のような文字列は検証で拒否されます）。
- 公式サイトの文章を転載せず、事実だけを短く要約します（`summary` は400文字、自由記述欄は2000文字まで）。
- 未確認の情報を登録する場合は `verification.status` を `"unverified"` にし、`verification.note` に理由を書きます（サイト上に「未確認情報」と表示されます）。公式で確認できたら `"official"` にします。
- `lastCheckedAt` は、その情報を公式ソースで最後に確認した日時です（未来の日時は不可）。

## 3. 日時の書き方

基準は日本時間（Asia/Tokyo）です。

| 状況 | 書き方 | 例 |
|---|---|---|
| 日時（時刻あり）が判明 | オフセット付き ISO 8601 | `"2026-12-25T23:59:00+09:00"`（秒は省略可: `"2026-12-25T23:59+09:00"`） |
| 日付のみ判明 | `YYYY-MM-DD` | `"2026-12-25"` |
| 未発表 | `null` | `null` |

- **時刻を捏造しない**。「12月25日まで」なら `"2026-12-25"` とし、`23:59` を補わないでください。
- **時期だけが発表されている場合**（「2027年2月上旬予定」「後日メールで案内」「応募券を受け取り次第」など）は、日時の欄は `null` のまま、対応する補足欄に**公式の表現どおり**書きます。`2027-02-01` のような日付に変換してはいけません。
  - 抽選受付の補足欄: `applicationStartNote`（受付開始）/ `applicationEndNote`（受付締切）/ `resultNote`（当落発表）/ `paymentNote`（入金期間）
  - サイトでは、日時がなければ補足文を表示し、どちらもなければ「未発表」と表示します。日時と補足の両方がある場合は「日時（補足）」と表示します。
  - 「後日案内」のように時期が何も示されていない場合は補足不要です（「未発表」表示で正しい）。
- 「24:00」表記はそのまま `T24:00:00+09:00` と書けます（翌日0:00として扱われます）。
- 受付状態（受付中・残り時間など）は**閲覧時にブラウザで計算**されます。サイトの再ビルドは不要です。
  - 日付のみの開始日当日・締切日当日、開始日時が不明な場合などは「要確認」と表示され、受付中かを断定しません。
- 予定枚数終了・中止などで日時と無関係に受付が終わった場合のみ、Entry の `statusOverride` に `"closed"`（終了）または `"suspended"`（停止）を設定し、`statusNote` に理由を書きます。

## 4. シリアル確認状態（serialCheck）

| 値 | 意味 |
|---|---|
| `confirmed_present` | 付属ありと公式情報で確認済み |
| `confirmed_absent` | **付属しないと公式に明記**されていることを確認済み |
| `not_listed` | 確認した公式情報にシリアルの記載がない（＝付属しないとは限らない） |
| `unchecked` | 未調査 |

- **公式情報に記載がないことを「付属なし」と同一視しないでください**。記載がなければ `not_listed` です。
- `serialCheck` は商品単位で必須。形態ごとに異なる場合は `editions[].serialCheck` に書きます（省略時は商品の値を継承）。
- 特典種別ごとに異なる場合は `byBenefitType` を使います: `"byBenefitType": { "live_ticket_lottery": "confirmed_present", "game_item": "not_listed" }`
- `unchecked` 以外では `checkedAt` 必須。`confirmed_*` では根拠の `sourceIds` 必須。
- `confirmed_absent` の商品・形態を特典の対象にすると矛盾として検証エラーになります。

```json
"serialCheck": {
  "status": "confirmed_present",
  "checkedAt": "2026-12-22T10:00:00+09:00",
  "sourceIds": ["src-liella-7th-single-news"],
  "note": "初回生産分のみ封入"
}
```

## 5. 各エンティティ

### Series（シリーズ・作品）
| 項目 | 内容 |
|---|---|
| `id` | `ser-...` |
| `name` / `shortName` | 正式名 / バッジ用の短い名前 |
| `kind` | `main`（本編）/ `spinoff`（派生作品）/ `joint`（シリーズ横断・合同）/ `other` |
| `color` | サイト上の識別色（`#rrggbb`） |
| `officialUrl` | 公式サイト |
| `parentSeriesId` | 派生作品の親シリーズ（なければ `null`） |
| `order` | ナビゲーションの表示順 |
| `active` | 活動中か |
| `aliases`, `nameKana` | 任意。検索用の別表記 |

### Artist（グループ・ユニット・出演者）
`type`: `group` / `unit` / `solo` / `cast` / `band` / `other`。ユニットは `parentArtistIds` に所属グループを指定すると、グループで検索したときユニットの商品もヒットします。

### Product（商品）と Edition（商品形態）
| 項目 | 内容 |
|---|---|
| `category` | `cd` / `bd_dvd` / `book` / `goods` / `game` / `other` |
| `releaseDate` | 発売日（日付のみ）。未定は `null` とし、`releaseDateNote` に「2027年春予定」など |
| `label` | レーベル・発売元 |
| `officialUrl` | 公式商品ページ |
| `editions[]` | 1件以上。形態（通常盤・初回限定盤・BOX など）ごとに `id`, `name`, `catalogNumber`（品番）, `jan`（8桁/13桁）, `priceTaxIncluded`（税込・円・整数）。任意で `releaseDate`（形態別発売日）, `limited`, `serialCheck`, `notes` |
| `serialCheck` | 4章参照 |

形態が1つしかない商品も `editions` に1件書きます。

### Benefit（シリアル・応募特典）
| 項目 | 内容 |
|---|---|
| `type` | `live_ticket_lottery`（ライブチケット先行抽選申込券）/ `release_event` / `talk_event` / `handover_signing`（お渡し会・サイン会）/ `game_item` / `digital_content` / `store_limited` / `campaign` / `multi_purchase` / `other` |
| `acquisitions[]` | 入手方法。**条件（封入条件・店舗・口数・単品/まとめ買い）が異なるものは別要素**に分けます |
| `acquisitions[].items[]` | `{ productId, editionId, quantity? }`。`editionId: null` はその商品の全形態 |
| `acquisitions[].mode` | `any`＝いずれか1点の購入で入手 / `all`＝列挙した全商品をまとめて購入して入手（複数商品連動） |
| `acquisitions[].inclusion` | `all_copies` 全数封入 / `first_press` 初回生産分のみ / `limited_edition` 限定盤のみ / `store_bonus` 特定店舗特典 / `purchase_bonus` 購入者特典 / `campaign` / `unknown` |
| `acquisitions[].stores` | 店舗限定なら店舗名の配列、それ以外は `null` |
| `acquisitions[].entriesPerUnit` | 1点（`all` は1セット）あたりの応募口数。不明は `null` |
| `entryIds` | この特典で応募できる抽選受付 |
| `eventIds` | 抽選受付を経由しない関連イベント（`entryIds` から辿れるものは不要） |
| `usagePeriodStart/End` | シリアルの利用期間 |
| `usageConditions` | 利用条件（要約） |
| `recordedAt` | DBへの初回登録日（新着表示用。以後変更しない） |

価格比較は「同じ抽選受付」×「同じ条件（単品/まとめ買い・特典種別・封入条件・店舗・口数）」のグループ内でのみ行われます。条件が違う商品は自動的に別グループになり、比較されません。

```json
"acquisitions": [
  { "items": [{ "productId": "prd-a", "editionId": null }], "mode": "any", "inclusion": "first_press", "stores": null, "entriesPerUnit": 1, "note": null },
  { "items": [{ "productId": "prd-a", "editionId": "prd-a--limited" }, { "productId": "prd-b", "editionId": null }],
    "mode": "all", "inclusion": "store_bonus", "stores": ["○○ストア"], "entriesPerUnit": 1, "note": "2作連動購入特典" }
]
```

### Event（イベント）
`type`: `live` / `release_event` / `talk_event` / `handover_signing` / `screening` / `online` / `exhibition` / `other`。`startDate`/`endDate` は日付のみ。出演者は `artistIds`、個人名などの補足は `performersNote`。

### Performance（個別公演）
`eventId` 必須。`name`（例: 「東京公演 Day.1」）、`order`（並び順）、`date`、`openAt`/`startAt`（オフセット付き日時、不明は `null`）、`venue: { name, prefecture }`（未発表は `null`）。

### Entry（抽選受付）
| 項目 | 内容 |
|---|---|
| `eventId` | 対象イベント |
| `method` | `product_serial`（商品封入シリアル）/ `application_ticket`（応募券・店舗特典）/ `membership`（会員先行）/ `open`（誰でも）/ `other` |
| `performanceScope` | `all`（全公演）/ `listed`（`performanceIds` の公演のみ）/ `unknown`（未発表） |
| `applicationStart` / `applicationEnd` | 受付期間 |
| `applicationStartNote` / `applicationEndNote` | 受付開始・締切の補足（任意。日時未発表で時期だけ発表されている場合。3章参照） |
| `resultAt` | 当落発表日時 |
| `resultNote` | 当落発表の補足（任意。例: 「2027年2月上旬予定」） |
| `paymentStart` / `paymentEnd` | 入金期間 |
| `paymentNote` | 入金期間の補足（任意） |
| `applicationUrl` | 応募ページ |
| `conditions` | 応募条件（要約の箇条書き） |
| `maxPerformances` | 1口あたり応募可能な公演数 |
| `ticketLimit` / `ticketLimitNote` | 1申込あたりの枚数上限 |
| `statusOverride` / `statusNote` | 3章参照 |

### Source（情報ソース）
| 項目 | 内容 |
|---|---|
| `url` | ページURL |
| `title` | ページ名称 |
| `publisher` | 運営元（例: ラブライブ！シリーズ公式、ランティス） |
| `kind` | `official_site` / `official_news` / `official_sns` / `label` / `ticket_site` / `store` / `game` / `press` / `other` |
| `official` | 権利元・レーベル・公式販売窓口による情報なら `true` |
| `publishedAt` | 掲載日 |
| `summary` | **根拠となる事実の簡潔な要約**（転載禁止・400文字以内） |
| `status` | 任意。リンク切れになったら `"gone"`（削除せず残す） |

## 6. 検証（npm run validate）

以下を自動検証します。エラーは `ファイル名 / 項目パス / 内容 / [コード]` の形式で出力されます。

- JSON 構文（行・列）、JSON 以外のファイルの混入
- JSON Schema 適合（必須項目、型、列挙値、日時形式、URL形式、価格形式、ID形式、未定義項目）
- ファイル名と ID の一致、ID 重複（形態IDは全商品で一意・`<商品ID>--` で始まること）
- 参照整合性（存在しないシリーズ・アーティスト・商品・形態・イベント・公演・受付・ソース）、形態と商品／公演とイベントの対応
- 日時の実在性、前後関係（受付開始≦締切≦当落発表、入金開始≦入金終了、イベント開始≦終了、開場≦開演、開演日時と公演日の一致）、確認日時が未来でないこと
- シリアル状態の矛盾（付属なしの商品が特典対象）、確認日時・根拠ソースの欠落
- シリアルコードらしき文字列
- `config/monitor-targets.json` の形式と参照

警告（commit は可能だが確認推奨）: 参照されていないソース、特典のない「付属あり」商品、特典のない購入必須受付、日本時間以外のオフセット、23:59:59 の時刻など。
`npm run validate -- --json` で機械可読な結果を、`--strict` で警告もエラー扱いにできます。
