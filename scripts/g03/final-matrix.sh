#!/usr/bin/env bash
# Single Chromium instance at a time: no external traffic, no live services.
set -uo pipefail
cd "$(dirname "$0")/../.."
: "${CHROMIUM_PATH:?Especifique Chromium local autorizado}"
: "${G03_RESULTS:?Diretório absoluto de resultados}"
export VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-g03-final
guard="./scripts/g02/local-only-guard.mjs"
mkdir -p "$G03_RESULTS"
for device in ${G03_DEVICES:-desktop tablet mobile}; do
 case "$device" in desktop) viewport=1440x900;; tablet) viewport=768x1024;; mobile) viewport=390x844;; esac
 for suite in ${G03_SUITES:-legacy-language identity delegation-scopes structure account-only transfer}; do
  out="$G03_RESULTS/$device/$suite"; mkdir -p "$out"
  echo "START $device $suite $viewport" | tee -a "$G03_RESULTS/progresso-${G03_JOB:-all}.log"
  case "$suite" in
   legacy-language) env G03_LEGACY_PLUS_LANGUAGE=1 G01_VIEWPORT="$viewport" G01_EVIDENCE_DIR="$out" G01_PORT=4220 node --no-wasm-tier-up --import "$guard" scripts/g01/matrix-browser.mjs > "$out/run.log" 2>&1;;
   identity) env G03_VIEWPORT="$viewport" G03_IDENTITY_EVIDENCE_DIR="$out" G03_IDENTITY_PORT=4251 node --no-wasm-tier-up --import "$guard" scripts/g03/identity-browser.mjs > "$out/run.log" 2>&1;;
   delegation-scopes) env G03_SCOPE_VIEWPORT="$viewport" G03_SCOPE_EVIDENCE_DIR="$out" G03_SCOPE_PORT=4234 node --no-wasm-tier-up --import "$guard" scripts/g03/delegation-scopes-browser.mjs > "$out/run.log" 2>&1;;
   structure) env G03_STRUCTURE_VIEWPORT="$viewport" G03_STRUCTURE_BROWSER_RESULT="$out" G03_STRUCTURE_PORT=4246 node --no-wasm-tier-up --import "$guard" scripts/g03/structure-browser.mjs > "$out/run.log" 2>&1;;
   account-only) env G03_VIEWPORT="$viewport" G03_ACCOUNT_OUT="$out" G03_ACCOUNT_PORT=4328 node --no-wasm-tier-up --import "$guard" scripts/g03/account-only-browser.mjs > "$out/run.log" 2>&1;;
   transfer) env G03_TRANSFER_VIEWPORT="$viewport" G03_TRANSFER_EVIDENCE_DIR="$out" G03_TRANSFER_PORT=4265 node --no-wasm-tier-up --import "$guard" scripts/g03/transfer-browser.mjs > "$out/run.log" 2>&1;;
  esac
  code=$?; printf '%s\n' "$code" > "$out/exit-code.txt"
  echo "END $device $suite code=$code $(grep PASS_TOTAL "$out/run.log" | tail -1)" | tee -a "$G03_RESULTS/progresso-${G03_JOB:-all}.log"
 done
done
