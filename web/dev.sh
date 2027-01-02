#!/bin/sh
# Dev server with live reload for the blood-web island.
#
# - Serves web/dist on http://localhost:8081 using blood-web's preview
#   server (vendored at tools/serve.mjs) in --dev mode: browsers connected to
#   the page reload automatically when dist/ changes; CSS changes are
#   hot-swapped without a reload.
# - Watches the Blood sources and host assets; on change it reruns build.sh,
#   which rebuilds dist/starter.wasm and refreshes the static assets.
#   A Blood change means a full page reload (blood-web has no HMR);
#   the island's in-memory state resets, which is fine for a demo.
#
# Stop with Ctrl-C. For the non-reloading app server see app/ (blood run, :8080).
set -u
cd "$(dirname "$0")"

PORT=8081

./build.sh || exit 1

bun tools/serve.mjs dist "$PORT" --dev &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null' EXIT INT TERM

echo "Dev server: http://localhost:$PORT (live reload on)"
echo "Watching Blood sources and host assets; rebuilding on change."

# Glob all package sources plus host assets and the shared engine; the staged
# web/expert.blood copy is excluded (never edit it directly).
snapshot() {
    ls ./*.blood ./host/* ./tools/palette.py ../engine/expert.blood 2>/dev/null | grep -v '^\./expert\.blood$' | xargs md5 -q 2>/dev/null
}

last=$(snapshot)
while true; do
    sleep 1
    current=$(snapshot)
    if [ "$current" != "$last" ]; then
        last=$current
        echo "change detected, rebuilding..."
        if ./build.sh >/dev/null 2>&1; then
            echo "rebuilt"
        else
            echo "build failed - keeping previous build"
        fi
    fi
done
