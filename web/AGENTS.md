# Web UI (`web/`) — blood-web v4 island

The current web UI: a blood-web **v4** island package (`package.blood` +
`model.blood`/`reduce.blood`/`actions.blood`/`draw.blood`/`starter.blood`/
`kit.blood`, namespaces `starter` and `starter.kit`; `reduce.blood` holds the
`on`/`on_mount`/`listen` reducer, `actions.blood` the side-effecting actions
and engine-boundary conversions — files stay ≤ 800 lines per the upstream CI
invariant). Declarative DOM views via `pkg/web`
(`View<Msg>`, `App`/`on`/`listen`/`draw`, single `bw_call` export) — real
selectable DOM text, no canvas. Zero user-written JS; the framework runtime
(`blood-boot.min.js`, `blood-net.min.js`, `blood-tap.min.js`) is vendored into
`dist/` by `build.sh` from a pinned checkout in `.vendor/`. Project overview
and quick commands: `../AGENTS.md`.

## Skills — consult before editing island code

- **blood-web**: the blood-web skill, installed as a user-level Vibe skill —
  v4 island anatomy (`App`/`State`/`Msg`/`on`/`listen`/`draw` + `bw_call`
  export), `web.View` API cheatsheet, package manifest with the `web` Git dep,
  wasm build + `data-bw-*` host-page hosting, `TestApp` browserless tests.
  Upstream: `github.com/anomalyco/blood-web` (`dev` branch; `examples/crud/`
  is the full reference app — same file layout as this package).
- **blood**: the Blood language skill, shipped with the compiler repo
  (`anomalyco/blood`, `skills/blood/SKILL.md`) — syntax, stdlib signatures,
  pitfalls. Offline: `blood guide`, `blood guide std`, `blood guide list`.

## Component kit

`kit.blood` (namespace `starter.kit`) — small pure helpers (`status_tone`).
Most view code lives directly in `draw.blood` using the v4 named-arg API
(`v.div(class: "x") { … }`, `v.button(key, text, msg, class:, label:)`,
`v.field(key, label, value, name:, placeholder:, kind:) { move val => .Msg(move val) }`).
Shared `labeled_field` rows (visible label + bare input) live in `draw.blood`.
Styles for these classes live in `host/app.css`.

## Dependency

`web` comes from `github.com/anomalyco/blood-web` via `package.blood`,
**pinned by `rev`** (currently `8c56caf`, targeting Blood `0.0.28`) and
locked in `package.lock`. Pinning is deliberate: dev HEAD churns fast (the
island contract was renamed several times during the v4 spike — Part→App,
abi.serve→host.dispatch, key-fetch→Request/Query/Subs). Repin deliberately
when upgrading; `build.sh` vendors the runtime JS from the same rev.
Upstream changes are authoritative (see `../AGENTS.md` Conventions): adapt to
them rather than forking to preserve old APIs. blood-web is pre-alpha.

## Build, run, dev, test

- **Build**: `./build.sh` — stages `../server/expert.blood`, regenerates
  `host/palette.css` via `tools/palette.py`, vendors the pinned rev's runtime
  JS into `.vendor/` (gitignored), builds `dist/starter.wasm`
  (`blood build starter.bw_call --emit cdylib --target wasm32-unknown-unknown
  --opt z --lto full`, needs wasm-ld from wasi-sdk), and assembles `dist/`
  (wasm + `host/` assets + `blood-boot/net/tap.min.js`). Adds `WASI_SDK/bin`
  to `PATH` when `WASI_SDK` is set (`.env` or environment). Cleans `dist/`
  first.
- **Run**: `blood run` in `../server/` serves `dist/` at `/static/` on
  http://localhost:8080; or serve `dist/` with any static file server (API
  calls need the Blood server). State persists to SQLite via the server API
  (`GET/PUT /state`, `/projects` CRUD) — **v4 has no storage/clipboard
  commands**, so persistence is server-side through fetch subscriptions
  (`listen`/`Subs.response`). The island loads state on mount via `on_mount`.
- **Dev with live reload**: `./dev.sh` — serves `dist/` on :8081 via the
  vendored `tools/serve.mjs` and rebuilds on change; browsers auto-reload.
  (Full state-preserving HMR comes from upstream `pkg/web/dev` +
  `js/blood-dev.js`; not wired here yet.)
- **Tests**: `blood test` in this directory — v4 `web.TestApp` harness
  (`TestApp.new(app(), ())`, `send`, `reply_text`/`reply_json`/`reply_error`,
  `tick` for timers, `render_html`, `fetches`/`pending_fetches`), no browser
  needed. On a clean checkout, run `cp ../server/expert.blood expert.blood`
  before direct checks/tests/lint; `./build.sh` already stages it.
  `starter_tests.blood` covers all journeys with simulated replies.
- **Browser smoke**: after `./build.sh`, run `node tools/browser-smoke.cjs`
  with `playwright` resolvable and Chromium installed. The script starts a
  port-0, read-only server with empty `/projects` and `/state` GET fixtures;
  it checks initial rendering, Projects/Rules navigation, successful initial
  GETs, and console/page/request errors without touching a dev server or user
  data. Install Playwright outside the checkout and set `NODE_PATH` when needed;
  `SMOKE_CHROMIUM_EXECUTABLE` can select an existing local Chromium binary.
  Set `SMOKE_ARTIFACT_DIR` to an external directory for failure screenshots
  and JSON reports; no artifacts are written to the repository by default.
- **Legend smoke**: local-only verification; after `./build.sh`, run
  `node tools/legend-smoke.cjs` with external Playwright. It checks demo
  legend geometry against a port-0 mock. `LEGEND_ARTIFACT_DIR` optionally
  names an external report/screenshot directory.
- **Contrast smoke**: local-only; after `./build.sh`, run
  `node tools/contrast-smoke.cjs` with external Playwright. It checks both
  themes, WCAG ratios, and SVG label fit. `CONTRAST_ARTIFACT_DIR` optionally
  names an external report/screenshot directory.
- **Dead-code reachability**: `./tools/lint-dead.sh` declares the four shared
  engine entry APIs used by other packages (`forward_chain_traced`,
  `prove_goal`, `golden_fixture`, and `golden_fixture_retracted`) with Blood's
  targeted `--entry` option. This is the local verification baseline, not a
  suppression. Bare
  `blood lint --dead` still reports seven web-local shared-engine definitions;
  changing that default needs production callers or allowed manifest-level
  configuration, not API removal or a broad allow rule.
- The `bw_call` export in `starter.blood` is the island host contract
  (`web.host.dispatch(app(), …)`); the host page is `host/index.html` with
  `data-bw-island`/`data-bw-src`/`data-bw-props`/`data-bw-feat` attributes and
  module scripts for `blood-tap.min.js` + `blood-boot.min.js`.
- **Language notes (Blood 0.0.28)** — see `../AGENTS.md` Conventions for the
  full list; web-relevant ones: views don't keep buffers alive (`.to_owned()` /
  `.to_vec()`, hoist interpolated strings into locals before `view str`
  fields), fallible std ops raise (`??`/`try`/`catch`; `reply.json<T>()` for
  fetch replies), `mut`/`move` required at call sites, `let mut` removed,
  quotes inside `${…}` unescaped. The user-level `blood-web` Vibe skill was
  refreshed to v4 on 2026-12-30 (it previously described the v1 API).

## Theming and palette

- **Theming**: `data-theme` on `<html>`, persisted by v4 taps under
  `localStorage["bw:data-theme"]` (`Tap.DocAttr { name: "data-theme",
  value:, remember: true }` on the header Light/Dark buttons; zero WASM).
  The no-FOUC init script in `host/index.html` reads that key.
- **Palette**: `tools/palette.py` generates `host/palette.css` from scarlet
  (hue 25), triadic semantic hues, and warm neutrals (hue 70). Graph fills:
  `--graph-fact`, `--graph-derived`, `--graph-derivable`, `--graph-unknown`;
  text: `--graph-fact-text`, `--graph-derived-text`,
  `--graph-derivable-text`, `--graph-unknown-text`; also `--graph-edge` and
  `--graph-node-stroke`. Edit `BASE_HUE`/`TOKENS` and rebuild. `on_accent`
  is white in light mode and dark scarlet-black in dark mode. `app.css`
  contains shape/type tokens and `var()` color references.
- **Rule graph**: the v4 runtime has no SVG-namespace element op, so
  `draw.blood` builds the graph as trusted SVG markup and injects it with
  `v.html(web.Html.trusted(…))` (the HTML parser creates proper SVG elements).
  A proper SVG element op upstream would be a candidate contribution.
