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
    Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
    Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Stdio, .Random] }
]
```

Pin one full commit SHA for all Rulewell packages so the set is consistent.
`app.api`'s own dep on `app.expert` resolves inside the fetched repo's
workspace. Then `blood pkg lock`. Notes:

- `Dep.caps` must cover what the library needs (the full set above is what
  the spikes used); the library declares its own `caps` explicitly — omitted
  caps mean "none when fetched".
- Root `grants` are required for transitive deps; `blood pkg lock` prints any
  it demands.
- Pure packages (`app.expert`, `app.scenarios`, `app.brand`) need `caps: []`
  only — no grants.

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
Mount paths support parameters. For hand-built routers, every derived
`{T}.Http.Routes` implements `http.ApiTable` (`register` / `layout` /
`push_endpoints`) over `http.RouterBuilder` (`push_prefix` / `add_prefixed`).

## 4. Test without sockets

`http.call(.Get, "/projects")` inside a `provide { ... http.Call.Loopback }`
block exercises the composed app in-process; `http.TestServer` wraps it with
a real exchange. Rulewell's own tests use this pattern — copy it.

## 5. Admin console and brand

- **Admin console**: serve the `web/dist` artifact directory at
  `static_root` (same origin as the API — the island uses relative fetch
  URLs). Obtain `dist/` from a GitHub release artifact or by running
  `web/build.sh` from the pinned rev (needs Blood 0.0.30 + wasi-sdk).
- **Brand**: `app.brand.render_css()` returns the full palette CSS (light,
  dark, and system-fallback blocks); `app.brand.render_logo_svg(header)`
  returns the logo SVG. Generate both at your build time — SVG loaded via
  `<img>` does not inherit page CSS variables, so generate concrete colors
  rather than relying on `var()` inside the file.

## Fetch-safety rules (why the packages are shaped this way)

- No `main` in the fetchable packages — Host wiring is roots-only.
- No test provides `std.sys.Host`; tests use pure stub layers only, so your
  `blood check` accepts the fetched packages' tests when your `Dep.caps`
  covers them.
- Package name must match its namespace for fetched packages (Blood rule) —
  hence `app.api` / `app.expert` / `app.scenarios` / `app.brand`.
