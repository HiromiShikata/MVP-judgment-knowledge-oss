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
