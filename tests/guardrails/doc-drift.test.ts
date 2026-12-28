import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { tiers } from "../../scripts/verify.mjs";
import project from "../../package.json" with { type: "json" };
import { assertNoViolations, readLines, toPosixRelPath, walkFiles } from "./guardrail-helpers.js";

// The guides use ordinary ATX headings. Ignore heading-like examples in fenced code.
function hasHeading(markdown: string, anchor: string): boolean {
  const text = markdown.replace(/^```[\s\S]*?^```/gm, "");
  for (const [, title] of text.matchAll(/^#{1,6}[ \t]+(.+)$/gm)) {
    const slug = title?.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").replace(/ /g, "-");
    if (anchor === slug) return true;
  }
  return false;
}

function staleReferences(file: string, content: string): string[] {
  const missing: string[] = [];
  const check = (path: string): void => {
    if (!existsSync(path)) missing.push(toPosixRelPath(path));
  };

  // Markdown links are relative to the document. Inline repository paths start at the root.
  for (const [, link, anchor] of content.matchAll(/\]\(([^)#\s]*)(?:#([^)\s]+))?\)/g)) {
    if (link && /^[a-z]+:/i.test(link)) continue;
    const target = link ? resolve(dirname(file), link) : file;
    if (anchor && target.endsWith(".md") && existsSync(target)) {
      const markdown = link ? readFileSync(target, "utf8") : content;
      if (!hasHeading(markdown, anchor)) missing.push(`${toPosixRelPath(target)}#${anchor}`);
    } else if (link) check(target);
  }
  for (const [, path] of content.matchAll(/`([^`\s<>*]+)`/g)) {
    if (path && /^(?:(src|tests|contracts|docs|scripts)\/|(?:AGENTS\.md|README\.md|package\.json|tsconfig\.json)$)/.test(path)) {
      check(path);
    }
  }
  for (const [, tier] of content.matchAll(/\bnpm run verify\b[^\n`]*?\s--tier(?:=|\s+)([\w-]+)/g)) {
    if (tier && !Object.hasOwn(tiers, tier)) missing.push(`unknown tier ${tier}`);
  }
  for (const [, name] of content.matchAll(/\bnpm run ([\w:-]+)/g)) {
    if (name && !Object.hasOwn(project.scripts, name)) missing.push(`unknown npm script ${name}`);
  }
  return missing;
}

describe("guardrail: documentation", () => {
  it("keeps the root guide concise and points to the full verification command", () => {
    const lines = readLines("AGENTS.md");
    expect(lines.length).toBeLessThanOrEqual(150);
    expect(lines.join("\n")).toContain("npm run verify -- --tier all");
  });

  it("checks local links, repository paths, verification tiers and npm scripts", () => {
    const files = [
      "AGENTS.md", "README.md", "contracts/README.md",
      ...walkFiles("docs", ".md"), ...walkFiles("src", ".md")
    ];
    const errors = files.flatMap((file) =>
      staleReferences(file, readFileSync(file, "utf8")).map((ref) => `${toPosixRelPath(file)}: ${ref}`)
    );
    assertNoViolations(errors);
  });

  it("distinguishes real references from broken ones without executing Markdown", () => {
    const file = "docs/example.md";
    expect(staleReferences("README.md", "## Two words\n[link](#two-words)")).toEqual([]);
    expect(staleReferences("README.md", "[link](#gone)")).toEqual(["README.md#gone"]);
    expect(staleReferences(file, "[run](../README.md#missing-heading)"))
      .toEqual(["README.md#missing-heading"]);
    expect(staleReferences(file, "[root](../README.md) `src/` npm run verify")).toEqual([]);
    expect(staleReferences(file, "[lost](missing.md) `src/missing.ts` npm run missing"))
      .toEqual(["docs/missing.md", "src/missing.ts", "unknown npm script missing"]);
    expect(staleReferences(file, "npm run verify --silent -- --tier=unit --json")).toEqual([]);
    expect(staleReferences(file, "npm run verify -- --tier typo"))
      .toEqual(["unknown tier typo"]);
  });
});
