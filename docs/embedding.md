# Embedding Rulewell in your own Blood project

Rulewell's core is consumable as rev-pinned Blood package dependencies — the
same model as the `blood-web` dep. This guide is the consumer recipe; every
step below was verified by spike (mock consumer projects in `/tmp`, Blood
0.0.30). Packages, left to right in dependency order:

| Package | Path | What it gives you |
|---|---|---|
| `app.expert` | `engine/` | Pure rule engine: forward/backward chaining, proof traces, validation, golden fixtures. `caps: []`. |
| `app.scenarios` | `scenarios/` | Deterministic scenario expectations over the engine. `caps: []`. |
| `app.api` | `api/` | The whole application library: `Projects` HTTP service (17 routes), SQLite persistence, assistant/wizard routes, static UI serving. |
| `app.brand` | `brand/` | Brand palette: constants + `render_css()` + `render_logo_svg()` for generating themed CSS/SVG. `caps: []`. |

Blood packages are **source** dependencies: your own compiler fetches the
pinned rev and compiles Rulewell's source directly into your project — there
are no prebuilt binaries to trust or keep in sync. Direct source staging
(copying files into your package, the way `web/` stages `engine/expert.blood`)
also works for the pure packages.

## 1. Depend on the packages

```blood
Deps: [
    Dep { name: "app.api", source: .Git { url: "https://github.com/rulewell/rulewell.git", rev: "<full sha>", path: "api" }, caps: [.Clock, .Db, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio, .Tty] }
    Dep { name: "app.expert", source: .Git { url: "https://github.com/rulewell/rulewell.git", rev: "<same sha>", path: "engine" }, caps: [] }
    Dep { name: "app.brand", source: .Git { url: "https://github.com/rulewell/rulewell.git", rev: "<same sha>", path: "brand" }, caps: [] }
    Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    Dep { name: "sql", source: .Blood, caps: [.Clock] }
    Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Stdio, .Random] }
    Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }
    Dep { name: "tls", source: .Blood, caps: [.Fs] }
]
grants: [
    Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
    Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Stdio, .Random] }
]
```

Pin one full commit SHA for all Rulewell packages so the set is consistent.
`app.api`'s own dep on `app.expert` resolves inside the fetched repo's
workspace (verified by spike). Then `blood pkg lock`. Notes:

- `Dep.caps` must cover what the library needs (the full set above is what
  the spikes used); the library declares its own `caps` explicitly — omitted
  caps mean "none when fetched".
- Root `grants` are required for transitive deps; `blood pkg lock` prints any
  it demands. Direct deps take their authority from their `Dep` edge, not a
  grant — do not add a grant for a package you also dep on directly (e.g. no
  `http → tls` grant when you dep on `tls` yourself; verified by spike).
- Pure packages (`app.expert`, `app.scenarios`, `app.brand`) need `caps: []`
  only — no grants.
- Local testing with `file://` or local-path `.Git` URLs (e.g. a local clone)
  requires `BLOOD_PKG_ALLOW_LOCAL=1`; real consumers use `https://` URLs and
  need nothing extra. Only direct root deps may use local URLs otherwise.

## 2. Wire your root project

Blood allows `std.sys.Host` wiring **only in the root project** — a fetched
package whose `main` provides Host is refused (`service_wiring`, verified by
spike). So your `main` provides the host layers and calls the library helper,
which declares them as `needs`:

```blood
namespace myapp

pub fn main() needs { std.sys.Env } fails { std.sys.IoError, http.RouteConflict, sql.Error } {
    let api_key = std.sys.Env.var("MISTRAL_API_KEY") ?? ""
    provide {
        std.sys.Host,
        std.tasks.PoolTasks,
        tls.Unaudited,            // or your own tls layer
        http.Client.Live,
        http.DnsLookup,
        std.Log.Null,
        log.Stderr(log.Stderr.Config { format: .Text, min_level: .Info }),
        sql.sqlite.Open("myapp.db", .{})   // your own database path
    } {
        app.api.serve_api(api_key, 8080u16, "./web/dist")?
    }
}
```

`serve_api` runs schema startup and serves all 17 routes plus the admin
console from `static_root` (build or download `web/dist` — see "Admin console"
below). Choose your own port, database path, tls, and logging layers.

## 2b. PostgreSQL backend (optional)

Persistence talks to the generic `sql.Db` service, so the backend swaps at
the root. PostgreSQL is supported via Blood's `sql.pg` package (verified
against PostgreSQL 17; the query path is shared with SQLite — only the schema
DDL is dialect-specific):

- Deps: `Dep { name: "sql.pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }`
  plus `pg` and `crypto` if you construct `pg.Config` / provide
  `crypto.Unaudited` yourself (see `api/package.blood` for the exact set).
- Root wiring: provide
  `sql.pg.Open(sql.pg.PoolConfig { pg: pg.Config { host: "db.internal", port: 5432u16, user: "...", password: "...", database: "...", sslmode: .Require } })`
  instead of `sql.sqlite.Open(...)`. `pg.Config.from_url("postgres://user:pass@host:5432/db")`
  also works. Use a **TCP host** — Unix-socket paths are not supported by the
  pg client (spike-verified).
- Host layers beyond the SQLite recipe: `crypto.Crypto` (e.g.
  `crypto.Unaudited` — the crypto package is early/unaudited; audit before
  production use) and `tls.Tls` with real roots for `sslmode: .Require` /
  `.VerifyFull` (`std.sys.TlsRoots` has a default Live layer). `Net`, `Dns`,
  `Poll`, `Clock`, `Random` come from `std.sys.Host` as in section 2.
- Schema: `ensure_schema()` dispatches on `Db.dialect()` — pg roots get the
  PostgreSQL DDL (`BIGINT GENERATED BY DEFAULT AS IDENTITY` ids) automatically,
  so the section 2/3 recipes need no change. `serve_api_pg` is the pg-named
  variant wiring `Projects.Pg` (the extension point for future pg-specific
  features); `serve_api` and `Projects.Sql` work on both backends.
- Config from env: the standard libpq variables map straight onto
  `pg.Config` — e.g.
  `pg.Config.from_url("postgres://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${PGDATABASE}")`.
- Tests: `api/pg_tests.blood` are gated on `PGHOST` (no-op without it) and
  DROP/recreate the Rulewell tables in `PGDATABASE` — point them at a
  disposable database. They cover schema dispatch, legacy migration, CRUD,
  scoped-state round trip, and delete cascade on pg.
- Quickstart shell: `DATABASE_URL=postgres://... blood run` in `server/`
  runs the same app on Postgres (`serve_api_pg`); unset runs SQLite.
  Copy-paste dev quickstart (throwaway Postgres included): README
  §"PostgreSQL backend (optional)".

### TLS notes (spike-verified against a self-signed-CA server)

- The Blood pg client **verifies server certificates in every sslmode,
  including `require`** — unlike libpq, where `require` means
  encrypt-without-verify — and enforces **hostname matching (SAN/CN) in
  every verifying mode** too (coordinator re-spike confirmed: `require` +
  SAN-matching host succeeds, SAN-mismatched host is rejected). There is no
  `verify-ca` mode (only `Disable`, `Prefer`, `Require`, `VerifyFull`).
  This is an upstream client behavior, not a Rulewell setting.
- Servers with properly published CA certs work with the default settings.
- **Servers with self-signed / internal-CA certs**: use
  `sql.pg.OpenWithRoots(config, move roots)` with
  `tls.TrustStore.from_pem(ca_pem_bytes)` carrying your internal CA —
  verified working: `OpenWithRoots` + `Require` + custom CA roots connects
  and queries successfully against a self-signed-cert server, keeping TLS
  verification intact. `OpenWithRoots` needs no `std.sys.TlsRoots` layer.
- `VerifyFull` hostname matching observes DNS SANs; connecting by IP
  literal may not match an IP SAN (observed: host `127.0.0.1` failed while
  `localhost` succeeded against the same cert). Use a DNS hostname that
  matches the certificate's SAN.
- Interim fallback (security caveat): `sslmode=disable` connects in
  cleartext — only acceptable inside a trusted network until custom roots
  are wired.

## 3. Compose your own routes alongside Rulewell's

Verified by spike: mount the Rulewell service (or any `@derive(http.Api)`
service) inside your own root service with `@http.mount`, and add your own
routes next to it:

```blood
@derive(http.Api)
service Root {
    @http.mount(path: "/rulewell")
    fn rulewell(mut r: http.At<app.api.Projects.Http.Routes>) -> http.Response

    @http.get(path: "/health")
    fn health() -> http.Response
}

layer Root.Impl: Root needs { app.api.Projects } {
    fn rulewell(mut r: http.At<app.api.Projects.Http.Routes>) -> http.Response {
        app.api.Projects.Http.handle(mut r)
    }
    fn health() -> http.Response {
        http.Response.ok("ok")
    }
}
```

Provide `app.api.Projects.Sql(api_key, static_root)` + `Root.Impl` +
`Root.Http.App` and serve — your routes and Rulewell's coexist under one
router (spike test: `/rulewell/...` and `/health` both answered 200).

**Fresh databases need schema startup first.** `Projects.Sql` does not run
migrations itself; call the pub entry point inside your provide block before
serving (it needs your `sql.Db` layer):

```blood
provide {
    std.sys.Host,
    sql.sqlite.Open("myapp.db", .{}),
    app.api.Projects.Sql(api_key, static_root),
    Root.Impl,
    Root.Http.App,
    http.Call.Loopback
} {
    app.api.ensure_schema()?   // tables + default project + legacy migration
    let res = http.call(.Get, "/rulewell/projects")
    // ...
}
```

`serve_api` (section 2) runs `ensure_schema` internally, so thin-shell roots
don't call it separately. Mount paths support parameters. For hand-built
routers, every derived `{T}.Http.Routes` implements `http.ApiTable`
(`register` / `layout` / `push_endpoints`) over `http.RouterBuilder`
(`push_prefix` / `add_prefixed`).

## 4. Test without sockets

`http.call(.Get, "/projects")` inside a `provide { ... http.Call.Loopback }`
block exercises the composed app in-process; `http.TestServer` wraps it with
a real exchange. Rulewell's own tests use this pattern — copy it.

## 5. Admin console and brand

- **Admin console** (owner decision: build from pinned source, no release
  artifacts): run `web/build.sh` from the rev-pinned checkout and serve the
  resulting `web/dist` at `static_root` (same origin as the API — the island
  uses relative fetch URLs). Setup requirements: Blood toolchain `0.0.30`
  (`BLOOD_TOOLCHAIN=0.0.30`), wasi-sdk providing `wasm-ld` on `PATH` (or
  `WASI_SDK` set), and network access for the pinned blood-web vendor clone.
  There are no prebuilt release artifacts to keep in sync with tags.
- **Brand**: `app.brand.render_css()` returns the full palette CSS (light,
  dark, and system-fallback blocks); `app.brand.render_logo_svg(header)`
  returns the logo SVG. Generate both at your build time — SVG loaded via
  `<img>` does not inherit page CSS variables, so generate concrete colors
  rather than relying on `var()` inside the file.

## Verified end to end

This recipe was executed against the real packages (rev-pinned fetch from a
clone of this repo): a foreign consumer root with its own database path,
port, and static root served the complete application — `/` 303,
`/static/index.html` 200, `/static/starter.wasm` 200, `/projects` 200,
`/fixture/golden` 200, `POST /projects` 201 with rows persisting in the
consumer's own database. Route composition (section 3) was verified the same
way with a passing socket-free test.

## Fetch-safety rules (why the packages are shaped this way)

- No `main` in the fetchable packages — Host wiring is roots-only.
- No test provides `std.sys.Host`; tests use pure stub layers only, so your
  `blood check` accepts the fetched packages' tests when your `Dep.caps`
  covers them.
- Package name must match its namespace for fetched packages (Blood rule) —
  hence `app.api` / `app.expert` / `app.scenarios` / `app.brand`.
