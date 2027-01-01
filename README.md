# MVP-judgment-knowledge-oss
Judgment knowledge MVP (multi-tenant prototype), open-source release

判断ナレッジ MVP（マルチテナント）の実装です。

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

## 文書抽出の機能フラグ

文書の画面の「判断を抽出」は機能フラグ `document_extraction` で制御します。`feature_flag` テーブルに行がない、または `enabled` が 0 の間は無効で、抽出の API は 404 を返します。フラグは D1 の行で切り替えるため、コードのデプロイとは別に変更します。

有効にするには、対象の D1 に次を実行します。`D1_DATABASE_NAME` には、対象環境のデプロイ構成で D1 データベースに付けた `database_name` を設定してから実行します（リポジトリ既定の `wrangler.toml` では `mvp-judgment-knowledge` です）。

```sh
npx wrangler d1 execute "$D1_DATABASE_NAME" --remote --command "INSERT INTO feature_flag (name, enabled) VALUES ('document_extraction', 1) ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled"
```

無効にするには `enabled` を 0 にして同じ `INSERT` を実行します。

- `--remote` は Cloudflare 上の D1 を変更します。打ち合わせ環境で有効にするときは、その環境の D1 に対して実行します。
- ローカルの開発環境と E2E では `--remote` を `--local --persist-to "$PERSIST_DIR"` に置き換えます。E2E は `e2e/feature-flags.ts` でこの行を投入します。

Deploy in this order. Publish the Worker only after the steps below are done.

1. Confirm that `0005_ai_usage.sql` is already applied to the target D1.
2. Apply the following three migrations to the target D1 in this order:

   - `0006_extraction_started_at.sql`: `document` テーブルに抽出開始時刻を追加します。

   - `0007_feature_flags.sql`: `feature_flag` テーブル（`name`、`enabled`）を作成します。`GET /api/session` は毎回このテーブルを読みます。
   - `0008_document_registrant.sql`: `document` テーブルに `registered_by_user_id` と `registered_by_superadmin` の 2 列を追加します。文書の取得と登録・更新はこの 2 列を読み書きします。

3. Before publishing the Worker, confirm that the `feature_flag` table exists in the target D1. Without it, `GET /api/session` returns 500 and no one can sign in:

   ```sh
   npx wrangler d1 execute "$D1_DATABASE_NAME" --remote --command "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'feature_flag'"
   ```

   Continue only when the result lists `feature_flag`.

4. Publish the Worker with `wrangler deploy`.

This repository has no automatic deployment workflow. Deploy only with the steps above.

適用前のスキーマのままこのコードをデプロイすると、`GET /api/session` と文書の API が失敗します。

## E2E 検証

E2E は一時 D1/R2 にシードを投入してから Wrangler を起動します。既定ポートが使用中の場合は `E2E_PORT` を変更してください。

```sh
E2E_PORT=8899 E2E_PASSWORD='12文字以上のローカル用パスワード' pnpm e2e
```
