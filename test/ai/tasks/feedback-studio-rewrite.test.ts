// @vitest-environment node
/**
 * The golden test for feedback-studio.rewrite (a trio of its own, so the
 * Write tab never loads the summary's): a canned answer reads, a broken
 * one is refused, the page keeps only parts it can use (known ids, known
 * placeholders, within the cap, changed), the fallback answers every model
 * and kind with or without checks firing, the largest input fits the
 * body's budget in 3-byte text, and the built input carries no For text or
 * team member's name.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { feedbackRewriteTask } from "@/lib/ai/tasks/feedback-studio-rewrite";
import { feedbackRewritePrompt } from "@/lib/ai/tasks/feedback-studio-rewrite.server";
import {
  FEEDBACK_REWRITE_MAX,
  REWRITE_READS_CLEARLY,
  feedbackRewriteFallback,
  feedbackRewriteInputFor,
  feedbackRewriteTask as ref,
} from "@/lib/ai/tasks/feedback-studio-rewrite.lite";
import {
  FEEDBACK_KINDS,
  FEEDBACK_MODELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_MAX,
} from "@/lib/feedback-studio/models";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { rewriteSuggestions } from "@/lib/feedback-studio/rewrite";

const task = feedbackRewriteTask;

describe("feedback-studio.rewrite", () => {
  it("is a flash task of Feedback Studio's, open to visitors, its ref sharing the fallback", () => {
    expect(task).toMatchObject({
      id: "feedback-studio.rewrite",
      toolId: "feedback-studio",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
    expect(task.fallback).toBe(feedbackRewriteFallback);
    expect(task.input.safeParse(task.sample).success).toBe(true);
  });

  it("reads a typical answer and refuses a broken one", () => {
    const parsed = parseAnswer(
      '{"parts": [{"id": "behaviour", "text": "You spoke over [name 1] twice."}], "notes": ["Named what happened, not the person."]}',
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.parts).toEqual([
        { id: "behaviour", text: "You spoke over [name 1] twice." },
      ]);
    }
    expect(parseAnswer('{"parts": "nope"}', task.output).ok).toBe(false);
  });

  it("keeps only parts the page can use", () => {
    const names = { "[name 1]": "Priya" };
    const current = { behaviour: "you always talk over Priya", impact: "we missed it" };
    const items = rewriteSuggestions(
      "sbi",
      {
        parts: [
          { id: "behaviour", text: "You spoke over [name 1] twice." },
          { id: "impact", text: "we missed it" },
          { id: "seen", text: "a Wrap part" },
          { id: "situation", text: "Ask [name 4] later." },
          { id: "next", text: "x".repeat(FEEDBACK_PART_MAX + 1) },
          { id: "behaviour", text: "A second answer for the same part." },
        ],
        notes: [],
      },
      names,
      current
    );
    expect(items).toEqual([
      { partId: "behaviour", label: "What they did", text: "You spoke over Priya twice." },
    ]);
  });

  it("works without AI for every model and kind, with and without checks firing", () => {
    for (const model of FEEDBACK_MODELS) {
      for (const kind of FEEDBACK_KINDS) {
        const parts = FEEDBACK_MODEL_DEFS[model].parts.map((p) => ({
          id: p.id,
          text: "  plain words here ",
        }));
        const out = feedbackRewriteFallback({ model, kind, tone: "plain", parts });
        expect(task.output.safeParse(out).success, `${model}/${kind}`).toBe(true);
        expect(out.parts.map((p) => p.text)).toEqual(parts.map(() => "Plain words here."));
      }
    }
    const tidy = feedbackRewriteFallback({
      model: "sbi",
      kind: "keep",
      tone: "warm",
      parts: [
        { id: "situation", text: "In the review" },
        { id: "behaviour", text: "you showed the demo step by step" },
        { id: "impact", text: "we got two clear asks" },
      ],
    });
    expect(tidy.notes).toEqual([REWRITE_READS_CLEARLY]);
    const sample = task.fallback(task.input.parse(task.sample));
    expect(sample.notes).toContain(
      "“always” is hard to agree with. Name one or two times instead."
    );
    expect(sample.notes.length).toBeLessThanOrEqual(FEEDBACK_REWRITE_MAX.notes);
  });

  it("tidies only the closing ask into a question", () => {
    const out = feedbackRewriteFallback({
      model: "sbi",
      kind: "change",
      tone: "plain",
      parts: [
        { id: "situation", text: "when we demoed to the stakeholders" },
        { id: "behaviour", text: "Will spoke over Priya twice" },
        { id: "next", text: "how did that feel from your side" },
      ],
    });
    expect(out.parts.map((p) => p.text)).toEqual([
      "When we demoed to the stakeholders.",
      "Will spoke over Priya twice.",
      "How did that feel from your side?",
    ]);
  });

  it("throws on input the schema refuses, rather than answer", () => {
    expect(() =>
      feedbackRewriteFallback({ model: "praise", kind: "keep", tone: "plain", parts: [] } as never)
    ).toThrow();
    expect(() =>
      feedbackRewriteFallback({ model: "sbi", kind: "keep", tone: "plain", parts: [] })
    ).toThrow();
  });

  it("fits its largest input in the body's budget in 3-byte text", () => {
    const parts = FEEDBACK_MODEL_DEFS.wrap.parts.map((p) => ({
      id: p.id,
      text: "€".repeat(FEEDBACK_REWRITE_MAX.text),
    }));
    const input = { model: "wrap", kind: "change", tone: "direct", parts };
    expect(task.input.safeParse(input).success).toBe(true);
    expect(jsonBytes({ task: task.id, input })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("sends only the filled parts, with For and team members' names swapped out", () => {
    const { input, names } = feedbackRewriteInputFor(
      {
        model: "sbi",
        kind: "change",
        for: "Priya Sharma",
        parts: {
          situation: "In standup with Lee",
          behaviour: "you talked over priya and Sharma twice",
          impact: "   ",
        },
      },
      "plain",
      ["Lee", "Sam Okafor"]
    );
    const sent = JSON.stringify(input);
    for (const name of ["Priya", "priya", "Sharma", "Lee"]) expect(sent).not.toContain(name);
    expect(input.parts.map((p) => p.id)).toEqual(["situation", "behaviour"]);
    expect(Object.keys(input)).toEqual(["model", "kind", "tone", "parts"]);
    expect(Object.values(names).sort()).toEqual(["Lee", "Sharma", "priya"]);
    expect(task.input.safeParse(input).success).toBe(true);
  });

  it("labels each part on the server from the models, and keeps placeholders", () => {
    const system = buildTaskSystem(task, feedbackRewritePrompt);
    expect(system).toContain("Keep every placeholder like [name 1] exactly as written");
    expect(system).toContain("Never add events, dates, numbers, names");
    const user = buildTaskUser(feedbackRewritePrompt, task.input.parse(task.sample));
    expect(user).toContain("Model: Situation, behaviour, impact");
    expect(user).toContain("About: Something to change");
    expect(user).toContain(
      "- behaviour (What they did: What you saw or heard, as a camera would record it): you always talk over [name 1], its rude"
    );
  });
});
