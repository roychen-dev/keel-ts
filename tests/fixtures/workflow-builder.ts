import {
  DeterministicIdGenerator,
  FakeClock,
  MemoryTraceSink,
  createAppError,
  err,
  ok,
  type Result
} from "../../src/foundation/index.js";
import {
  WorkflowService,
  cancelTask,
  completeTask,
  createPendingTask,
  failTask,
  startTask,
  type RunningTask,
  type TaskRecord,
  type TaskState,
  type WorkflowError,
  type WorkflowErrorCode,
  type WorkflowExecutor
} from "../../src/features/sample-workflow/index.js";

export interface TestHarnessOptions {
  readonly initialIso?: string;
  readonly stepDurationMs?: number;
  readonly executor?: WorkflowExecutor;
}

export interface WorkflowTestHarness {
  readonly clock: FakeClock;
  readonly ids: DeterministicIdGenerator;
  readonly trace: MemoryTraceSink;
  readonly service: WorkflowService;
}

export function createWorkflowHarness(options: TestHarnessOptions = {}): WorkflowTestHarness {
  const clock = new FakeClock(options.initialIso ?? "2026-06-01T12:00:00.000Z");
  const ids = new DeterministicIdGenerator();
  const trace = new MemoryTraceSink();
  const stepDurationMs = options.stepDurationMs ?? 250;

  const defaultExecutor: WorkflowExecutor = {
    execute(_task: RunningTask): Result<void, WorkflowError> {
      clock.advanceMs(stepDurationMs);
      return ok(undefined);
    }
  };

  const service = new WorkflowService({
    clock,
    ids,
    trace,
    executor: options.executor ?? defaultExecutor
  });

  return { clock, ids, trace, service };
}

export function failingExecutor(
  code: WorkflowErrorCode,
  message: string,
  clock?: FakeClock,
  advanceMs = 100
): WorkflowExecutor {
  return {
    execute(task: RunningTask): Result<void, WorkflowError> {
      clock?.advanceMs(advanceMs);
      return err(
        createAppError({
          code,
          category: "retryable",
          message,
          context: { taskId: task.id },
          hint: "Retry after inspecting injected dependency failure."
        })
      );
    }
  };
}

export function throwingExecutor(errorMessage: string): WorkflowExecutor {
  return {
    execute(_task: RunningTask): Result<void, WorkflowError> {
      throw new Error(errorMessage);
    }
  };
}

export function buildTaskInState(
  targetState: TaskState,
  overrides: { id?: string; title?: string } = {}
): TaskRecord {
  const id = overrides.id ?? "task-fixture-0001";
  const title = overrides.title ?? "Synthetic fixture task";

  const created = createPendingTask({ id, title, nowIso: "2026-06-01T12:00:00.000Z" });
  if (!created.ok) {
    throw new Error(`Fixture failed to build pending task: ${created.error.message}`);
  }
  if (targetState === "pending") {
    return created.value;
  }

  if (targetState === "cancelled") {
    const cancelled = cancelTask(created.value, "2026-06-01T12:00:01.000Z");
    if (!cancelled.ok) {
      throw new Error(`Fixture failed to cancel task: ${cancelled.error.message}`);
    }
    return cancelled.value;
  }

  const running = startTask(created.value, "2026-06-01T12:00:01.000Z");
  if (!running.ok) {
    throw new Error(`Fixture failed to start task: ${running.error.message}`);
  }
  if (targetState === "running") {
    return running.value;
  }

  if (targetState === "completed") {
    const completed = completeTask(running.value, "2026-06-01T12:00:02.000Z");
    if (!completed.ok) {
      throw new Error(`Fixture failed to complete task: ${completed.error.message}`);
    }
    return completed.value;
  }

  const failed = failTask(running.value, {
    code: "EXECUTION_DEPENDENCY_FAILURE",
    reason: "Injected fixture failure",
    nowIso: "2026-06-01T12:00:02.000Z"
  });
  if (!failed.ok) {
    throw new Error(`Fixture failed to fail task: ${failed.error.message}`);
  }
  return failed.value;
}
