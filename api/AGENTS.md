# API library (`api/`) — embeddable `app.api` package

The Rulewell application as a fetchable library: HTTP+SQLite JSON API,
project-scoped persistence, assistant/wizard routes, static UI serving, and
the golden fixture. Namespace `app.api`; package name `app.api` (Blood
requires a fetched package's namespace to match its name). No `main` and no
Host-providing tests — Blood refuses Host wiring outside the root project, so
the runnable shell lives in `../server/` and consumers write their own root
(see `../docs/embedding.md`). Overview: `../AGENTS.md`. Shell: `../server/AGENTS.md`.

## Public surface (the embedding API)

- `pub service Projects` (`service.blood`, `@derive(http.Api)`, 17 routes) —
  the route trait. The derive generates `Projects.Http.App` (http.App layer),
  `Projects.Http.Client`, `Projects.Http.Routes` (http.ApiTable), and
  `Projects.Http.handle`.
- `pub layer Projects.Sql(move api_key: str, move static_root: str): Projects`
  — SQLite-backed implementation. `api_key` enables the Mistral routes (empty
  disables them); `static_root` is the admin-console directory, relative to
  the process cwd.
- `pub fn serve_api(api_key, port, static_root)` — embeddable entry point:
  declares `needs { std.sys.Host, http.Client, std.Log, sql.Db,
  std.sys.Stdio }` (never provides Host), wires `Projects.Sql` +
  `Projects.Http.App`, runs schema startup, and serves on `port`.
- `pub fn ensure_schema()` — schema startup (tables, default project, legacy
  migration); needs the caller's `sql.Db`. Composition roots must call this
  on a fresh database before serving a composed App (see
  `../docs/embedding.md` section 3); `serve_api` calls it internally.
- Types in `model.blood` / `state.blood` (`Project`, `StateSnapshot`, AI wire
  types, `ProjectError`) are `pub`; persistence and AI functions are `priv`
  (package-internal — the service layer is the public surface).

## Files

| File | Responsibility |
|---|---|
| `service.blood` | `Projects` service trait, `Projects.Sql` layer, `serve_api` |
| `model.blood` | Project and AI API models plus `ProjectError` |
| `static.blood` | Static-file validation, content types, and loading |
| `projects.blood` | SQLite project CRUD and transactional dependent-state cleanup |
| `state.blood` | `StateSnapshot` and project-scoped persistence |
| `project_state.blood` | Schema startup, default-project metadata, legacy migration |
| `ai.blood` | Mistral wire types and rule, intent, chat, and wizard handlers |

## Routes

`/` → 303 to `/static/index.html`; `/static/{file}` serves `static_root`;
`/favicon.ico` → 204; `/projects` JSON CRUD; `/projects/{id}/state` GET/PUT
scoped snapshots; `/state` GET/PUT legacy default-project aliases; `/wizard`,
`/chat`, `/intent/parse`, `/rules/generate` (Mistral-backed, empty key returns
`MISTRAL_API_KEY not set`); `/fixture/golden` returns the golden fixture.
`ProjectError` implements `http.Status` (NotFound→404, Storage→500).

## Tests

Sibling `*_tests.blood` files (13 tests): CRUD over loopback, scoped-state
isolation, legacy migration, static routes, AI simulations. They provide only
pure/stub layers (`Clock.Fixed`, `MemFs`, `Client.Stub`, `sql.sqlite.Memory`,
`http.Call.Loopback`) — no `std.sys.Host` — so they survive consumer-side
checks of the fetched package (verified by spike). Run with
`blood test -k app.api` (17 engine tests are `-k app.expert`, 9 scenario tests
`-k app.scenarios`; bare `blood test` runs all 39 workspace-wide).

## Fetch-safety rules (verified by spike)

- No `main` in this package — a fetched package whose main provides
  `std.sys.Host` is refused (`service_wiring`).
- No test may provide `std.sys.Host` (same refusal); pure stub layers are fine.
- `caps` is declared explicitly (omitted caps mean "none when fetched");
  consumers must grant matching `Dep.caps` plus root grants for transitive
  deps (http → schedule/tls/tls.io, sql.sqlite → bsqlite).
