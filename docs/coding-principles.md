# Coding principles

Keep a change local to the smallest feature that owns it. Use foundation tools only as needed.

| Decision | Guidance |
| --- | --- |
| Where should code live? | Put I/O in [adapters](../src/adapters/), domain decisions in [features](../src/features/), and reusable primitives in [foundation](../src/foundation/). Expose only the feature's public API through its index. |
| How should the core run in tests? | Inject time, IDs and external operations. Keep Node imports and [system implementations](../src/adapters/system.ts) outside the core. Adapters may use packages listed in `dependencies`. |
| How should a workflow fail? | Model outcomes with a discriminated union. Use `Result` when callers need structured error codes and recovery hints. Trace multi-step flows or external failures when useful. |
| What should a test prove? | Assert the exact values users see in CLI output, HTTP responses or downloaded files. Pair a valid case with a nearby invalid one. Verify the rejection reason and absence of success output. Keep examples from real defects. For an optimization, compare against a simple reference when practical. |

[Guardrails](../tests/guardrails/) check mechanical rules. Keep business invariants in feature tests.
Test verification logic with synthetic reports so business failures do not cascade into tooling tests.
When a decision would be easy to undo by mistake, record why in a comment or an [ADR](adr/TEMPLATE.md).
