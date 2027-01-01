#!/usr/bin/env bash
set -euo pipefail
mode="${1:-default}"
persist_dir="$(mktemp -d)"
mail_dir="${E2E_MAIL_DIR:-}"
child_pids=()
cleanup() {
  status=$?
  trap - EXIT INT TERM
  for pid in "${child_pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  for pid in "${child_pids[@]}"; do wait "$pid" 2>/dev/null || true; done
  rm -rf "$persist_dir"
  exit "$status"
}
trap cleanup EXIT INT TERM

case "$mode" in
default)
  prepared_dir="${E2E_PREPARED_DIR:-$PWD/.e2e-prepared}"
  if [[ ! -f "$prepared_dir/READY" ]]; then
    echo "e2e-server: $prepared_dir is not prepared; run pnpm run e2e:prepare first" >&2
    exit 1
  fi
  started=$(date +%s)
  cp -a "$prepared_dir/." "$persist_dir/"
  rm -f "$persist_dir/READY"
  echo "e2e-server: copied prepared state in $(( $(date +%s) - started )) s"
  port="${E2E_PORT:-8799}"
  wrangler_args=(
    dev
    --local
    --persist-to "$persist_dir"
    --port "$port"
    --config wrangler.toml
    --script scripts/stubAnthropicWorker.ts
  )
  if [[ -n "${GOOGLE_CLIENT_ID:-}" ]]; then
    wrangler_args+=(--var "GOOGLE_CLIENT_ID:${GOOGLE_CLIENT_ID}")
  fi
  if [[ -n "${GOOGLE_CLIENT_SECRET:-}" ]]; then
    wrangler_args+=(--var "GOOGLE_CLIENT_SECRET:${GOOGLE_CLIENT_SECRET}")
  fi
  wrangler "${wrangler_args[@]}" &
  server_pid=$!
  child_pids+=("$server_pid")
  (
    until curl -fsS "http://127.0.0.1:${port}/login" >/dev/null 2>&1; do sleep 0.5; done
    echo "e2e-server: /login answered $(( $(date +%s) - started )) s after start (port $port)"
  ) &
  child_pids+=("$!")
  wait "$server_pid"
  ;;
paid-saas)
  export PERSIST_DIR="$persist_dir"
  # Server output goes to test-results/server-logs with a UTC time on every line, so a slow
  # screen can be read against the request times of the server (uploaded as CI artifacts).
  log_dir="test-results/server-logs"
  mkdir -p "$log_dir"
  timestamped() {
    local log="$1"
    while IFS= read -r line; do
      printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)" "$line"
    done | tee -a "$log"
  }
  export SEED_SUPERADMIN_PASSWORD="${E2E_PASSWORD:-local-e2e-password}"
  # wrangler serves web/dist as the static assets, so the build must exist before the server starts.
  if [[ ! -f web/dist/index.html ]]; then
    pnpm run build
  fi
  pnpm seed:local

  paid_port="${E2E_PAID_PORT:-8800}"
  stripe_port="${STRIPE_STUB_PORT:-8026}"
  ses_port="${LOCAL_SES_RECEIVER_PORT:-8025}"
  app_base_url="http://127.0.0.1:${paid_port}"
  stripe_secret_key="sk_test_$(openssl rand -hex 24)"
  stripe_webhook_secret="whsec_$(openssl rand -hex 24)"
  secret_encryption_key="$(openssl rand -base64 32)"
  terms_version="test-terms-2026-12-28"
  privacy_version="test-privacy-2026-12-28"
  commercial_version="test-commercial-2026-12-28"
  fixtures="e2e/fixtures/paid-saas"
  plans_json="$(node -p "JSON.stringify(require('./${fixtures}/subscription-plans.json'))")"

  LOCAL_MAIL_DIR="$mail_dir" LOCAL_SES_RECEIVER_PORT="$ses_port" node --import tsx scripts/local-ses-receiver.ts &
  child_pids+=("$!")
  STRIPE_WEBHOOK_SECRET="$stripe_webhook_secret" STRIPE_STUB_PORT="$stripe_port" \
    STRIPE_STUB_APP_WEBHOOK_URL="${app_base_url}/api/stripe/webhook" \
    node --import tsx scripts/stubStripeServer.ts &
  child_pids+=("$!")

  legal_put() {
    pnpm exec wrangler r2 object put "mvp-judgment-knowledge-documents-preview/legal/$1/$2.md" \
      --local --persist-to "$persist_dir" --config wrangler.toml --file "$3"
  }
  legal_put termsOfService "$terms_version" "${fixtures}/terms-of-service.md"
  legal_put privacyPolicy "$privacy_version" "${fixtures}/privacy-policy.md"
  legal_put commercialTransactions "$commercial_version" "${fixtures}/commercial-transactions.md"

  pnpm exec wrangler dev --local --persist-to "$persist_dir" --port "$paid_port" --config wrangler.toml \
    --script scripts/stubAnthropicWorker.ts \
    --var PAID_SAAS_ENABLED:true \
    --var CONTACT_EMAIL:contact@example.test \
    --var STRIPE_TAX_RATE_ID:txr_e2e_standard \
    --var "APP_BASE_URL:${app_base_url}" \
    --var "SUBSCRIPTION_PLANS_JSON:${plans_json}" \
    --var "TERMS_OF_SERVICE_VERSION:${terms_version}" \
    --var "PRIVACY_POLICY_VERSION:${privacy_version}" \
    --var "COMMERCIAL_TRANSACTIONS_VERSION:${commercial_version}" \
    --var "STRIPE_SECRET_KEY:${stripe_secret_key}" \
    --var "STRIPE_WEBHOOK_SECRET:${stripe_webhook_secret}" \
    --var "STRIPE_API_BASE_URL:http://127.0.0.1:${stripe_port}" \
    --var "SECRET_ENCRYPTION_KEY:${secret_encryption_key}" \
    --var SES_REGION:local \
    --var SES_ACCESS_KEY_ID:local \
    --var SES_SECRET_ACCESS_KEY:local \
    --var MAIL_FROM_ADDRESS:noreply@example.test \
    --var "SES_ENDPOINT_URL:http://127.0.0.1:${ses_port}" 2>&1 | timestamped "$log_dir/paid-saas-server.log"
  ;;
*)
  echo "e2e-server: unknown mode '$mode' (use default or paid-saas)" >&2
  exit 1
  ;;
esac
