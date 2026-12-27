import { expect, it } from "vitest";
import { assertNoViolations, readLines, toPosixRelPath, walkFiles } from "./guardrail-helpers.js";

it("keeps production files within the 500-line limit and flags files over 300 lines", () => {
  const files = walkFiles("src", ".ts");
  expect(files.length).toBeGreaterThan(0);
  const errors: string[] = [];
  for (const file of files) {
    const count = readLines(file).length;
    const size = `${toPosixRelPath(file)}: ${count} lines`;
    if (count > 500) errors.push(`${size} exceeds the 500-line limit`);
    else if (count > 300) console.warn(`[file-budget] ${size}. Consider splitting distinct responsibilities.`);
  }
  assertNoViolations(errors);
});
