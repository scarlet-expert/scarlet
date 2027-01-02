# Feature requirements template

Use this file for a new delta at `specs/changes/CHANGE_ID/README.md`.
Replace every placeholder, delete irrelevant sections, and mark unknowns
`TODO(verify)`. Do not invent evidence or turn a candidate into an approved
requirement. Keep private commercial-wrapper and other non-public information
out.

## Delta metadata

- Change ID: `CHANGE_ID`
- Status: `Draft | In review | Approved | Implemented | Verified`
- Owner: `OWNER_NAME`
- Created: `YYYY-MM-DD`
- Updated: `YYYY-MM-DD`
- Base SHA: `BASE_SHA`
- Related requirements: `RELATED_IDS_OR_NONE`

## 1. Job and evidence

- Job statement: When `CIRCUMSTANCE`, `ACTOR` wants `PROGRESS`, so that
  `OUTCOME`.
- Current alternatives: `ALTERNATIVES_INCLUDE_NON_CONSUMPTION`.
- Evidence: `FACTS_COMMITS_LOGS_INTERVIEWS`.
- Evidence strength: `Shown | Likely | Unproven`, with `Reason`.
- Discovery questions use past behavior: `PAST_BEHAVIOR_QUESTIONS`.

## 2. Diagnosis and guiding policy

- Critical challenge: `CAUSE_OR_STRUCTURE_NOT_SYMPTOM`.
- Evidence for the diagnosis: `SUPPORTING_FACTS`.
- What would prove it wrong: `FALSIFICATION_SIGNAL`.
- Guiding policy: `APPROACH_AND_CONCENTRATION`.
- Therefore we will not: `RULED_OUT_OPTIONS`.

## 3. Scope and assumptions

- Goals: `GOALS`.
- Non-goals: `NON_GOALS`.
- Assumptions table: `ASSUMPTION | Impact 1-5 | Uncertainty 1-5 | Test | Pass criterion | Owner`.
- Riskiest assumption and smallest test: `RISK_AND_MVP`.

## 4. Users and workflow

- Actors and permissions: `ACTORS_AND_PERMISSIONS`.
- Preconditions: `PRECONDITIONS`.
- Main flow: `MAIN_FLOW`.
- Alternate flows: `ALTERNATE_FLOWS`.
- Error and recovery flows: `ERROR_AND_RECOVERY_FLOWS`.

## 5. Functional requirements

For each requirement, record `ID`, statement, rationale, invariants, and an
acceptance scenario.

- `REQ_ID`: `REQUIREMENT`.
  - Invariants: `INVARIANTS`.
  - Acceptance: Given `CONTEXT`, when `ACTION`, then `OBSERVABLE_RESULT`.

## 6. Domain model and architecture

- Ubiquitous language: `TERMS_AND_DEFINITIONS`.
- Bounded contexts and owners: `CONTEXTS_AND_OWNERS`.
- Entities, value objects, and aggregates: `MODEL_AND_CONSISTENCY_BOUNDARIES`.
- Dependency direction and adapters: `INWARD_DEPENDENCIES_AND_ADAPTERS`.
- External-model anti-corruption layer: `ACL_FOR_LLM_VENDOR_LEGACY_OR_OTHER_EXTERNAL_MODELS`.

## 7. Data and API contracts

- Request/response schemas: `SCHEMAS_AND_REQUIRED_FIELDS`.
- Snapshot or persisted fields: `PERSISTED_FIELDS_AND_OWNERSHIP`.
- Project or tenant isolation: `ISOLATION_RULES`.
- Migration and rollback: `MIGRATION_AND_ROLLBACK`.
- Compatibility and dependency pins: `COMPATIBILITY_AND_PINS`.

## 8. Nonfunctional requirements

- Loading, offline, and error behavior: `LOAD_AND_ERROR_REQUIREMENTS`.
- Concurrency and stale responses: `CONCURRENCY_REQUIREMENTS`.
- Security and privacy: `SECURITY_AND_PRIVACY_REQUIREMENTS`.
- Accessibility and inclusive design: `ACCESSIBILITY_REQUIREMENTS`.
- Performance and scale: `PERFORMANCE_REQUIREMENTS`.
- Observability: `LOGGING_METRICS_AND_TRACE_REQUIREMENTS`.
- Toolchain and compatibility: `TOOLCHAIN_REQUIREMENTS`.
- Public-repo boundary: `PUBLIC_BOUNDARY_REQUIREMENTS`.

## 9. Acceptance and verification

- Acceptance scenarios: `GIVEN WHEN THEN_IDS`.
- Unit and property tests: `TEST_FILES_AND_CASES`.
- Golden fixtures: `FIXTURES_AND_EXPECTED_RESULTS`.
- Browser and accessibility checks: `BROWSER_AND_ACCESSIBILITY_CHECKS`.
- Negative, race, and recovery cases: `NEGATIVE_RACE_AND_RECOVERY_CASES`.
- Required commands and expected evidence: `COMMANDS_AND_EVIDENCE`.
- Independent review: `REVIEWER_AND_FINDINGS`.

## 10. Delivery

- Vertical slices or tracer bullets: `SLICES_AND_END_TO_END_PATHS`.
- Dependencies and sequence: `DEPENDENCIES_AND_SEQUENCE`.
- Owners and estimate ranges: `OWNERS_AND_RANGES`.
- Rollback and stop conditions: `ROLLBACK_AND_STOP_CONDITIONS`.
- Definition of done: `DONE_CRITERIA_AND_REQUIRED_EVIDENCE`.

## 11. Open questions and review log

- `TODO(verify): UNKNOWN_FACT_OR_DECISION_and_owner`.
- Review history: `DATE_REVIEWER_FINDINGS_AND_RESOLUTION`.
