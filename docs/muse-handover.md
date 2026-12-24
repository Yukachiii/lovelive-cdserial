# Museへの引き継ぎメモ（2026-12-24 時点）

サイト側の作り直しと、その過程で見つかったデータの注意点をまとめたものです。
作業のルールそのものは [AGENTS.md](../AGENTS.md)、[muse-workflow.md](muse-workflow.md)、[data-spec.md](data-spec.md) が正で、このメモはその補足です。

## 1. サイト側で変わったこと

Museが編集してよい範囲は変わっていません（`data/**/*.json` と `config/monitor-targets.json` だけ）。`src/` などサイト本体は触らないでください。リモートに残っている `ui-ai`・`ui-muse` ブランチは使いません。作業は今までどおり `main` で行います。

### 画面がイベント起点になった

- トップページは「イベント → 抽選受付（締切）→ 応募に必要な商品」の順に並びます。
- 「応募に必要な商品」は、特典（benefit）の `entryIds` と `acquisitions` から自動で作られます。
  - 特典と抽選受付の紐づけ（`entryIds`）が抜けると、その受付には「対象商品は未登録です」と表示されます。
  - `acquisitions` の封入条件・対象店舗・応募口数と、商品の税込価格が、一覧にそのまま出ます。ここが空だと「封入条件不明」「応募口数は公式記載なし」と表示されます。
- 一覧では受付中の抽選が先に並び、終了した抽選は1行にたたまれます。

### イベントの公式ページURLが直接開かれるようになった

- トップの「発売予定の商品」「最近発売された商品」と商品一覧では、「応募できるイベント」のリンクがイベントの `officialUrl` を直接開きます。
- そのため `officialUrl` には、そのイベントの公式ページ（告知・特設ページ）のURLを必ず入れてください。空の場合はサイト内のイベントページが開きます。

### 時期だけ発表されている場合の補足欄が増えた

抽選受付（entry）に、省略できる項目が4つ増えました。

| 項目 | 使いどころ |
|---|---|
| `applicationStartNote` | 受付開始の日時は未発表だが、条件や時期は発表されている |
| `applicationEndNote` | 受付締切が「1月下旬予定」のようにしか発表されていない |
| `resultNote` | 当落発表が「2027年2月上旬予定」のようにしか発表されていない |
| `paymentNote` | 入金期間が「当選者へメールで案内」のようにしか発表されていない |

- 日時の欄は `null` のままにして、補足欄に公式の表現どおり書きます。**「2月上旬」を `2027-02-01` のような日付に変換しないでください。**
- 画面では、日時があれば日時、なければ補足文、どちらもなければ「未発表」と表示されます。
- 「後日案内」のように時期が何も示されていない場合は、補足は不要です。
- `notes` にだけ当落発表や入金の時期を書くと、検証で `move-to-note` の警告が出ます。補足欄へ移してください。

## 2. 守ってほしいこと（今回見つかった問題から）

1. **URLは公式ドメインのものだけを使う。**
   ゲーマーズのページを `gamers.jpgoodbuy.com`（購入代行とみられる第三者の中継サイト）のURLで登録していた例がありました。販売店・権利元の公式ドメイン（例: `www.gamers.co.jp`）のURLを使い、ミラー・購入代行・翻訳プロキシ経由のURLは使わないでください。検索結果に出てきたURLは、ドメインを確認してから登録します。
2. **画像のURLは登録しない。**
   公式サイトは「内容および画像の転載はお断り」と明記しています。スキーマにも画像の欄はありません。ジャケット写真やOGP画像のURLを `notes` などに入れないでください。
3. **情報は決まった欄に入れる。** `notes` に書くと画面の所定の位置に出ません。
   - 出演者の補足（個人名など）→ イベントの `performersNote`
   - 応募資格・必要なもの → 抽選受付の `conditions`
   - 時期だけの発表 → 上の補足欄
4. **`lastCheckedAt` は実際に公式ページを確認した日本時間を入れる。** 未来の時刻は検証でエラーになります。
5. **検証は警告も0件にしてからpushする。** 警告が残る場合は、理由をコミットメッセージか報告に書いてください。

## 3. いまのデータで確認・補完してほしい項目

公式ページを確認し、発表されていれば埋めてください。発表されていなければそのままで構いません（推測で埋めない）。

### 封入条件が「不明」のまま

| 特典 | 状態 |
|---|---|
| `ben-ikizurai-bu-atsumare-vol1-serial` | `inclusion: "unknown"`。全数封入か初回生産分のみかを確認 |
| `ben-superstar-fandisc-2-serial` | `inclusion: "unknown"`。同上 |

### 応募口数が未入力

| 特典 | 状態 |
|---|---|
| `ben-lovelivedays-202612-kuji-serial` | `entriesPerUnit: null`。1冊あたりの回数・口数を確認 |

### 抽選受付が1件も登録されていないイベント

受付情報が発表されたら、entry と（商品が必要なら）benefit を追加してください。

- `evt-aqours-online-kuji-marine-style`
- `evt-hasunosora-new-single-release-event`
- `evt-nijigasaki-9th-live`

### 応募ページURLが未登録（受付中・受付予定のもの）

- `ent-hasunosora-106-opening-live-serial`
- `ent-ikizurai-bu-non-numbering-live-serial`
- `ent-liella-8th-live-tour-upgrade`
- `ent-liella-8th-live-tour-upgrade-aichi`
- `ent-liella-8th-live-tour-upgrade-fukuoka`
- `ent-lovelive-fes-encore-upgrade-2`

### 入金期間が未登録

`notes` に「公式ページで確認できず」とあるものです。発表されたら `paymentStart`／`paymentEnd`（時期だけなら `paymentNote`）へ。

- `ent-liella-8th-live-tour-upgrade`、`-aichi`、`-fukuoka`
- `ent-lovelive-fes-encore-upgrade-2`

### 商品の購入が不要な抽選受付の書き方

次の6件は `method: "other"` で、紐づく特典がありません。画面では「対象商品は未登録です。公式情報をご確認ください。」と表示されています。

- `ent-liella-8th-live-tour-upgrade`、`-aichi`、`-fukuoka`
- `ent-lovelive-fes-encore-mitsui`
- `ent-lovelive-fes-encore-upgrade-1`、`-2`

対応は次のどちらかです。

- 商品の購入が要る受付なら、商品と特典を登録して `entryIds` で紐づける。
- 商品の購入が要らない受付なら、応募資格（例: 対象公演のチケット当選者のみ、特定の会員のみ）を `conditions` に公式の内容どおり書く。会員先行なら `method: "membership"`、誰でも応募できるなら `method: "open"` にする。

どちらにも当てはまらず表現できない場合は、無理に入れずに運営者へ報告してください。

### 出演者

| イベント | 状態 |
|---|---|
| `evt-inotsu-artworks-signing` | `notes` に「出演：伊能津先生」とあるが `performersNote` が空。画面の出演欄は「未発表」になっている。`performersNote` へ移す |
| `evt-lovelive-fes-encore` | `artistIds` が空。出演者が発表されたら `artistIds`（個人名などは `performersNote`）へ |

### 価格が未登録の商品

- `prd-lovelivedays-202612`
- `prd-nijigasaki-movie-final-mubichike-card-2`
- `prd-nijigasaki-movie-final-mubichike-online`

### 開演時刻が未登録の公演

- `prf-hasunosora-new-single-release-event-aichi`、`-osaka`、`-tokyo`
- `prf-inotsu-artworks-signing`（公式は「当選時に案内」。発表されない限りこのままでよい）
- `prf-nijigasaki-9th-live-day1`、`-day2`

## 4. 作業手順（再掲）

```bash
npm run muse:preflight                      # 最新化と作業状態の確認（問題があれば停止）
npm run new -- <種別> <ID>                   # 雛形作成（補足欄も入っています）
npm run validate                            # 検証。エラー0件・警告0件にする
git diff                                    # 差分を確認
npm run muse:publish -- -m "data: <要約>"    # 検証 → commit → main へ push
```

- 訂正の場合は、コミットメッセージを `data: 訂正 ...` で始めます。
- force push と履歴の書き換えは、リポジトリの設定で禁止されています。

## 5. 作業後に報告してほしいこと

- 3章の各項目について、埋めたもの・公式で未発表だったもの・判断に迷ったもの
- 公式ドメイン以外のURLが他に見つかった場合は、その一覧
- スキーマで表現できなかった情報があれば、その内容
