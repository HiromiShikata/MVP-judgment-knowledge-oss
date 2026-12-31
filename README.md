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

## E2E 検証

E2E は一時 D1/R2 にシードを投入してから Wrangler を起動します。既定ポートが使用中の場合は `E2E_PORT` を変更してください。

```sh
E2E_PORT=8899 E2E_PASSWORD='12文字以上のローカル用パスワード' pnpm e2e
```
