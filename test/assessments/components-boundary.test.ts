// @vitest-environment node
/**
 * What the assessment engine's components may reach (static value imports;
 * type imports are erased and `import()` loads later):
 *   - nothing that answers a check or shows a round's results reaches AI:
 *     the run panel, the phone round, the self check and the results load
 *     no AI kit, no AI task and not the summary panel, so a room's screen
 *     and its results never run AI (the summary is for saved rounds only);
 *   - the run panel loads the vote kit only through next/dynamic, so a tool
 *     that offers only the self check never downloads it, and the phone
 *     round and the self check stay off the vote room's protocol and the
 *     sectioned kit;
 *   - no component imports an instrument module (`loadInstrument` does).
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

const DIR = "src/components/assessments";
const RADAR = "src/components/charts/radar-figure.tsx";

describe("the assessment components", () => {
  it("answer a check and show its results without reaching any AI", () => {
    const files = walk([
      `${DIR}/run-panel.tsx`,
      `${DIR}/pass-device-round.tsx`,
      `${DIR}/self-check-form.tsx`,
      `${DIR}/results.tsx`,
      `${DIR}/round-compare.tsx`,
      `${DIR}/assessment-trend.tsx`,
    ]);
    expect(files.filter((f) => f.startsWith("src/lib/ai/"))).toEqual([]);
    expect(files.filter((f) => f.startsWith("src/components/ai/"))).toEqual([]);
    expect(files).not.toContain(`${DIR}/summary-panel.tsx`);
  });

  it("load the vote kit from the run panel only on demand", () => {
    const src = readFileSync(abs(`${DIR}/run-panel.tsx`), "utf8");
    expect(src).toMatch(/import\(\s*"@\/components\/collab\/vote-room\/vote-round-panel"\s*\)/);
    expect(walk([`${DIR}/run-panel.tsx`])).not.toContain(
      "src/components/collab/vote-room/vote-round-panel.tsx"
    );
  });

  it("keep the phone round and the self check off the protocol and the sectioned kit", () => {
    const files = walk([`${DIR}/pass-device-round.tsx`, `${DIR}/self-check-form.tsx`]);
    expect(files).not.toContain("src/lib/realtime/vote-room/protocol.ts");
    expect(files).not.toContain("src/lib/sectioned/model.ts");
    expect(files).not.toContain("src/lib/assessments/instrument.ts");
  });

  it("never import an instrument module, the server catalog or the zod schemas", () => {
    const files = [...readdirSync(abs(DIR)).map((f) => `${DIR}/${f}`), RADAR].filter((f) =>
      /\.tsx?$/.test(f)
    );
    expect(files.length).toBeGreaterThanOrEqual(12);
    for (const f of walk(files)) {
      expect(f, f).not.toMatch(/^src\/lib\/assessments\/instruments\//);
      expect(f, f).not.toBe("src/lib/assessments/catalog.server.ts");
      expect(f, f).not.toBe("src/lib/assessments/summary-schema.ts");
    }
  });

  it("mark every component a client module, and leave the radar's drawing to the shared figure", () => {
    for (const f of readdirSync(abs(DIR)).filter((n) => n.endsWith(".tsx"))) {
      expect(readFileSync(abs(`${DIR}/${f}`), "utf8"), f).toMatch(/^"use client";/);
    }
    // The radar reuses neither tool's own radar.
    const radar = readFileSync(abs(RADAR), "utf8");
    expect(radar).not.toMatch(/psych-safety\/radar|ebm-dashboard\/radar/);
  });
});
