# Scarlet — project guide

Scarlet: a propositional expert system with forward and backward chaining,
a plain-language rule builder, a guided interview wizard, an LLM assistant,
and a themed blood-web v4 web app. State persists to SQLite via the server
API (`/state`, `/projects`); the v4 runtime has no storage commands.

## Folder layout

| Folder | What it is | Details |
|---|---|---|
| `server/` | Blood package: HTTP+SQLite JSON API (`main.blood`) + pure rule engine (`expert.blood`, namespace `app.expert`) | `server/AGENTS.md` |
| `web/` | Current web UI: blood-web island (declarative DOM, selectable text) | `web/AGENTS.md` |
| `native/` | Legacy pkg/ui Wasm app, kept so native desktop apps remain an option | `native/AGENTS.md` |
| `update.sh` | Upgrades everything: Blood compiler + all package deps + verify | — |

Blood package and namespace names (`app`, `app.expert`, `starter`) are
independent of folder names and intentionally unchanged.

## Skills — consult before writing Blood code

- **blood**: the Blood language skill, shipped with the compiler repo
  (`anomalyco/blood`, `skills/blood/SKILL.md`) — write/not-write syntax table,
  stdlib signatures, pitfalls, CLI reference. Offline: `blood guide`,
  `blood guide std`, `blood guide list`.
- **blood-web**: the blood-web skill, installed as a user-level Vibe skill —
  v4 island anatomy (`App`/`State`/`Msg`/`on`/`listen`/`draw` + `bw_call`
  export), `web.View` API cheatsheet, wasm build + `data-bw-*` host-page
  hosting, `TestApp` browserless tests. Upstream: `github.com/anomalyco/blood-web`
  (`dev` branch; `examples/crud/` is the reference app). The dep is rev-pinned
  in `web/package.blood`.

## Always search Blood docs and skills before solving a problem

Before implementing any feature or fix, proactively check:

1. **`blood guide <topic>`** — language features, stdlib signatures, patterns
   (try: `overview`, `std`, `language`, `ownership`, `effects`, `bytes`,
   `packages`, `concurrency`, `testing`, `ui`, `perf`, `ffi`, `style`,
   `naming`, `traps`, `upgrading`)
2. **`blood map '<pattern>' --docs`** — available APIs and their signatures
   (e.g. `blood map 'http.Client' --docs`, `blood map 'std.json' --docs`);
   `blood show --docs SYM` for a single definition
3. **`blood pkg search <keyword>`** — relevant first-party packages
   (e.g. `blood pkg search llm`, `blood pkg search grammar`)
4. **The blood skill** — when available, for syntax/pitfalls/CLI reference
5. **Blood repo examples** — `references/`, `examples/`, `pkg/ui/examples/`
   in the compiler repo checkout

This ensures we leverage all relevant language features, stdlib functions,
and first-party packages rather than reimplementing from scratch.

## Choose the best UX option given constraints

When implementing features, always evaluate the best UX approach considering:

1. **Platform constraints** — WASM islands have `caps: []` (no direct network
   calls); worker threads can't access non-shareable extern services
   (`std.sys.Env`, `std.sys.Stdio`); `Msg` must be `Copy`.
2. **User experience** — prefer immediate feedback (client-side computation)
   over async round-trips when the async path is complex or unreliable.
3. **Complexity vs. benefit** — if the "correct" approach requires significant
   infrastructure (e.g. fetch reply routing via `listen`/`Subs` subscriptions),
   consider a simpler alternative that works today.
4. **Progressive enhancement** — start with what works, document what's needed
   to upgrade, and let the user decide when to invest in the complex path.

Examples of this principle in action:
- Client-side rule parsing over server-based AI generation (immediate feedback,
  no async complexity)
- Server stub endpoint with clear error messages over silent failures
- In-memory island state over server persistence (simpler, works offline)

## Quick commands

```sh
# API server + engine (also serves the web UI on :8080)
cd server && blood run

# Web island development with live reload (:8081)
cd web && ./dev.sh

# Build the web island (then serve dist/ with any static server)
cd web && ./build.sh

# Tests
cd server && blood test            # API tests; engine: blood test expert.blood
cd web && blood test               # island reducer + view-render tests

# Upgrade all dependencies (compiler + packages + verify)
./update.sh
```

## Testing loop — required for every change

Every code change must pass the full Blood verification loop before committing:

| Step | Command | What it verifies |
|---|---|---|
| **Type check** | `blood check` | Types, effect/capability tracking, ownership |
| **Unit tests** | `blood test` | Correctness of pure functions, reducers, API handlers |
| **Property tests** | `blood test` (with `verify` dep) | Invariants hold across random inputs (shrinking, replay) |
| **Lint** | `blood lint` | Style, naming, unused variables, affine violations |
| **Dead code** | `blood lint --dead` | Tree-shaking: unreachable functions, unused exports |
| **Build** | `blood build --opt z` (web: `./build.sh`) | Wasm size, linking, optimization |

### Property testing with `verify`

Add `verify` as a test dependency in `package.blood`:

```blood
test_deps: [Dep { name: "verify", source: .Blood }]
```

Write property tests using `verify.property(TrialOptions, |mut t| -> bool)`:

```blood
test "forward_chain is idempotent" {
    verify.property(verify.TrialOptions { seed: 42u64, trials: 200u64 }, |mut t| -> bool {
        let base = random_kb(mut t)
        let once = app.expert.forward_chain(clone_kb(base))
        let twice = app.expert.forward_chain(clone_kb(once))
        once.facts.len() == twice.facts.len()
    })
}
```

See `server/expert_tests.blood` for the full property test suite (idempotence,
monotonicity, traced/untraced consistency, backward chaining soundness) and the
golden fixture acceptance tests (forward chaining, backward chaining, retraction).

### Mocking HTTP clients

Use `http.Client.Stub` for testing HTTP-dependent code without real network calls:

```blood
test "generate rule calls Mistral API" {
    provide { http.Client.Stub(...) } {
        // ... test the endpoint
    }
}
```

## Conventions

- **Upstream is authoritative.** Changes from the anomaly org (blood compiler,
  blood-web, first-party packages) define the intended direction: adapt Scarlet
  to upstream rather than forking to preserve old APIs. Dependency pins (e.g.
  the blood-web `rev` pin in `web/package.blood`) are temporary compatibility
  holds until the upstream redesign is adopted — not a permanent fork. Follow
  upstream migration guides (e.g. the toolchain's `share/migrations/UPGRADE.md`)
  as the source of truth, and fork + PR upstream only for genuine defects found
  in real usage, not for design disagreements.
- The rule engine (`server/expert.blood`) is pure (no effects) and shared:
  `web/build.sh` and `native/build.sh` stage a fresh copy at build time;
  the single source of truth stays in `server/`.
- State persists to SQLite via the server API (`GET/PUT /state`, `/projects`
  CRUD). The blood-web v4 runtime has no storage/clipboard commands; the
  island loads state on mount via `on_mount` fetches and saves after
  mutations. Export uses the declarative `Tap.Copy`.
- The golden fixture (`app.expert.golden_fixture()`) is the acceptance test
  reference: umbrella domain, 3 rules, covers forward chaining, backward
  chaining, and retraction. Load via button or `GET /fixture/golden`.
- The palette is scarlet-themed (OKLCH hue 25). Re-theme via
  `web/tools/palette.py` — never edit `host/palette.css` by hand.
- Generated files (never edit by hand): `web/expert.blood` (staged engine
  copy), `web/host/palette.css` (palette generator output), all `dist/` output.
- Machine-local paths (Blood repo checkout, wasi-sdk) come from `.env`
  (gitignored; copy `.env.example`) or environment variables — never commit
  local absolute paths.
- Keep test artifacts out of the project: run playwright-cli from `/tmp`
  (screenshots go to `/tmp/blood-ui-test`).
- Native builds and tests need a clean `PATH` (wasi-sdk first breaks native
  linking); `web/build.sh` sets the wasm toolchain itself.
- **Blood 0.0.28 language notes** (from the toolchain's `share/skill/SKILL.md`,
  which matches upstream `origin/dev`):
  - Views do not keep buffers alive: own `view T` via `.to_owned()` (`.clone()`
    keeps the view), slices via `.to_vec()`. Hoist interpolated strings into
    named locals before passing them as `view str` attr/option fields.
  - Fallible std ops raise: `Vec.pop/remove/get` (`std.NotFound`),
    `std.json.decode` (`fails { std.json.Bad }`). Handle with `?? fallback` or
    `try { expr? } catch { E { .. } => … }`; prefer `reply.json<T>()` for fetch
    replies (returns a matchable `Result`).
  - `mut`/`move` params require `mut`/`move` at the call site too
    (`convention_mismatch`); read-borrow is the default. `let mut` was removed —
    locals are mutable until borrowed.
  - Quotes inside `${…}` interpolations are written unescaped (0.0.28 lexer).
  - Stored closures (`fn(..)`) can't capture; one statement per line; no
    trailing `;`. Leading-dot variants need an expected type.
  - Finish gate: `blood check` + `blood lint` (+ `blood build` for binaries);
    `blood test` exits 2 on 0 matches. `blood show --docs SYM` for one
    definition, `blood map --sig 'std.*'` for signatures, `blood guide list`
    for topics.
