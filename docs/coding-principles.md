# Coding principles

Keep a change local to the smallest feature that owns the behavior.

| Decision | Guidance |
| --- | --- |
| Where should code live? | Put I/O in [adapters](../src/adapters/), domain decisions in [features](../src/features/), and reusable primitives in [foundation](../src/foundation/). Expose only the feature's public API through its index. |
| How should the core run in tests? | Inject time, IDs and external operations. Keep Node imports and [system implementations](../src/adapters/system.ts) outside the core. Adapters may use packages listed in `dependencies`. |
| How should a workflow fail? | Use a discriminated union for lifecycle states. Return a typed Result with a stable error code, context and recovery hint. Trace decisions under the same operation ID. |
| What should a test prove? | Pair a valid case with a nearby invalid one. Check the specific reason for rejection. For an optimization, compare against a simple reference when practical. |

[Guardrails](../tests/guardrails/) check mechanical rules. Keep business invariants in feature tests.
When a decision would be easy to undo by mistake, record why in a comment or an [ADR](adr/TEMPLATE.md).
