#!/usr/bin/env bash
set -euo pipefail
prepared_dir="${E2E_PREPARED_DIR:-$PWD/.e2e-prepared}"
started=$(date +%s)
rm -rf "$prepared_dir"
mkdir -p "$prepared_dir"
export PERSIST_DIR="$prepared_dir"
export SEED_SUPERADMIN_PASSWORD="${E2E_PASSWORD:-local-e2e-password}"
if [[ "${E2E_SKIP_BUILD:-0}" != "1" ]]; then
  build_started=$(date +%s)
  pnpm run build
  echo "e2e-prepare: build took $(( $(date +%s) - build_started )) s"
fi
seed_started=$(date +%s)
pnpm seed:local
echo "e2e-prepare: migrations and seed took $(( $(date +%s) - seed_started )) s"
touch "$prepared_dir/READY"
echo "e2e-prepare: prepared $prepared_dir in $(( $(date +%s) - started )) s"
