import {
  createAppError, err, ok, type AppError, type Clock, type IdGenerator,
  type Result, type TraceOutcome, type TraceSink
} from "../../foundation/index.js";

interface Dependencies {
  clock: Clock;
  ids: IdGenerator;
  trace: TraceSink;
  execute(task: { id: string; title: string }): void;
}

type ValidationCode = "VALIDATION_EMPTY_ID" | "VALIDATION_EMPTY_TITLE" | "VALIDATION_TITLE_TOO_LONG";
type Snapshot = {
  id: string;
  title: string;
  createdAt: string;
  startedAt: string;
  updatedAt: string;
} & (
  | { state: "completed"; completedAt: string }
  | { state: "failed"; failureCode: "EXECUTION_DEPENDENCY_FAILURE"; failureReason: string }
);

export function runTask(
  input: { id?: string; title: string }, deps: Dependencies
): Result<{ opId: string; snapshot: Snapshot }, AppError<ValidationCode>> {
  const opId = deps.ids.nextId("op");
  const id = input.id?.trim() ?? deps.ids.nextId("task");
  const title = input.title.trim();

  function record(phase: string, decision: string, outcome: TraceOutcome): void {
    deps.trace.emit({ timestamp: deps.clock.nowIso(), opId, component: "sample-workflow", phase, decision, outcome });
  }

  function reject(code: ValidationCode, hint: string) {
    record("validate", code, "rejected");
    return err(createAppError({ code, category: "user", message: "Invalid task", context: { id }, hint }));
  }

  if (!id) return reject("VALIDATION_EMPTY_ID", "Provide a non-empty ID or omit it.");
  if (!title) return reject("VALIDATION_EMPTY_TITLE", "Provide a title.");
  if ([...title].length > 120) return reject("VALIDATION_TITLE_TOO_LONG", "Use at most 120 characters.");

  const createdAt = deps.clock.nowIso();
  record("validate", "pending", "ok");
  const task = { id, title, createdAt, startedAt: deps.clock.nowIso() };
  record("execute", "running", "ok");

  // A rejected input has no report. An accepted task always records its final outcome.
  try {
    deps.execute({ id, title });
  } catch (cause) {
    const failureReason = cause instanceof Error && cause.message.trim() ? cause.message : "Execution failed";
    const updatedAt = deps.clock.nowIso();
    record("finalize", "failed", "error");
    return ok({ opId, snapshot: {
      ...task, updatedAt, state: "failed", failureCode: "EXECUTION_DEPENDENCY_FAILURE", failureReason
    } });
  }

  const completedAt = deps.clock.nowIso();
  record("finalize", "completed", "ok");
  return ok({ opId, snapshot: { ...task, updatedAt: completedAt, state: "completed", completedAt } });
}
