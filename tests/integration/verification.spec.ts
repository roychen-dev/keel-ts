import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

function verify(...args: string[]) {
  const run = spawnSync(process.execPath, ["scripts/verify.mjs", ...args, "--json"], {
    encoding: "utf8", timeout: 15_000
  });
  if (run.error) throw run.error;
  expect(run.stdout, run.stderr).toBeTruthy();
  return { status: run.status, report: JSON.parse(run.stdout) };
}

// Restrict nested runs to the unit tier so they cannot run this suite again.
it("fails a filter that selects no tests, even when Vitest exits successfully", () => {
  const { status, report } = verify("--tier", "unit", "--filter", "(?!)");
  expect(status).toBe(1);
  expect(report).toMatchObject({ ok: false, complete: false, error: expect.stringContaining("No tests ran") });
  const [step] = report.steps;
  expect(step.ok).toBe(false);
  expect(step.tests.total).toBeGreaterThan(0);
  expect(step.tests.executed).toBe(0);
  expect(step.tests.skipped).toBe(step.tests.total);
}, 20_000);

it("reports a successful unit run as partial", () => {
  const { status, report } = verify("--tier", "unit");
  expect(status).toBe(0);
  expect(report).toMatchObject({
    ok: true, complete: false, tier: "unit", filter: null,
    steps: [{ name: "tests:unit", ok: true, tests: { failed: 0, skipped: 0 } }]
  });
  expect(report.steps[0].tests.executed).toBeGreaterThan(0);
}, 20_000);

it("rejects unknown tiers before running any checks", () => {
  const { status, report } = verify("--tier", "typo");
  expect(status).toBe(2);
  expect(report).toMatchObject({
    ok: false, complete: false, error: expect.stringContaining("typo"), steps: []
  });
});
