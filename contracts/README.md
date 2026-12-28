# Contracts

Define a schema for public JSON APIs and CLI output consumed by other programs.
Validate untrusted inputs, including model output, at runtime before acting on them.
For shared or persisted data, document compatibility expectations. Internal objects usually need only types.

Update the relevant [schema](schemas/) before changing a public payload.
In [integration tests](../tests/integration/), parse the actual JSON output as `unknown`.
Use a typed Ajv validator to narrow it before reading fields. Include a counterexample.
Document migrations for removed states or error codes in an [ADR](../docs/adr/TEMPLATE.md).
