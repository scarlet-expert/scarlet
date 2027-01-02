# Server package — HTTP+SQLite API

HTTP+SQLite JSON API (`main.blood` + topic modules, namespace `app`). The pure
propositional rule engine lives in `../engine/` (namespace `app.expert`).
Project overview and quick commands: `../AGENTS.md`. Web UI: `../web/AGENTS.md`.
Legacy pkg/ui: `../native/AGENTS.md`. Requirements and acceptance baseline:
`../specs/README.md` and `../specs/baseline/current-system.md`.

This is a Blood package (`package.blood` + `.blood` files) and a member of the
root workspace (`../workspace.blood`, members `engine` + `server`); grants,
`package.lock`, and `blood-lint.json` live at the repo root.

## Skills — consult before writing Blood code

- **blood**: the Blood language skill, shipped with the compiler repo (`anomalyco/blood`, `skills/blood/SKILL.md`) — write/not-write syntax table, stdlib signatures, pitfalls, CLI reference. References and examples ship in that repo (`references/`, `examples/`, `pkg/ui/examples/`, `tools/ui-preview/`). Offline equivalents: `blood guide` (syntax/laws), `blood guide std` (typed stdlib signatures), `blood guide list` (all topics), `blood guide ui` for `pkg/ui`.
- **blood-web**: the blood-web skill, installed as a user-level Vibe skill — island anatomy, `web.View` API, wasm build + hosting. Upstream: `github.com/anomalyco/blood-web` (`dev` branch).

## Workflow

- Run `blood check` and `blood test` after edits; finish with `blood lint`,
  `blood lint --dead`, and `blood build --opt z`.
- Before writing reusable helpers: `blood pkg search <kw>` and `blood map --sig 'std.*<kw>*'`.
- Upgrade compiler + server/web dependencies + verify: `../update.sh` (project
  root; `./update.sh` from there). It can change the machine-wide default
  toolchain and does not upgrade legacy native; set `BLOOD_TOOLCHAIN=0.0.30`
  explicitly for reproducible checks.

## API server

| File | Responsibility |
|---|---|
| `main.blood` | `Projects` service routes, layer wrappers, schema startup, and `main` |
| `model.blood` | Project and AI API models plus `ProjectError` |
| `static.blood` | Static-file validation, content types, and loading |
| `projects.blood` | SQLite project CRUD and transactional dependent-state cleanup |
| `state.blood` | `StateSnapshot` and project-scoped persistence |
| `project_state.blood` | Schema startup, default-project metadata, and legacy migration |
| `scenarios.blood` | Deterministic scenario expectations, traces, findings, and pass results |
| `ai.blood` | Mistral wire types and rule, intent, chat, and wizard handlers |

- Routes: `/` → 303 redirect to `/static/index.html`; `/static/{file}` serves
  `../web/dist` (`STATIC_ROOT`, relative to this directory); `/favicon.ico` → 204.
- `/projects` JSON CRUD (GET/POST/PUT/DELETE, `/projects/{id}`) over SQLite
  (`projects.db`, table `projects(id, name, status, due)`). Deletion explicitly
  removes only that project's `project_state` row in the same transaction. Deleting
  the default also removes its metadata and retained legacy row; the next startup
  creates an empty replacement without touching other projects.
- `/projects/{id}/state` GET/PUT — isolated state snapshots (table
  `project_state(project_id, snapshot)`). Unknown IDs return 404; a project with
  no row returns the empty `StateSnapshot` default.
- `/state` GET/PUT — legacy aliases for the dedicated `Default Project`. Its ID
  is stored in `app_metadata(key, value)` under `default_project_id`, not inferred
  from its mutable name. Startup transactionally creates the default and copies
  legacy `app_state(id = 1)` with conflict-ignore semantics, so retries never
  overwrite newer project state. The island fetches `/projects` on mount;
  auto-selection then loads scoped state through `switch_project` and `listen`.
- `/wizard` POST — guided interview turn. Accepts facts, rules, history, answer;
  runs forward chaining with trace; returns next question via Mistral.
- `/chat` POST — conversational assistant. Two-step lifecycle: step 1 is
  conversational (LLM decides intent), step 2 uses strict JSON schema mode
  (`generate_ruleset_structured`) for ruleset generation.
- `/intent/parse` POST — NLU classification with optional custom intent schema.
- `/rules/generate` POST — single rule generation from natural language.
- `/fixture/golden` GET — returns the golden acceptance test fixture.
- Scenario API is library-only through `app.scenarios`; there is no HTTP route.
- `ProjectError` enum implements `http.Status` (NotFound→404, Storage→500).
- Logging configuration includes both `std.Log.Null` and `log.Stderr`; do not
  assume a specific effective provider without checking startup.
  The Mistral API key is read once at startup (main thread) and passed to the
  layer as a parameter — `std.sys.Env` is not shareable in worker threads.
- Mistral calls use `ClientTimeout.streaming()` and `max_tokens: 4096`.
  `MISTRAL_API_KEY` is optional; an empty key returns exactly
  `MISTRAL_API_KEY not set`.
- Run: `blood run` → http://localhost:8080 (UI + API on one URL).
- Tests: sibling topic files cover projects, project state, static files, legacy
  state, AI simulations, and scenarios. `blood test` covers the whole workspace
  (39 tests: 22 server + 17 engine); scope with `-k`, e.g.
  `blood test -k app.scenarios`.
  `ai_tests.blood` contains engine simulations, not live Mistral handler tests.

## Rule engine (`../engine/`)

- `../engine/expert.blood` (package `app.expert`, workspace member) — pure
  propositional rule engine. No effects. Closed-world negation.
- Forward chaining: `forward_chain` (fixpoint) and `forward_chain_traced`
  (returns `Vec<ChainStep>` for observability).
- Backward chaining: `prove_goal` (cycle detection) and `prove_goal_traced`
  (returns `Vec<ProofStep>` with depth-annotated proof path).
- Validation: `validate_rules` detects circular dependencies, unreachable
  conclusions, and duplicate rules. Returns `Vec<ValidationWarning>`.
- Golden fixture: `golden_fixture()` — umbrella domain, 2 facts and 3 rules;
  `golden_fixture_retracted()` keeps only `going_outside` for the dry variant.
  There is no general retract API; non-monotonic behavior uses this fixture and
  closed-world negation.
- Tests: `../engine/expert_tests.blood` — unit, property (`verify`, 200 trials
  each), golden fixture acceptance (forward, backward, retracted variant), and
  validation; run with `blood test -k app.expert`.
- Deterministic scenarios: `scenarios.blood` (`app.scenarios`) checks exact
  derived sets, goals, findings, traces, and input immutability;
  `scenario_tests.blood` covers the library-only API.
- The Rules screens in both Wasm UIs let non-technical users build rules in
  plain language; they use this engine. `../web/build.sh` and
  `../native/build.sh` stage a fresh copy of `../engine/expert.blood` at build
  time (single source of truth stays in `../engine/`).
