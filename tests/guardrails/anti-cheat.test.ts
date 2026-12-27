import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { assertNoViolations, toPosixRelPath, walkFiles } from "./guardrail-helpers.js";

const suppression = /@ts-(?:ignore|expect-error|nocheck)\b|\beslint-disable\b/;
const justification = /ALLOW-SUPPRESS\(\s*[^)\s][^)]*\):\s*\S/;

function violations(path: string, code: string): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const errors = new Set<string>();

  function report(offset: number, message: string): void {
    const { line } = source.getLineAndCharacterOfPosition(offset);
    errors.add(`${path}:${line + 1} ${message}`);
  }

  function checkComment(start: number, end: number): void {
    const text = code.slice(start, end).replace(/\*\/$/, "");
    if (suppression.test(text) && !justification.test(text)) {
      report(start, "suppression needs ALLOW-SUPPRESS(reason): explanation");
    }
  }

  function visit(node: ts.Node): void {
    ts.forEachLeadingCommentRange(code, node.pos, checkComment);
    ts.forEachTrailingCommentRange(code, node.end, checkComment);
    if (path.startsWith("tests/") && ts.isPropertyAccessExpression(node) &&
        /^(skip|only|skipIf|runIf|todo)$/.test(node.name.text) &&
        /^(it|test|describe|suite)\b/.test(node.expression.getText(source))) {
      report(node.getStart(source), "do not skip or focus tests");
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...errors];
}

describe("guardrail: test and type check integrity", () => {
  it("checks directives in comments and test modifiers in code", () => {
    const files = [...walkFiles("src", ".ts"), ...walkFiles("tests", ".ts"), "vitest.config.ts"];
    assertNoViolations(files.flatMap((file) => violations(toPosixRelPath(file), readFileSync(file, "utf8"))));
  });

  const inspect = (code: string): string[] => violations("tests/unit/example.ts", code);
  it("catches trailing directives on the last statement without a final newline", () => {
    expect(inspect("const n = 1; // @ts-ignore")).toEqual([expect.stringContaining("suppression")]);
  });

  it.each(["@ts-ignore", "@ts-expect-error", "@ts-nocheck", "eslint-disable-next-line"])(
    "requires a reason and explanation for %s",
    (directive) => {
      expect(inspect(`const example = "// ${directive}";`)).toEqual([]);
      expect(inspect(`// ${directive} ALLOW-SUPPRESS(issue): upstream types`)).toEqual([]);
      for (const suffix of ["", " ALLOW-SUPPRESS(): reason", " ALLOW-SUPPRESS(issue): "]) {
        expect(inspect(`/* ${directive}${suffix} */`)).toEqual([expect.stringContaining("suppression")]);
      }
    }
  );

  it.each(["it.skip", "test.only", "describe.skip", "it.skip.each", "test.concurrent.only"])(
    "rejects %s even with an exemption",
    (modifier) => {
      expect(inspect(`// ${modifier}("example")`)).toEqual([]);
      expect(inspect(`${modifier}("example") // ALLOW-SUPPRESS(issue): temporary`))
        .toEqual([expect.stringContaining("skip or focus")]);
    }
  );
});
