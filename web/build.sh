#!/bin/sh
# Build the blood-web island and assemble a static site in dist/.
# Serve dist/ with any static file server, e.g.:
#   python3 -m http.server 8080 -d dist
#
# Machine-local toolchain paths come from the environment or .env
# (see .env.example): WASI_SDK - wasi-sdk prefix providing wasm-ld.
set -eu
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"
if [ -f "$ROOT/.env" ]; then . "$ROOT/.env"; fi

# Stage the pure shared engine (single source of truth: ../server/expert.blood).
cp ../server/expert.blood expert.blood

export PATH="$HOME/.blood/bin:$PATH"
if [ -n "${WASI_SDK:-}" ]; then export PATH="$WASI_SDK/bin:$PATH"; fi

mkdir -p dist
python3 tools/palette.py
blood build starter.root -o dist/starter.wasm --emit cdylib --target wasm32-unknown-unknown --opt z

cp host/index.html host/app.css host/palette.css host/blood-dom.min.js dist/
cp host/*.svg dist/ 2>/dev/null || true
echo "Built dist/ - serve it with any static file server."
