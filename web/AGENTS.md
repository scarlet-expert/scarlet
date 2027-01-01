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
**pinned by `rev`** (currently `8c56caf`, targeting Blood `0.0.28`) and locked
in `package.lock`; `build.sh` vendors the runtime JS from the same rev —
pinning is deliberate (dev HEAD churns fast). Upstream is authoritative (see
`../AGENTS.md`): adapt rather than fork.

## Build, run, dev, test

- **Build**: `./build.sh` — stages `../server/expert.blood`, regenerates
  `host/palette.css` via `tools/palette.py`, vendors the pinned runtime JS into
  `.vendor/` (gitignored), builds `dist/starter.wasm` (wasm32, `--opt z
  --lto full`; needs wasi-sdk's wasm-ld on `PATH` when `WASI_SDK` is set), and
  assembles `dist/` (cleaned first).
- **Run**: `blood run` in `../server/` serves `dist/` at `/static/` on
  http://localhost:8080. State persists via the server API — **v4 has no
  storage/clipboard commands** — through fetch subscriptions
  (`listen`/`Subs.response`), only via the **active project's** endpoints
  (`GET/PUT /projects/{id}/state`; legacy `/state` unused). Selection is
  session-local: the sidebar selector auto-selects the first project on
  mount. Switching clears project-scoped
  client state (facts, rules, wizard transients, assistant drafts/history,
  undo/redo, import buffers, toasts); `wizard_total_slots` (session-wide
  preference) is kept. Stale replies are rejected by **generation identity**
  (`project_gen` per switch, `*_req_gen` on replies); save replies route
  through the `save_flights` registry (see Save model).
- **Save model**: saves are **serialized per endpoint across generations** —
  the `save_flights` registry tracks in-flight PUTs per project through
  switches, so `queue_state_save` issues a PUT only when none is in flight for
  that endpoint; mutations during flight set `state_dirty` and
  `handle_state_saved` issues the follow-up PUT with the newest snapshot on
  reply (within one project an older snapshot cannot land after a newer one;
  no ordering across endpoints). A **load gate** blocks saves built from
  unloaded state: while the load is unresolved — `state_status`
  "loading"/"conflict" or a **failed load** ("offline", "HTTP <code>",
  "error": offline, HTTP error, parse/decode error, timeout) — snapshot-backed
  mutations, direct and reply-driven (fixture/wizard/chat/batch replies), are
  rejected with reload feedback and PUTs deferred until a successful reload
  (sidebar **Retry load** → `RetryStateLoad`, or switch away and back);
  `handle_state_loaded` never applies a snapshot over dirty or in-flight newer
  local state, dropping it visibly ("conflict"). A switch-back GET defers
  behind an older in-flight PUT to the same project. Switching with unsaved
  changes (dirty, in-flight, `save_failed`) asks first; with **no active
  project** mutations stay dirty ("not saved" notice) and later selection asks
  before clearing them. A failed save sets `save_failed`, renders a persistent
  sidebar notice, and blocks silent switches. Residual limitation: a
  never-replying request keeps its `save_flights` entry (no timeout/abort
  cleanup), deferring later saves and switch-back loads to that endpoint.
- **Dev with live reload**: `./dev.sh` — serves `dist/` on :8081 via
  `tools/serve.mjs`, rebuilds on change, browsers auto-reload.
- **Tests**: `blood test` — v4 `web.TestApp` harness (`TestApp.new(app(), ())`,
  `send`, `reply_text`/`reply_json`/`reply_error`, `tick`, `render_html`,
  `fetches`/`pending_fetches`), no browser needed. On a clean checkout,
  `cp ../server/expert.blood expert.blood` first; `./build.sh` stages it.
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
  reports seven web-local shared-engine definitions; changing that needs
  production callers, not removals or broad allow rules.
- The `bw_call` export in `starter.blood` is the island host contract
  (`web.host.dispatch(app(), …)`); the host page is `host/index.html`
  (`data-bw-*` attributes plus `blood-tap.min.js`/`blood-boot.min.js`).
- **Language notes (Blood 0.0.28)** — see `../AGENTS.md` Conventions; web:
  views don't keep buffers alive (`.to_owned()`/`.to_vec()`), fallible std ops
  raise (`??`/`try`/`catch`; `reply.json<T>()`), `mut`/`move` required at call
  sites, `let mut` removed, quotes inside `${…}` unescaped.

## Theming and palette

- **Theming**: `data-theme` on `<html>`, persisted by v4 taps under
  `localStorage["bw:data-theme"]` (`Tap.DocAttr` on the header Light/Dark
  buttons); `host/index.html`'s no-FOUC init script reads it.
- **Palette**: `tools/palette.py` generates `host/palette.css` from scarlet
  (hue 25), triadic semantic hues, and warm neutrals (hue 70) — graph fills
  `--graph-fact/derived/derivable/unknown` plus `-text` vars. Edit
  `BASE_HUE`/`TOKENS` and rebuild; never edit `host/palette.css` by hand.
- **Rule graph**: the v4 runtime has no SVG-namespace element op, so
  `draw.blood` builds the graph as trusted SVG markup injected with
  `v.html(web.Html.trusted(…))`.
