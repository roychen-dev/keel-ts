import { expect, it } from "vitest";
import { assess, verdict } from "../../scripts/verify.mjs";

const passed = {
  success: true, numTotalTests: 1, numPassedTests: 1, numFailedTests: 0,
  testResults: [{ name: "a.ts", assertionResults: [{ status: "passed" }] }]
};

it("only accepts a successful, unfiltered all run as complete", () => {
  const step = assess(passed, null, ["a.ts"]);
  expect(step.ok).toBe(true);
  expect(verdict("all", null, [step])).toEqual({ ok: true, complete: true });
  expect(verdict("unit", null, [step])).toEqual({ ok: true, complete: false });
  expect(verdict("all", "pattern", [step])).toEqual({ ok: true, complete: false });
  expect(verdict("all", null, [{ ok: false }, step])).toEqual({ ok: false, complete: false });
});

it("keeps skipped, missing and load errors distinct", () => {
  const report = { ...passed, numTotalTests: 2, testResults: [
    ...passed.testResults, { name: "b.ts", message: "import failed", assertionResults: [] }
  ] };
  const result = assess(report, null, ["a.ts", "b.ts", "c.ts"]);
  expect(result.ok).toBe(false);
  expect(result.error).toBe("Unexpected skipped tests: 1.\nTests not collected: c.ts");
  expect(result.tests.failures).toEqual([{ fullName: "b.ts", messages: ["import failed"] }]);
});

it("fails closed on skips, missing files and unsuccessful reports", () => {
  expect(assess({ ...passed, numTotalTests: 2 }, null, []).ok).toBe(false);
  expect(assess(passed, null, ["missing.ts"]).ok).toBe(false);
  expect(assess({ ...passed, success: false }, null, []).ok).toBe(false);
  expect(assess({ ...passed, numPassedTests: 0, numTotalTests: 0 }, null, []).ok).toBe(false);
});

it("accepts partial matches but rejects a filter matching nothing", () => {
  const partial = { ...passed, numTotalTests: 3 };
  expect(assess(partial, "one", [])).toMatchObject({ ok: true, tests: { executed: 1, skipped: 2 } });
  expect(assess({ ...partial, numPassedTests: 0 }, "none", [])).toMatchObject({
    ok: false, error: expect.stringContaining("No tests ran")
  });
});

it("preserves the failed assertion and its message", () => {
  const test = { status: "failed", fullName: "price", failureMessages: ["wrong amount"] };
  const result = assess({ ...passed, numPassedTests: 0, numFailedTests: 1,
    testResults: [{ name: "a.ts", assertionResults: [test] }] }, null, ["a.ts"]);
  expect(result).toMatchObject({ ok: false, tests: { executed: 1, failed: 1,
    failures: [{ fullName: "price", messages: ["wrong amount"] }] } });
});
