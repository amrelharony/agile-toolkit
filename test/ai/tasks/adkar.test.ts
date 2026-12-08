// @vitest-environment node
/**
 * The golden test for adkar.lean_options, and for what ADKAR's Ask Amr for
 * options sends: a canned model answer gives the expected items, a bad
 * answer is salvaged or refused (the page then offers the fallback), the
 * fallback answers from our own templates keyed by the barrier, the first
 * Kotter gap and the curve, minus what is already listed, and refuses a
 * change with no name; the largest input fits the body budget in 3-byte
 * text; the input never holds the owner, a note or a date; and the prompt
 * keeps the data inside its block.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import {
  LEAN_OPTIONS_INPUT_MAX,
  LEAN_OPTIONS_OUTPUT_MAX,
  adkarLeanOptionsTask,
  leanOptionsBlocker,
  leanOptionsFallback,
  leanOptionsInputFor,
} from "@/lib/ai/tasks/adkar";
import { adkarLeanOptionsTask as ref } from "@/lib/ai/tasks/adkar.lite";
import { adkarLeanOptionsPrompt } from "@/lib/ai/tasks/adkar.server";
import { LEAN_TEMPLATES } from "@/lib/adkar/lean-templates";
import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const task = adkarLeanOptionsTask;
/** Text that costs 3 bytes a counted character (a CJK letter), the most real text costs. */
const wide = (n: number) => "界".repeat(n);

const initiative = (over: Partial<AdkarInitiative> = {}): AdkarInitiative => ({
  id: "i1",
  name: "Trunk-based development",
  owner: "Priya Shah",
  startDate: "2026-09-01",
  description: "Short-lived branches and feature flags.",
  currentStage: "ability",
  stageHistory: [
    { stage: "awareness", enteredAt: "2026-09-01" },
    { stage: "ability", enteredAt: "2026-10-01" },
  ],
  groups: [
    {
      id: "g1",
      name: "Support",
      scores: { awareness: 4, desire: 2 },
      note: "Ask Omar first",
      assessedAt: "2026-11-01",
      curve: [
        { id: "c1", stage: "resisting", on: "2026-10-01", source: "typed" },
        { id: "c2", stage: "frustrated", on: "2026-11-01", source: "typed" },
      ],
    },
    {
      id: "g2",
      name: "Devs",
      scores: { awareness: 5, desire: 5, knowledge: 5, ability: 5, reinforcement: 5 },
    },
  ],
  kotter: {
    urgency: { status: "done", note: "Shown by Priya", on: "2026-10-01" },
    coalition: { status: "partly" },
  },
  leanChange: {
    insights: [{ id: "x1", text: "Support worries about incidents.", on: "2026-11-02" }],
    options: [{ id: "o1", text: "Start with one service", value: 4, cost: 2 }],
    experiments: [
      {
        id: "e1",
        text: "Flags on billing",
        stage: "review",
        reviewOn: "2026-11-20",
        learned: "Rollbacks got faster.",
        expect: "Fast rollbacks",
      },
    ],
  },
  ...over,
});

describe("adkar.lean_options", () => {
  it("is a reasoning task for the owner and visitors alike, with its ref beside it", () => {
    expect(task).toMatchObject({
      id: "adkar.lean_options",
      toolId: "adkar",
      tier: "full",
      effort: "low",
    });
    expect(task.maxTokens).toBeGreaterThanOrEqual(4096);
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.id).toBe(task.id);
    expect(ref.fallback).toBe(task.fallback);
  });

  it("reads a typical model answer", () => {
    const answer = `Sure:
\`\`\`json
{"items": [
  {"kind": "option", "text": "Pair Support with a developer during each release", "why": "Desire is Support's barrier."},
  {"kind": "experiment", "text": "Run one release with Support watching the dashboard", "expect": "Fewer worried questions", "why": "They are frustrated."}
]}
\`\`\``;
    const parsed = parseAnswer(answer, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.items).toHaveLength(2);
      expect(parsed.data.items[1]).toEqual({
        kind: "experiment",
        text: "Run one release with Support watching the dashboard",
        expect: "Fewer worried questions",
        why: "They are frustrated.",
      });
    }
  });

  it("salvages a long or crowded answer and refuses one that isn't the shape", () => {
    const many = JSON.stringify({
      items: Array.from({ length: 12 }, (_, i) => ({
        kind: i % 2 ? "option" : "experiment",
        text: i === 0 ? "x".repeat(500) : `Try ${i}`,
      })),
    });
    const parsed = parseAnswer(many, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.items).toHaveLength(LEAN_OPTIONS_OUTPUT_MAX.items);
      expect(parsed.data.items[0].text).toHaveLength(200);
    }
    expect(parseAnswer("I can't help with that.", task.output).ok).toBe(false);
    expect(parseAnswer('{"ideas": ["Try something"]}', task.output).ok).toBe(false);
  });

  it("falls back to our templates for the barrier, the Kotter gap and the curve, minus what's there", () => {
    const input = task.input.parse(leanOptionsInputFor(initiative()));
    const out = leanOptionsFallback(input);
    expect(task.output.safeParse(out).success).toBe(true);
    const texts = out.items.map((i) => i.text);
    // Desire is Support's barrier: both of its templates come first.
    expect(texts.slice(0, 2)).toEqual(LEAN_TEMPLATES.barrier.desire.map((t) => t.text));
    expect(out.items[0].why).toBe("Desire is Support's barrier.");
    // The first Kotter step not done (coalition) and Support's place on the curve.
    expect(texts).toContain(LEAN_TEMPLATES.kotter.coalition.text);
    expect(texts).toContain(LEAN_TEMPLATES.curve.frustrated.text);
    expect(out.items.length).toBeLessThanOrEqual(8);
    // What's already an option is never suggested again (case ignored).
    const taken = leanOptionsFallback({
      ...input,
      options: [LEAN_TEMPLATES.barrier.desire[0].text.toUpperCase()],
    });
    expect(taken.items.map((i) => i.text)).not.toContain(LEAN_TEMPLATES.barrier.desire[0].text);
  });

  it("answers a change with nothing scored from the lines that fit any change", () => {
    const bare = leanOptionsFallback(
      task.input.parse(
        leanOptionsInputFor(initiative({ groups: [], kotter: undefined, leanChange: undefined }))
      )
    );
    expect(bare.items.map((i) => i.text)).toEqual(LEAN_TEMPLATES.general.map((t) => t.text));
    expect(task.output.safeParse(bare).success).toBe(true);
  });

  it("refuses, rather than answer, a change with no name", () => {
    expect(() => leanOptionsFallback({ ...task.sample, name: "  " })).toThrow(/Name the change/);
    expect(leanOptionsBlocker(initiative({ name: " " }))).toBe("Name the change first.");
    expect(leanOptionsBlocker(initiative())).toBeNull();
  });

  it("fits the body budget at its caps in 3-byte text, so it needs no fitter", () => {
    const I = LEAN_OPTIONS_INPUT_MAX;
    const largest = {
      name: wide(I.name),
      description: wide(I.description),
      stage: "ability",
      barriers: Array.from({ length: I.barriers }, () => ({
        group: wide(I.group),
        element: "desire",
        score: 2,
      })),
      kotterGaps: [
        "urgency",
        "coalition",
        "vision",
        "volunteers",
        "barriers",
        "wins",
        "momentum",
        "anchor",
      ],
      curve: Array.from({ length: I.curve }, () => ({ group: wide(I.group), stage: "low" })),
      insights: Array.from({ length: I.insights }, () => wide(I.insight)),
      options: Array.from({ length: I.options }, () => wide(I.option)),
      experiments: Array.from({ length: I.experiments }, () => ({
        text: wide(I.experiment),
        stage: "review",
        learned: wide(I.learned),
      })),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds a prompt that keeps the data inside its block, by our labels", () => {
    const prompt = adkarLeanOptionsPrompt;
    expect(buildTaskSystem(task, prompt)).toContain("JSON");
    const user = buildTaskUser(prompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>\n")).toBe(true);
    expect(user.endsWith("\n</user_content>")).toBe(true);
    expect(user).toContain("- Support: Desire (2/5)");
    expect(user).toContain("- Many people want to help");
    expect(user).toContain("- Support: Pushing back");
    expect(user).toContain(
      "- Feature flags on one service for two weeks (Looking back). Learned: Rollbacks got faster; nobody missed the release branch."
    );
  });
});

describe("what ADKAR's Ask Amr sends", () => {
  it("sends the change, barriers, the curve, the Kotter gaps and the lists, with no owner, note or date", () => {
    const input = leanOptionsInputFor(initiative());
    expect(task.input.safeParse(input).success).toBe(true);
    expect(input).toEqual({
      name: "Trunk-based development",
      description: "Short-lived branches and feature flags.",
      stage: "ability",
      barriers: [{ group: "Support", element: "desire", score: 2 }],
      kotterGaps: ["coalition", "vision", "volunteers", "barriers", "wins", "momentum", "anchor"],
      curve: [{ group: "Support", stage: "frustrated" }],
      insights: ["Support worries about incidents."],
      options: ["Start with one service"],
      experiments: [
        { text: "Flags on billing", stage: "review", learned: "Rollbacks got faster." },
      ],
    });
    const sent = JSON.stringify(input);
    for (const kept of ["Priya", "Omar", "2026-", "Fast rollbacks"])
      expect(sent).not.toContain(kept);
  });

  it("sends no Kotter gaps until a step is checked, and cuts each field to its cap", () => {
    const input = leanOptionsInputFor(
      initiative({ kotter: undefined, description: "y".repeat(1500), name: "z".repeat(120) })
    );
    expect(input.kotterGaps).toEqual([]);
    expect(input.description).toHaveLength(LEAN_OPTIONS_INPUT_MAX.description);
    expect(input.description.endsWith("…")).toBe(true);
    expect(task.input.safeParse(input).success).toBe(true);
  });
});
