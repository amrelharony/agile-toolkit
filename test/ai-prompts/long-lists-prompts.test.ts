// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateBugTriagePrompts } from "@/lib/ai-prompts/bug-triage";
import { generateFeatureFlagPrompts } from "@/lib/ai-prompts/feature-flag-tracker";
import { generateJtbdPrompts } from "@/lib/ai-prompts/jtbd-mapper";
import { generateModelComparisonPrompts } from "@/lib/ai-prompts/model-comparison";
import { generateOneOnOnePrompts } from "@/lib/ai-prompts/one-on-one";
import { generateOodaPrompts } from "@/lib/ai-prompts/ooda-loop";
import { generateParkingLotPrompts } from "@/lib/ai-prompts/parking-lot";
import { generatePolarityPrompts } from "@/lib/ai-prompts/polarity-map";
import { generateSixHatsPrompts } from "@/lib/ai-prompts/six-hats";
import { generateSprintReviewPrompts } from "@/lib/ai-prompts/sprint-review";
import { generateStaceyPrompts } from "@/lib/ai-prompts/stacey-matrix";
import { generateTechRadarPrompts } from "@/lib/ai-prompts/tech-radar";
import type { PromptDefinition } from "@/lib/ai-prompts/types";
import { addDays } from "@/lib/impediments/model";
import { flagSummary } from "@/lib/flags/model";
import type { FeatureFlag, SixHatsThought } from "@/lib/stores/workspace-types";

/**
 * More tools whose lists grow at the end and whose prompts carry a part of
 * them: that part is the current one, and a cut list says what was left out.
 * Each list here is in the order its page passes it, "Row 1." added first.
 */

const START = "2026-01-05";
const day = (i: number) => addDays(START, i);
const iso = (i: number) => `${day(i)}T09:00:00.000Z`;
const list = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i + 1));

/** The row numbers a prompt lists, in its order. */
const rows = (prompt: string) => Array.from(prompt.matchAll(/Row (\d+)\./g), (m) => Number(m[1]));
/** `from` down to `to`. */
const down = (from: number, to: number) => list(from - to + 1, (i) => from + 1 - i);

const each = (prompts: PromptDefinition[], check: (prompt: string) => void) => {
  expect(prompts.length).toBeGreaterThan(0);
  for (const p of prompts) check(p.prompt);
};

describe("prompts over a list too long to send", () => {
  it("OODA Loop: Recent cycles are the five latest", () => {
    const items = list(8, (i) => ({ id: `c${i}`, topic: `Row ${i}.`, startedAt: iso(i) }));
    each(generateOodaPrompts({ items }), (p) => {
      expect(rows(p)).toEqual(down(8, 4));
      expect(p).toContain("(Showing the latest 5 of 8 cycles)");
    });
  });

  it("Parking Lot: the open points come first, then the latest decided", () => {
    const items = list(45, (i) => ({
      id: `p${i}`,
      text: `Row ${i}.`,
      status: i > 42 ? ("open" as const) : ("discussed" as const),
      createdAt: iso(i),
      updatedAt: iso(i),
    }));
    each(generateParkingLotPrompts(items), (p) => {
      expect(rows(p)).toEqual([43, 44, 45, ...down(42, 6)]);
      expect(p).toContain("(Showing 40 of 45 points, the open ones first)");
    });
  });

  it("Feature Flags: the most overdue come first in both tables", () => {
    const flags = list(
      24,
      (i): FeatureFlag => ({
        id: `f${i}`,
        name: `Row ${i}.`,
        status: "on",
        purpose: "rollout",
        createdAt: START,
        // Added in the order they were planned; the last added is the most overdue.
        removeBy: day(100 - i),
      })
    );
    const today = day(200);
    const [cleanup] = generateFeatureFlagPrompts({
      flags,
      today,
      summary: flagSummary(flags, today),
    });
    expect(rows(cleanup.prompt).slice(0, 20)).toEqual(down(24, 5));
    expect(cleanup.prompt).toContain("(Showing 20 of 24 stale flags, the most overdue first)");
  });

  it("Sprint Review: the latest feedback is kept, and the cut is said", () => {
    const prompts = generateSprintReviewPrompts({
      sprintName: "Sprint 9",
      sprintNumber: 9,
      features: [],
      feedbackItems: list(18, (i) => ({
        stakeholder: "Sales",
        feedback: `Row ${i}.`,
        category: "idea",
      })),
      checklistItems: [],
      committed: 0,
      completed: 0,
    }).filter((p) => p.prompt.includes("Row "));
    each(prompts, (p) => {
      expect(rows(p)).toEqual(list(15, (i) => i + 3));
      expect(p).toContain("(Showing the latest 15 of 18 comments)");
    });
  });

  it("1:1s: open action items of the latest 1:1 come first", () => {
    const [cadence] = generateOneOnOnePrompts({
      meetings: list(18, (i) => ({
        id: `m${i}`,
        manager: "Mia",
        report: "Raj",
        date: day(i),
        agenda: [
          {
            id: `a${i}`,
            text: "Topic",
            action: `Row ${i}.`,
            status: i % 2 ? "done" : "action_required",
          },
        ],
      })),
      reports: [],
      today: day(18),
    });
    expect(rows(cadence.prompt)).toEqual([18, 16, 14, 12, 10, 8, 6, 4, 2, 17, 15, 13, 11, 9, 7]);
    expect(cadence.prompt).toContain("(Showing 15 of 18 action items, the open ones first)");
  });

  it("Model Comparison: the ones in production, then the last added", () => {
    const items = list(23, (i) => ({
      id: `m${i}`,
      name: `Row ${i}.`,
      vendor: "Acme",
      status: i === 2 ? ("production" as const) : ("evaluation" as const),
    }));
    each(generateModelComparisonPrompts({ items }), (p) => {
      expect(rows(p)).toEqual([2, ...down(23, 5)]);
      expect(p).toContain("(Showing 20 of 23 models: the ones in production, then the last added)");
    });
    // A list that fits keeps the order it was typed in.
    each(generateModelComparisonPrompts({ items: items.slice(0, 3) }), (p) => {
      expect(rows(p)).toEqual([1, 2, 3]);
      expect(p).not.toContain("(Showing");
    });
  });

  it("Tech Radar: the blips that moved last", () => {
    const blips = list(33, (i) => ({
      id: `b${i}`,
      name: `Row ${i}.`,
      ring: "trial" as const,
      quadrant: "tools" as const,
      movedAt: iso(i),
    }));
    each(generateTechRadarPrompts({ blips }), (p) => {
      expect(rows(p)).toEqual(down(33, 4));
      expect(p).toContain("(Showing the latest 30 of 33 blips, the last moved first)");
    });
  });

  it("Job Story Mapper, Polarity Map, Stacey Matrix and Six Hats: the last ones added", () => {
    const jobs = list(33, (i) => ({
      id: `j${i}`,
      situation: `Row ${i}.`,
      motivation: "m",
      outcome: "o",
    }));
    each(generateJtbdPrompts({ jobs }), (p) => {
      expect(rows(p)).toEqual(list(30, (i) => i + 3));
      expect(p).toContain("(Showing the latest 30 of 33 job stories)");
    });

    const polarities = list(22, (i) => ({ id: `p${i}`, title: `Row ${i}.` }));
    each(generatePolarityPrompts({ polarities, poles: [] }), (p) => {
      expect(rows(p)).toEqual(list(20, (i) => i + 2));
      expect(p).toContain("(Showing the latest 20 of 22 polarities)");
    });

    const items = list(32, (i) => ({
      id: `s${i}`,
      title: `Row ${i}.`,
      agreement: 0.5,
      certainty: 0.5,
      loggedAt: iso(i),
    }));
    each(generateStaceyPrompts({ items, grouped: { complex: items } }), (p) => {
      expect(rows(p)).toEqual(list(30, (i) => i + 2));
    });

    const white = list(
      43,
      (i): SixHatsThought => ({ id: `t${i}`, hat: "white", text: `Row ${i}.`, loggedAt: iso(i) })
    );
    const grouped = { white, red: [], black: [], yellow: [], green: [], blue: [] };
    each(generateSixHatsPrompts({ grouped }), (p) => {
      expect(rows(p)).toEqual(list(40, (i) => i + 3));
    });
  });

  it("Bug Triage: the queue is listed oldest first, and a cut one says so", () => {
    const bugs = list(43, (i) => ({
      id: `b${i}`,
      title: `Row ${i}.`,
      status: "new" as const,
      createdAt: iso(i),
      updatedAt: iso(i),
    }));
    each(generateBugTriagePrompts(bugs, day(60)), (p) => {
      expect(rows(p)).toHaveLength(40);
      expect(p).toContain("(Showing the oldest 40 of 43 open bugs)");
    });
  });
});
