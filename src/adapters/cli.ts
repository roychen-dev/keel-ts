import { MemoryTraceSink, createAppError, err, ok } from "../foundation/index.js";
import { WorkflowService, type WorkflowExecutor } from "../features/sample-workflow/index.js";
import { JsonlFileTraceSink, SystemClock, SystemIdGenerator } from "./system.js";

interface CliOptions {
  readonly id?: string;
  readonly title: string;
  readonly simulateFailure: boolean;
  readonly includeTrace: boolean;
  readonly traceFile?: string;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let id: string | undefined;
  let title = "";
  let simulateFailure = false;
  let includeTrace = false;
  let traceFile: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--id" && argv[i + 1] !== undefined) {
      id = argv[i + 1];
      i += 1;
    } else if (arg === "--title" && argv[i + 1] !== undefined) {
      title = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--simulate-failure") {
      simulateFailure = true;
    } else if (arg === "--trace") {
      includeTrace = true;
    } else if (arg === "--trace-file" && argv[i + 1] !== undefined) {
      traceFile = argv[i + 1];
      i += 1;
    }
  }

  return {
    ...(id !== undefined ? { id } : {}),
    title,
    simulateFailure,
    includeTrace,
    ...(traceFile !== undefined ? { traceFile } : {})
  };
}

function main(argv: readonly string[]): number {
  const options = parseArgs(argv);
  const memoryTrace = options.includeTrace ? new MemoryTraceSink() : undefined;
  const fileTrace = options.traceFile === undefined ? undefined : new JsonlFileTraceSink(options.traceFile);

  const executor: WorkflowExecutor = {
    execute(task) {
      if (options.simulateFailure) {
        return err(
          createAppError({
            code: "EXECUTION_DEPENDENCY_FAILURE",
            category: "retryable",
            message: `Simulated downstream failure while running '${task.id}'.`,
            context: { taskId: task.id },
            hint: "Re-run without --simulate-failure."
          })
        );
      }
      return ok(undefined);
    }
  };

  const service = new WorkflowService({
    clock: new SystemClock(),
    ids: new SystemIdGenerator(),
    trace: {
      emit(event) {
        memoryTrace?.emit(event);
        fileTrace?.emit(event);
      }
    },
    executor
  });

  const result = service.createAndRun({
    ...(options.id !== undefined ? { id: options.id } : {}),
    title: options.title
  });

  const payload = result.ok
    ? {
        ok: true,
        report: result.value,
        ...(memoryTrace !== undefined ? { trace: memoryTrace.events() } : {})
      }
    : {
        ok: false,
        error: result.error,
        ...(memoryTrace !== undefined ? { trace: memoryTrace.events() } : {})
      };

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  if (!result.ok) {
    return 1;
  }
  return result.value.snapshot.state === "failed" ? 2 : 0;
}

process.exitCode = main(process.argv.slice(2));
