import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DeterministicIdGenerator,
  FakeClock,
  ok
} from "../../src/foundation/index.js";
import { JsonlFileTraceSink } from "../../src/adapters/system.js";
import { WorkflowService } from "../../src/features/sample-workflow/index.js";
import {
  createWorkflowHarness,
  failingExecutor,
  throwingExecutor
} from "../fixtures/workflow-builder.js";

describe("fault injection and structured trace observability", () => {
  it("records deterministic JSONL decision trace for a successful run", () => {
    const harness = createWorkflowHarness({
      initialIso: "2026-06-01T10:00:00.000Z",
      stepDurationMs: 500
    });

    const result = harness.service.createAndRun({ title: "Deterministic run" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.opId).toBe("op-0001");
    expect(result.value.snapshot.id).toBe("task-0001");
    expect(result.value.snapshot.state).toBe("completed");
    expect(result.value.snapshot).toMatchObject({ completedAt: "2026-06-01T10:00:00.500Z" });

    const parsedLines = harness.trace
      .toJsonl()
      .split("\n")
      .map((line) => JSON.parse(line) as { phase: string; decision: string; outcome: string });

    expect(parsedLines.map((e) => `${e.phase}:${e.decision}:${e.outcome}`)).toEqual([
      "validate:create-pending-task:ok",
      "transition:pending->running:ok",
      "finalize:running->completed:ok"
    ]);
  });

  it("transitions to failed and traces retryable category on injected dependency error", () => {
    const clock = new FakeClock("2026-06-01T10:00:00.000Z");
    const harness = createWorkflowHarness({
      executor: failingExecutor("EXECUTION_DEPENDENCY_FAILURE", "Simulated 503 outage", clock, 300)
    });

    const result = harness.service.createAndRun({ title: "Fault injected run" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.snapshot.state).toBe("failed");
    expect(result.value.snapshot).toMatchObject({
      failureCode: "EXECUTION_DEPENDENCY_FAILURE",
      failureReason: "Simulated 503 outage"
    });

    const failureEvent = harness.trace.events().find((e) => e.phase === "execute");
    expect(failureEvent).toBeDefined();
    expect(failureEvent?.outcome).toBe("error");
    expect(failureEvent?.decision).toBe("running->failed");
    expect(failureEvent?.opId).toBe(result.value.opId);
    expect(failureEvent?.details?.["category"]).toBe("retryable");
  });

  it("normalizes unexpected thrown exceptions into structured EXECUTION_DEPENDENCY_FAILURE", () => {
    const harness = createWorkflowHarness({
      executor: throwingExecutor("Unexpected socket reset")
    });

    const result = harness.service.createAndRun({ title: "Unhandled exception test" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.snapshot.state).toBe("failed");
    expect(result.value.snapshot).toMatchObject({
      failureCode: "EXECUTION_DEPENDENCY_FAILURE",
      failureReason: expect.stringContaining("Unexpected socket reset")
    });
    expect(harness.trace.events().at(-1)).toMatchObject({
      opId: result.value.opId, decision: "running->failed", outcome: "error"
    });
  });

  it("returns and writes the same trace when both CLI destinations are requested", () => {
    const dir = mkdtempSync(join(tmpdir(), "keel-ts-cli-"));
    try {
      const path = join(dir, "run.jsonl");
      const run = spawnSync(process.execPath, [
        "--import", "tsx", "src/adapters/cli.ts", "--title", "Example",
        "--trace", "--trace-file", path, "--simulate-failure"
      ], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(2);
      const output = JSON.parse(run.stdout);
      const events = readFileSync(path, "utf8").trim().split("\n").map((line) => JSON.parse(line));
      expect(events).toHaveLength(3);
      expect(output.trace).toEqual(events);
      expect(events.every((event) => event.opId === output.report.opId)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes valid UTF-8 JSONL traces to an isolated temp file without polluting repo", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "keel-ts-trace-"));
    try {
      const tracePath = join(tempDir, "nested", "run.jsonl");
      const service = new WorkflowService({
        clock: new FakeClock("2026-06-01T10:00:00.000Z"),
        ids: new DeterministicIdGenerator(),
        trace: new JsonlFileTraceSink(tracePath),
        executor: { execute: () => ok(undefined) }
      });

      const result = service.createAndRun({ title: "File sink verification" });
      expect(result.ok).toBe(true);

      const lines = readFileSync(tracePath, "utf8").trim().split("\n");
      expect(lines).toHaveLength(3);
      for (const line of lines) {
        const parsed = JSON.parse(line) as { opId: string };
        expect(parsed.opId).toBe("op-0001");
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
