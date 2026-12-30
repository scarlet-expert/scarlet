# Web UI (`web/`) — blood-web island

The current web UI: a blood-web island package (`package.blood` + `model.blood`/`reduce.blood`/`draw.blood`/`starter.blood`/`kit.blood`, namespaces `starter` and `starter.kit`). Declarative DOM views via `pkg/web` (`View<Msg>`, `on` reducer, `IslandHost`) — real selectable DOM text, no canvas. Zero user-written JS; the framework runtime `blood-dom.min.js` is vendored in `host/`. Project overview and quick commands: `../AGENTS.md`.

## Skills — consult before editing island code

- **blood-web**: the blood-web skill, installed as a user-level Vibe skill — island anatomy (`State`/`Msg`/`on`/`draw` + `bw_*` exports), `web.View` API cheatsheet, package manifest with the `web` Git dep, wasm build + `mountWasm` hosting, browserless tests. Upstream: `github.com/anomalyco/blood-web` (`dev` branch; `examples/crud/` is the full reference app).
- **blood**: the Blood language skill, shipped with the compiler repo (`anomalyco/blood`, `skills/blood/SKILL.md`) — syntax, stdlib signatures, pitfalls.

## Component kit

`kit.blood` (namespace `starter.kit`) — DOM helpers over `web.View<Msg>`: `button`/`small_button` (Primary/Secondary/Danger/Ghost), `text_field`, `checkbox`, `card`, `nav_button`, `badge` (status tones), `section_title`. Styles for these classes live in `host/app.css`. Kit functions are generic over `Msg`: use `open`/`close` instead of trailing closures when moving `msg` into event bindings, and declare `move msg: Msg` params.

## Dependency

`web` comes from `github.com/anomalyco/blood-web` (branch `dev`, path `pkg/web`) via `package.blood`; pinned in `package.lock`. blood-web is pre-alpha — no dev server or HMR; the app is a static site.

## Build, run, dev, test

- **Build**: `./build.sh` — stages `../server/expert.blood`, regenerates `host/palette.css` via `tools/palette.py`, builds `dist/starter.wasm` (`blood build starter.root --emit cdylib --target wasm32-unknown-unknown --opt z`, needs wasm-ld from wasi-sdk), and assembles `dist/` (wasm + `host/` assets). Adds `WASI_SDK/bin` to `PATH` when `WASI_SDK` is set (`.env` or environment).
- **Run**: `blood run` in `../server/` serves `dist/` at `/static/` on http://localhost:8080; or serve `dist/` with any static file server. State persists to SQLite via `GET/PUT /state` and localStorage as a write-through cache. The island loads state on mount.
- **Dev with live reload**: `./dev.sh` — serves `dist/` on http://localhost:8081 via blood-web's preview server (vendored `tools/serve.mjs`, `--dev` mode) and rebuilds on any Blood-source or host-asset change (polling watcher, no fswatch needed). Browsers auto-reload; CSS is hot-swapped without reload. Blood changes mean a full page reload — blood-web has no state-preserving HMR.
- **Tests**: `blood test` in this directory (reducer + view-render tests, no browser needed).
- The `bw_*` exports in `starter.blood` are the island host contract; `bw_root` is a self-test entry.

## Theming and palette

- **Theming**: blood-web convention — `data-theme` on `<html>` persisted in `localStorage["bw-theme"]`. The header Theme button uses `v.client_theme_toggle()` (no WASM roundtrip); the no-FOUC init script is in `host/index.html`.
- **Palette**: `tools/palette.py` generates `host/palette.css` from a **triadic color-theory scheme** in OKLCH, anchored on **scarlet (hue 25) with warm-linen neutrals (hue 70)**. Hues: +120 = 145 success green (complementary), +240 = 265 info violet-blue (triad), -10 = 15 danger crimson (cooler/darker red, distinguished from scarlet by temperature and lightness), +40 = 65 warning amber (analogous), +45 = 70 warm linen neutrals. Graph-specific tokens: `--graph-fact` (violet-blue), `--graph-derived` (green), `--graph-derivable` (amber), `--graph-unknown` (warm gray), `--graph-edge`, `--graph-node-stroke`, `--graph-node-text`. Re-theme by editing `BASE_HUE`/`TOKENS` in the generator; `build.sh` regenerates and copies it. Note: `on_accent` is white in light mode but dark scarlet-black in dark mode — bright dark-mode accents need a dark foreground for contrast. `app.css` contains only shape/type tokens plus `var()` color references.
