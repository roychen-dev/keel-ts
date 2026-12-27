import { createAppError, err, ok, type AppError, type Result } from "../../foundation/index.js";

export const MAX_TITLE_LENGTH = 120;

export const TASK_STATES = ["pending", "running", "completed", "failed", "cancelled"] as const;
export type TaskState = (typeof TASK_STATES)[number];

export const WORKFLOW_ERROR_CODES = [
  "VALIDATION_EMPTY_ID",
  "VALIDATION_EMPTY_TITLE",
  "VALIDATION_TITLE_TOO_LONG",
  "STATE_INVALID_TRANSITION",
  "EXECUTION_DEPENDENCY_FAILURE",
  "INVARIANT_VIOLATION"
] as const;
export type WorkflowErrorCode = (typeof WORKFLOW_ERROR_CODES)[number];

export type WorkflowError = AppError<WorkflowErrorCode>;

interface BaseTask {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PendingTask extends BaseTask {
  readonly state: "pending";
}

export interface RunningTask extends BaseTask {
  readonly state: "running";
  readonly startedAt: string;
}

export interface CompletedTask extends BaseTask {
  readonly state: "completed";
  readonly startedAt: string;
  readonly completedAt: string;
}

export interface FailedTask extends BaseTask {
  readonly state: "failed";
  readonly startedAt: string;
  readonly failureCode: WorkflowErrorCode;
  readonly failureReason: string;
}

export interface CancelledTask extends BaseTask {
  readonly state: "cancelled";
  readonly startedAt?: string;
}

/**
 * Explicit discriminated-union state model.
 * Why: Impossible states (e.g. a completed task without `completedAt`, or a pending task
 * with a `failureCode`) are unrepresentable at compile time.
 */
export type TaskRecord = PendingTask | RunningTask | CompletedTask | FailedTask | CancelledTask;

export type TaskSnapshot = TaskRecord;

export function isTerminalState(state: TaskState): boolean {
  return state === "completed" || state === "failed" || state === "cancelled";
}

export function createPendingTask(params: {
  id: string;
  title: string;
  nowIso: string;
}): Result<PendingTask, WorkflowError> {
  if (params.id.length === 0) {
    return err(
      createAppError({
        code: "VALIDATION_EMPTY_ID",
        category: "user",
        message: "Task ID must not be empty.",
        context: { id: params.id },
        hint: "Provide a non-empty ID or omit it to generate one."
      })
    );
  }
  const normalized = params.title.trim();
  if (normalized.length === 0) {
    return err(
      createAppError({
        code: "VALIDATION_EMPTY_TITLE",
        category: "user",
        message: "Task title must not be empty.",
        context: { id: params.id },
        hint: "Provide a non-empty title string."
      })
    );
  }
  if (normalized.length > MAX_TITLE_LENGTH) {
    return err(
      createAppError({
        code: "VALIDATION_TITLE_TOO_LONG",
        category: "user",
        message: `Task title exceeds maximum length of ${MAX_TITLE_LENGTH} characters.`,
        context: { id: params.id, length: normalized.length, maxLength: MAX_TITLE_LENGTH },
        hint: `Shorten the title to <= ${MAX_TITLE_LENGTH} characters.`
      })
    );
  }

  return ok({
    id: params.id,
    title: normalized,
    state: "pending",
    createdAt: params.nowIso,
    updatedAt: params.nowIso
  });
}

export function startTask(task: TaskRecord, nowIso: string): Result<RunningTask, WorkflowError> {
  if (task.state !== "pending") {
    return invalidTransition(task, "running");
  }
  return ok({
    id: task.id,
    title: task.title,
    state: "running",
    createdAt: task.createdAt,
    startedAt: nowIso,
    updatedAt: nowIso
  });
}

export function completeTask(task: TaskRecord, nowIso: string): Result<CompletedTask, WorkflowError> {
  if (task.state !== "running") {
    return invalidTransition(task, "completed");
  }
  return ok({
    id: task.id,
    title: task.title,
    state: "completed",
    createdAt: task.createdAt,
    startedAt: task.startedAt,
    completedAt: nowIso,
    updatedAt: nowIso
  });
}

export function failTask(
  task: TaskRecord,
  params: { code: WorkflowErrorCode; reason: string; nowIso: string }
): Result<FailedTask, WorkflowError> {
  if (task.state !== "running") {
    return invalidTransition(task, "failed");
  }
  return ok({
    id: task.id,
    title: task.title,
    state: "failed",
    createdAt: task.createdAt,
    startedAt: task.startedAt,
    updatedAt: params.nowIso,
    failureCode: params.code,
    // A dependency may omit its message. The contract still requires a nonempty reason.
    failureReason: params.reason || params.code
  });
}

export function cancelTask(task: TaskRecord, nowIso: string): Result<CancelledTask, WorkflowError> {
  // Invariant: Terminal states are absorbing; never overwrite completed/failed/cancelled history.
  if (isTerminalState(task.state)) {
    return invalidTransition(task, "cancelled");
  }
  const base = {
    id: task.id,
    title: task.title,
    state: "cancelled" as const,
    createdAt: task.createdAt,
    updatedAt: nowIso
  };
  return ok(task.state === "running" ? { ...base, startedAt: task.startedAt } : base);
}

export function toTaskSnapshot(task: TaskRecord): TaskSnapshot {
  // Project only public fields even when the caller supplies an extended record.
  const base: BaseTask = {
    id: task.id,
    title: task.title,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
  switch (task.state) {
    case "pending":
      return { ...base, state: task.state };
    case "running":
      return { ...base, state: task.state, startedAt: task.startedAt };
    case "completed":
      return { ...base, state: task.state, startedAt: task.startedAt, completedAt: task.completedAt };
    case "failed":
      return {
        ...base,
        state: task.state,
        startedAt: task.startedAt,
        failureCode: task.failureCode,
        failureReason: task.failureReason
      };
    case "cancelled":
      return task.startedAt !== undefined
        ? { ...base, state: task.state, startedAt: task.startedAt }
        : { ...base, state: task.state };
  }
}

function invalidTransition(task: TaskRecord, target: TaskState): Result<never, WorkflowError> {
  return err(
    createAppError({
      code: "STATE_INVALID_TRANSITION",
      category: "invariant",
      message: `Cannot transition task '${task.id}' from '${task.state}' to '${target}'.`,
      context: { id: task.id, from: task.state, to: target },
      hint: "Verify task lifecycle state before applying the transition."
    })
  );
}
