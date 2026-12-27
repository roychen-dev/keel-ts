# Contracts

Update the relevant [schema](schemas/) before changing public payloads or error codes.
Document migrations for removed or repurposed states and error codes in an [ADR](../docs/adr/TEMPLATE.md).

The [contract tests](../tests/integration/) compare exported constants and validate real outputs with Ajv.
Add a valid example and a counterexample for each new constraint.
