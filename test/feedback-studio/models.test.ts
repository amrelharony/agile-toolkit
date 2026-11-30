// @vitest-environment node
/**
 * Feedback Studio's writing models (lib/feedback-studio/models): three
 * models with unique part ids that fit the rewrite task's cap, the parts
 * each one requires, hints for both kinds that start "e.g.", and credit
 * lines as Decisions D4 and D5 ship them (SBI's plain, the Feedback Wrap's
 * as a Management 3.0 practice, COIN with none).
 */

import { describe, expect, it } from "vitest";
import {
  FEEDBACK_KINDS,
  FEEDBACK_MODELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PARTS_MAX,
  FEEDBACK_PART_ID_MAX,
  FEEDBACK_TONES,
  FEEDBACK_TONE_LABELS,
  FEEDBACK_WRAP_INDEPENDENT,
  feedbackPart,
  isFeedbackKind,
  isFeedbackModel,
  isFeedbackTone,
} from "@/lib/feedback-studio/models";

describe("the writing models", () => {
  it("are SBI, COIN and a Feedback Wrap, in that order, each keyed by its own id", () => {
    expect(FEEDBACK_MODELS).toEqual(["sbi", "coin", "wrap"]);
    for (const m of FEEDBACK_MODELS) expect(FEEDBACK_MODEL_DEFS[m].id).toBe(m);
    expect(FEEDBACK_MODEL_DEFS.sbi.name).toBe("Situation, behaviour, impact");
    expect(FEEDBACK_MODEL_DEFS.wrap.name).toBe("Feedback Wrap");
  });

  it("give every model unique part ids within the rewrite task's caps", () => {
    for (const m of FEEDBACK_MODELS) {
      const ids = FEEDBACK_MODEL_DEFS[m].parts.map((p) => p.id);
      expect(new Set(ids).size, m).toBe(ids.length);
      expect(ids.length, m).toBeLessThanOrEqual(FEEDBACK_PARTS_MAX);
      for (const id of ids) {
        expect(id.length).toBeLessThanOrEqual(FEEDBACK_PART_ID_MAX);
        expect(id).toMatch(/^[a-z]+$/);
      }
    }
  });

  it("require the parts the drafts name, SBI's question being optional", () => {
    const required = (m: (typeof FEEDBACK_MODELS)[number]) =>
      FEEDBACK_MODEL_DEFS[m].parts.filter((p) => p.required).map((p) => p.id);
    expect(required("sbi")).toEqual(["situation", "behaviour", "impact"]);
    expect(required("coin")).toEqual(["context", "observation", "impact", "next"]);
    expect(required("wrap")).toEqual(["context", "seen", "felt", "matters", "next"]);
  });

  it("gives short hints for both kinds, each starting e.g.", () => {
    for (const m of FEEDBACK_MODELS) {
      for (const p of FEEDBACK_MODEL_DEFS[m].parts) {
        for (const k of FEEDBACK_KINDS) {
          expect(p.hints[k], `${m}.${p.id}.${k}`).toMatch(/^e\.g\. /);
          expect(p.hints[k].length).toBeLessThanOrEqual(70);
        }
        expect(p.label.length).toBeGreaterThan(0);
        expect(p.prompt.length).toBeGreaterThan(0);
      }
    }
  });

  it("checks what was seen in every model and an impact where one is asked for", () => {
    const by = (m: (typeof FEEDBACK_MODELS)[number], check: string) =>
      FEEDBACK_MODEL_DEFS[m].parts.filter((p) => p.check === check).map((p) => p.id);
    expect(by("sbi", "behaviour")).toEqual(["behaviour"]);
    expect(by("coin", "behaviour")).toEqual(["observation"]);
    expect(by("wrap", "behaviour")).toEqual(["seen"]);
    expect(by("sbi", "impact")).toEqual(["impact"]);
    expect(by("coin", "impact")).toEqual(["impact"]);
    expect(by("wrap", "impact")).toEqual([]);
  });

  it("credits SBI and the Feedback Wrap as plain text, and COIN not at all", () => {
    expect(FEEDBACK_MODEL_DEFS.sbi.credit?.text).toBe(
      "The Situation-Behaviour-Impact model was developed by the Center for Creative Leadership."
    );
    expect(FEEDBACK_MODEL_DEFS.sbi.credit?.licence).toBeUndefined();
    expect(FEEDBACK_MODEL_DEFS.coin.credit).toBeUndefined();
    expect(FEEDBACK_MODEL_DEFS.wrap.credit).toEqual({
      text: "Feedback Wrap is a Management 3.0 practice, © Management 3.0, management30.com.",
      url: "https://management30.com/",
    });
    expect(FEEDBACK_WRAP_INDEPENDENT).toBe(
      "Feedback Studio is independent and not endorsed by Management 3.0. Its words are our own."
    );
  });

  it("names the tones and knows its own words", () => {
    expect(FEEDBACK_TONES.map((t) => FEEDBACK_TONE_LABELS[t])).toEqual([
      "Plainer",
      "Warmer",
      "More direct",
    ]);
    expect(isFeedbackModel("coin")).toBe(true);
    expect(isFeedbackModel("toString")).toBe(false);
    expect(isFeedbackKind("keep")).toBe(true);
    expect(isFeedbackKind("praise")).toBe(false);
    expect(isFeedbackTone("warm")).toBe(true);
    expect(isFeedbackTone(3)).toBe(false);
    expect(feedbackPart("sbi", "impact")?.label).toBe("Impact");
    expect(feedbackPart("sbi", "seen")).toBeUndefined();
  });
});
