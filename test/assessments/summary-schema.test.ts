// @vitest-environment node
/**
 * The AI summary's zod schemas (lib/assessments/summary-schema): every
 * string and list capped, `toolId` only from ASSESSMENT_NEXT_TOOLS, the
 * input's dimension ids its own; and a scan that no page or component
 * imports the schemas or the server catalog, so zod and the statements'
 * server copy stay off the tool pages.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { missingCaps } from "@/lib/ai/shape";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { ASSESSMENT_SUMMARY_SAMPLE } from "@/lib/assessments/summary";
import {
  ASSESSMENT_SUMMARY_TASK,
  assessmentSummarySchemas,
} from "@/lib/assessments/summary-schema";

const { input, output } = assessmentSummarySchemas();

describe("assessmentSummarySchemas", () => {
  it("caps every string and list, and is the same pair on every call", () => {
    expect(missingCaps(input)).toEqual([]);
    expect(missingCaps(output)).toEqual([]);
    expect(assessmentSummarySchemas().input).toBe(input);
    expect(ASSESSMENT_SUMMARY_TASK).toEqual({ tier: "flash", effort: "low", maxTokens: 4096 });
  });

  it("reads a typical answer and salvages a crowded one", () => {
    const ok = parseAnswer(
      JSON.stringify({
        summary: "Focus is the lowest area.",
        focus: [{ dimensionId: "focus", text: "Agree one goal.", toolId: "sprint-goal" }],
        questions: ["What pulls us apart?"],
      }),
      output
    );
    expect(ok.ok).toBe(true);
    const crowded = parseAnswer(
      JSON.stringify({
        summary: "S.",
        focus: Array.from({ length: 5 }, (_, k) => ({ dimensionId: "focus", text: `Try ${k}.` })),
        questions: ["a?", "b?", "c?", "d?"],
      }),
      output
    );
    expect(crowded.ok).toBe(true);
    if (crowded.ok) {
      expect(crowded.data.focus).toHaveLength(3);
      expect(crowded.data.questions).toHaveLength(3);
    }
  });

  it("refuses a tool off the list, and an empty summary", () => {
    expect(
      output.safeParse({
        summary: "S.",
        focus: [{ dimensionId: "focus", text: "T.", toolId: "canvas" }],
        questions: [],
      }).success
    ).toBe(false);
    expect(output.safeParse({ summary: " ", focus: [], questions: [] }).success).toBe(false);
  });

  it("refuses an input that names a dimension it doesn't hold", () => {
    expect(input.safeParse(ASSESSMENT_SUMMARY_SAMPLE).success).toBe(true);
    expect(
      input.safeParse({
        ...ASSESSMENT_SUMMARY_SAMPLE,
        items: [{ id: "x", dimensionId: "nope", mean: 3 }],
      }).success
    ).toBe(false);
    expect(input.safeParse({ ...ASSESSMENT_SUMMARY_SAMPLE, leading: ["nope"] }).success).toBe(
      false
    );
  });
});

// ── Who may import the schemas and the server catalog ───────────────────

const ROOT = process.cwd();

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(full));
    else if (/\.tsx?$/.test(e.name)) out.push(full);
  }
  return out;
}

const PAGE_SIDE = [path.join(ROOT, "src", "app", "(tools)"), path.join(ROOT, "src", "components")];
const BANNED =
  /["']@\/lib\/assessments\/(?:summary-schema|catalog\.server)["']|["'][./]+(?:[^"']*\/)?(?:summary-schema|catalog\.server)["']/;

describe("the page side", () => {
  it("never imports the summary schemas or the server catalog", () => {
    const files = PAGE_SIDE.flatMap((d) => sources(d));
    expect(files.length).toBeGreaterThan(200);
    const offenders = files
      .filter((f) => BANNED.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
    expect(offenders).toEqual([]);
  });

  it("reaches the schemas only from task defs (never a lite module), the three summaries among them", () => {
    const users = sources(path.join(ROOT, "src"))
      .filter((f) =>
        /["']@\/lib\/assessments\/summary-schema["']|["']\.\/summary-schema["']/.test(
          readFileSync(f, "utf8")
        )
      )
      .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
    for (const f of users) expect(f).toMatch(/^src\/lib\/ai\/tasks\/[^./]+\.ts$/);
    expect(users).toEqual(
      expect.arrayContaining([
        "src/lib/ai/tasks/feedback-studio.ts",
        "src/lib/ai/tasks/sm-growth.ts",
        "src/lib/ai/tasks/team-assessments.ts",
      ])
    );
  });
});
