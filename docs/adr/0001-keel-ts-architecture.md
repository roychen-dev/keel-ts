# ADR-0001 — Executable checks for a small, deterministic core

- **Status** Accepted, revised after testing the verification entry point
- **Date** 2026-12-27
- **Scope** TypeScript sources, tests, contracts and verification

## Decision

Keep [the agent guide](../../AGENTS.md) short. Put enforceable rules in the type system,
[guardrails](../../tests/guardrails/) and [contract tests](../../tests/integration/).
Use [one verification entry point](../../scripts/verify.mjs) for local work and automation.
It runs on Node.js so contributors and CI can use the same command without installing another runtime.

## Rationale and alternatives

- **Boundaries before name checks.** Features depend on foundation and other features' public
  entries. Adapters supply system time, random IDs and file output. Moving those implementations
  out of foundation prevents a renamed import from leaking a host dependency into a feature.
  Required error hints and state-specific snapshot fields belong in TypeScript types.
- **TypeScript AST over import regexes.** A regex missed side-effect and dynamic imports and
  mistook examples for code. The compiler already parses these forms and resolves module paths.
  Check common direct reads of host state, including destructuring. A fixed date is reproducible.
  Tracking arbitrary aliases through a program would amount to maintaining another analyzer.
- **Ajv over hand-written field checks.** Checking keys and enums missed an empty ID and a
  completed snapshot with no completion time. Validate representative outputs against the
  published JSON Schema, including formats. Keep policy about transitions in behavioral tests.
- **Separate success from coverage.** A process can exit successfully after matching zero tests.
  `ok` requires success in the requested scope. Only an unfiltered, successful `all` run earns
  `complete`. Full discovery avoids losing new test directories. Compare reported files with
  files on disk and check TypeScript inputs independently of the compiler's exit code.
- **Keep failures actionable.** JSON reporters can omit assertion diffs. Include the offending
  path, line and rule in guardrail messages so a fresh agent can find the problem.

## v1.1 sample migration

The sample demonstrates one run from input to a final report. Replace the old workflow service,
cancellation API and transition helpers with `runTask` for this linear case. Applications needing
resumable or cancelled tasks should keep their own lifecycle model. The sample CLI schema now
covers the envelope, including a display summary, and only exposes completed or failed snapshots.
Validation errors have no report. Transition-only error codes no longer apply.
