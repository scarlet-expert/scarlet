# Scarlet — project guide

Scarlet: a propositional expert system with forward and backward chaining,
a plain-language rule builder, a guided interview wizard, an LLM assistant,
and a themed blood-web v4 web app. State persists to SQLite via the server
API (`/state`, `/projects`); the v4 runtime has no storage commands.

## Folder layout

| Folder | What it is | Details |
|---|---|---|
| `server/` | Blood package: HTTP+SQLite JSON API (`main.blood` + topic modules) + pure rule engine (`expert.blood`, namespace `app.expert`) | `server/AGENTS.md` |
| `web/` | Current web UI: blood-web island (declarative DOM, selectable text) | `web/AGENTS.md` |
| `native/` | Legacy pkg/ui Wasm app (native desktop option) | `native/AGENTS.md` |
| `update.sh` | Upgrades everything: Blood compiler + all package deps + verify | — |

Blood package and namespace names (`app`, `app.expert`, `starter`) are
independent of folder names and intentionally unchanged.

## Skills — consult before writing Blood code

- **blood**: the Blood language skill, shipped with the compiler repo
  (`anomalyco/blood`, `skills/blood/SKILL.md`) — syntax table, stdlib
  signatures, pitfalls, CLI reference. Offline: `blood guide`,
  `blood guide std`, `blood guide list`.
- **blood-web**: user-level Vibe skill — v4 island anatomy
  (`App`/`State`/`Msg`/`on`/`listen`/`draw` + `bw_call`), `web.View` API,
  wasm build + `data-bw-*` hosting, `TestApp` browserless tests. Upstream:
  `github.com/anomalyco/blood-web` (`dev`). The dep is rev-pinned in
  `web/package.blood`.

## Always search Blood docs and skills before solving a problem

Before implementing any feature or fix, proactively check:

1. **`blood guide <topic>`** — language features, stdlib signatures, patterns
   (`blood guide list` shows all topics)
2. **`blood map '<pattern>' --docs`** — APIs and signatures
   (e.g. `blood map 'http.Client' --docs`); `blood show --docs SYM` for one
   definition
3. **`blood pkg search <keyword>`** — relevant first-party packages
4. **The blood skill** — syntax/pitfalls/CLI reference
5. **Blood repo examples** — `references/`, `examples/`, `pkg/ui/examples/`
   in the compiler repo checkout

## Apply established methodology before domain work

When your environment provides methodology skills (optional: the MIT-licensed
collection at github.com/wondelai/skills), load the matching skill by name
before starting work in these domains. Otherwise apply the named methodology
directly:

- Code review, refactoring, legacy code → clean code, refactoring patterns,
  working with legacy code
- Architecture and data design → clean architecture, system design,
  data-intensive application design, domain-driven design
- Performance and releases → web performance, release engineering (Release It!)
- Web UI work → usability heuristics, refactoring UI, web typography
- Documentation → technical documentation practice
- Changes to this file, hooks, or MCP config → audit the agent-harness config
- Browser verification → playwright-cli (snapshot-based element refs)

## Choose the best UX option given constraints

When implementing features, always evaluate the best UX approach considering:

1. **Platform constraints** — WASM islands have `caps: []` (no direct network
   calls); worker threads can't access non-shareable extern services; `Msg`
   must be `Copy`.
2. **User experience** — prefer immediate feedback (client-side computation)
   over async round-trips when the async path is complex or unreliable.
3. **Complexity vs. benefit** — if the "correct" approach requires significant
   infrastructure, consider a simpler alternative that works today.
4. **Progressive enhancement** — start with what works, document what's needed
   to upgrade, and let the user decide when to invest in the complex path.

Examples: client-side rule parsing over server AI generation; stub endpoints
with clear errors over silent failures; in-memory island state over server
persistence.

## Quick commands

```sh
# API server + engine (also serves the web UI on :8080)
cd server && blood run

# Web island development with live reload (:8081)
cd web && ./dev.sh

# Build the web island (then serve dist/ with any static server)
cd web && ./build.sh

# Tests (stage the generated engine before direct web checks on a clean checkout)
cd server && blood test            # API tests; engine: blood test expert.blood
cp server/expert.blood web/expert.blood
cd web && blood test               # island reducer + view-render tests

# Upgrade all dependencies (compiler + packages + verify)
./update.sh
```

`web/build.sh` already stages the engine; the explicit copy is only needed
before direct web checks/tests on a clean checkout.

## Testing loop — required for every change

Every code change must pass the full Blood verification loop before committing:

| Step | Command |
|---|---|
| **Type check** | `blood check` |
| **Unit + property tests** | `blood test` (property tests via the `verify` dep) |
| **Lint** | `blood lint` |
| **Dead code** | `blood lint --dead` |
| **Build** | `blood build --opt z` (web: `./build.sh`) |

### Property testing with `verify`

Add `verify` as a test dependency in `package.blood`
(`test_deps: [Dep { name: "verify", source: .Blood }]`) and write
`verify.property(...)` tests. See `server/expert_tests.blood` for the full
suite (idempotence, monotonicity, chaining soundness, golden fixture).

### Mocking HTTP clients

Use `http.Client.Stub(...)` inside a test's `provide { ... }` block — see the
loopback tests in `server/projects_tests.blood`, `server/state_tests.blood`,
and `server/static_tests.blood`.

## Conventions

- **Upstream is authoritative.** Anomaly-org changes (blood compiler,
  blood-web, first-party packages) define the intended direction: adapt
  Scarlet to upstream rather than forking to preserve old APIs. Dependency
  pins (e.g. the blood-web `rev` pin in `web/package.blood`) are temporary
  compatibility holds, not a permanent fork. Follow upstream migration guides
  (the toolchain's `share/migrations/UPGRADE.md`) as source of truth; fork +
  PR upstream only for genuine defects found in real usage.
- **Doc freshness.** Query live symbols/docs via `blood map` / `blood show`
  instead of copying inventories into markdown; keep `AGENTS.md` files
  ≤ 12 KiB with zero `file:line` refs or broken paths (raised from the
  upstream blood repo's 8 KiB rule on 2027-01-01 to fit methodology guidance).
- **Test placement and file size.** Tests live in sibling `*_tests.blood`
  files, never inline in implementation files; keep every `.blood` file
  ≤ 800 lines (blood-web CI invariant) — split by topic as files grow.
- The rule engine (`server/expert.blood`) is pure (no effects) and shared:
  `web/build.sh` and `native/build.sh` stage a fresh copy at build time;
  the single source of truth stays in `server/`.
- State persists to SQLite via the server API (`GET/PUT /state`, `/projects`
  CRUD); v4 has no storage/clipboard commands, so the island loads on mount
  via `on_mount` fetches and saves after mutations. Export uses `Tap.Copy`.
- The golden fixture (`app.expert.golden_fixture()`) is the acceptance test
  reference (umbrella domain, 3 rules; forward + backward chaining, retraction).
  Load via button or `GET /fixture/golden`.
- The palette is scarlet-themed (OKLCH hue 25). Re-theme via
  `web/tools/palette.py` — never edit `host/palette.css` by hand.
- Generated files (never edit by hand): `web/expert.blood` (staged engine
  copy), `web/host/palette.css`, all `dist/` output.
- Machine-local paths (Blood repo checkout, wasi-sdk) come from `.env`
  (gitignored; copy `.env.example`) — never commit local absolute paths.
- Keep test artifacts out of the project: run playwright-cli from `/tmp`
  (screenshots go to `/tmp/blood-ui-test`).
- Native builds and tests need a clean `PATH` (wasi-sdk first breaks native
  linking); `web/build.sh` sets the wasm toolchain itself.
- **Blood 0.0.28 language notes** (condensed; full list in the toolchain's
  `share/skill/SKILL.md`, matching upstream `origin/dev`):
  - Views do not keep buffers alive: own `view T` via `.to_owned()`, slices
    via `.to_vec()`; hoist interpolated strings into locals before `view str`
    fields.
  - Fallible std ops raise (`Vec.pop/remove/get`, `std.json.decode`): handle
    with `?? fallback` or `try { expr? } catch { … }`; prefer `reply.json<T>()`
    for fetch replies.
  - `mut`/`move` params require `mut`/`move` at call sites; `let mut` was
    removed — locals are mutable until borrowed.
  - Stored closures (`fn(..)`) can't capture; one statement per line; no
    trailing `;`.
  - Finish gate: `blood check` + `blood lint` (+ `blood build` for binaries);
    `blood test` exits 2 on 0 matches.
