// @vitest-environment node
/**
 * Phase 3's tool pages load their example on Load example's click (a
 * dynamic `import()`), never with the page: no client imports an example
 * module statically. What a page needs of its example before then (an id,
 * a ceremony, a left-out line) is in the tool's small ./example-ids.
 * (Scrum Guide's example belongs to its Patterns panel, which loads on
 * first use, so it isn't listed.)
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const TOOLS = [
  "coaching-studio",
  "community-of-practice",
  "feedback-studio",
  "flow-games",
  "hiring-kit",
  "know-each-other",
  "liberating-structures",
  "management-kit",
  "meddlers",
  "open-space",
  "quiz",
  "reteaming",
  "sm-growth",
  "team-assessments",
  "team-topologies",
  "training-planner",
] as const;

const client = (tool: string) =>
  readFileSync(path.join(process.cwd(), "src/app/(tools)", tool, `${tool}-client.tsx`), "utf8");

/** Static value imports of an example module (./example, ./candidates/example). */
const staticExampleImports = (src: string) =>
  Array.from(
    src.matchAll(/^import\s+(?!type\b)[^;]*?\bfrom\s+["'](\.\/(?:candidates\/)?example)["']/gm)
  ).map((m) => m[1]);

describe("Phase 3's examples", () => {
  it.each(TOOLS)("%s loads its example on click, not with the page", (tool) => {
    const src = client(tool);
    expect(staticExampleImports(src)).toEqual([]);
    expect(src).toMatch(/import\(\s*["']\.\/example["']\s*\)/);
  });
});
