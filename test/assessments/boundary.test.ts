// @vitest-environment node
/**
 * What the assessment engine's modules may reach (static value imports;
 * type imports are erased and `import()` loads later):
 *   - the CRUD's two, `catalog.ts` and `counts.ts`, reach no instrument, no
 *     package (zod, React), no realtime code and not the vote room's
 *     protocol (correction 10), and the catalog's loaders open instrument
 *     modules only;
 *   - what the summary tasks' lite modules and scoring load (`summary.ts`,
 *     `score.ts`) stays off the protocol and zod too, so a page's Ask Amr
 *     button and a next-step module stay light;
 *   - no engine module is a client module.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + ext)) return base + ext;
  }
  throw new Error(`${importer} imports ${spec}, which doesn't resolve`);
}

function walk(entries: readonly string[]) {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const queue = entries.map(abs);
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of valueImports(readFileSync(file, "utf8"))) {
      const next = resolve(spec, file);
      if (next) queue.push(next);
      else packages.add(spec);
    }
  }
  return { files: Array.from(seen).map(rel).sort(), packages: Array.from(packages).sort() };
}

describe("what the CRUD imports", () => {
  it("reaches only the engine's types from catalog.ts and counts.ts", () => {
    const { files, packages } = walk([
      "src/lib/assessments/catalog.ts",
      "src/lib/assessments/counts.ts",
    ]);
    expect(packages).toEqual([]);
    expect(files).toEqual([
      "src/lib/assessments/catalog.ts",
      "src/lib/assessments/counts.ts",
      "src/lib/assessments/types.ts",
    ]);
    expect(files.some((f) => f.includes("/instruments/"))).toBe(false);
    expect(files).not.toContain("src/lib/realtime/vote-room/protocol.ts");
  });

  it("loads instrument modules only through the catalog's dynamic imports", () => {
    const src = readFileSync(abs("src/lib/assessments/catalog.ts"), "utf8");
    const dynamic = Array.from(src.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)).map(
      (m) => m[1]
    );
    expect(dynamic.length).toBeGreaterThanOrEqual(1);
    for (const spec of dynamic) expect(spec).toMatch(/^\.\/instruments\/[_a-z0-9-]+$/);
  });
});

describe("what the summary and scoring load", () => {
  it("keeps summary.ts, score.ts and the summary tasks' lite modules off the protocol, the sectioned kit and zod", () => {
    const { files, packages } = walk([
      "src/lib/assessments/summary.ts",
      "src/lib/assessments/score.ts",
      "src/lib/ai/tasks/team-assessments.lite.ts",
      "src/lib/ai/tasks/feedback-studio.lite.ts",
      "src/lib/ai/tasks/sm-growth.lite.ts",
    ]);
    expect(packages).toEqual([]);
    expect(files.filter((f) => f.startsWith("src/lib/realtime/"))).toEqual([]);
    expect(files).not.toContain("src/lib/sectioned/model.ts");
    expect(files.some((f) => f.includes("/instruments/"))).toBe(false);
  });
});

describe("the engine's modules", () => {
  it("are never client modules, and the server catalog is marked server-only", () => {
    const dir = abs("src/lib/assessments");
    const all: string[] = [];
    const list = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) list(full);
        else if (/\.tsx?$/.test(e.name)) all.push(full);
      }
    };
    list(dir);
    for (const f of all)
      expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(/^\s*["']use client["']/);
    expect(readFileSync(abs("src/lib/assessments/catalog.server.ts"), "utf8")).toMatch(
      /^import "server-only";$/m
    );
  });
});
