#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 1 ] || [ "$1" != "production" ]; then
  echo "usage: scripts/deploy-production.sh production" >&2
  exit 2
fi

cd "$(dirname "$0")/.."

secret_names=(
  CLOUDFLARE_API_TOKEN
  SECRET_ENCRYPTION_KEY
  STRIPE_SECRET_KEY
  STRIPE_WEBHOOK_SECRET
  SES_ACCESS_KEY_ID
  SES_SECRET_ACCESS_KEY
  ANTHROPIC_API_KEY
)
unset_secrets=()
for name in "${secret_names[@]}"; do
  unset_secrets+=(-u "$name")
done

run_step() {
  local name="$1"
  shift
  echo "step: $name"
  if ! "$@"; then
    echo "deploy failed at step: $name" >&2
    exit 1
  fi
}

require_names() {
  local missing=""
  local name
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      missing="$missing $name"
    fi
  done
  if [ -n "$missing" ]; then
    echo "Missing repository secret or variable:$missing" >&2
    return 1
  fi
}

check_settings() {
  require_names CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID PRODUCTION_D1_DATABASE_ID || return 1
  pnpm exec tsx scripts/production-settings.ts
}

create_super_admin() {
  if [ "${PAID_SAAS_ENABLED:-}" != "true" ]; then
    echo "PAID_SAAS_ENABLED is not true, no SuperAdmin is created."
    return 0
  fi
  local sql_file
  sql_file="$(mktemp)"
  if ! pnpm exec tsx scripts/ensure-super-admin.ts > "$sql_file"; then
    rm -f "$sql_file"
    return 1
  fi
  local status=0
  env CI=true pnpm exec wrangler d1 execute DB --remote --config wrangler.production.toml --file "$sql_file" || status=$?
  rm -f "$sql_file"
  return "$status"
}

run_step "install" env "${unset_secrets[@]}" pnpm install --frozen-lockfile
run_step "check production settings before any change" check_settings
run_step "build" env "${unset_secrets[@]}" pnpm build
run_step "render production wrangler config" \
  pnpm exec tsx scripts/render-production-wrangler.ts
run_step "D1 migrations" \
  env CI=true pnpm exec wrangler d1 migrations apply DB --remote --config wrangler.production.toml
run_step "create the first SuperAdmin when it does not exist" create_super_admin
run_step "put paid runtime secrets to the Worker" \
  pnpm exec tsx scripts/put-production-secrets.ts
run_step "deploy" \
  env CI=true pnpm exec wrangler deploy --config wrangler.production.toml
echo "deploy completed"
