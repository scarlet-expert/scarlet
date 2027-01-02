# Native (`native/`) — legacy pkg/ui app

The pkg/ui Wasm app (`projects.blood`, namespace `preview`), kept so the pkg/ui
path stays viable for future native desktop apps. The current web UI is the
blood-web island in `../web/`; the API library lives in `../api/` (served by
the shell in `../server/`) and the rule engine in `../engine/`. Project
overview and quick commands: `../AGENTS.md`.

## Skills — consult before editing

- **blood**: the Blood language skill, shipped with the compiler repo
  (`anomalyco/blood`, `skills/blood/SKILL.md`) — syntax, stdlib signatures,
  pitfalls. Offline: `blood guide ui` for pkg/ui. In the Blood repo:
  `pkg/ui/examples/` plus `tools/ui-preview/` for pkg/ui work.

## View source

`projects.blood` (namespace `preview`; the contract is `tools/ui-preview/frame.blood`
in the Blood repo — `Model`/`Msg`/`draw`/`on`, zero Wasm imports, state resets
on reload). The API server no longer serves this app; it is kept for the
native path only.

## Rebuild

Run `native/build.sh` from the project root (or `./build.sh` here). It stages
the shared rule engine (`../engine/expert.blood`) into the Blood repo's
ui-preview workspace, builds with the Blood repo's tooling, then rewrites the
host page (`fill_window.py`) so the surface fills 100% of the browser window
with no overflow — `data-height="auto"` lets the host size from CSS and track
window resizes; preview chrome is hidden. Needs `blood`, `rsync`, `python3`,
and `wasm-ld` (Homebrew's `llvm` formula does not ship it; wasi-sdk does).
Machine-local paths come from `.env` or environment variables: `BLOOD_REPO`
(Blood repo checkout, default `../blood`) and `WASI_SDK` / `BLOOD_WASM_LD`
(wasm-ld). Build output goes to `dist/` (gitignored).

## Status and toolchain

This is a legacy preview only: the API server does not serve it, `update.sh`
does not upgrade it, and recent verification covered the server and web island
rather than this native path. The server/web lockfiles target Blood `0.0.30`;
set `BLOOD_TOOLCHAIN=0.0.30` explicitly for compatible builds because the
machine default may differ.
