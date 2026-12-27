import { describe, expect, expectTypeOf, it } from "vitest";
import {
  MAX_TITLE_LENGTH,
  TASK_STATES,
  cancelTask,
  completeTask,
  createPendingTask,
  failTask,
  isTerminalState,
  startTask,
  toTaskSnapshot,
  type WorkflowError,
  type TaskSnapshot
} from "../../src/features/sample-workflow/index.js";
import { buildTaskInState } from "../fixtures/workflow-builder.js";

describe("sample-workflow state machine", () => {
  it("rejects empty or whitespace-only titles with VALIDATION_EMPTY_TITLE", () => {
    expectTypeOf<WorkflowError["hint"]>().toEqualTypeOf<string>();
    const result = createPendingTask({
      id: "task-0001",
      title: "   \t\n ",
      nowIso: "2026-06-01T00:00:00.000Z"
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_EMPTY_TITLE");
      expect(result.error.category).toBe("user");
      expect(result.error.hint).toBeTruthy();
    }
  });

  it("rejects titles longer than MAX_TITLE_LENGTH", () => {
    const result = createPendingTask({
      id: "task-0002",
      title: "x".repeat(MAX_TITLE_LENGTH + 1),
      nowIso: "2026-06-01T00:00:00.000Z"
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_TITLE_TOO_LONG");
      expect(result.error.category).toBe("user");
      expect(result.error.context["maxLength"]).toBe(MAX_TITLE_LENGTH);
    }
  });

  it("supports valid pending -> running -> completed lifecycle", () => {
    expectTypeOf<Extract<TaskSnapshot, { state: "completed" }>["completedAt"]>().toEqualTypeOf<string>();
    const created = createPendingTask({
      id: "task-0003",
      title: "  Build verifiable baseline  ",
      nowIso: "2026-06-01T00:00:00.000Z"
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.title).toBe("Build verifiable baseline");

    const started = startTask(created.value, "2026-06-01T00:00:01.000Z");
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const completed = completeTask(started.value, "2026-06-01T00:00:02.000Z");
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;

    expect(toTaskSnapshot(completed.value)).toEqual({
      id: "task-0003",
      title: "Build verifiable baseline",
      state: "completed",
      createdAt: "2026-06-01T00:00:00.000Z",
      startedAt: "2026-06-01T00:00:01.000Z",
      completedAt: "2026-06-01T00:00:02.000Z",
      updatedAt: "2026-06-01T00:00:02.000Z"
    });
  });

  it("allows cancelling both pending and running tasks while preserving startedAt", () => {
    const pendingCancelled = cancelTask(buildTaskInState("pending"), "2026-06-01T12:01:00.000Z");
    expect(pendingCancelled.ok).toBe(true);
    if (pendingCancelled.ok) {
      expect(pendingCancelled.value.startedAt).toBeUndefined();
    }

    const runningCancelled = cancelTask(buildTaskInState("running"), "2026-06-01T12:01:00.000Z");
    expect(runningCancelled.ok).toBe(true);
    if (runningCancelled.ok) {
      expect(runningCancelled.value.startedAt).toBe("2026-06-01T12:00:01.000Z");
    }
  });

  it("invariant: terminal states are strictly absorbing across all transition functions", () => {
    const terminalStates = TASK_STATES.filter(isTerminalState);
    expect(terminalStates).toEqual(["completed", "failed", "cancelled"]);

    for (const state of terminalStates) {
      const task = buildTaskInState(state);
      const attempts = [
        startTask(task, "2026-06-01T13:00:00.000Z"),
        completeTask(task, "2026-06-01T13:00:00.000Z"),
        failTask(task, {
          code: "EXECUTION_DEPENDENCY_FAILURE",
          reason: "Should be rejected",
          nowIso: "2026-06-01T13:00:00.000Z"
        }),
        cancelTask(task, "2026-06-01T13:00:00.000Z")
      ];

      for (const attempt of attempts) {
        expect(attempt.ok).toBe(false);
        if (!attempt.ok) {
          expect(attempt.error.code).toBe("STATE_INVALID_TRANSITION");
          expect(attempt.error.category).toBe("invariant");
        }
      }
    }
  });

  it("invariant: cannot complete or fail a pending task directly", () => {
    const pending = buildTaskInState("pending");

    const completed = completeTask(pending, "2026-06-01T12:00:05.000Z");
    const failed = failTask(pending, {
      code: "EXECUTION_DEPENDENCY_FAILURE",
      reason: "Skipped start",
      nowIso: "2026-06-01T12:00:05.000Z"
    });

    expect(completed.ok).toBe(false);
    expect(failed.ok).toBe(false);
    if (!completed.ok) expect(completed.error.code).toBe("STATE_INVALID_TRANSITION");
    if (!failed.ok) expect(failed.error.code).toBe("STATE_INVALID_TRANSITION");
  });
});
