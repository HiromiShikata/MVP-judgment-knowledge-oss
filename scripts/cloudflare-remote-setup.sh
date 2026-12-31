#!/usr/bin/env bash
set -eu
D1='' BUCKET='' CONFIG="$PWD/.tmp/example-wrangler-remote.toml"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --d1|--bucket|--config)
      [ "$#" -ge 2 ] || exit 1
      case "$1" in
        --d1) D1=$2 ;;
        --bucket) BUCKET=$2 ;;
        --config) CONFIG=$2 ;;
      esac
      shift 2 ;;
    *) exit 1 ;;
  esac
done
[ -n "$D1" ] && [ -n "$BUCKET" ] || exit 1
D1_LIST=$(npx wrangler d1 list)
BUCKET_LIST=$(npx wrangler r2 bucket list)
if printf '%s\n' "$D1_LIST" | grep -F -- "$D1" >/dev/null || printf '%s\n' "$BUCKET_LIST" | grep -F -- "$BUCKET" >/dev/null; then
  echo '同名の資源があるため中止します' >&2
  exit 1
fi
D1_OUTPUT=$(npx wrangler d1 create "$D1")
UUID=$(printf '%s\n' "$D1_OUTPUT" | grep -Eo -m 1 '[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}' | head -n 1) || exit 1
[ -n "$UUID" ] || exit 1
npx wrangler r2 bucket create "$BUCKET"
mkdir -p "$(dirname "$CONFIG")"
D1_DATABASE_ID="$UUID" pnpm render:wrangler "$CONFIG"
printf '%s\n' "$UUID"
pnpm build
