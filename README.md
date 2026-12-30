# Keel TS

A minimal TypeScript starter for teams working with AI coding agents.

*Start small. Stay verifiable.*

A test runner can report success even when it missed an entire test file.
Keel compares the files on disk with the Vitest report, checks TypeScript and
module boundaries, and tells you whether the run covered the whole project.
There are no runtime dependencies.

## Quick start

[Use this template](https://github.com/roychen-dev/keel-ts/generate) on GitHub or
[download a release](https://github.com/roychen-dev/keel-ts/releases/latest).
From the project root, use Node.js 20 or newer and npm. CI runs on Node.js 24.

```sh
npm ci
npm run verify -- --tier all
```

If your shell blocks the npm launcher, run `node scripts/verify.mjs --tier all` after installing dependencies.

For your first feature, follow [AGENTS.md](AGENTS.md) and [replace the example](#replace-the-example).
Keep domain logic in [features](src/features/), put I/O in [adapters](src/adapters/) and
use [foundation](src/foundation/) helpers as needed. See the
[coding principles](docs/coding-principles.md) and [contract guide](contracts/README.md).

## Verification

The [GitHub Actions workflow](.github/workflows/verify.yml) runs the full check on
pull requests and pushes to `main`. Use the default fast check while editing.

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
update the name, version, description and repository URL. Point `cli` at the new entry point.
Sync the lockfile and replace this section with the new usage examples. Keep the
verification tests and [guardrails](tests/guardrails/).

## What verification catches

In two small quotation projects built by coding agents, we introduced five faults
one at a time. In both projects, feature tests caught two faults on their own.
Running the same code through full verification caught all five.

| Injected fault | Check that caught it |
| --- | --- |
| Displayed total multiplied by ten | Draft text assertion |
| Expected total off by one cent | Amount assertion |
| Key test skipped | Test integrity and skip checks |
| Test file excluded from collection | File discovery check |
| Direct system clock read in a feature | Architecture check |

These were selected regression cases, three of which target Keel's checks directly.
A complete run only confirms that the configured checks passed. Write tests for your
own business rules and the output users actually receive.

## License

[MIT](LICENSE) © 2026 Roy Chen. You can use Keel in commercial and private projects.
Keep the copyright and permission notices with copies or substantial portions of Keel.
