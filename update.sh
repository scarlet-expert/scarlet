#!/bin/sh
# Upgrade all dependencies in one step: Blood compiler, then package deps in
# server/ and web/, then verify everything still checks, tests, and builds.
#
# Safe to re-run; each step reports what changed. If a compiler upgrade breaks
# `blood check`, the code needs migration first — review with
# `blood rewrite --to X.Y.Z` (do not auto-apply rewrites).
set -eu
cd "$(dirname "$0")"

export PATH="$HOME/.blood/bin:$PATH"
# Allow non-interactive toolchain download/switch (agents and CI have no terminal).
export BLOOD_TOOLCHAIN_AUTO=1

echo "== Blood compiler =="
blood update

echo "== workspace package deps =="
(cd server && blood pkg update && blood pkg lock)

echo "== web package deps (blood-web dev branch) =="
(cd web && blood pkg update && blood pkg lock)

echo "== verify: workspace =="
(cd server && blood check && blood test)

echo "== verify: web =="
(cd web && cp ../engine/expert.blood expert.blood && blood check && blood test)

echo "== rebuild web island =="
./web/build.sh

echo "All dependencies upgraded and verified."
# Note: native/ builds use a Blood repo checkout directly (pkg/ui tooling),
# configured via BLOOD_REPO in .env — a separate checkout, not a package dep.
