# Current system requirements baseline

Status: **Implemented and Verified**. This baseline describes current public
open-core behavior, not a production readiness or customer-validation claim.

## 1. Product job and evidence

**Job statement:** When someone needs natural-language rules turned into
conclusions they can inspect, they want deterministic reasoning with a trace to
the supplying facts and rules, so they can explain and trust the result.

Current alternatives include manual reasoning, spreadsheets, other rule
engines, and LLM-only answers. The code and golden fixture support the product
framing; no customer interview or market-validation evidence is recorded here.

**Guiding policy:** keep interpretation and reasoning separate. LLMs may
interpret natural language at the edge, while a pure deterministic engine owns
conclusions and their traces. Therefore the project will not make an LLM the
authority for logical consistency or hide reasoning behind generated text.

## 2. System context and boundaries

| Context | Responsibility | Boundary and integration |
|---|---|---|
| Core reasoning (`app.expert`) | Pure facts, rules, literals, forward/backward chaining, traces, validation, and golden fixtures. | No effects. Workspace member package in `engine/` (`engine/package.blood`), staged into web and native builds. |
| Scenario expectations (`app.scenarios`) | Deterministic derived-fact and goal expectations, traces, findings, and pass results. | Library-only package in `scenarios/`; no HTTP route. Calls the pure engine without mutating input. |
| Projects and state (`app.api`) | HTTP JSON API, project CRUD, scoped snapshots, default-project migration, and static files. | Embeddable library package in `api/` (namespace `app.api`); SQLite (default) and PostgreSQL (via `sql.pg`, `api/pg.blood`) backends with dialect-dispatched schema startup; served by the thin shell in `server/` or any consumer root (see `docs/embedding.md`). |
| AI adapters (`app.api`) | Rule generation, intent parsing, chat, and guided wizard calls. | Mistral is optional and behind `api/ai.blood`; domain code does not depend on a vendor model. |
| Web island (`starter`) | Declarative DOM UI, reducer, async subscriptions, active-project selection, and scoped persistence. | blood-web v4 host dispatch and fetch subscriptions; server persistence by design rather than the runtime's opt-in storage commands. |
| Legacy native (`preview`) | Optional pkg/ui Wasm preview retained for a future native desktop path. | Not served by the API server; state resets on reload. |

Shared kernel types include `Literal`, `Rule`, `Knowledge`, `ChainStep`,
`ProofStep`, `StateSnapshot`, `Project`, and `WizardQA`. Web mirrors preserve
the server JSON shapes. External HTTP, SQLite, Mistral, and browser runtimes
stay outside the pure reasoning context.

## 3. Functional requirements

### Reasoning and scenarios

- **ENG-01 Forward chaining:** derive conclusions to fixpoint in deterministic
  engine order. Facts only grow within a run, so iteration terminates.
- **ENG-02 Backward chaining:** prove goals from facts or rules, detect cycles,
  and return depth-annotated proof traces with fact/rule/cycle/fail steps.
- **ENG-03 Closed-world reasoning:** negative literals hold when their atom is
  not asserted or provable. Non-monotonic behavior is demonstrated by
  `golden_fixture_retracted()`, not by a general `retract` API.
- **ENG-04 Validation:** report duplicate rules, circular dependencies, and
  unreachable conclusions as `ValidationWarning` values. The comment also names
  `unsatisfiable`, but no check currently emits that kind.
- **ENG-05 Golden acceptance fixture:** the umbrella domain has two initial
  facts (`raining`, `going_outside`) and three rules covering a two-level chain
  and a negative condition. Load it with **Load demo** or `GET /fixture/golden`.
  The retracted variant keeps only `going_outside`.
- **SCN-01 Deterministic scenarios:** `run_scenario` compares the exact newly
  derived fact set and independently proved/unproved goals against the base
  knowledge. Results preserve engine order and input immutability. Findings are
  `missing_derived_fact`, `unexpected_derived_fact`, and
  `goal_proof_mismatch`; an empty finding list passes.

### Projects, state, and AI

- **PRJ-01 Project CRUD:** list, get, create (201), update, and delete projects
  with name/status/due. The web form requires a name and uses two clicks for
  delete confirmation.
- **PRJ-02 Scoped snapshots:** `GET/PUT /projects/{id}/state` stores
  `facts`, `rules`, `wizard_intent`, `wizard_filled_slots`, `wizard_history`,
  and `wizard_done`. Unknown projects return 404; missing rows return the empty
  snapshot. Other projects' rows are not read or overwritten.
- **PRJ-03 Startup and migration:** one write transaction creates schema and a
  dedicated Default Project, records `default_project_id` in `app_metadata`,
  and copies legacy `app_state(id = 1)` with conflict-ignore semantics. Retries
  do not overwrite newer state, and injected failure rolls back fully.
- **PRJ-04 Deletion and legacy aliases:** deletion removes only owned state in
  the same transaction. Default deletion also clears metadata and the retained
  legacy row; the next startup creates an empty replacement without touching
  other projects. `GET/PUT /state` remains a server-side legacy alias for that
  default project; the island does not use it.
- **AI-01 Optional assistant configuration:** an empty `MISTRAL_API_KEY`
  returns `MISTRAL_API_KEY not set` from the relevant handlers. A configured
  key enables rule generation, intent parsing, chat, and wizard questions.
- **AI-02 Assistant lifecycle:** chat first decides intent, then
  `generate_ruleset_structured` uses strict JSON schema mode for ruleset
  generation. Client-side actions are limited to `assert_fact`, `run_forward`,
  `prove_goal`, `create_rule`, and `create_ruleset`; display-only chaining and
  proof actions remain available after a failed load.

### Web island

- **UI-01 Shell and projects:** header, theme buttons, toasts, sidebar
  navigation, project create/edit forms, status badges, and two-click deletion.
- **UI-02 Rules workspace:** example and demo rules, condition rows with
  negation, conclusion editing, inline edit/delete, fact assertion, additive
  what-if sandbox, search, validation warnings, forward results, goal proof
  traces, and an SVG rule graph with legend.
- **UI-03 Guided wizard:** intent and total steps, one question per screen,
  progress, text input or option buttons, Back, save and resume, and a done
  screen with answers and engine trace. `wizard_total_slots` is a session-wide
  preference and is not persisted.
- **UI-04 Assistant and batch import:** role-styled chat, client-side action
  execution, and plain-English batch rule import through `POST /chat`.
- **UI-05 Active projects:** session-local selector with first-project
  auto-selection, loading/empty/offline/error states, scoped loads and saves,
  and project-state partitioning on switches. Selection is not persisted across
  reloads.
- **UI-06 Import, export, and history:** export copies the active snapshot JSON
  with a declarative `.Copy` tap. Import validates JSON before applying and
  saving it. Undo/redo stacks are capped at 50 and are partitioned on switches.
- **UI-07 Theme and graph:** Light/Dark buttons use `.DocAttr` with
  `remember: true`; only the theme preference uses `localStorage` key
  `bw:data-theme`. The OKLCH palette (warm red anchor, hue 23 — the Blood
  ecosystem crimson of blood-lang.org and laravelblood.com) is generated by
  the `app.brand` package (`brand/brand.blood`) via `web/build.sh`. The current graph renderer builds SVG as trusted
  markup with escaped labels, provenance colors, dashed negated edges,
  tooltips, and a compact legend.
- **NAT-01 Legacy native preview:** the pkg/ui app remains available for a
  possible native desktop path but is not served by the API server and resets
  state on reload. Its build needs the Blood repo checkout and wasi-sdk paths
  from the environment.

## 4. Nonfunctional requirements

- **Determinism and purity:** the engine and scenario runner have no effects,
  preserve inputs, and produce deterministic ordering and traces.
- **Isolation:** a snapshot is read or written only for the active project.
  Generation identity rejects stale replies after switches. No cross-project
  save path exists.
- **Save ordering:** `save_flights` serializes PUTs per endpoint across
  generations. Mutations during flight set `state_dirty`; a successful reply
  issues one follow-up PUT with the newest snapshot. No ordering is claimed
  across different endpoints.
- **Load safety:** `loading`, `conflict`, and every failed-load status are
  unresolved. Direct and reply-driven snapshot mutations are rejected with
  feedback and PUTs are deferred, preventing saves built from unloaded state.
- **Recovery:** **Retry load** re-issues a failed load without duplicating an
  existing GET and defers behind in-flight PUTs. A switch-back GET also defers
  behind an older PUT. Conflict recovery requires switching away and back;
  there is no in-place conflict retry.
- **Dirty state and switching:** dirty, in-flight, and failed saves require
  confirmation before switching. With no active project, mutations remain local
  and dirty with a visible not-saved notice, and later selection asks before
  clearing them. Failed saves render a persistent sidebar notice.
- **Residual registry limitation:** a request whose reply never arrives keeps
  its `save_flights` entry because there is no timeout/abort cleanup. Later
  saves and switch-back loads to that endpoint remain deferred. This is
  fail-closed and session-bounded, not a cross-project write.
- **Security and privacy:** secrets stay in gitignored environment files and
  must not be printed in docs or logs. The Mistral key is passed as a handler
  parameter rather than read from worker-local env. Trusted SVG injection is an
  XSS surface; labels are escaped, but hosted multi-user sanitization remains a
  candidate, not an implemented guarantee. Upstream crypto/TLS packages are
  pre-alpha and unaudited.
- **Accessibility:** the CSS includes a mobile breakpoint and reduced-motion
  handling. The current contrast smoke measures graph text contrast of at least
  4.94:1 in light mode and 6.437:1 in dark mode, with a minimum label safety
  margin of 3.644px. Rerun it after graph or palette changes.
- **Repository constraints:** `AGENTS.md` files stay at or below 8 KiB with no
  `file:line` refs or broken paths. Blood files stay at or below 800 lines and
  tests remain in sibling `*_tests.blood` files. Generated engine copies,
  palette CSS, and `dist/` output are regenerated rather than hand-edited.
  Machine-local paths and test artifacts stay outside the commit.
- **Verification:** verification is local-only unless the owner separately
  approves CI. Use fresh, uncached tests and independent diff review. Browser
  fixtures are read-only and use external Playwright installations and artifact
  directories.
- **Toolchain:** current lockfiles target Blood `0.0.30` and blood-web
  `5740507f6f6a908740f3d2f03ee45a0842894d33`. The machine default may differ,
  so reproducible commands set `BLOOD_TOOLCHAIN=0.0.30` explicitly. `update.sh`
  updates the compiler and server/web dependencies and can change the machine
  default; it does not upgrade the legacy native path.
- **Public boundary:** this baseline contains no private commercial-wrapper
  plans or identifiers. Public changes and external actions require owner
  approval.

## 5. Acceptance and evidence map

- **Engine package:** 17 tests (`app.expert.*`: unit, property, golden,
  validation). **API library:** 13 SQLite tests + 2 env-gated pg integration
  tests (`api/pg_tests.blood`, gated on `PGHOST`). **Scenarios
  package:** 9 tests (`app.scenarios.*`). **Brand package:** 3 golden tests.
  Workspace-wide `blood test` runs all 44 (pg tests no-op without `PGHOST`).
  Engine, API, and scenario property tests use the `verify` package
  with 200 trials each.
- **Web:** 51 tests total: 25 starter, 8 project-state, 7 persistence, 5 race,
  and 6 failed-load tests. Coverage includes project isolation, stale replies,
  unsaved switches, import/export, no-active-project behavior, rapid mutations,
  initial-load and failed-load gates, A-to-B-to-A saves, reply-driven guards,
  retry, and registry cleanup.
- **Browser:** `browser-smoke.cjs`, `legend-smoke.cjs`, and
  `contrast-smoke.cjs` all report `ok: true` with expected scoped PUTs and zero
  unexpected mutations or console/page/request errors.
- **Builds:** optimized server and web builds pass. The web build reports
  blood-web `5740507f6f6a908740f3d2f03ee45a0842894d33`.
- **Independent review:** implementation and documentation reviews found no
  definite blocker. The never-replying-request limitation remains documented
  rather than solved.

### Coverage limits and open evidence

- `server/ai_tests.blood` contains engine simulations, not live Mistral handler
  tests. Live assistant behavior and provider errors still need explicit
  verification before making stronger claims.
- No test simulates a request that never replies. The registry limitation is
  documented instead of solved.
- One old-generation **Retry load** case and some pending-flag assertions have
  weaker coverage than the main race tests.
- There is no general retraction API and no static SVG export file. The current
  graph renders trusted SVG inline; the pinned runtime's SVG namespace support
  has not been adopted.
- Radio and dropdown are not distinct island renderers; non-text questions use
  option buttons. Documentation must not claim otherwise.
- The effective logging provider is not established by this baseline because
  startup supplies both `std.Log.Null` and `log.Stderr` configuration.
- `web/host/blood-dom.min.js` is present but not referenced by the current host
  page or copied by `build.sh`; whether it is intentionally retained is open.
- The pinned blood-web rev ships opt-in IndexedDB, clipboard, and file commands,
  but Rulewell has no call sites for them and current `dist/` omits the lazy
  `blood-host.min.js` chunk. Adoption needs a new delta, build changes, and
  browser evidence; export separately uses declarative `Tap.Copy`.

## 6. Verification commands

Use the current lockfile toolchain explicitly and force fresh verdicts:

```sh
export BLOOD_TOOLCHAIN=0.0.30
export BLOOD_NO_VERDICT_CACHE=1

(cd engine && blood check && blood test && blood lint && blood lint --dead)
(cd server && blood check && blood test && blood lint && blood lint --dead && blood build --opt z)
cp engine/expert.blood web/expert.blood
(cd web && blood check && blood test && blood lint && ./tools/lint-dead.sh && ./build.sh && node tools/browser-smoke.cjs && node tools/legend-smoke.cjs && node tools/contrast-smoke.cjs)
git diff --check
```

Playwright is supplied externally through `NODE_PATH` and
`PLAYWRIGHT_BROWSERS_PATH`. Artifact directories such as `SMOKE_ARTIFACT_DIR`,
`LEGEND_ARTIFACT_DIR`, and `CONTRAST_ARTIFACT_DIR` must remain outside the
checkout.
