import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const tiers = {
  arch: ["tests/guardrails"],
  unit: ["tests/unit"],
  integration: ["tests/integration"],
  fast: ["tests/guardrails", "tests/unit"],
  all: ["tests"]
};

const tsc = "node_modules/typescript/bin/tsc";
const vitest = "node_modules/vitest/vitest.mjs";

function run(name, args) {
  const start = Date.now();
  const { status, stdout, stderr, error } = spawnSync(process.execPath, args, {
    encoding: "utf8", maxBuffer: 16 * 1024 * 1024
  });
  const output = [stdout?.replace(/^JSON report written to .*$/gm, ""), stderr, error?.message]
    .filter(Boolean).join("\n").trim();
  return {
    name, ok: status === 0, exitCode: status ?? 1, durationMs: Date.now() - start,
    ...(output && { output })
  };
}

function fileKey(path) {
  const real = realpathSync.native(path);
  return process.platform === "win32" ? real.toLowerCase() : real;
}

// Check discovery independently of Vitest's include and exclude patterns.
function testFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return testFiles(path);
    return /\.(test|spec)\.ts$/.test(entry.name) ? [path] : [];
  });
}

export function assess(report, filter, expected) {
  const { numTotalTests: total, numPassedTests: passed, numFailedTests: failed } = report;
  const executed = passed + failed;
  const skipped = total - executed;
  const seen = new Set();
  const failures = [];
  for (const suite of report.testResults) {
    if (suite.assertionResults.length || suite.message) seen.add(suite.name);
    if (suite.message) failures.push({ fullName: suite.name, messages: [suite.message] });
    for (const test of suite.assertionResults) {
      if (test.status === "failed") failures.push({ fullName: test.fullName ?? suite.name, messages: test.failureMessages ?? [] });
    }
  }

  const errors = [];
  if (!executed && !failures.length) {
    errors.push(filter ? `No tests ran for filter '${filter}'. Use a test name or regular expression.` : "No tests ran.");
  }
  if (!filter && skipped) {
    errors.push(`Unexpected skipped tests: ${skipped}.`);
  }
  if (!filter) {
    const missing = expected.filter((path) => !seen.has(path));
    if (missing.length) errors.push(`Tests not collected: ${missing.join(", ")}`);
  }
  return {
    ok: report.success === true && !failures.length && failed === 0 && !errors.length,
    tests: { total, executed, skipped, passed, failed, failures },
    error: errors.length ? errors.join("\n") : undefined
  };
}

export function verdict(tier, filter, steps) {
  const ok = steps.every((step) => step.ok);
  return { ok, complete: ok && tier === "all" && !filter };
}

function checkTests(tier, filter, reportPath) {
  const args = [vitest, "run", "--reporter=json", `--outputFile=${reportPath}`];
  if (tier !== "all") args.push(...tiers[tier]);
  if (filter) args.push(`--testNamePattern=${filter}`);
  const step = run(`tests:${tier}`, args);
  try {
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    const expected = filter ? [] : tiers[tier].flatMap(testFiles).map(fileKey);
    for (const suite of report.testResults) suite.name = fileKey(suite.name);
    const result = assess(report, filter, expected);
    return { ...step, ...result, ok: step.ok && result.ok };
  } catch (error) {
    step.ok = false;
    step.error = `Cannot verify the Vitest report: ${error.message}`;
  }
  return step;
}

function verify(tier, filter) {
  if (!Object.hasOwn(tiers, tier)) {
    throw new Error(`Unknown tier '${tier}'. Choose from ${Object.keys(tiers).join(", ")}.`);
  }
  if (filter === "") throw new Error("--filter requires a non-empty regular expression.");
  if (!existsSync(tsc) || !existsSync(vitest)) throw new Error("Dependencies are missing. Run npm ci first.");

  const temp = mkdtempSync(join(tmpdir(), "keel-ts-verify-"));
  try {
    const start = Date.now();
    const steps = [];
    if (["arch", "fast", "all"].includes(tier)) steps.push(run("L0:typecheck", [tsc, "--noEmit"]));
    const tests = checkTests(tier, filter, join(temp, "vitest.json"));
    steps.push(tests);
    return {
      ...verdict(tier, filter, steps), tier, filter,
      durationMs: Date.now() - start, steps, error: tests.error
    };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function printSummary(result) {
  const scope = result.filter ? `${result.tier}, filter '${result.filter}'` : result.tier;
  console.log(`=== Verify (${scope}) ===`);
  for (const step of result.steps) {
    const t = step.tests;
    const counts = t ? ` (${t.passed}/${t.executed} passed, ${t.skipped} skipped)` : "";
    console.log(`[${step.ok ? "PASS" : "FAIL"}] ${step.name}${counts} - ${step.durationMs} ms`);
    if (step.error) console.log(step.error);
    for (const failure of t?.failures ?? []) {
      console.log(`  FAIL: ${failure.fullName}`, ...failure.messages);
    }
    if (step.output && !t?.failures.length) console.log(step.output);
  }
  const verdict = result.complete ? "PASS" : result.ok ? "PASS (partial)" : "FAIL";
  console.log(`Overall: ${verdict} (${result.durationMs} ms)`);
}

function main() {
  let tier;
  try {
    const { values } = parseArgs({ options: {
      tier: { type: "string", default: "fast" },
      filter: { type: "string" },
      json: { type: "boolean" }
    } });
    tier = values.tier.toLowerCase();
    process.chdir(fileURLToPath(new URL("../", import.meta.url)));
    const result = verify(tier, values.filter ?? null);
    if (values.json) console.log(JSON.stringify(result, null, 2));
    else printSummary(result);
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    const failure = { ok: false, complete: false, tier, error: error.message, steps: [] };
    if (process.argv.includes("--json")) console.log(JSON.stringify(failure, null, 2));
    else console.error(error.message);
    process.exitCode = 2;
  }
}

if (process.argv[1] && fileKey(process.argv[1]) === fileKey(fileURLToPath(import.meta.url))) main();
