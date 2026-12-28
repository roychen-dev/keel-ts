import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

function verify(...args: string[]) {
  const run = spawnSync(process.execPath, ["scripts/verify.mjs", ...args, "--json"], {
    encoding: "utf8", timeout: 30_000
  });
  if (run.error) throw run.error;
  expect(run.stdout, run.stderr).toBeTruthy();
  return { status: run.status, report: JSON.parse(run.stdout) };
}

// Only collect guardrails. A broken application suite must not break these probes.
it.each(["keeps the root guide concise", "(?!)"])("checks real Vitest output for %s", (filter) => {
  const { status, report } = verify("--tier", "arch", "--filter", filter);
  const [types, tests] = report.steps;
  const matched = filter !== "(?!)";
  expect(types.name).toBe("L0:typecheck");
  expect(tests.name).toBe("tests:arch");
  expect(tests.exitCode).toBe(0);
  expect(tests.tests.total).toBeGreaterThan(0);
  expect(tests.ok).toBe(matched);
  expect(tests.tests.executed).toBe(matched ? 1 : 0);
  expect(tests.tests.skipped).toBe(tests.tests.total - tests.tests.executed);
  if (!matched) expect(report.error).toContain("No tests ran");
  expect(report.complete).toBe(false);
  expect(report.ok).toBe(matched && types.ok);
  expect(status).toBe(report.ok ? 0 : 1);
}, 35_000);

it("rejects unknown tiers before running checks", () => {
  const { status, report } = verify("--tier", "typo");
  expect(status).toBe(2);
  expect(report).toMatchObject({ ok: false, complete: false, error: expect.stringContaining("typo"), steps: [] });
});
