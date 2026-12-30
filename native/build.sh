#!/usr/bin/env bash
# Build the pkg/ui Wasm app and prepare native/dist for full-window serving.
# Stages the shared rule engine into the ui-preview workspace, builds with
# the Blood repo's tooling, then rewrites the host page to fill the window.
#
# Machine-local paths come from the environment or .env (see .env.example):
#   BLOOD_REPO      - Blood compiler repo checkout (pkg/ui tooling)
#   BLOOD           - blood binary
#   WASI_SDK        - wasi-sdk prefix (provides wasm-ld)
#   BLOOD_WASM_LD   - wasm-ld binary (overrides $WASI_SDK/bin/wasm-ld)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$ROOT/.env" ]; then . "$ROOT/.env"; fi

BLOOD_REPO="${BLOOD_REPO:-$ROOT/../blood}"
BLOOD="${BLOOD:-$HOME/.blood/bin/blood}"
WASI_SDK="${WASI_SDK:-$HOME/.local/wasi-sdk}"
BLOOD_WASM_LD="${BLOOD_WASM_LD:-$WASI_SDK/bin/wasm-ld}"
STAGE="$BLOOD_REPO/.blood/ui-preview"

mkdir -p "$STAGE/pkg/preview"
cp "$ROOT/server/expert.blood" "$STAGE/pkg/preview/expert.blood"

cd "$BLOOD_REPO"
BLOOD="$BLOOD" \
BLOOD_WASM_LD="$BLOOD_WASM_LD" \
PREVIEW_HEIGHT=1000 \
tools/ui-preview/build.sh "$ROOT/native/projects.blood" "$ROOT/native/dist"

python3 "$ROOT/native/fill_window.py" "$ROOT/native/dist/index.html"
