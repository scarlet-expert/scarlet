# Server package — API + rule engine

HTTP+SQLite JSON API (`main.blood` + topic modules, namespace `app`) and the pure
propositional rule engine (`expert.blood`, namespace `app.expert`). Project overview
and quick commands: `../AGENTS.md`. Web UI: `../web/AGENTS.md`. Legacy pkg/ui:
`../native/AGENTS.md`.

This is a Blood package (`package.blood` + `.blood` files).

## Skills — consult before writing Blood code

- **blood**: the Blood language skill, shipped with the compiler repo (`anomalyco/blood`, `skills/blood/SKILL.md`) — write/not-write syntax table, stdlib signatures, pitfalls, CLI reference. References and examples ship in that repo (`references/`, `examples/`, `pkg/ui/examples/`, `tools/ui-preview/`). Offline equivalents: `blood guide` (syntax/laws), `blood guide std` (typed stdlib signatures), `blood guide list` (all topics), `blood guide ui` for `pkg/ui`.
- **blood-web**: the blood-web skill, installed as a user-level Vibe skill — island anatomy, `web.View` API, wasm build + hosting. Upstream: `github.com/anomalyco/blood-web` (`dev` branch).

## Workflow

- Run `blood check` and `blood test` after edits; finish with `blood lint`,
  `blood lint --dead`, and `blood build --opt z`.
- Before writing reusable helpers: `blood pkg search <kw>` and `blood map --sig 'std.*<kw>*'`.
- Upgrade everything (compiler + all package deps + verify): `../update.sh` (project root; `./update.sh` from there).

## API server

| File | Responsibility |
|---|---|
| `main.blood` | `Projects` service routes, layer wrappers, schema startup, and `main` |
| `model.blood` | Project and AI API models plus `ProjectError` |
| `static.blood` | Static-file validation, content types, and loading |
| `projects.blood` | SQLite project CRUD and transactional dependent-state cleanup |
| `state.blood` | `StateSnapshot` and project-scoped persistence |
| `project_state.blood` | Schema startup, default-project metadata, and legacy migration |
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
  overwrite newer project state. The island loads on mount and saves after every
  mutation.
- `/wizard` POST — guided interview turn. Accepts facts, rules, history, answer;
  runs forward chaining with trace; returns next question via Mistral.
- `/chat` POST — conversational assistant. Two-step lifecycle: step 1 is
  conversational (LLM decides intent), step 2 uses strict JSON schema mode
  (`generate_ruleset_structured`) for ruleset generation.
- `/intent/parse` POST — NLU classification with optional custom intent schema.
- `/rules/generate` POST — single rule generation from natural language.
- `/fixture/golden` GET — returns the golden acceptance test fixture.
- `ProjectError` enum implements `http.Status` (NotFound→404, Storage→500).
- Logging: `std.Log` + `log.Stderr` (stdout, text format, debug level).
  The Mistral API key is read once at startup (main thread) and passed to the
  layer as a parameter — `std.sys.Env` is not shareable in worker threads.
- Mistral calls use `ClientTimeout.streaming()` (120s headers) and
  `max_tokens: 4096`.
- Run: `blood run` → http://localhost:8080 (UI + API on one URL).
- Tests: sibling topic files `projects_tests.blood`, `project_state_tests.blood`,
  `static_tests.blood`, `state_tests.blood`, and `ai_tests.blood`; run all API and
  engine tests with `blood test`.

## Rule engine (`expert.blood`)

- `expert.blood` (namespace `app.expert`) — pure propositional rule engine.
  No effects. Closed-world negation.
- Forward chaining: `forward_chain` (fixpoint) and `forward_chain_traced`
  (returns `Vec<ChainStep>` for observability).
- Backward chaining: `prove_goal` (cycle detection) and `prove_goal_traced`
  (returns `Vec<ProofStep>` with depth-annotated proof path).
- Validation: `validate_rules` detects circular dependencies, unreachable
  conclusions, and duplicate rules. Returns `Vec<ValidationWarning>`.
- Golden fixture: `golden_fixture()` (raining scenario) and
  `golden_fixture_retracted()` (dry scenario) for acceptance testing.
- Tests: `expert_tests.blood` — unit tests, property tests (`verify` package,
  200 trials each), golden fixture acceptance tests (forward, backward,
  retraction), and validation tests. Run with `blood test expert.blood`.
- The Rules screens in both Wasm UIs let non-technical users build rules in
  plain language; they use this engine. `../web/build.sh` and
  `../native/build.sh` stage a fresh copy of `expert.blood` at build time
  (single source of truth stays here).
