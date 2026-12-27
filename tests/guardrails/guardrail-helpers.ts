import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

export const REPO_ROOT = process.cwd();

/** Vitest's JSON reporter can omit array diffs, so keep each diagnosis in the message. */
export function assertNoViolations(errors: readonly string[]): void {
  if (errors.length) throw new Error(errors.join("\n"));
}

export function walkFiles(root: string, extension: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory() && entry.name !== "node_modules") return walkFiles(path, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [path] : [];
  }).sort();
}

export function toPosixRelPath(path: string): string {
  return relative(REPO_ROOT, path).replace(/\\/g, "/");
}

export function readLines(path: string): string[] {
  const text = readFileSync(path, "utf8");
  return text.length === 0 ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/);
}
