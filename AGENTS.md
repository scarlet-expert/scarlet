# Rulewell — project guide

Rulewell: a propositional expert system with forward and backward chaining,
a plain-language rule builder, a guided interview wizard, an LLM assistant,
and a themed blood-web v4 web app. State persists to SQLite through the
project-scoped server API by design; Rulewell does not use the runtime's opt-in
storage commands.

## Folder layout

| Folder | What it is | Details |
|---|---|---|
| `engine/` | Rule engine package (`app.expert`) | — |
| `scenarios/` | Scenario package (`app.scenarios`) | — |
| `api/` | Embeddable application library (`app.api`, SQLite + PostgreSQL) | `api/AGENTS.md` |
| `brand/` | Brand palette package (`app.brand`) | — |
| `server/` | Thin quickstart shell (`app.shell`) | `server/AGENTS.md` |
| `web/` | blood-web v4 island | `web/AGENTS.md` |
| `native/` | Legacy pkg/ui Wasm app | `native/AGENTS.md` |
| `specs/` | Requirements baseline + template | `specs/README.md` |
| `update.sh` | Upgrade compiler + deps, then verify | — |

Namespaces match package names (Blood rule for fetched packages): `app.api`,
`app.brand`, `app.expert`, `app.scenarios`, `app.shell`, `starter`. Root
`workspace.blood` groups `engine` + `scenarios` + `api` + `brand` + `server`; grants, `package.lock`,
`blood-lint.json` live at the root. `web/`/`native/`: non-member staged-copy
packages. Embedding: `docs/embedding.md`.

## Skills — consult before writing Blood code

- **blood**: compiler-repo skill (`anomalyco/blood`, `skills/blood/SKILL.md`)
  for syntax, stdlib, pitfalls, and CLI. Offline: `blood guide`,
  `blood guide std`, `blood guide list`.
- **blood-web**: user-level Vibe skill for v4 islands (`App`/`State`/`Msg`/
  `on`/`listen`/`draw` + `bw_call`), `web.View`, wasm builds, `data-bw-*`
  hosting, and `TestApp`. Upstream: `github.com/anomalyco/blood-web` (`dev`),
  rev-pinned in `web/package.blood`.

Before implementing, check `blood guide <topic>`, `blood map '<pattern>'
--docs`, `blood show --docs SYM`, `blood pkg search <keyword>`, the blood
skill, and compiler-repo `references/` and `examples/`.

## Methodology (optional)

When available, load the matching skill by name before domain work — not an
allowlist: review → clean-code; architecture → clean-architecture; UI →
ux-heuristics; docs → technical-documentation; browser → playwright-cli
(collection: github.com/wondelai/skills). Else apply the practice directly.

## Choose the best UX option given constraints

1. **Platform:** islands have `caps: []`; workers cannot access non-shareable
   extern services. Current island messages carry payloads; do not assume
   `Msg` must be `Copy`. Check the pinned blood-web guide when changing them.
2. **Feedback:** prefer client-side computation over complex async round-trips.
3. **Complexity:** use a simpler working approach when the correct one needs
   significant infrastructure.
4. **Enhancement:** start with what works and document the upgrade path.

Examples: client-side rule parsing over server AI generation; stub endpoints
with clear errors over silent failures; in-memory island state over server
persistence.

## Quick commands

```sh
(cd server && blood run)               # API + web UI on :8080
(cd web && ./dev.sh)                   # live reload on :8081
(cd web && ./build.sh)                 # build dist/
(cd server && blood test)              # API + engine + scenario tests
cp engine/expert.blood web/expert.blood
(cd web && blood test)                 # island tests
./update.sh                            # compiler + server/web deps + verify
```

`web/build.sh` stages the engine; the explicit copy is for clean-checkout
direct checks. `update.sh` can change the machine-wide default toolchain and
does not upgrade legacy native. Set `BLOOD_TOOLCHAIN` explicitly for
reproducible work (current lockfiles target `0.0.30`).

## Testing loop — required for every change

| Step | Command |
|---|---|
| **Type check** | `blood check` |
| **Unit + property tests** | `blood test` (property tests via `verify`) |
| **Lint** | `blood lint` |
| **Dead code** | `blood lint --dead` |
| **Build** | `blood build --opt z` (web: `./build.sh`) |

Use `BLOOD_NO_VERDICT_CACHE=1` for fresh evidence. Browser fixtures and
artifacts stay outside the checkout, with Playwright supplied externally.

### Property testing with `verify`

Add `verify` to `test_deps` in `package.blood` and write `verify.property(...)`
tests. See `engine/expert_tests.blood` and `server/scenario_tests.blood` for
idempotence, monotonicity, chaining soundness, scenarios, and golden fixtures.

### Mocking HTTP clients

Use `http.Client.Stub(...)` inside a test's `provide { ... }` block; see
`server/projects_tests.blood`, `server/state_tests.blood`, and
`server/static_tests.blood`.

## Requirements and change deltas

Start with `specs/README.md`. Use `specs/baseline/current-system.md` for
implemented behavior and `specs/templates/feature-requirements.md` for new
work. Active deltas may live in `specs/changes/<change-id>/README.md`.
Integrated delta files are removed; git is the completed-change history.

## Conventions

- **Upstream is authoritative.** Adapt Rulewell to anomaly-org compiler,
  blood-web, and package changes rather than forking old APIs. Rev pins are
  temporary compatibility holds. Follow the toolchain's
  `share/migrations/UPGRADE.md`; fork + PR upstream only for genuine defects.
- **Doc freshness.** Query live symbols with `blood map` / `blood show` instead
  of copying inventories. Keep `AGENTS.md` files ≤ 8 KiB with zero `file:line`
  refs or broken paths.
- **Tests and size.** Tests live in sibling `*_tests.blood` files, never inline;
  keep every `.blood` file ≤ 800 lines and split by topic as files grow.
- **Pure shared engine:** `engine/expert.blood` (package `app.expert`) and
  `server/scenarios.blood` have no effects. `web/build.sh` and `native/build.sh`
  stage fresh copies of `expert.blood` from `engine/`; scenarios remain a
  server-side library. `engine/` is the single source of truth for the engine.
- **Persistence:** use `GET/PUT /projects/{id}/state` and `/projects` CRUD.
  The legacy `GET/PUT /state` routes alias only the Default Project and are
  unused by the island. `on_mount` fetches `/projects`; auto-selection then loads the active
  snapshot through `switch_project` and `listen`. Save ordering, dirty tracking,
  failed-load gating, and retry are specified in `specs/baseline/current-system.md`.
- **Golden fixture:** `app.expert.golden_fixture()` is the umbrella acceptance
  reference (2 facts, 3 rules; forward/backward chaining and closed-world
  negation). `golden_fixture_retracted()` supplies the dry scenario. Load via
  **Load demo** or `GET /fixture/golden`.
- **Palette and generated files:** re-theme in `brand/brand.blood`
  (`app.brand`); never hand-edit `web/expert.blood`, `web/host/palette.css`,
  `web/host/logo*.svg`, or `dist/` output.
- **Local paths and artifacts:** machine-local Blood/wasi-sdk paths come from
  gitignored `.env` (copy `.env.example`); never commit absolute local paths or
  test artifacts. Run playwright-cli from `/tmp` (screenshots in
  `/tmp/blood-ui-test`).
- **Native:** native builds/tests need a clean `PATH` (wasi-sdk first breaks
  native linking); `web/build.sh` sets its own wasm toolchain. `update.sh` does
  not upgrade this legacy path.
- **Blood 0.0.30 notes:** use the installed toolchain's `share/skill/SKILL.md`
  and live `blood guide` / `blood map` queries instead of versioned copies here.
  Views need `.to_owned()` / `.to_vec()`; fallible calls need `?`/`??`/`try`/
  `catch`; `mut`/`move` are required at call sites; `let mut` is removed;
  stored closures cannot capture; use one statement per line with no trailing
  `;`; `blood test` exits 2 on 0 matches. Finish with `blood check` +
  `blood lint` (+ `blood build` for binaries).

## Public documentation boundary

Keep private commercial-wrapper repository names, offerings, plans, and
customer information out of this public project and its docs. Handoffs are decision inputs, not
authorization to implement. Public changes and external actions require the
repo owner's approval.
