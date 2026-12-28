import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { assert, expect, it } from "vitest";
import type { AppError, TraceEvent } from "../../src/foundation/index.js";
import schema from "../../contracts/schemas/sample-workflow.schema.json" with { type: "json" };

interface CliReport {
  opId: string;
  summary: string;
  snapshot: { state: "completed" | "failed"; completedAt?: string };
}

type CliPayload = { trace?: readonly TraceEvent[] } & (
  | { ok: true; report: CliReport }
  | { ok: false; error: AppError }
);

const ajv = new Ajv2020();
formats.default(ajv, ["date-time"]);
const valid = ajv.compile<CliPayload>(schema);

function cli(status: number, ...args: string[]) {
  const run = spawnSync(process.execPath, ["--import", "tsx", "src/adapters/sample-cli.ts", ...args],
    { encoding: "utf8", timeout: 10_000 });
  if (run.error) throw run.error;
  expect(run.status, run.stderr).toBe(status);
  const payload: unknown = JSON.parse(run.stdout);
  assert(valid(payload), ajv.errorsText(valid.errors));
  return payload;
}

it("prints the exact completed summary and writes the same events to JSONL", () => {
  const dir = mkdtempSync(join(tmpdir(), "keel-ts-cli-"));
  try {
    const file = join(dir, "nested", "events.jsonl");
    const data = cli(0, "--id", "t1", "--title", " Review ", "--trace", "--trace-file", file);
    assert(data.ok);
    expect(data.report.summary).toBe("Completed t1: Review");
    expect(data.report.snapshot.state).toBe("completed");
    const events = readFileSync(file, "utf8").trim().split("\n").map((line): unknown => JSON.parse(line));
    expect(data.trace).toEqual(events);
    expect(data.trace).toMatchObject(Array(3).fill({ opId: data.report.opId }));
    delete data.report.snapshot.completedAt;
    expect(valid(data)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("prints a rejection without a success report", () => {
  const data = cli(1, "--title", " ");
  assert(!data.ok);
  expect(data.error.code).toBe("VALIDATION_EMPTY_TITLE");
  expect(data.error.hint).toBe("Provide a title.");
  expect(data).not.toHaveProperty("report");
});

it("distinguishes execution failures from success and invalid input", () => {
  const data = cli(2, "--id", "t2", "--title", "Review", "--simulate-failure");
  assert(data.ok);
  expect(data.report.summary).toBe("Failed t2: Review");
  expect(data.report.snapshot.state).toBe("failed");
  expect(data.report.snapshot).not.toHaveProperty("completedAt");
});
