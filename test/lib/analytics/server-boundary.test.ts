// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The Phase 8 shared helpers are read by agent actions inside the MCP route
 * handler (Code Review's working hours, NPS / CSAT's periods and import, the
 * OKR quarter): there a "use client" module's exports are client
 * references, not functions, so nothing they import, however deep, may be
 * one; nor React or the store.
 */
const ROOT = process.cwd();
const ENTRIES = [
  "src/lib/analytics/periods.ts",
  "src/lib/analytics/min-sample.ts",
  "src/lib/assessments/bands.ts",
  "src/lib/assessments/catalog.server.ts",
  "src/lib/assessments/catalog.ts",
  "src/lib/assessments/counts.ts",
  "src/lib/assessments/format.ts",
  "src/lib/assessments/instrument.ts",
  "src/lib/assessments/markdown.ts",
  "src/lib/assessments/next-tools.ts",
  "src/lib/assessments/questionnaire.ts",
  "src/lib/assessments/rounds.ts",
  "src/lib/assessments/score.ts",
  "src/lib/assessments/summary-schema.ts",
  "src/lib/assessments/summary.ts",
  "src/lib/coaching/names.ts",
  "src/lib/coaching/scene-lines.ts",
  "src/lib/coaching/situations.ts",
  "src/lib/coaching/support.ts",
  "src/lib/community/cadence.ts",
  "src/lib/community/charter.ts",
  "src/lib/community/health.ts",
  "src/lib/community/model.ts",
  "src/lib/community/pulse.ts",
  "src/lib/community/starters.ts",
  "src/lib/community/topics.ts",
  "src/lib/conversation/line-checks.ts",
  "src/lib/conversation/names.ts",
  "src/lib/feedback-studio/checks.ts",
  "src/lib/feedback-studio/models.ts",
  "src/lib/feedback-studio/names.ts",
  "src/lib/know-each-other/prompts.ts",
  "src/lib/management-kit/decks.ts",
  "src/lib/utils/csv.ts",
  "src/lib/sprints/calendar.ts",
  "src/lib/roadmap/quarters.ts",
  "src/lib/personas/model.ts",
  "src/lib/quiz-tool/links.ts",
  "src/lib/quiz-tool/pick.ts",
  "src/lib/quiz-tool/refs.ts",
  "src/lib/quiz-tool/runs.ts",
  "src/lib/quiz/drafts.ts",
  "src/lib/refinement/multi-team.ts",
  "src/lib/refinement/story-state.ts",
  "src/lib/retro/overall-format.ts",
  "src/lib/retro/overall.ts",
  "src/lib/roadmap/epic-source.ts",
  "src/lib/roadmap/horizons.ts",
  "src/lib/strategy-map/checks.ts",
  "src/lib/strategy-map/drafts.ts",
  "src/lib/strategy-map/formats.ts",
  "src/lib/strategy-map/ideas.ts",
  "src/lib/strategy-map/model.ts",
  "src/lib/strategy-map/path.ts",
  "src/lib/strategy-map/rules.ts",
  "src/lib/strategy-map/send.ts",
  "src/lib/training/model.ts",
  "src/lib/training/next-step.ts",
  "src/lib/training/parts.ts",
  "src/lib/trees/parent-tree.ts",
].map((f) => path.join(ROOT, f));
const BANNED_PACKAGES = ["react", "react-dom", "zustand", "lucide-react"];

/** The specifiers a module imports values from (type-only imports are erased). */
function valueImports(src: string): string[] {
  const from = Array.from(
    src.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?\bfrom\s+["']([^"']+)["']/gm)
  ).map((m) => m[1]);
  const bare = Array.from(src.matchAll(/^import\s+["']([^"']+)["']/gm)).map((m) => m[1]);
  return [...from, ...bare];
}

/** A source file for an "@/" or relative specifier, or null for a package. */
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

describe("the Phase 8 shared helpers on the server", () => {
  it("import no client module, React or the store, directly or through another module", () => {
    const seen = new Set<string>();
    const packages = new Set<string>();
    const queue = [...ENTRIES];
    while (queue.length) {
      const file = queue.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      expect(/^\s*["']use client["']/.test(src), `${rel} is a "use client" module`).toBe(false);
      for (const spec of valueImports(src)) {
        const next = resolve(spec, file);
        if (next) queue.push(next);
        else packages.add(spec);
        expect(spec, `${rel} imports the store`).not.toMatch(/stores\/workspace-store/);
      }
    }
    // It did walk the helpers' imports (a broken walk would pass vacuously).
    expect(seen.size).toBeGreaterThan(ENTRIES.length + 3);
    for (const banned of BANNED_PACKAGES) expect(Array.from(packages)).not.toContain(banned);
  });
});
