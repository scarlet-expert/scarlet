# Scarlet

<img src="web/host/logo-header.svg" alt="Scarlet logo" width="100"/>

*an expert system written in blood*

Propositional rule engine with forward and backward chaining. LLMs handle
natural language; the engine handles reasoning. Auditable, deterministic,
explainable.

## Why

LLMs hallucinate. Pure rule engines can't understand natural language. Scarlet
splits the work: the LLM interprets what you mean, the engine derives what
follows. Every conclusion is traceable to the rules and facts that produced it.

You write the rules. The engine reasons. You own the consequences.

## Features

**Rule engine** — forward chaining to fixpoint, backward chaining with proof
paths, closed-world negation, retraction, circular dependency detection.

**Admin console** — dynamic rule builder, inline edit/delete, SVG rule graph
with provenance coloring, proof path visualization, testing sandbox, validation
warnings, search, batch import.

**Guided interview** — one question per screen, progress bar, back button,
answer summary, save and resume. Structured question types (text, radio,
dropdown).

**Assistant** — conversational rule creation via Mistral API. Two-step
lifecycle: the LLM decides intent, then strict JSON schema mode generates rules
in the exact engine format. The assistant can assert facts, create rules, run
chaining, and prove goals directly.

**Infrastructure** — SQLite + localStorage persistence, structured logging,
undo/redo, export/import, golden fixture for acceptance testing, property-based
tests, mobile responsive.

## Quick start

```sh
cd server && blood run    # http://localhost:8080
export MISTRAL_API_KEY=... # enables assistant + wizard questions
```

## Stack

[Blood](https://github.com/anomalyco/blood) ·
[blood-web](https://github.com/anomalyco/blood-web) · SQLite · Mistral API

## Status

Pre-alpha. Engine is stable and tested. UI is functional. LLM prompts are
being tuned.
