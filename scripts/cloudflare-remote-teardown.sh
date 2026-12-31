#!/usr/bin/env bash
set -eu
WORKER='' D1='' BUCKET='' CONFIG='' TENANT='' ORG=''
while [ "$#" -gt 0 ]; do
  case "$1" in
    --worker|--d1|--bucket|--config|--tenant-id|--organization-name)
      [ "$#" -ge 2 ] || exit 1
      case "$1" in
        --worker) WORKER=$2 ;;
        --d1) D1=$2 ;;
        --bucket) BUCKET=$2 ;;
        --config) CONFIG=$2 ;;
        --tenant-id) TENANT=$2 ;;
        --organization-name) ORG=$2 ;;
      esac
      shift 2 ;;
    *) exit 1 ;;
  esac
done
[ -n "$WORKER" ] && [ -n "$D1" ] && [ -n "$BUCKET" ] && [ -n "$CONFIG" ] && [ -n "$TENANT" ] && [ -n "$ORG" ] || exit 1
npx wrangler delete --config "$CONFIG"
pnpm teardown:records --target remote --config "$CONFIG" --database "$D1" --bucket "$BUCKET" --tenant-id "$TENANT" --organization-name "$ORG"
npx wrangler r2 bucket delete "$BUCKET"
npx wrangler d1 delete "$D1"
D1_LIST=$(npx wrangler d1 list)
BUCKET_LIST=$(npx wrangler r2 bucket list)
DEPLOYMENTS=$(npx wrangler deployments list --config "$CONFIG")
printf '%s\n%s\n%s\n' "$D1_LIST" "$BUCKET_LIST" "$DEPLOYMENTS"
echo 'The Worker, D1 database, and R2 bucket names must not appear in these outputs.'
for NAME in "$WORKER" "$D1" "$BUCKET"; do
  if printf '%s\n%s\n%s\n' "$D1_LIST" "$BUCKET_LIST" "$DEPLOYMENTS" | grep -F -- "$NAME" >/dev/null; then
    exit 1
  fi
done
