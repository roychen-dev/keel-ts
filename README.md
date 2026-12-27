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

The sample shows how to isolate domain decisions, test state transitions and trace failures.

```sh
npm run cli -- --id task-1 --title "Bootstrap repo" --trace
```

Use `--trace-file run.jsonl` to append events to a file. Combine it with `--trace`
to include the same events in the JSON response.

### Replace the example

Replace the [contract](contracts/README.md), [sample feature](src/features/sample-workflow/) and
[CLI](src/adapters/cli.ts) together with their [fixtures](tests/fixtures/), [unit tests](tests/unit/)
and workflow-specific [integration tests](tests/integration/). Keep the [verification smoke test](tests/integration/verification.spec.ts)
and [guardrails](tests/guardrails/) independent of business names.
