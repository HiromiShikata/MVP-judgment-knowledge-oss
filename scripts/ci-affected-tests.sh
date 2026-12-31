#!/usr/bin/env bash

set -euo pipefail

mode=${1:-}
shift || true

case "$mode" in
  unit|e2e)
    ;;
  *)
    exit 2
    ;;
esac

if [[ -z "${CI_BASE_REF:-}" ]]; then
  changed_files=()
else
  changed_output=$(git diff --name-only "$CI_BASE_REF...HEAD")
  changed_files=()
  if [[ -n "$changed_output" ]]; then
    mapfile -t changed_files <<< "$changed_output"
  fi
fi

if [[ "$mode" == "unit" ]]; then
  if (( ${#changed_files[@]} == 0 )); then
    if [[ -z "${CI_BASE_REF:-}" ]]; then
      printf '%s\n' all
    else
      printf '%s\n' affected
    fi
    exit 0
  fi
  for file in "${changed_files[@]}"; do
    if [[ ! "$file" =~ \.(ts|tsx|md)$ ]]; then
      printf '%s\n' all
      exit 0
    fi
  done
  printf '%s\n' affected
  exit 0
fi

if (( ${#changed_files[@]} == 0 )); then
  printf '%s\n' "$@"
  exit 0
fi

for file in "${changed_files[@]}"; do
  if [[ ! "$file" =~ \.md$ && ! "$file" =~ \.test\.tsx?$ && ! "$file" =~ ^e2e/[^/]+\.spec\.ts$ ]]; then
    printf '%s\n' "$@"
    exit 0
  fi
done

for candidate in "$@"; do
  for file in "${changed_files[@]}"; do
    if [[ "$candidate" == "$file" ]]; then
      printf '%s\n' "$candidate"
      break
    fi
  done
done
