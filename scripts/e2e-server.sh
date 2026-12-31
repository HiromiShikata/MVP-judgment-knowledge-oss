#!/usr/bin/env bash
set -euo pipefail
prepared_dir="${E2E_PREPARED_DIR:-$PWD/.e2e-prepared}"
if [[ ! -f "$prepared_dir/READY" ]]; then
  echo "e2e-server: $prepared_dir is not prepared; run pnpm run e2e:prepare first" >&2
  exit 1
fi
started=$(date +%s)
remove_persist_dir=1
if [[ -n "${E2E_PERSIST_DIR:-}" ]]; then
  persist_dir="$E2E_PERSIST_DIR"
  remove_persist_dir=0
  mkdir -p "$persist_dir"
else
  persist_dir="$(mktemp -d)"
fi
cp -a "$prepared_dir/." "$persist_dir/"
rm -f "$persist_dir/READY"
if [[ "${E2E_DOCUMENT_EXTRACTION_FLAG:-0}" == 1 ]]; then
  wrangler d1 execute mvp-judgment-knowledge --local --persist-to "$persist_dir" --command "INSERT INTO feature_flag (name, enabled) VALUES ('document_extraction', 1) ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled"
fi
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
wrangler_args+=(--var "AI_DAILY_EXTRACTION_LIMIT:${AI_DAILY_EXTRACTION_LIMIT:-1000}")
wrangler "${wrangler_args[@]}" &
server_pid=$!
(
  until curl -fsS "http://127.0.0.1:${port}/login" >/dev/null 2>&1; do sleep 0.5; done
  echo "e2e-server: /login answered $(( $(date +%s) - started )) s after start (port $port)"
) &
poll_pid=$!
cleanup() {
  status=$?
  trap - EXIT INT TERM
  kill "$poll_pid" 2>/dev/null || true
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  if [[ "$remove_persist_dir" == 1 ]]; then
    rm -rf "$persist_dir"
  fi
  exit "$status"
}
trap cleanup EXIT INT TERM
wait "$server_pid"
