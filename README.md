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

## Workers AI

`CONSULTATION_MATCHER` は `anthropic`（`ANTHROPIC_API_KEY` を使用、従来どおり）または `workers-ai` を指定できます。

`workers-ai` は相談マッチングと文書抽出に Workers AI のモデル `@cf/google/gemma-4-26b-a4b-it` を使います。PDF は `env.AI.toMarkdown` で Markdown に変換し、URL ソースは Worker が取得してからテキストを抽出します。

既定の `wrangler.toml` は AI binding を宣言せず、デプロイ構成が `[ai] binding = "AI"` と `AI_DAILY_CONSULTATION_LIMIT`、`AI_DAILY_EXTRACTION_LIMIT` を宣言し、binding がないまま `CONSULTATION_MATCHER=workers-ai` を選ぶと起動時に `AI binding is required for workers-ai consultation matcher` エラーになります。

`workers-ai` 選択時の `AI_DAILY_CONSULTATION_LIMIT` と `AI_DAILY_EXTRACTION_LIMIT` は、それぞれ相談マッチングと文書抽出の UTC 日単位の呼び出し回数です。未設定時はそれぞれ 100 回と 20 回を使用し、設定する場合は正の整数にします。Cloudflare の [Workers AI の料金ページ](https://developers.cloudflare.com/workers-ai/platform/pricing/) にある無料割り当ては 1 日 10,000 Neurons で、相談 1 回の実測値は約 30 Neurons でした。この上限は無料割り当て内に利用量を収めるためのものです。上限に達すると API は HTTP 429 と再開時刻（翌日の 09:00（日本時間））を返します。

## Document extraction feature flag

The "extract judgments" action on the document screen is controlled by the feature flag `document_extraction`. While the `feature_flag` table has no row for it or its `enabled` value is 0, the feature is off and the extraction API returns 404. The flag is changed with a row in D1, separately from code deployment.

To enable it, run the following against the target environment. Set `D1_DATABASE_NAME` to the `database_name` of that environment's D1 database, and set `REMOTE_CONFIG_PATH` to the Wrangler config rendered for that environment. The repository default `wrangler.toml` uses `mvp-judgment-knowledge`.

```sh
npx wrangler d1 execute "$D1_DATABASE_NAME" --remote --config "$REMOTE_CONFIG_PATH" --command "INSERT INTO feature_flag (name, enabled) VALUES ('document_extraction', 1) ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled"
```

To disable it, set `enabled` to 0 and run the same `INSERT`.

- `--remote` changes the D1 database on Cloudflare. Run it only against the environment you mean to change.
- For local development and E2E, replace `--remote --config "$REMOTE_CONFIG_PATH"` with `--local --config "$CONFIG_PATH" --persist-to "$PERSIST_DIR"`. E2E inserts this row in `e2e/feature-flags.ts`.

Deploy in this order. Publish the Worker only after the steps below are done.

1. Confirm that `0005_ai_usage.sql` is already applied to the target D1.
2. Apply the following three migrations to the target D1 in this order:
   - `0006_extraction_started_at.sql`: `document` テーブルに抽出開始時刻を追加します。

   - `0007_feature_flags.sql`: `feature_flag` テーブル（`name`、`enabled`）を作成します。`GET /api/session` は毎回このテーブルを読みます。
   - `0008_document_registrant.sql`: `document` テーブルに `registered_by_user_id` と `registered_by_superadmin` の 2 列を追加します。文書の取得と登録・更新はこの 2 列を読み書きします。

   - `0006_extraction_started_at.sql`: adds the extraction start time to the `document` table.
   - `0007_feature_flags.sql`: creates the `feature_flag` table (`name`, `enabled`). `GET /api/session` reads this table on every request.
   - `0008_document_registrant.sql`: adds `registered_by_user_id` and `registered_by_superadmin` to the `document` table. Document reads and writes use these two columns.

3. Before publishing the Worker, confirm that the `feature_flag` table exists in the target D1. Without it, `GET /api/session` returns 500 and no one can sign in:

   ```sh
   npx wrangler d1 execute "$D1_DATABASE_NAME" --remote --config "$REMOTE_CONFIG_PATH" --command "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'feature_flag'"
   ```

   Continue only when the result lists `feature_flag`.

4. Publish the Worker with `wrangler deploy`.

This repository has no automatic deployment workflow. Deploy only with the steps above. Deploying this code before the schema above is applied makes `GET /api/session` and the document API fail.

## E2E 検証

E2E は一時 D1/R2 にシードを投入してから Wrangler を起動します。既定ポートが使用中の場合は `E2E_PORT` を変更してください。

```sh
E2E_PORT=8899 E2E_PASSWORD='12文字以上のローカル用パスワード' pnpm e2e
```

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

| 名前                          | 種別     | 用途                                                                                          |
| ----------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `PRODUCTION_D1_DATABASE_ID`   | variable | 本番 D1 の ID                                                                                 |
| `CONSULTATION_MATCHER`        | variable | 相談の照合に使う方式（`anthropic` で Anthropic を使う）。本番の Worker の var になる          |
| `AI_DAILY_CONSULTATION_LIMIT` | variable | Workers AI の相談の UTC 日単位の上限。未設定は 100、設定時は正の整数                          |
| `AI_DAILY_EXTRACTION_LIMIT`   | variable | Workers AI の文書抽出の UTC 日単位の上限。未設定は 20、設定時は正の整数                       |
| `ANTHROPIC_API_KEY`           | secret   | `CONSULTATION_MATCHER` が `anthropic` のときの Anthropic の認証。鍵がなければデプロイは止まる |
| `CLOUDFLARE_API_TOKEN`        | secret   | Wrangler の認証                                                                               |
| `CLOUDFLARE_ACCOUNT_ID`       | secret   | Cloudflare のアカウント                                                                       |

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
## Cloudflare resources and per-environment values

The resources are a D1 database, a Worker, an R2 bucket, Assets and the Workers AI binding. Get the values for each environment from Cloudflare and replace the example values. For remote, `D1_DATABASE_ID` is the ID of the D1 database you created; for local, it is `local-development`. To use Anthropic instead, set `CONSULTATION_MATCHER=anthropic` and configure the `ANTHROPIC_API_KEY` secret.

| Environment | Worker                  | D1 database              | D1 ID               | R2 bucket                  | matcher      |
| ----------- | ----------------------- | ------------------------ | ------------------- | -------------------------- | ------------ |
| local       | `example-worker-local`  | `mvp-judgment-knowledge` | `local-development` | `example-documents-local`  | `none`       |
| remote      | `example-worker-remote` | `example-db-remote`      | `example-d1-id`     | `example-documents-remote` | `workers-ai` |

## Cloudflare initial setup

Run the following in order from the repository root. The remote resource creation and deploy steps are for the operator only.

### 1. rendered Wrangler config

```sh
PERSIST_DIR="$PWD/.tmp/example-persist"
CONFIG_PATH="$PWD/.tmp/example-wrangler.toml"
mkdir -p "$PERSIST_DIR" "$(dirname "$CONFIG_PATH")"
WORKER_NAME='example-worker-local'
D1_DATABASE_NAME='mvp-judgment-knowledge'
D1_DATABASE_ID='local-development'
R2_BUCKET_NAME='example-documents-local'
R2_PREVIEW_BUCKET_NAME='example-documents-preview'
CONSULTATION_MATCHER='none'
WORKER_NAME="$WORKER_NAME" D1_DATABASE_NAME="$D1_DATABASE_NAME" D1_DATABASE_ID="$D1_DATABASE_ID" R2_BUCKET_NAME="$R2_BUCKET_NAME" R2_PREVIEW_BUCKET_NAME="$R2_PREVIEW_BUCKET_NAME" CONSULTATION_MATCHER="$CONSULTATION_MATCHER" pnpm render:wrangler "$CONFIG_PATH"
```

### 2. migrations and provision

```sh
export PROVISION_SUPER_ADMIN_PASSWORD='example-super-admin-password-1234'
export PROVISION_OWNER_PASSWORD='example-owner-password-1234'
export PROVISION_MEMBER_PASSWORD='example-member-password-1234'
pnpm provision:d1 --target local --config "$CONFIG_PATH" --database "$D1_DATABASE_NAME" --persist-to "$PERSIST_DIR" --tenant-id sample --tenant-name 'Example Tenant' --organization-name 'Example Organization' --super-admin-email admin@example.test --super-admin-name 'Admin' --owner-email owner@example.test --owner-name 'Owner' --member-email member@example.test --member-name 'Member'
```

Provisioning creates one organization, attaches the SuperAdmin, the Owner and a member to it, and makes it visible to them. The organization name is set with `--organization-name`.

`provision:d1` checks every required option and all three passwords before it changes the database. When one is missing or a password is shorter than 12 characters, it stops with an error and creates no table or record.

Remote provisioning, resource creation and the real deploy are for the operator only; do not run them as part of local verification. The Anthropic alternative uses `CONSULTATION_MATCHER=anthropic` and an interactively entered `ANTHROPIC_API_KEY` secret; the secret is never written to a file.

Do not run this procedure until the operator has approved it. Deploying to Cloudflare, creating remote resources and using Workers AI (billable) each need that approval.

Check names with `npx wrangler d1 list` and `npx wrangler r2 bucket list` and check the Worker list in the dashboard before creating resources; stop if a name already exists.

The order is required: migration and provisioning must run before the Worker is published, and the Worker is published only after the `feature_flag` table is confirmed.

```sh
REMOTE_CONFIG_PATH="$PWD/.tmp/example-wrangler-remote.toml"
WORKER_NAME='example-worker-remote'
D1_DATABASE_NAME='example-db-remote'
R2_BUCKET_NAME='example-documents-remote'
R2_PREVIEW_BUCKET_NAME='example-documents-preview-remote'
CONSULTATION_MATCHER='workers-ai'
npx wrangler d1 create "$D1_DATABASE_NAME"
# Note the database ID printed above.
npx wrangler r2 bucket create "$R2_BUCKET_NAME"
npx wrangler r2 bucket create "$R2_PREVIEW_BUCKET_NAME"
D1_DATABASE_ID='<the id printed above>' WORKER_NAME="$WORKER_NAME" D1_DATABASE_NAME="$D1_DATABASE_NAME" R2_BUCKET_NAME="$R2_BUCKET_NAME" R2_PREVIEW_BUCKET_NAME="$R2_PREVIEW_BUCKET_NAME" CONSULTATION_MATCHER="$CONSULTATION_MATCHER" pnpm render:wrangler "$REMOTE_CONFIG_PATH"
pnpm build
```

Before deploying, check the bindings (`DB`, `DOCUMENTS`, `ASSETS`, `AI`) and the `[vars]` (`CONSULTATION_MATCHER`, `AI_DAILY_*`) with a dry run.

```sh
npx wrangler deploy --dry-run --config "$REMOTE_CONFIG_PATH"
```

Enter the passwords without echoing them; they are passed only through environment variables and are not written to a file.

```sh
read -rs PROVISION_SUPER_ADMIN_PASSWORD
read -rs PROVISION_OWNER_PASSWORD
read -rs PROVISION_MEMBER_PASSWORD
export PROVISION_SUPER_ADMIN_PASSWORD PROVISION_OWNER_PASSWORD PROVISION_MEMBER_PASSWORD
pnpm provision:d1 --target remote --config "$REMOTE_CONFIG_PATH" --database "$D1_DATABASE_NAME" --tenant-id sample --tenant-name 'Example Tenant' --organization-name 'Example Organization' --super-admin-email admin@example.test --super-admin-name 'Admin' --owner-email owner@example.test --owner-name 'Owner' --member-email member@example.test --member-name 'Member'
```

Check that the `feature_flag` table exists in the remote D1 database:

```sh
npx wrangler d1 execute "$D1_DATABASE_NAME" --remote --config "$REMOTE_CONFIG_PATH" --command "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'feature_flag'"
```

The expected output is one row whose name is `feature_flag`; if the row is missing, do not deploy the Worker and stop. The Worker queries `feature_flag` on `GET /api/session`, so publishing before the table exists makes every login fail with HTTP 500.

Run the real deploy only after the operator approves it.

```sh
npx wrangler deploy --config "$REMOTE_CONFIG_PATH"
```

The three passwords stay in the shell environment from the `read -rs` step until the verification below has finished. Run the verification in the same shell, without typing the passwords again.

Set the deployed Worker URL, then check the three logins and the 24 judgment cases. The passwords are passed to curl through standard input.

```sh
WORKER_URL='https://example-worker-remote.example.workers.dev'
JAR_DIR="$PWD/.tmp/remote-jars"
mkdir -p "$JAR_DIR"
python3 -c 'import json, os; print(json.dumps({"email": "admin@example.test", "password": os.environ["PROVISION_SUPER_ADMIN_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/admin.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (admin) HTTP %{http_code}\n' "$WORKER_URL/api/session" # 200
python3 -c 'import json, os; print(json.dumps({"email": "owner@example.test", "password": os.environ["PROVISION_OWNER_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/owner.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (owner) HTTP %{http_code}\n' "$WORKER_URL/api/session" # 200
python3 -c 'import json, os; print(json.dumps({"email": "member@example.test", "password": os.environ["PROVISION_MEMBER_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/member.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (member) HTTP %{http_code}\n' "$WORKER_URL/api/session" # 200
unset PROVISION_SUPER_ADMIN_PASSWORD PROVISION_OWNER_PASSWORD PROVISION_MEMBER_PASSWORD
curl -sS -b "$JAR_DIR/owner.txt" "$WORKER_URL/api/judgment-cases" | jq '.items | length' # 200, 24 items
rm -f "$JAR_DIR/admin.txt" "$JAR_DIR/owner.txt" "$JAR_DIR/member.txt"
```

The saved login cookies are deleted right after the check.

### 3. verification

```sh
JAR_DIR="$PERSIST_DIR/jars"
mkdir -p "$JAR_DIR"
pnpm build
setsid npx wrangler dev --local --persist-to "$PERSIST_DIR" --config "$CONFIG_PATH" --port 8799 > "$PWD/.tmp/wrangler-dev.log" 2>&1 &
echo $! > "$PWD/.tmp/wrangler-dev.pid"
```

Keep `wrangler dev` running, then use a second terminal from the repo root:

```sh
PERSIST_DIR="$PWD/.tmp/example-persist"
JAR_DIR="$PERSIST_DIR/jars"
export PROVISION_SUPER_ADMIN_PASSWORD='example-super-admin-password-1234'
export PROVISION_OWNER_PASSWORD='example-owner-password-1234'
export PROVISION_MEMBER_PASSWORD='example-member-password-1234'
mkdir -p "$JAR_DIR"
python3 -c 'import json, os; print(json.dumps({"email": "admin@example.test", "password": os.environ["PROVISION_SUPER_ADMIN_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/admin.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (admin) HTTP %{http_code}\n' http://localhost:8799/api/session # 200
python3 -c 'import json, os; print(json.dumps({"email": "owner@example.test", "password": os.environ["PROVISION_OWNER_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/owner.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (owner) HTTP %{http_code}\n' http://localhost:8799/api/session # 200
python3 -c 'import json, os; print(json.dumps({"email": "member@example.test", "password": os.environ["PROVISION_MEMBER_PASSWORD"]}))' | curl -sS -c "$JAR_DIR/member.txt" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'POST /api/session (member) HTTP %{http_code}\n' http://localhost:8799/api/session # 200
unset PROVISION_SUPER_ADMIN_PASSWORD PROVISION_OWNER_PASSWORD PROVISION_MEMBER_PASSWORD
curl -sS -b "$JAR_DIR/owner.txt" http://localhost:8799/api/judgment-cases | jq '.items | length' # 24
curl -sS -b "$JAR_DIR/member.txt" -o /dev/null -w 'GET /api/judgment-cases HTTP %{http_code}\n' http://localhost:8799/api/judgment-cases # 200
curl -sS -b "$JAR_DIR/member.txt" -o /dev/null -w 'GET /api/users HTTP %{http_code}\n' http://localhost:8799/api/users # 403
curl -sS -b "$JAR_DIR/member.txt" -H 'content-type: application/json' -d '{"name":"Example Tenant","ownerEmail":"owner@example.test","ownerName":"Owner"}' -o /dev/null -w 'POST /api/tenants HTTP %{http_code}\n' http://localhost:8799/api/tenants # 403
curl -sS -b "$JAR_DIR/admin.txt" -o /dev/null -w 'GET /api/tenants HTTP %{http_code}\n' http://localhost:8799/api/tenants # 200
curl -sS -b "$JAR_DIR/owner.txt" -o /dev/null -w 'GET /api/users HTTP %{http_code}\n' http://localhost:8799/api/users # 200
# npx starts wrangler and workerd as its children; stop the whole process group, not only npx.
printf '%%PDF-1.4\n%%%%EOF\n' > "$PERSIST_DIR/example.pdf"
curl -sS -b "$JAR_DIR/owner.txt" -F 'title=Example document' -F "file=@$PERSIST_DIR/example.pdf;type=application/pdf" -o /dev/null -w 'POST /api/documents HTTP %{http_code}\n' http://localhost:8799/api/documents # 201
kill -- -"$(cat "$PWD/.tmp/wrangler-dev.pid")"
```

`GET /api/judgment-cases` returns an object whose cases are in `items`, so the count check uses `.items | length`.

### 4. delete consultations and recorded judgments

This removes consultations and their attachments with R2 objects; recorded judgment cases with their deciders and criteria links; recorded (non-seed) criteria; registered (non-seed) documents with their uploaded files and R2 objects. Seed cases, seed criteria, seed deciders and seed documents are kept.

Before listing, the local check adds one consultation row with SQL, so the deletion has a consultation to remove. The document registered in step 3 is removed as well. First list the counts and object keys without changing anything, then execute the deletion.

```sh
R2_PREVIEW_BUCKET_NAME='example-documents-preview'
npx wrangler d1 execute "$D1_DATABASE_NAME" --local --config "$CONFIG_PATH" --persist-to "$PERSIST_DIR" --command "INSERT INTO consultation (id, tenant_id, situation) VALUES ('example-consultation', 'sample', 'Example situation')"
pnpm teardown:records --target local --config "$CONFIG_PATH" --database "$D1_DATABASE_NAME" --bucket "$R2_PREVIEW_BUCKET_NAME" --persist-to "$PERSIST_DIR" --tenant-id sample --organization-name 'Example Organization'
pnpm teardown:records --target local --config "$CONFIG_PATH" --database "$D1_DATABASE_NAME" --bucket "$R2_PREVIEW_BUCKET_NAME" --persist-to "$PERSIST_DIR" --tenant-id sample --organization-name 'Example Organization' --execute
```

Remote (operator only): run the same two commands against the remote database, after the remote provisioning, the first to list and the second to delete. Do not run them during local verification.

```sh
REMOTE_CONFIG_PATH="$PWD/.tmp/example-wrangler-remote.toml"
D1_DATABASE_NAME='example-db-remote'
R2_BUCKET_NAME='example-documents-remote'
pnpm teardown:records --target remote --config "$REMOTE_CONFIG_PATH" --database "$D1_DATABASE_NAME" --bucket "$R2_BUCKET_NAME" --tenant-id sample --organization-name 'Example Organization'
pnpm teardown:records --target remote --config "$REMOTE_CONFIG_PATH" --database "$D1_DATABASE_NAME" --bucket "$R2_BUCKET_NAME" --tenant-id sample --organization-name 'Example Organization' --execute --confirm-database "$D1_DATABASE_NAME" --confirm-tenant-id sample
```

Records created after provisioning and organizations outside the seed and provisioned organization are deleted, together with their links to users, whether they were created through the API, on screen, by CSV import or by extraction. Users not created by provisioning are deleted with their links, and roles not created by provisioning are deleted unless a kept user still holds them. Login sessions are deleted only for users of this tenant and for users without a tenant; sessions of users of other tenants are kept, because one database can hold several tenants. The dry run without `--execute` lists, for each table, the number of rows that `--execute` removes. The three provisioned users (SuperAdmin, Owner and member) are kept with their current names, passwords and roles, as they are at teardown time, so a role the Owner assigned to one of them is kept; teardown does not reset any password. Their links to kept organizations are kept.

After `teardown:records --execute`, the database keeps and removes the following:

| Target | After `--execute` |
| ------ | ----------------- |
| The names, passwords and roles of the three provisioned users | Kept as they are at teardown time |
| Roles held by one of the three provisioned users | Kept |
| Users added after provisioning, and roles that none of the kept users hold | Deleted |
| Login rows of this tenant's users and of users without a tenant | Deleted |
| Login rows of users of other tenants | Kept |
| Organizations outside the seed and provisioned organization, and their links | Deleted |
| Consultations, judgments, attachments and documents added during the session | Deleted |

### 5. delete everything

#### Local teardown

Remove the local persisted D1/R2 state, rendered config, build output and logs created by this flow. All the checks must succeed. `web/dist` is gitignored build output from `pnpm build`.

```sh
rm -rf "$PERSIST_DIR" "$CONFIG_PATH"
rm -rf "$PWD/web/dist" "$PWD/.tmp"
test ! -e "$PERSIST_DIR"
test ! -e "$CONFIG_PATH"
test ! -e "$PWD/.tmp"
```

#### Remote teardown (operator only)

These commands delete only the Worker, the two R2 buckets (the main bucket and the preview bucket) and the D1 database identified by the given names. Delete the Worker first, so that no request can write while the records are removed. Then run the remote records teardown of step 4 with `--execute`, because it needs the database, and only after it finishes delete the R2 buckets and the D1 database. Do not run them during local verification.

```sh
REMOTE_CONFIG_PATH="$PWD/.tmp/example-wrangler-remote.toml"
D1_DATABASE_NAME='example-db-remote'
R2_BUCKET_NAME='example-documents-remote'
R2_PREVIEW_BUCKET_NAME='example-documents-preview-remote'
WORKER_NAME='example-worker-remote'
npx wrangler delete --config "$REMOTE_CONFIG_PATH"
```

After the remote records teardown of step 4 with `--execute` finishes, run the deletions below.

Deleting the R2 buckets and the D1 database cannot be undone, and deleting the D1 database removes the data of every tenant in it. Run these commands only after the owner has approved the deletion of this environment. Each delete runs only when its `CONFIRM_*` variable holds the exact resource name, so a name that does not match deletes nothing.

```sh
CONFIRM_R2_BUCKET='example-documents-remote'
CONFIRM_R2_PREVIEW_BUCKET='example-documents-preview-remote'
CONFIRM_D1_DATABASE='example-db-remote'
test "$CONFIRM_R2_BUCKET" = "$R2_BUCKET_NAME" && npx wrangler r2 bucket delete "$R2_BUCKET_NAME" --config "$REMOTE_CONFIG_PATH"
test "$CONFIRM_R2_PREVIEW_BUCKET" = "$R2_PREVIEW_BUCKET_NAME" && npx wrangler r2 bucket delete "$R2_PREVIEW_BUCKET_NAME" --config "$REMOTE_CONFIG_PATH"
test "$CONFIRM_D1_DATABASE" = "$D1_DATABASE_NAME" && npx wrangler d1 delete "$D1_DATABASE_NAME" --config "$REMOTE_CONFIG_PATH"
npx wrangler d1 list --config "$REMOTE_CONFIG_PATH"
npx wrangler r2 bucket list --config "$REMOTE_CONFIG_PATH"
npx wrangler deployments list --config "$REMOTE_CONFIG_PATH"
```

Run each command one at a time. The Worker, D1 and both R2 bucket names must not appear in the respective outputs.
