# MVP-judgment-knowledge-oss

Judgment knowledge MVP (multi-tenant prototype), open-source release

判断ナレッジ MVP（マルチテナント）の実装です。ライセンスは MIT です（[LICENSE](LICENSE)）。

## ローカル実行

```sh
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

ローカル D1 に `data/seed/judgment-cases.json` の判断の事例（架空工房株式会社の開発の判断 24 件（架空の事例））を投入します。パスワードは毎回明示してください。

```sh
PERSIST_DIR="$(mktemp -d)" SEED_SUPERADMIN_PASSWORD='12文字以上のローカル用パスワード' pnpm seed:local
npx wrangler dev --local --persist-to "$PERSIST_DIR" --port 8799
```

ログインには `admin@example.test` と投入時に指定したパスワードを使います。`PERSIST_DIR` を指定しない場合は Wrangler の既定のローカル保存先を使います。

## 有料 SaaS 機能のローカル実行

有料 SaaS の機能は、外部のサービスなしで手元で試せます。本番の Cloudflare、AWS、Stripe には接続しません。

1. 設定の雛形をコピーします。`.dev.vars` は Git に含めません。

   ```sh
   cp .dev.vars.example .dev.vars
   ```

   `.dev.vars.example` の `PAID_SAAS_ENABLED=true` が機能を有効にします。`SECRET_ENCRYPTION_KEY` は空のままなので、次のコマンドで 32 バイトの鍵を作り、その値を `.dev.vars` に書きます。鍵は本番と共有せず、Git に含めません。

   ```sh
   openssl rand -base64 32
   ```

   雛形にない次の名前も `.dev.vars` に書き足します。値は手元の試験用のものを使い、本番の値は使いません。`SES_REGION`、`MAIL_FROM_ADDRESS`、`SES_ACCESS_KEY_ID`、`SES_SECRET_ACCESS_KEY`、`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`STRIPE_API_BASE_URL`。フラグ ON では、これらが無いとアプリの読み込みで例外になります。

2. Stripe の代替として stripe-mock を起動します（Docker が必要です）。

   ```sh
   docker run --rm -d --name stripe-mock -p 12111:12111 stripe/stripe-mock:latest
   ```

   `.dev.vars` の `STRIPE_API_BASE_URL` を `http://127.0.0.1:12111` にします。決済は stripe-mock の応答で動き、Stripe の本番の鍵は使いません。

3. メールの代替として、ローカルの HTTP 受け口を起動します。受け取ったメールの本文は `LOCAL_MAIL_DIR` の下に JSON で保存されます。受け口は `LOCAL_SES_RECEIVER_PORT`（既定は `8025`）で待ち受けます。

   ```sh
   LOCAL_MAIL_DIR="$(mktemp -d)" pnpm exec tsx scripts/local-ses-receiver.ts
   ```

   アプリがそこへ送るよう、`.dev.vars` の `SES_ENDPOINT_URL` を `http://127.0.0.1:8025` にします。

4. 利用規約などの本文をローカル R2 に置きます。キーは `legal/{kind}/{version}.md` で、`kind` は `termsOfService`、`privacyPolicy`、`commercialTransactions` のいずれかです。`version` は `.dev.vars` の対応する版と一致させます。

   ```sh
   npx wrangler r2 object put "mvp-judgment-knowledge-documents/legal/termsOfService/2026-01-01.md" --file ./legal-termsOfService.md --local --persist-to "$PERSIST_DIR"
   ```

   同じ形で `privacyPolicy` と `commercialTransactions` も置きます。

5. D1 にデータを投入し、フラグを ON にした状態で起動します。

   ```sh
   PERSIST_DIR="$(mktemp -d)" SEED_SUPERADMIN_PASSWORD='12文字以上のローカル用パスワード' pnpm seed:local
   pnpm build
   npx wrangler dev --local --persist-to "$PERSIST_DIR" --port 8799
   ```

   `.dev.vars` は `wrangler.toml` の `[vars]` より優先されます。フラグを OFF に戻すには `.dev.vars` の `PAID_SAAS_ENABLED` を `false` にして起動し直します。

使い終わったら `docker stop stripe-mock` で停止し、`mktemp` で作ったディレクトリを削除します。

## 設定

設定は `wrangler.toml` の `[vars]`、ローカルでは `.dev.vars`、本番では、本番の配備を呼ぶ pipeline が渡す環境変数から読みます。

`PAID_SAAS_ENABLED` の既定は `false` です。`true` 以外の値では、有料 SaaS の機能は一切動きません。新しいルートは 404 になり、ゲートも利用の上限もかからず、テナントの既存の動きは変わりません。フラグ OFF のときは、下の有料モードの設定は一つも要りません。

### 有料モードの設定

フラグ `PAID_SAAS_ENABLED` が `true` のときだけ読まれます。

| 名前                              | 種別     | 用途                                                                                                                            | フラグ ON で未設定、または不正なとき                                                       |
| --------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `PAID_SAAS_ENABLED`               | variable | 有料 SaaS 機能の ON/OFF。本番のデプロイでは `true` か `false` の明示を要求する                                                  | 読み込みでは未設定と `true` 以外は OFF。デプロイは値が `true` か `false` でないと止まる    |
| `TENANT_DATA_DELETION_ENABLED`    | variable | 契約終了 90 日後の全データ削除の定期処理を有効にする（`true` のときだけ削除する）                                               | `true` 以外は削除しない                                                                    |
| `PRODUCT_NAME`                    | variable | 製品名。メールの件名、二要素認証アプリに表示する発行者名、ページのタイトル、画面の見出しに使う                                  | 空または未設定なら `判断ナレッジ`。読み込みで例外はない                                    |
| `APP_BASE_URL`                    | variable | 申込み、パスワード再設定、決済の戻り先のリンクの基点                                                                            | 未設定、または http か https の絶対 URL でないと読み込みで例外                             |
| `ERROR_NOTIFICATION_TO`           | variable | 運営者へのエラー通知の宛先（メール）                                                                                            | 読み込みでは空なら通知しない。デプロイは必須として、空なら止まる                           |
| `CONTACT_EMAIL`                   | variable | 問い合わせ先（メール）。申込みと契約の画面に表示する。解約もメールで受け付ける                                                  | 未設定、または形式が不正なら読み込みで例外。デプロイは空なら止まる                         |
| `SUPER_ADMIN_EMAIL`               | variable | 最初の SuperAdmin のメールアドレス。本番のデプロイで 1 回だけ作る（初期パスワードは無作為で、本人がパスワードの再設定で決める） | デプロイは空または形式が不正なら止まる                                                     |
| `STRIPE_TAX_RATE_ID`              | variable | 決済の明細に付ける Stripe の税率の識別子（消費税）                                                                              | 未設定なら読み込みで例外。決済を作らない。デプロイは空なら止まる                           |
| `TERMS_OF_SERVICE_VERSION`        | variable | 利用規約の版（R2 の本文のキーと一致させる）                                                                                     | 未設定なら読み込みで例外。申込みと決済を受け付けない                                       |
| `PRIVACY_POLICY_VERSION`          | variable | プライバシーポリシーの版                                                                                                        | 未設定なら読み込みで例外。申込みと決済を受け付けない                                       |
| `COMMERCIAL_TRANSACTIONS_VERSION` | variable | 特定商取引法に基づく表記の版                                                                                                    | 未設定なら読み込みで例外。申込みと決済を受け付けない                                       |
| `SUBSCRIPTION_PLANS_JSON`         | variable | 料金プランの一覧（下の形式）                                                                                                    | 未設定、JSON として不正、または形式に合わない項目があれば読み込みで例外                    |
| `SES_REGION`                      | variable | メール送信（Amazon SES）のリージョン                                                                                            | 未設定なら読み込みで例外                                                                   |
| `MAIL_FROM_ADDRESS`               | variable | メールの差出人アドレス                                                                                                          | 未設定なら読み込みで例外                                                                   |
| `SES_ENDPOINT_URL`                | variable | メール送信の接続先の上書き（ローカルの受け口など）。空なら `https://email.{SES_REGION}.amazonaws.com`                           | 空なら既定の接続先。値があればその接続先へ送る                                             |
| `STRIPE_API_BASE_URL`             | variable | 決済の接続先の上書き（ローカルの stripe-mock など）。デプロイは設定しない                                                       | 空なら `https://api.stripe.com`。http か https でないと読み込みで例外                      |
| `SECRET_ENCRYPTION_KEY`           | secret   | 二要素認証の秘密の値の暗号化（AES-GCM の鍵）                                                                                    | 未設定、または base64 の 32 バイトでないと読み込みで例外                                   |
| `STRIPE_SECRET_KEY`               | secret   | 決済（Checkout、定期課金、カスタマーポータル）の Stripe への認証                                                                | 読み込みでは検査しない。空なら決済の呼び出しが失敗する。デプロイは必須として、空なら止まる |
| `STRIPE_WEBHOOK_SECRET`           | secret   | Stripe の通知の署名の検証                                                                                                       | 空なら通知をすべて署名不一致として 400 で拒む。デプロイは必須として、空なら止まる          |
| `SES_ACCESS_KEY_ID`               | secret   | メール送信（Amazon SES）の認証（アクセスキー ID）                                                                               | 未設定なら読み込みで例外。デプロイは必須として、空なら止まる                               |
| `SES_SECRET_ACCESS_KEY`           | secret   | メール送信（Amazon SES）の認証（シークレットアクセスキー）                                                                      | 未設定なら読み込みで例外。デプロイは必須として、空なら止まる                               |

本番のデプロイは、フラグ ON のとき上の secret を、`CONSULTATION_MATCHER` が `anthropic` のとき `ANTHROPIC_API_KEY` も、Worker の secret として登録します（`wrangler secret put`）。値はログに出しません。`STRIPE_API_BASE_URL` は本番では設定しません。`APP_BASE_URL` のホスト名は Worker の custom domain になります。

### デプロイが扱わない設定

次の名前は Worker が読みますが、本番のデプロイは渡しません。Worker に既に設定されている値をそのまま使います。

| 名前                   | 用途                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Google のログインのクライアント ID（両方あるときだけ有効）        |
| `GOOGLE_CLIENT_SECRET` | Google のログインのクライアントの秘密の値（両方あるときだけ有効） |

### デプロイだけが使う名前

| 名前                        | 種別     | 用途                                                                                          |
| --------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `PRODUCTION_D1_DATABASE_ID` | variable | 本番 D1 の ID                                                                                 |
| `CONSULTATION_MATCHER`      | variable | 相談の照合に使う方式（`anthropic` で Anthropic を使う）。本番の Worker の var になる          |
| `ANTHROPIC_API_KEY`         | secret   | `CONSULTATION_MATCHER` が `anthropic` のときの Anthropic の認証。鍵がなければデプロイは止まる |
| `CLOUDFLARE_API_TOKEN`      | secret   | Wrangler の認証                                                                               |
| `CLOUDFLARE_ACCOUNT_ID`     | secret   | Cloudflare のアカウント                                                                       |

## プラン定義の形式

`SUBSCRIPTION_PLANS_JSON` は空でない JSON の配列です。各要素は次の項目を持ちます。文字列の項目は空でない文字列、数値の項目は 0 以上の整数（円は税込と税抜のどちらも円の整数）です。

| 項目                               | 型     | 内容                               |
| ---------------------------------- | ------ | ---------------------------------- |
| `code`                             | 文字列 | プランの識別子（例 `standard`）    |
| `name`                             | 文字列 | 画面に出す名前                     |
| `description`                      | 文字列 | 画面に出す説明                     |
| `priceTaxIncludedYen`              | 整数   | 税込の月額（円）                   |
| `priceTaxExcludedYen`              | 整数   | 税抜の月額（円）                   |
| `stripePriceId`                    | 文字列 | Stripe の価格の識別子              |
| `userLimit`                        | 整数   | 利用者数の上限                     |
| `consultationLimitPerPeriod`       | 整数   | 契約期間ごとの相談の上限           |
| `documentExtractionLimitPerPeriod` | 整数   | 契約期間ごとの文書の取り込みの上限 |

```json
[
  {
    "code": "standard",
    "name": "標準",
    "description": "試験用のプラン",
    "priceTaxIncludedYen": 11000,
    "priceTaxExcludedYen": 10000,
    "stripePriceId": "price_local_standard",
    "userLimit": 5,
    "consultationLimitPerPeriod": 100,
    "documentExtractionLimitPerPeriod": 50
  }
]
```

## 規約の本文の置き場所

利用規約、プライバシーポリシー、特定商取引法に基づく表記の本文は R2 の `DOCUMENTS` バケットに、キー `legal/{kind}/{version}.md` で置きます。`kind` は `termsOfService`、`privacyPolicy`、`commercialTransactions` のいずれかで、`version` は設定の版と一致させます。版を変えるときは新しいキーに本文を置き、設定の版を書き換えます。

## デプロイ（本番）

本番への配備は `scripts/deploy-production.sh production` だけが行います。これは手で実行する手順ではなく、このリポジトリの外にある pipeline が呼ぶ一つのスクリプトです。リポジトリ自体は本番へ配備する処理を持たず、スクリプトを手で実行しないでください。

- 引数に `production` と正確に書いたときだけ、次の手順に進みます。引数がなければ何もせず止まります。
- 手順は次の順です。
  1. install（`pnpm install --frozen-lockfile`）
  2. 設定の確認。Cloudflare の認証、`PRODUCTION_D1_DATABASE_ID`、`PAID_SAAS_ENABLED` の値、フラグ ON のときは上の有料モードの secret と variable を検査し、設定が揃わなければ、名前だけを表示して止まります。値は表示しません。ここまでは本番を変えません。
  3. typecheck、lint、test、build（認証情報は渡しません）
  4. 本番用の `wrangler.production.toml` の作成
  5. D1 のマイグレーション（`--remote`）。コードより先に適用します。
  6. フラグ ON のときだけ、有料モードの secret を Worker に登録します（`wrangler secret put`、値は標準入力で渡します）。
  7. `wrangler deploy`
- どの手順かで失敗したら、そこで止まり、後の手順は実行しません。
- 認証情報と設定は環境変数から読み、値は表示しません。Worker の secret は上の手順 6 でだけ登録します。
- 本番の D1 の ID は `wrangler.toml` の値を使わず、環境変数 `PRODUCTION_D1_DATABASE_ID` から読みます。`wrangler.production.toml` は実行時に作り、Git には含めません。
