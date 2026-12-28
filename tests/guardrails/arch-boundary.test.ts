import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import config from "../../tsconfig.json" with { type: "json" };
import { assertNoViolations, REPO_ROOT, toPosixRelPath, walkFiles } from "./guardrail-helpers.js";

const { options, fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, REPO_ROOT);
const files = [...walkFiles("src", ""), ...walkFiles("tests", "")].map(toPosixRelPath);
const paths = files.filter((path) => path.endsWith(".ts"));
const manifest: { dependencies?: Record<string, string> } = JSON.parse(readFileSync("package.json", "utf8"));
const runtimePackages = Object.keys(manifest.dependencies ?? {});

function dependency(node: ts.Node): ts.Expression | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isCallExpression(node)) {
    const fn = node.expression;
    if (fn.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(fn) && fn.text === "require")) {
      return node.arguments[0];
    }
  }
  return undefined;
}

function boundary(from: string, spec: string, packages = runtimePackages): string | undefined {
  const foundation = from.startsWith("src/foundation/");
  const feature = from.startsWith("src/features/");
  const unit = /^tests\/(unit|fixtures)\//.test(from);
  if (isBuiltin(spec)) {
    if (feature || foundation) return "inject platform dependencies from adapters";
    if (unit && /^(node:)?(fs|child_process)\b/.test(spec)) return "keep unit tests in-memory";
    if (from.startsWith("tests/") && /^(node:)?(https?|http2|net|tls|dgram|dns)\b/.test(spec)) {
      return "use a fake network client in tests";
    }
    return undefined;
  }

  const file = resolve(from);
  const module = ts.resolveModuleName(spec, file, options, ts.sys).resolvedModule;
  // A missing package must never look like a sibling of the importing file.
  const local = spec.startsWith(".") ? resolve(dirname(file), spec) : undefined;
  const resolved = module?.resolvedFileName ?? local;
  const target = resolved ? toPosixRelPath(resolved).replace(/\.js$/, ".ts") : "";
  if (unit && target.startsWith("src/adapters/")) return "keep unit tests in-memory";
  if (from.startsWith("tests/guardrails/") && target.startsWith("src/")) {
    return "keep guardrails independent of production code";
  }
  if (target.startsWith("src/foundation/")) return undefined;
  if (foundation) return "foundation may use only foundation";

  const slice = /^src\/features\/([^/]+)\//.exec(target)?.[0];
  if (slice) {
    if (!from.startsWith(slice) && target !== slice + "index.ts") return "use the feature index";
    return undefined;
  }
  if (feature) return "features may depend only on foundation and features";
  if (from.startsWith("src/adapters/") && !target.startsWith("src/adapters/")) {
    if ((!resolved || module?.isExternalLibraryImport) &&
        packages.some((pkg) => spec === pkg || spec.startsWith(pkg + "/"))) return undefined;
    return "use a declared runtime dependency or a public module";
  }
  return undefined;
}

function globalName(expr: ts.Expression): string {
  return expr.getText().replace(/^globalThis\./, "");
}

function ambient(owner: ts.Expression, key: string): boolean {
  return ["Date.now", "Math.random", "crypto.randomUUID", "process.env"].includes(`${globalName(owner)}.${key}`);
}

function usesHostState(node: ts.Node): boolean {
  if (ts.isNewExpression(node)) return globalName(node.expression) === "Date" && !node.arguments?.length;
  if (ts.isCallExpression(node)) return /^(Date|randomUUID|fetch)$/.test(globalName(node.expression));
  if (ts.isPropertyAccessExpression(node)) return ambient(node.expression, node.name.text);
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return ambient(node.expression, node.argumentExpression.text);
  }
  if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
    const owner = node.initializer;
    return node.name.elements.some((item) => ambient(owner, (item.propertyName ?? item.name).getText()));
  }
  return false;
}

function violations(path: string, code: string): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const errors: string[] = [];
  const deterministic = /^(src\/(foundation|features)|tests\/(unit|integration|fixtures))\//.test(path);

  function report(node: ts.Node, reason: string): void {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    errors.push(`${path}:${line + 1} ${reason} (${node.getText(source)})`);
  }

  function visit(node: ts.Node): void {
    const spec = dependency(node);
    if (spec) {
      if (!ts.isStringLiteralLike(spec)) {
        report(spec, "use a literal module path so boundaries can be checked");
      } else {
        const reason = boundary(path, spec.text);
        if (reason) report(spec, reason);
      }
    }
    if (deterministic && usesHostState(node)) {
      report(node, "inject time, randomness, environment and network access");
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

describe("guardrail: architecture and determinism", () => {
  it("keeps strict type checking enabled", () => {
    expect(options).toMatchObject({
      strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true
    });
    expect(options.allowJs).not.toBe(true);
    expect(options.noCheck).not.toBe(true);
    expect(options.noImplicitAny).not.toBe(false);
  });

  it("rejects JavaScript files outside the TypeScript guardrails", () => {
    assertNoViolations(files.filter((path) => /\.[cm]?jsx?$/i.test(path))
      .map((path) => `${path}: use TypeScript under src/ and tests/.`));
  });

  it("includes every source and test file in the typecheck even when unreferenced", () => {
    const roots = new Set(fileNames.map(toPosixRelPath));
    assertNoViolations([...paths, "vitest.config.ts"].filter((p) => !roots.has(p))
      .map((p) => `${p}: missing from tsconfig.json inputs. Check include and exclude.`));
  });

  it("checks production imports, feature entry points and deterministic tests", () => {
    const errors = paths.flatMap((path) => violations(path, readFileSync(path, "utf8")));
    const features = new Set(
      paths.filter((p) => p.startsWith("src/features/")).map((p) => p.split("/").slice(0, 3).join("/"))
    );
    for (const dir of features) {
      const entry = `${dir}/index.ts`;
      if (!paths.includes(entry)) errors.push(`Missing feature entry point ${entry}`);
    }
    assertNoViolations(errors);
  });

  const feature = "src/features/orders/run.ts";
  const adapter = "src/adapters/example.ts";
  const base = "src/foundation/time.ts";
  it.each([
    [base, 'import "./clock.js"', 'import "node:fs"', "inject platform"],
    [base, 'import "./clock.js"', 'import "vitest"', "foundation may use only"],
    [base, 'import "./clock.js"', 'require("external-package")', "foundation may use only"],
    [base, 'import "./clock.js"', 'import "../features/shop/index.js"', "foundation may use only"],
    [feature, 'import "./store.js"', 'import "../../adapters/cli.js"', "features may depend only"],
    [feature, 'import "../shop/index.js"', 'import "../shop/store.js"', "use the feature index"],
    [feature, 'export * from "./db.js"', 'export * from "../shop/db.js"', "use the feature index"],
    [adapter, 'import("../features/a/index.js")', 'import("../features/a/db.js")', "use the feature index"],
    [adapter, 'require("node:fs")', 'require("../features/a/db.js")', "use the feature index"],
    [feature, 'clock.nowIso()', 'Date.now()', "inject time"],
    [feature, '// new Date()', 'new Date()', "inject time"],
    [feature, '"Math.random()"', 'Math.random()', "inject time"],
    [feature, 'const now = clock.nowIso', 'const now = Date.now', "inject time"],
    [feature, 'ids.nextId()', 'Math["random"]()', "inject time"],
    [feature, 'new Date(0)', 'new Date()', "inject time"],
    [feature, 'const { parse } = Date', 'const { now: time } = Date', "inject time"],
    [feature, 'Math.floor(1)', 'const { random } = Math', "inject time"],
    [feature, 'config.mode', 'process.env["MODE"]', "inject time"],
    ["tests/unit/demo.ts", 'new Date("2025-01-01Z")', 'const { now } = Date', "inject time"],
    ["tests/unit/demo.ts", 'import "./fake.js"', 'import "../../src/adapters/system.js"', "in-memory"],
    [feature, 'ids.nextId()', 'crypto.randomUUID()', "inject time"],
    [feature, 'ids.nextId()', 'import { randomUUID as id } from "node:crypto"', "inject platform"],
    ["tests/unit/demo.ts", 'fakeClient.get()', 'fetch(url)', "inject time"],
    ["tests/unit/demo.ts", 'import "vitest"', 'import "node:fs"', "in-memory"],
    ["tests/guardrails/demo.ts", 'import "vitest"', 'import "../../src/foundation/index.js"', "independent"]
  ] as const)("allows %s to use %s and rejects %s", (path, valid, invalid, reason) => {
    expect(violations(path, valid)).toEqual([]);
    expect(violations(path, invalid)).toEqual([expect.stringContaining(reason)]);
  });

  it("lets adapters use declared packages and subpaths without granting lookalike names", () => {
    const packages = ["@example/client"];
    expect(boundary(adapter, "@example/client", packages)).toBeUndefined();
    expect(boundary(adapter, "@example/client/http", packages)).toBeUndefined();
    expect(boundary(adapter, "@example/client-extra", packages)).toContain("declared runtime");
    expect(boundary(feature, "@example/client", packages)).toContain("features may depend");
  });

  it("includes the offending location and remedy in the reporter message", () => {
    const errors = violations(feature, "\nDate.now()");
    expect(() => assertNoViolations(errors)).toThrow(`${feature}:2 inject time`);
  });

  it("reads real imports, including dynamic imports, and ignores examples", () => {
    const code = `
      // import "example";
      const docs = 'import "example";';
      import "./setup.js";
      export type { Item } from "./item.js";
      const x = import("./dynamic.js");
      const y = require("./legacy.js");
    `;
    expect(violations(adapter, code)).toEqual([]);
    expect(violations(feature, code.replaceAll("./", "../other/"))).toHaveLength(4);
  });
});
