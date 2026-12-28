import { parseArgs } from "node:util";
import { MemoryTraceSink } from "../foundation/index.js";
import { runTask } from "../features/sample-workflow/index.js";
import { JsonlFileTraceSink, SystemClock, SystemIdGenerator } from "./system.js";

const { values } = parseArgs({
  options: {
    id: { type: "string" },
    title: { type: "string" },
    trace: { type: "boolean" },
    "trace-file": { type: "string" },
    "simulate-failure": { type: "boolean" }
  }
});

const memory = new MemoryTraceSink();
const file = values["trace-file"] ? new JsonlFileTraceSink(values["trace-file"]) : undefined;
const result = runTask({
  ...(values.id === undefined ? {} : { id: values.id }),
  title: values.title ?? ""
}, {
  clock: new SystemClock(),
  ids: new SystemIdGenerator(),
  trace: { emit(event) { memory.emit(event); file?.emit(event); } },
  execute() {
    if (values["simulate-failure"]) throw new Error("Simulated dependency failure");
  }
});

const trace = values.trace ? memory.events() : undefined;
if (!result.ok) {
  console.log(JSON.stringify({ ok: false, error: result.error, trace }));
  process.exitCode = 1;
} else {
  const { id, title, state } = result.value.snapshot;
  const label = state === "completed" ? "Completed" : "Failed";
  const summary = `${label} ${id}: ${title}`;
  console.log(JSON.stringify({ ok: true, report: { ...result.value, summary }, trace }));
  process.exitCode = state === "completed" ? 0 : 2;
}
