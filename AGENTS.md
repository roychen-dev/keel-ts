# Working in this repository

| Task | Read |
| --- | --- |
| Change behavior | The feature's local AGENTS.md, if present, and its tests |
| Run a specific test | [Verification options](README.md#verification) |
| Choose a module boundary | [Coding principles](docs/coding-principles.md) |
| Change a public payload | [Contract rules](contracts/README.md) |
| Change a repository rule | [Guardrails](tests/guardrails/) and the relevant [decision](docs/adr/) |

For the first real feature, replace the `sample-*` workflow and update the package metadata
and entry points unless the user asks to keep the example.

Write a failing test before changing behavior. Preserve unrelated work.
Explain non-obvious decisions near the code or in an ADR. Never weaken checks to get a pass.

For JSON output, use `npm run verify --silent -- --tier all --json`.

- During development run `npm run verify`.
- Before handoff run `npm run verify -- --tier all` and report any gaps.
