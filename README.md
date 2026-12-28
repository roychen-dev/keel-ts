# Keel TS

A minimal, agent-native TypeScript foundation.

*Start small. Stay verifiable.*

## Quick start

Use Node.js 20 or newer with npm. Run these commands from the root of `keel-ts`.

```sh
npm ci
npm run verify -- --tier all
```

If your shell blocks the npm launcher, run `node scripts/verify.mjs --tier all` after installing dependencies.

See [AGENTS.md](AGENTS.md) for where to start a change.

## Verification

| Tier | Scope |
| --- | --- |
| `arch` | TypeScript and repository guardrails |
| `unit` | In-memory behavior and invariants |
| `integration` | Contracts, traces, injected failures and the verification script |
| `fast` | Architecture and unit tests (default) |
| `all` | TypeScript and every `*.test.ts` and `*.spec.ts` file under `tests/`, including new directories |

```sh
npm run verify
npm run verify -- --tier unit
npm run verify --silent -- --tier all --json
```

Pass options after npm's `--` separator. Use `--filter` with a regular expression matching
the suite or test title. File names are not matched. Zero matches fail the run.

For machine-readable output, place `--silent` before the separator to suppress npm's banner
and `--json` after it. Exit codes are 0 for success, 1 for failed checks and 2 for setup or usage errors.
Unfiltered runs fail on skipped tests. The JSON report has one combined Vitest step with
executed and skipped counts, plus a typecheck step when applicable.
`ok` covers the requested scope. Only a successful unfiltered `all` run sets `complete` to true.
Unfiltered verification also fails when Vitest leaves a test file in the selected scope uncollected.

## Sample workflow

```sh
npm run cli -- --id task-1 --title "Bootstrap repo" --trace
```

Read `report.summary` for the displayed result. `ok` indicates accepted input. Check
`report.snapshot.state` for execution success. Exit 0 means completed, 1 means rejected input
(no report), and 2 means a failed task with a report. Use `--simulate-failure` to try the latter.
Add `--trace-file run.jsonl` to append events independently of `--trace`.

### Replace the example

Replace the `sample-*` [feature](src/features/sample-workflow/), [CLI](src/adapters/sample-cli.ts),
[schema](contracts/schemas/sample-workflow.schema.json), [unit tests](tests/unit/sample-workflow.test.ts)
and [output tests](tests/integration/sample-cli.test.ts) together. In [package.json](package.json),
set the project's name, version and description. Point `cli` at the new entry point.
Sync the lockfile and replace this section with the new usage examples. Keep the
verification tests and [guardrails](tests/guardrails/).
