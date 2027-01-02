# Rulewell

<img src="web/host/logo-header.svg" alt="Rulewell logo" width="100"/>

*an expert system written in blood*

Propositional rule engine with forward and backward chaining. LLMs handle
natural language; the engine handles reasoning. Auditable, deterministic,
explainable.

## Why

LLMs hallucinate. Pure rule engines can't understand natural language. Rulewell
splits the work: the LLM interprets what you mean, the engine derives what
follows. Every conclusion is traceable to the rules and facts that produced it.

You write the rules. The engine reasons. You own the consequences.

## Features

**Rule engine** — forward chaining to fixpoint, backward chaining with proof
paths, closed-world negation, circular dependency detection, and a retracted
golden scenario for non-monotonic reasoning.

**Projects** — create, edit, and delete projects with an active-project
selector and isolated facts, rules, and wizard state per project.

**Admin console** — dynamic rule builder, inline edit/delete, SVG rule graph
with provenance coloring, proof path visualization, testing sandbox, validation
warnings, search, batch import.

**Guided interview** — one question per screen, progress bar, back button,
answer summary, save and resume. Text input and option buttons for structured
answers.

**Assistant** — conversational rule creation via Mistral API. Two-step
lifecycle: the LLM decides intent, then strict JSON schema mode generates rules
in the exact engine format. The assistant can assert facts, create rules, run
chaining, and prove goals directly.

**Infrastructure** — SQLite persistence through the project-scoped server API,
structured logging configuration, undo/redo, export/import, golden fixture for
acceptance testing, property-based tests, and a mobile breakpoint. localStorage
stores only the theme preference, not application state.

## Quick start

```sh
cd server && blood run    # http://localhost:8080
export MISTRAL_API_KEY=... # optional: enables assistant + wizard questions
# optional: run on PostgreSQL instead of SQLite (schema auto-dispatches):
# DATABASE_URL=postgres://user:pass@host:5432/db blood run
```

Embedding Rulewell's engine, API, or brand in your own Blood project as a
rev-pinned dependency: see `docs/embedding.md`.

The umbrella golden fixture contains 2 facts and 3 rules. Load it with
**Load demo** or `GET /fixture/golden`.

## Stack

[Blood](https://github.com/anomalyco/blood) `0.0.30` ·
[blood-web](https://github.com/anomalyco/blood-web) dev `5740507` · SQLite ·
Mistral API (optional)

Current lockfiles target Blood `0.0.30`. The machine default may differ, so set
`BLOOD_TOOLCHAIN=0.0.30` explicitly for reproducible checks and builds.

## Requirements and verification

See `specs/README.md` for the requirements workflow, the implemented-system
baseline in `specs/baseline/current-system.md`, and the reusable feature
template in `specs/templates/feature-requirements.md`.

Run the full local verification loop after changes:

```sh
export BLOOD_TOOLCHAIN=0.0.30
export BLOOD_NO_VERDICT_CACHE=1
(cd engine && blood check && blood test && blood lint && blood lint --dead)
(cd server && blood check && blood test && blood lint && blood lint --dead && blood build --opt z)
cp engine/expert.blood web/expert.blood
(cd web && blood check && blood test && blood lint && ./tools/lint-dead.sh && ./build.sh && node tools/browser-smoke.cjs && node tools/legend-smoke.cjs && node tools/contrast-smoke.cjs)
git diff --check
```

Playwright and artifact directories are supplied externally. Verification is
local-only unless the repo owner separately approves CI.

## Status

Pre-alpha. The engine and island have unit, property, and browser coverage.
LLM prompts, live provider behavior, and hosted multi-user hardening remain
open areas.
