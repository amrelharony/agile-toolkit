// @vitest-environment node
/**
 * Feedback Studio's five statement sets (lib/assessments/instruments/
 * feedback-*.ts, from the shared parts in _feedback.ts): each passes the
 * engine's rules, is rated by others, sensitive and shown from 5 answers,
 * makes every statement optional, holds the statements its role names
 * with at least four dimensions (so the radar shows), and gives every
 * dimension a tip in its lowest band pointing at a real tool. The
 * catalog's own test pins each meta to its file.
 */

import { describe, expect, it } from "vitest";
import { instrumentMeta, instrumentsFor, loadInstrument } from "@/lib/assessments/catalog";
import { instrumentProblems } from "@/lib/assessments/instrument";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import { minNFor } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  FEEDBACK_DIMENSIONS,
  FEEDBACK_SCALE,
  FEEDBACK_STATEMENTS,
  feedbackInstrument,
} from "@/lib/assessments/instruments/_feedback";

const ITEMS: Record<string, string[]> = {
  "feedback-scrum-master": ["c2", "s1", "s2", "l1", "p1", "t1", "t2", "sm1", "sm2"],
  "feedback-product-owner": ["c1", "c2", "l1", "l2", "p1", "g2", "po1", "po2"],
  "feedback-lead": ["c1", "c2", "s1", "l1", "p1", "g1", "g2", "ld1", "ld2"],
  "feedback-teammate": ["s1", "l1", "l2", "p1", "g1", "t1", "tm1", "tm2"],
  "feedback-any-role": ["c1", "s1", "l1", "p1", "g1", "t1"],
};

async function all(): Promise<AssessmentInstrument[]> {
  const out: AssessmentInstrument[] = [];
  for (const id of Object.keys(ITEMS)) {
    const inst = await loadInstrument(id);
    expect(inst, id).not.toBeNull();
    out.push(inst!);
  }
  return out;
}

describe("Feedback Studio's statement sets", () => {
  it("are five, listed for Feedback Studio only", () => {
    expect(instrumentsFor("feedback-studio").map((m) => m.id)).toEqual([
      "feedback-any-role",
      "feedback-lead",
      "feedback-product-owner",
      "feedback-scrum-master",
      "feedback-teammate",
    ]);
    expect(instrumentsFor("team-assessments").map((m) => m.id)).not.toContain("feedback-lead");
  });

  it("pass the engine's rules", async () => {
    for (const inst of await all()) expect(instrumentProblems(inst), inst.id).toEqual([]);
  });

  it("are rated by others, sensitive, shown from 5 answers, every statement optional", async () => {
    for (const inst of await all()) {
      expect(inst).toMatchObject({
        version: 1,
        toolId: "feedback-studio",
        family: "Feedback",
        respondent: "rater",
        scoring: { kind: "mean" },
        overall: false,
        minResponses: 5,
        sensitive: true,
        listed: true,
        time: "5 minutes",
        scale: FEEDBACK_SCALE,
      });
      expect(inst.credit, inst.id).toBeUndefined();
      expect(
        inst.items.every((i) => i.optional === true),
        inst.id
      ).toBe(true);
      expect(minNFor(inst, "feedback-studio"), inst.id).toBe(5);
      expect(instrumentMeta(inst.id)?.sensitive, inst.id).toBe(true);
    }
  });

  it("hold the statements each role names, in order, and at least four dimensions", async () => {
    for (const inst of await all()) {
      expect(
        inst.items.map((i) => i.id),
        inst.id
      ).toEqual(ITEMS[inst.id]);
      expect(inst.dimensions.length, inst.id).toBeGreaterThanOrEqual(4);
      const used = new Set(inst.items.map((i) => i.dimension));
      expect(
        inst.dimensions.map((d) => d.id),
        inst.id
      ).toEqual(FEEDBACK_DIMENSIONS.filter((d) => used.has(d.id)).map((d) => d.id));
    }
  });

  it("rate 'how true' on five labelled points", () => {
    expect(FEEDBACK_SCALE.points.map((p) => [p.value, p.label])).toEqual([
      [1, "Not at all true"],
      [2, "A little true"],
      [3, "Partly true"],
      [4, "Mostly true"],
      [5, "Completely true"],
    ]);
  });

  it("give every dimension three bands, the lowest with a tip and a real tool", () => {
    expect(FEEDBACK_DIMENSIONS.map((d) => d.id)).toEqual([
      "clarity",
      "support",
      "listening",
      "promises",
      "growth",
      "team",
    ]);
    for (const d of FEEDBACK_DIMENSIONS) {
      expect(
        d.bands?.map((b) => b.label),
        d.id
      ).toEqual(["Room to grow", "Mixed", "A strength"]);
      const low = d.bands![0];
      expect(low.next, d.id).toBeTruthy();
      expect(ASSESSMENT_NEXT_TOOLS as readonly string[]).toContain(low.toolId);
    }
  });

  it("word every statement about 'them', once each, in a dimension that exists", () => {
    const dims = new Set(FEEDBACK_DIMENSIONS.map((d) => d.id));
    const texts = Object.values(FEEDBACK_STATEMENTS).map((s) => s.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const [id, s] of Object.entries(FEEDBACK_STATEMENTS)) {
      expect(dims.has(s.dimension), id).toBe(true);
      expect(s.text.length, id).toBeLessThanOrEqual(200);
    }
  });

  it("refuses a statement id that doesn't exist", () => {
    expect(() =>
      feedbackInstrument({ id: "x-test", name: "x", about: "x", useWhen: "x", items: ["c1", "zz"] })
    ).toThrow(/zz/);
  });
});
