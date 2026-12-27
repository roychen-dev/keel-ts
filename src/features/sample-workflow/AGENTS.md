# Sample workflow

Start with [state transitions](state-machine.ts) or [service orchestration](service.ts).

- Terminal states preserve history. See the [invariant tests](../../../tests/unit/state-machine.test.ts).
- A rejected request returns an error. An executor failure returns a report with a failed snapshot.
- Trace every transition and rejection under the request's operation ID. See the [contract tests](../../../tests/integration/contract.test.ts).
