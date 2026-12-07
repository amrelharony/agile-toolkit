// @vitest-environment node
/**
 * The Management Kit's tabs each load on first use (next/dynamic), so what
 * one tab imports is what opening it downloads. The Delegation tab (the
 * kit's first) and the Merit Money tab take their Markdown from
 * ./delegation-markdown and ./markdown-parts, never ./markdown, so neither
 * reaches the sort rules (lib/management-kit/sorts) that only the
 * Motivators and Values tabs use. Static value imports only: type imports
 * are erased and `import()` loads later.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as markdown from "@/app/(tools)/management-kit/markdown";
import * as parts from "@/app/(tools)/management-kit/markdown-parts";
import * as delegation from "@/app/(tools)/management-kit/delegation-markdown";

const ROOT = process.cwd();
const abs = (f: string) => path.join(ROOT, f);
const rel = (f: string) => path.relative(ROOT, f).replace(/\\/g, "/");

/** The specifiers a module imports values from (type-only imports are erased). */
function valueImports(src: string): string[] {
  const from = Array.from(
    src.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)\bfrom\s+["']([^"']+)["']/gm)
  )
    .filter((m) => !/^\{\s*(?:type\s+[^,}]+,?\s*)+\}\s*$/.test(m[1].trim()))
    .map((m) => m[2]);
  const bare = Array.from(src.matchAll(/^import\s+["']([^"']+)["']/gm)).map((m) => m[1]);
  return [...from, ...bare];
}

function resolve(spec: string, importer: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, "src", spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(importer), spec)
      : null;
  if (base === null) return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const file = base + ext;
    if (existsSync(file) && /\.tsx?$/.test(file)) return file;
  }
  // A JSON or asset import: not code this test follows.
  return null;
}

function walk(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const queue = entries.map(abs);
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of valueImports(readFileSync(file, "utf8"))) {
      const next = resolve(spec, file);
      if (next) queue.push(next);
    }
  }
  return Array.from(seen).map(rel).sort();
}

const DIR = "src/app/(tools)/management-kit";
const SORTS = "src/lib/management-kit/sorts.ts";

describe("the Management Kit's tab chunks", () => {
  it("open the Delegation tab without the sort rules", () => {
    const files = walk([`${DIR}/delegation-tab.tsx`]);
    expect(files).toContain(`${DIR}/delegation-markdown.ts`);
    expect(files).not.toContain(`${DIR}/markdown.ts`);
    expect(files).not.toContain(SORTS);
  });

  it("open the Merit Money tab without the sort rules", () => {
    const files = walk([`${DIR}/merit-tab.tsx`]);
    expect(files).toContain(`${DIR}/markdown-parts.ts`);
    expect(files).not.toContain(`${DIR}/markdown.ts`);
    expect(files).not.toContain(SORTS);
  });

  it("still give the Values tab the sort rules (the walk sees them)", () => {
    expect(walk([`${DIR}/values-tab.tsx`])).toContain(SORTS);
  });

  it("keep ./markdown's old exports for the callers that import them there", () => {
    expect(markdown.delegationMarkdown).toBe(delegation.delegationMarkdown);
    expect(markdown.creditLine).toBe(parts.creditLine);
    expect(markdown.slug).toBe(parts.slug);
  });
});
