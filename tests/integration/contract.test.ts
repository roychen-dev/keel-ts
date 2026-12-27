import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { describe, expect, it } from "vitest";
import schema from "../../contracts/schemas/workflow-task.schema.json" with { type: "json" };
import { ERROR_CATEGORIES } from "../../src/foundation/index.js";
import {
  MAX_TITLE_LENGTH,
  TASK_STATES,
  WORKFLOW_ERROR_CODES,
  toTaskSnapshot
} from "../../src/features/sample-workflow/index.js";
import { buildTaskInState, createWorkflowHarness, failingExecutor } from "../fixtures/workflow-builder.js";

const ajv = new Ajv2020();
formats.default(ajv, ["date-time"]);
const snapshot = ajv.compile(schema);
const event = ajv.compile(schema.$defs.TraceEvent);
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe("workflow contract", () => {
  it("matches the published enums and title limit", () => {
    expect(TASK_STATES).toEqual(schema.$defs.TaskState.enum);
    expect(WORKFLOW_ERROR_CODES).toEqual(schema.$defs.ErrorCode.enum);
    expect(ERROR_CATEGORIES).toEqual(schema.$defs.ErrorCategory.enum);
    expect(MAX_TITLE_LENGTH).toBe(schema.properties.title.maxLength);
  });

  it.each(TASK_STATES)("serializes a valid %s snapshot", (state) => {
    const data = toTaskSnapshot(buildTaskInState(state));
    expect(data.state).toBe(state);
    expect(snapshot(data), ajv.errorsText(snapshot.errors)).toBe(true);
    expect(data.createdAt).toMatch(utcTimestamp);
    expect(data.updatedAt).toMatch(utcTimestamp);
  });

  it("rejects malformed snapshots, including fields from the wrong state", () => {
    const pending = toTaskSnapshot(buildTaskInState("pending"));
    for (const change of [
      { id: "" }, { title: 7 }, { createdAt: "2026-02-30T00:00:00.000Z" }, { extra: true },
      { state: "running" }, { startedAt: pending.createdAt }, { completedAt: pending.createdAt },
      { state: "completed", startedAt: pending.createdAt },
      { state: "failed", startedAt: pending.createdAt, failureReason: "Missing code" },
      { failureCode: "EXECUTION_DEPENDENCY_FAILURE" }
    ]) {
      expect(snapshot({ ...pending, ...change }), JSON.stringify(change)).toBe(false);
    }
  });

  it("rejects an empty ID before starting the task", () => {
    const { service, trace } = createWorkflowHarness();
    const result = service.createAndRun({ id: "", title: "Example" });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_EMPTY_ID", category: "user", context: { id: "" }, hint: expect.any(String) }
    });
    expect(trace.events()).toMatchObject([{ opId: "op-0001", outcome: "rejected" }]);
  });

  it("preserves a valid failed snapshot when a dependency supplies no message", () => {
    const { service } = createWorkflowHarness({
      executor: failingExecutor("EXECUTION_DEPENDENCY_FAILURE", "")
    });
    const result = service.createAndRun({ title: "Example" });
    expect(result).toMatchObject({ ok: true, value: { snapshot: { state: "failed" } } });
    if (result.ok) expect(snapshot(result.value.snapshot), ajv.errorsText(snapshot.errors)).toBe(true);
  });

  it("traces each transition and rejection under its own operation ID", () => {
    const { service, trace } = createWorkflowHarness();
    service.createAndRun({ title: "Example" });
    service.createAndRun({ title: "" });
    service.cancel(buildTaskInState("running"));
    service.cancel(buildTaskInState("completed"));
    const events = trace.events();
    expect(events.map(({ opId, outcome }) => [opId, outcome])).toEqual([
      ["op-0001", "ok"], ["op-0001", "ok"], ["op-0001", "ok"],
      ["op-0002", "rejected"], ["op-0003", "ok"], ["op-0004", "rejected"]
    ]);
    for (const data of events) {
      expect(event(data), ajv.errorsText(event.errors)).toBe(true);
      expect(data.timestamp).toMatch(utcTimestamp);
    }
    expect(event({ ...events[0], opId: "" })).toBe(false);
  });
});
