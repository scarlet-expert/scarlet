# Web UI (`web/`) — blood-web v4 island

A blood-web **v4** island package: `package.blood` plus `model.blood`,
`reduce.blood` (reducer), `actions.blood` (side-effecting actions),
`draw.blood`, `starter.blood`, `kit.blood`, `project_state.blood`
(active-project selection and scoped-state handlers) — namespaces
`starter`/`starter.kit`, files ≤ 800 lines per the upstream CI invariant.
Declarative DOM views via `pkg/web` (v4 named-arg API), single `bw_call`
export; runtime JS vendored into `dist/` by `build.sh`; styles in
`host/app.css`. Overview and quick commands: `../AGENTS.md`.

## Skills — consult before editing island code

- **blood-web** (user-level Vibe skill): v4 island anatomy, `web.View` API,
  wasm build + `data-bw-*` hosting, `TestApp` tests. **blood** (compiler-repo
  skill): syntax, stdlib, pitfalls; offline `blood guide`. See `../AGENTS.md`.

## Dependency

`web` comes from `github.com/anomalyco/blood-web` via `package.blood`,
**pinned by `rev`** (`5740507f6f6a908740f3d2f03ee45a0842894d33`, targeting
Blood `0.0.30`) and locked in `package.lock`; `build.sh` vendors the runtime JS
from the same rev. `motion` locks to Blood tag `v0.0.30`. Pinning is deliberate
(dev HEAD churns fast). Upstream is authoritative (see `../AGENTS.md`): adapt
rather than fork. The machine default may differ, so set
`BLOOD_TOOLCHAIN=0.0.30` explicitly for reproducible checks.

## Build, run, dev, test

- **Build**: `./build.sh` — stages `../engine/expert.blood`, regenerates
  `host/palette.css` + `host/logo*.svg` from the `app.brand` package via
  `blood run app.shell.gen.main` (run from the repo root), clones the pinned rev into
  `.vendor/` (gitignored), copies `blood-boot.min.js`, `blood-net.min.js`, and
  `blood-tap.min.js` into `dist/`, builds `dist/starter.wasm` (wasm32, `--opt z
  --lto full`; needs wasi-sdk's wasm-ld on `PATH` when `WASI_SDK` is set), and
  assembles `dist/` (cleaned first).
- **Run**: `blood run` in `../server/` serves `dist/` at `/static/` on
  http://localhost:8080. State persists via the server API by design through
  fetch subscriptions (`listen`/`Subs.response`), only via the **active
  project's** endpoints (`GET/PUT /projects/{id}/state`; legacy `/state`
  unused). The pinned package ships opt-in IndexedDB, clipboard, and file
  commands; Rulewell persistence does not use them. The current build omits the
  lazy `blood-host.min.js` chunk. `on_mount` fetches
  `/projects`; auto-selection then loads scoped state through `switch_project`
  and `listen`. Selection is session-local; switching clears project-scoped
  client state (facts, rules, wizard transients, assistant drafts/history,
  undo/redo, import buffers, toasts); `wizard_total_slots` (session-wide
  preference) is kept. Stale replies are rejected by **generation identity**
  (`project_gen` per switch, `*_req_gen` on replies); save replies route
  through the `save_flights` registry (see Save model).
- **Save model**: `save_flights` serializes PUTs **per endpoint across
  generations**, including switch-back GETs behind an older PUT; mutations
  during flight set `state_dirty`, and the reply sends the newest snapshot (no
  ordering across endpoints). Unresolved loads (`loading`, `conflict`, or
  failed `offline`/`HTTP <code>`/`error`, including parse/decode errors and
  timeouts) gate direct and reply-driven snapshot-backed mutations and defer
  PUTs; **Retry load** (`RetryStateLoad`) or switch away/back recovers. Loaded
  snapshots never overwrite dirty or in-flight newer state; they become a
  visible `conflict`. Dirty/in-flight/failed-save switches ask first;
  no-active-project mutations stay local and dirty. Failed saves show a
  persistent notice and block silent switches. Residual: never-replying
  requests retain registry entries and defer later saves/loads to that endpoint
  (fail-closed, session-bounded). Full acceptance map:
  `../specs/baseline/current-system.md`.
- **Dev with live reload**: `./dev.sh` — serves `dist/` on :8081 via
  `tools/serve.mjs`, rebuilds on change, browsers auto-reload.
- **Tests**: `blood test` — v4 `web.TestApp` harness (`TestApp.new(app(), ())`,
  `send`, `reply_text`/`reply_json`/`reply_error`, `tick`, `render_html`,
  `fetches`/`pending_fetches`), no browser needed. On a clean checkout,
  `cp ../engine/expert.blood expert.blood` first; `./build.sh` stages it.
  `starter_tests.blood`: project CRUD, rules, wizard, assistant, settings.
  `project_state_tests.blood`: selection (isolation, stale-reply rejection,
  unsaved-switch confirmation, import/export scoping, offline/error states,
  content partitioning). `persistence_tests.blood`: the save model (wizard
  intent/start/Back persistence, serialized rapid-save ordering, save-failure
  and project-switch cases, no-active-project tracking, `wizard_total_slots`).
  `race_tests.blood`: race regressions (initial-load mutation gate, load-reply
  reconciliation, A→B→A PUT overlap, varied reply order).
  `failed_load_tests.blood`: the failed-load gate (offline/HTTP 500/
  malformed-200/timeout blocking, reply-driven guards, retry reload, switch
  round-trip, registry cleanup).
- **Browser smoke**: after `./build.sh`, `node tools/browser-smoke.cjs` with
  `playwright` resolvable. Port-0 read-only server, two-project fixtures
  (`/projects` plus distinct `GET /projects/1|2/state`; legacy `/state`
  unserved, fails the run if requested); checks rendering, auto-selection,
  scoped state swaps, and console/page/request errors. `NODE_PATH` locates
  external Playwright; `SMOKE_CHROMIUM_EXECUTABLE` picks a Chromium binary;
  `SMOKE_ARTIFACT_DIR` is the artifact dir.
- **Legend smoke**: local-only; `node tools/legend-smoke.cjs`. Checks demo
  legend geometry against a port-0 mock with one-project scoped fixtures; the
  demo save is validated as `PUT /projects/1/state` (legacy `/state` unserved).
  `LEGEND_ARTIFACT_DIR` is the report dir.
- **Contrast smoke**: local-only; `node tools/contrast-smoke.cjs`. Checks both
  themes, WCAG ratios, and SVG label fit against the same scoped fixtures.
  `CONTRAST_ARTIFACT_DIR` is the report dir.
- **Dead-code reachability**: `./tools/lint-dead.sh` declares the four shared
  engine entry APIs used by other packages (`forward_chain_traced`,
  `prove_goal`, `golden_fixture`, `golden_fixture_retracted`) via `--entry` —
  the verification baseline, not a suppression. Bare `blood lint --dead` still
  reports web-local shared-engine definitions; changing that needs production
  callers, not removals or broad allow rules.
- The `bw_call` export in `starter.blood` is the island host contract
  (`web.host.dispatch(app(), …)`); the host page is `host/index.html`
  (`data-bw-*` attributes plus `blood-tap.min.js`/`blood-boot.min.js`).
- **Language notes (Blood 0.0.30)** — use the installed toolchain's
  `share/skill/SKILL.md` plus live `blood guide`/`blood map` queries. Views need
  `.to_owned()`/`.to_vec()`; fallible calls need `??`/`try`/`catch` (prefer
  `reply.json<T>()`); `mut`/`move` are required at call sites; `let mut` is
  removed; quotes inside `${…}` are unescaped. Requirements workflow:
  `../specs/README.md`.

## Theming and palette

- **Theming**: `data-theme` on `<html>`, persisted by v4 taps under
  `localStorage["bw:data-theme"]` (`Tap.DocAttr` on the header Light/Dark
  buttons); `host/index.html`'s no-FOUC init script reads it.
- **Palette**: `app.brand` (`../brand/brand.blood`) is the single source of
  truth — warm red anchor (hue 23, the blood-lang.org/laravelblood.com
  crimson), triadic semantic hues, warm neutrals (hue 68); graph fills
  `--graph-fact/derived/derivable/unknown` plus `-text` vars. Edit
  `BASE_HUE`/token table there and rebuild; never hand-edit `host/palette.css`
  or `host/logo*.svg` (logos generated but committed for the README image).
- **Rule graph**: `draw.blood` currently injects trusted SVG markup with
  `v.html(web.Html.trusted(…))`. The pinned runtime also includes SVG namespace
  handling; migrating the renderer is separate work with its own tests.
