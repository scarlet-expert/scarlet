#!/bin/sh
# Build the Rulewell island (blood-web v4) and assemble a static site in dist/.
# Serve dist/ with any static file server, e.g.:
#   python3 -m http.server 8080 -d dist
# or use the API server: cd ../server && blood run (serves dist/ at /static/).
#
# Machine-local toolchain paths come from the environment or .env
# (see .env.example): WASI_SDK - wasi-sdk prefix providing wasm-ld.
set -eu
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"
if [ -f "$ROOT/.env" ]; then . "$ROOT/.env"; fi

# Stage the pure shared engine (single source of truth: ../engine/expert.blood).
cp ../engine/expert.blood expert.blood

export PATH="$HOME/.blood/bin:$PATH"
if [ -n "${WASI_SDK:-}" ]; then export PATH="$WASI_SDK/bin:$PATH"; fi

# Vendor the pinned blood-web rev's runtime JS. The package cache ships .blood
# only, not js/, so keep a shallow git checkout at the pinned rev in gitignored
# .vendor/ and copy the runtime files from there. Fetch missing pins on demand;
# builds stay offline when the pinned commit is already cached.
WEB_REV=$(grep -A6 'name: "web"' package.blood | grep -o 'rev: "[a-f0-9]*"' | cut -d'"' -f2)
VENDOR=.vendor/blood-web
if [ ! -d "$VENDOR/.git" ]; then
  rm -rf "$VENDOR"
  mkdir -p .vendor
  git clone --quiet --depth 50 https://github.com/anomalyco/blood-web.git "$VENDOR"
fi
if ! git -C "$VENDOR" cat-file -e "$WEB_REV^{commit}" 2>/dev/null; then
  git -C "$VENDOR" fetch --quiet --depth 1 origin "$WEB_REV"
fi
git -C "$VENDOR" checkout --quiet "$WEB_REV"

rm -rf dist
mkdir -p dist
# Regenerate palette.css + logo SVGs from the app.brand package (single source
# of truth). Runs from the repo root; writes web/host/{palette.css,logo.svg,logo-header.svg}.
(cd "$ROOT" && blood run app.shell.gen.main)
blood build starter.bw_call -o dist/starter.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full

cp host/index.html host/app.css host/palette.css dist/
cp host/*.svg dist/ 2>/dev/null || true
# v4 runtime JS (framework-shipped): boot (+core folded), lazy net chunk, Tier 1 taps.
cp "$VENDOR/js/blood-boot.min.js" "$VENDOR/js/blood-net.min.js" "$VENDOR/js/blood-tap.min.js" dist/
echo "Built dist/ (blood-web v4 @ $WEB_REV) - serve dist/ with any static file server."
