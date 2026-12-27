import {
  buildTraceEvent,
  createAppError,
  err,
  ok,
  type Clock,
  type IdGenerator,
  type Result,
  type TraceOutcome,
  type TraceSink
} from "../../foundation/index.js";
import {
  cancelTask,
  completeTask,
  createPendingTask,
  failTask,
  startTask,
  toTaskSnapshot,
  type RunningTask,
  type TaskRecord,
  type TaskSnapshot,
  type WorkflowError
} from "./state-machine.js";

export interface WorkflowExecutor {
  execute(task: RunningTask): Result<void, WorkflowError>;
}

export interface WorkflowDependencies {
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly trace: TraceSink;
  readonly executor: WorkflowExecutor;
}

export interface RunTaskRequest {
  readonly id?: string;
  readonly title: string;
}

export interface RunTaskReport {
  readonly opId: string;
  readonly snapshot: TaskSnapshot;
}

export class WorkflowService {
  private static readonly COMPONENT = "sample-workflow.service";
  private readonly deps: WorkflowDependencies;

  public constructor(deps: WorkflowDependencies) {
    this.deps = deps;
  }

  public createAndRun(request: RunTaskRequest): Result<RunTaskReport, WorkflowError> {
    const opId = this.deps.ids.nextId("op");
    const record = this.record.bind(this, opId);
    const taskId = request.id ?? this.deps.ids.nextId("task");

    const created = createPendingTask({
      id: taskId,
      title: request.title,
      nowIso: this.deps.clock.nowIso()
    });
    if (!created.ok) {
      record("validate", "reject-invalid-input", "rejected", {
        taskId,
        errorCode: created.error.code
      });
      return created;
    }
    record("validate", "create-pending-task", "ok", { taskId });

    const started = startTask(created.value, this.deps.clock.nowIso());
    if (!started.ok) {
      record("transition", "start-failed", "error", {
        taskId,
        errorCode: started.error.code
      });
      return started;
    }
    record("transition", "pending->running", "ok", { taskId });

    const executed = this.runSafely(started.value);
    if (!executed.ok) {
      const failed = failTask(started.value, {
        code: executed.error.code,
        reason: executed.error.message,
        nowIso: this.deps.clock.nowIso()
      });
      if (!failed.ok) {
        record("finalize", "fail-transition-rejected", "error", {
          taskId,
          errorCode: failed.error.code
        });
        return failed;
      }
      record("execute", "running->failed", "error", {
        taskId,
        errorCode: executed.error.code,
        category: executed.error.category
      });
      return ok({ opId, snapshot: toTaskSnapshot(failed.value) });
    }

    const completed = completeTask(started.value, this.deps.clock.nowIso());
    if (!completed.ok) {
      record("finalize", "complete-transition-rejected", "error", {
        taskId,
        errorCode: completed.error.code
      });
      return completed;
    }
    record("finalize", "running->completed", "ok", { taskId });

    return ok({ opId, snapshot: toTaskSnapshot(completed.value) });
  }

  public cancel(task: TaskRecord): Result<RunTaskReport, WorkflowError> {
    const opId = this.deps.ids.nextId("op");
    const record = this.record.bind(this, opId);
    const cancelled = cancelTask(task, this.deps.clock.nowIso());
    if (!cancelled.ok) {
      record("cancel", "reject-cancel-terminal", "rejected", {
        taskId: task.id,
        fromState: task.state,
        errorCode: cancelled.error.code
      });
      return cancelled;
    }
    record("cancel", `${task.state}->cancelled`, "ok", { taskId: task.id });
    return ok({ opId, snapshot: toTaskSnapshot(cancelled.value) });
  }

  private runSafely(task: RunningTask): Result<void, WorkflowError> {
    try {
      return this.deps.executor.execute(task);
    } catch (caught) {
      // Why: Adapters or external executors might throw unexpectedly; normalize to a structured error
      // so callers and trace consumers always receive a deterministic contract shape.
      const message = caught instanceof Error ? caught.message : String(caught);
      return err(
        createAppError({
          code: "EXECUTION_DEPENDENCY_FAILURE",
          category: "retryable",
          message: `Unhandled executor exception: ${message}`,
          context: { taskId: task.id },
          hint: "Inspect executor dependency health and retry if safe."
        })
      );
    }
  }

  private record(
    opId: string,
    phase: string,
    decision: string,
    outcome: TraceOutcome,
    details?: Readonly<Record<string, unknown>>
  ): void {
    this.deps.trace.emit(
      buildTraceEvent({
        timestamp: this.deps.clock.nowIso(),
        opId,
        component: WorkflowService.COMPONENT,
        phase,
        decision,
        outcome,
        ...(details !== undefined ? { details } : {})
      })
    );
  }
}
