# Server shell (`server/`) — quickstart root project

Thin runnable root project: provides the host authority and host layers, then
delegates the whole application to the embeddable `app.api` library in
`../api/`. `blood run` here serves the full Rulewell app on :8080. Overview and
quick commands: `../AGENTS.md`. Library: `../api/AGENTS.md`. Engine: `../engine/`.
Scenarios: `../scenarios/`. Web UI: `../web/AGENTS.md`. Embedding guide:
`../docs/embedding.md`.

## What lives here

- `main.blood` (namespace `app.shell`) — the quickstart root. Reads
  `MISTRAL_API_KEY` and `DATABASE_URL`, provides `std.sys.Host` +
  `std.tasks.PoolTasks` + `tls.Unaudited` + `http.Client.Live` +
  `http.DnsLookup` + logging + the Db layer, then calls
  `app.api.serve_api(api_key, 8080, "../web/dist")`. With `DATABASE_URL`
  set (postgres://...) it instead provides `crypto.Unaudited` +
  `sql.pg.Open(pg.Config.from_url(...))` and calls `app.api.serve_api_pg`;
  `ensure_schema` dispatches on the Db dialect.
- `gen.blood` (namespace `app.shell.gen`) — build-time generator: regenerates
  `web/host/palette.css` + `web/host/logo*.svg` from the `app.brand` package
  (`blood run app.shell.gen.main` from the repo root; invoked by
  `../web/build.sh`).
- `package.blood` — name `app.shell`, entry `app.shell.main`, deps on
  `app.api` plus the host-layer packages (http, sql, sql.sqlite, log, tls).

## Workspace

Member of the root `../workspace.blood` (members: `engine`, `scenarios`,
`api`, `server`). Grants, `package.lock`, and `blood-lint.json` live at the
repo root. Workspace-wide commands (`blood check` / `test` / `lint`) cover all
members from any member directory; scope tests with `-k`, e.g.
`blood test -k app.api`.

## Quickstart

- `blood run` → http://localhost:8080 (UI + API on one URL). The static UI is
  served from `../web/dist` (built by `../web/build.sh`); the path is passed
  to `serve_api` as `static_root`.
- Tests: none in this package. Library tests live in `../api/`,
  `../scenarios/`, and `../engine/`; `blood test` from any member directory
  runs all 39 workspace tests.
- Build: `blood build --opt z` produces the `shell` binary (gitignored).

## Embedding

Consumers write their own root project shaped like `main.blood` and depend on
the `app.api` library via a rev-pinned `.Git` dep (path `api`) — see
`../docs/embedding.md` and `../api/AGENTS.md`. Blood refuses Host wiring
outside the root project, which is why the runnable main lives here in the
shell rather than in the fetchable library.

## Skills — consult before editing

- **blood**: compiler-repo skill (`anomalyco/blood`, `skills/blood/SKILL.md`);
  offline `blood guide`. **blood-web**: user-level Vibe skill for the island
  in `../web/`.
