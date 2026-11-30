// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDES as TEAM } from "@/lib/tools/guides/team";

/*
 * The phase 3 guides were written from the drafts before the chains built
 * the buttons. A reader following How this works (or saying the label to
 * voice control) looks for a button by the name the guide gives it, so each
 * guide names its page's AI buttons, and the word that takes a suggestion,
 * exactly as the page labels them. The lead extends this at each landing
 * whose guide names an AI button (p3-chains.md, "Cross-PR steps").
 */

/** Every phase 3 guide this test reads, by chunk. Add a chunk's import when a tool in it lands. */
const GUIDES = [...TEAM];

const guideText = (id: string) => {
  const g = GUIDES.find((x) => x.toolId === id);
  if (!g) throw new Error(`No guide for ${id}`);
  return [g.summary, ...g.steps, ...(g.tips ?? [])].join("\n");
};

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

/** Each `<AiButton label="…" fallbackLabel="…">` pair in a page file, in order. */
function aiLabels(file: string): { label: string; fallbackLabel: string }[] {
  const src = read(join("src/app/(tools)", file));
  const pairs: { label: string; fallbackLabel: string }[] = [];
  // Each button's props run to the next button (an arrow's `=>` ends no tag).
  for (const part of src.split(/<AiButton\b/).slice(1)) {
    const label = /(?<![-\w])label="([^"]+)"/.exec(part)?.[1];
    const fallbackLabel = /\bfallbackLabel="([^"]+)"/.exec(part)?.[1];
    if (label && fallbackLabel) pairs.push({ label, fallbackLabel });
  }
  return pairs;
}

/** Each `<AiSuggestions acceptLabel="…">` in a page file, in order. */
function acceptLabels(file: string): string[] {
  const src = read(join("src/app/(tools)", file));
  return src
    .split(/<AiSuggestions\b/)
    .slice(1)
    .map((part) => /\bacceptLabel="([^"]+)"/.exec(part)?.[1])
    .filter((l): l is string => Boolean(l));
}

/** A string constant's value in a source file. */
function constant(file: string, name: string): string {
  const m = new RegExp(`export const ${name} = "([^"]+)"`).exec(read(file));
  if (!m) throw new Error(`No ${name} in ${file}`);
  return m[1];
}

const SUMMARY_PANEL = "src/components/assessments/summary-panel.tsx";

/**
 * Each landed tool: the page files holding its own AI buttons, the words its
 * suggestions are taken with, and whether it shows the assessment engine's
 * summary panel (whose button labels are the engine's).
 */
const TOOLS: {
  id: string;
  buttons: string[];
  accept: string[];
  summary?: true;
}[] = [
  // P3.3
  {
    id: "feedback-studio",
    buttons: ["feedback-studio/rewrite-panel.tsx"],
    accept: ["Use"],
    summary: true,
  },
];

describe("the phase 3 guides name the AI buttons as the pages label them", () => {
  it("pins the assessment summary panel's labels and the suggestions' all button", () => {
    expect(constant(SUMMARY_PANEL, "SUMMARY_ASK_LABEL")).toBe("Ask Amr for a summary");
    expect(constant(SUMMARY_PANEL, "SUMMARY_FALLBACK_LABEL")).toBe("Suggest without AI");
    // The all button reads "{acceptLabel} all {n}": "Use all 3", "Keep all 2".
    expect(read("src/components/ai/ai-suggestions.tsx")).toContain(
      "{acceptLabel} all {left.length}"
    );
  });

  it.each(TOOLS.map((t) => [t.id, t] as const))("%s", (id, t) => {
    const text = guideText(id);
    for (const file of t.buttons) {
      const pairs = aiLabels(file);
      expect(pairs.length, file).toBeGreaterThan(0);
      for (const { label, fallbackLabel } of pairs) {
        expect(text, label).toContain(label);
        expect(text, fallbackLabel).toContain(fallbackLabel);
      }
    }
    const accepts = t.buttons.flatMap(acceptLabels);
    expect(accepts, id).toEqual(t.accept);
    for (const word of t.accept) expect(text).toMatch(new RegExp(`\\b${word}\\b`));
    if (t.summary) {
      expect(text).toContain(constant(SUMMARY_PANEL, "SUMMARY_ASK_LABEL"));
      expect(text).toContain(constant(SUMMARY_PANEL, "SUMMARY_FALLBACK_LABEL"));
    }
  });

  it("pins Feedback Studio's own AI labels", () => {
    expect(aiLabels("feedback-studio/rewrite-panel.tsx")).toEqual([
      { label: "Ask Amr to reword", fallbackLabel: "Tidy without AI" },
    ]);
  });
});
