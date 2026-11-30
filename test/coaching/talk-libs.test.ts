// @vitest-environment node
/**
 * Coaching Studio's talk and practice libraries, with no page: the name
 * swap over the team list (the shared swap, roster names only, examples
 * left out), the support check, the scripted lines (every scene and every
 * reaction has lines for every phase, ours and short), the input builders
 * (names swapped in a fixed order, emails out, caps applied, a coachee's
 * session never read) and the practice plan's form, takeaways and hints.
 */

import { describe, expect, it } from "vitest";
import {
  COACH_TALK_MAX,
  coachNextQuestionTask,
  coachSumUpTask,
} from "@/lib/ai/tasks/coaching-studio";
import { PRACTICE_TALK_MAX, practiceReplyTask } from "@/lib/ai/tasks/coaching-practice";
import {
  awaitingAnswer,
  coachSumUpInputFor,
  coachTalkInputFor,
  questionsAsked,
  sendable,
  turnsWithAnswer,
  type CoachTurn,
} from "@/lib/coaching/ai-input";
import { restoreNames, rosterCandidates, swapTeamNames } from "@/lib/coaching/names";
import {
  EMPTY_PRACTICE,
  TAKEAWAYS_FULL,
  addTakeaways,
  blankPlan,
  lineHints,
  linesSaid,
  practiceDebriefInputFor,
  practiceInputFor,
  runSource,
  validatePractice,
  withPractised,
  withScene,
  withTakeawayBack,
  withoutTakeaways,
} from "@/lib/coaching/practice";
import { OWN_SCENE, SCENES } from "@/lib/coaching/scenes";
import { OWN_LINES, SCENE_LINES, SCENE_LINE_MAX, SCENE_PHASES } from "@/lib/coaching/scene-lines";
import { anyNeedSupport, mayNeedSupport } from "@/lib/coaching/support";
import { PRACTICE_AI_PAUSED_LINE } from "@/lib/site/coaching-disclosure";
import {
  COACHING_MAX,
  PRACTICE_STANCES,
  type CoachingSession,
  type PracticePlan,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const ROSTER = [
  { id: "m1", name: "Priya Sharma" },
  { id: "m2", name: "Will" },
  { id: exampleId("m3"), name: "Noor" },
];

describe("the name swap", () => {
  it("swaps real team members only, as the team list spells them", () => {
    expect(rosterCandidates(ROSTER).map((c) => c.name)).toEqual(["Priya Sharma", "Will"]);
    const { texts, map } = swapTeamNames(
      ["Priya Sharma keeps quiet.", "I will ask the PO. Will said no. Noor too."],
      ROSTER
    );
    expect(texts[0]).toBe("Teammate A keeps quiet.");
    // "will" in a sentence stays; Will the teammate goes; an example member is nobody.
    expect(texts[1]).toBe("I will ask the PO. Teammate B said no. Noor too.");
    expect(restoreNames(texts[1], map)).toBe("I will ask the PO. Will said no. Noor too.");
  });

  it("keeps a name's stand-in through the whole talk", () => {
    const { texts } = swapTeamNames(
      ["Will is late.", "Priya Sharma waits.", "Will again."],
      ROSTER
    );
    expect(texts).toEqual(["Teammate A is late.", "Teammate B waits.", "Teammate A again."]);
  });

  it("swaps a full name and its words, each spelling with its own stand-in, as names.ts says", () => {
    const { texts, map } = swapTeamNames(
      ["Priya Sharma reports to me.", "Priya said so. Sharma agreed. Priya Sharma left."],
      ROSTER
    );
    expect(texts).toEqual([
      "Teammate A reports to me.",
      "Teammate B said so. Teammate C agreed. Teammate A left.",
    ]);
    expect(restoreNames(texts[1], map)).toBe("Priya said so. Sharma agreed. Priya Sharma left.");
  });
});

describe("the practice's own notice (for the owner's approval, D14)", () => {
  it("says the practice's AI is paused and the guide's replies carry on, word for word", () => {
    expect(PRACTICE_AI_PAUSED_LINE).toBe(
      "Amr's AI is paused for this practice. The guide's replies carry on."
    );
    expect(PRACTICE_AI_PAUSED_LINE).not.toMatch(/[—–]| - /);
  });
});

describe("the support check", () => {
  it("catches words that may need support, whole words only, in any case", () => {
    for (const text of [
      "A teammate keeps BULLYING the new joiner",
      "this is harassment",
      "I've thought about self-harm",
      "I don't feel safe, I feel unsafe at work",
      "they threatened me",
      "is anyone in danger",
      "it's not safe to speak up",
    ]) {
      expect(mayNeedSupport(text), text).toBe(true);
    }
  });

  it("leaves everyday work words alone", () => {
    for (const text of [
      "The biggest threat to the Sprint Goal is scope",
      "an unsafe deploy",
      "a safe space for the retro",
      "",
    ]) {
      expect(mayNeedSupport(text), text).toBe(false);
    }
    expect(anyNeedSupport(["fine", undefined, "they bullied me"])).toBe(true);
  });
});

describe("the scripted lines", () => {
  it("give every scene and every reaction 2 or 3 lines for every phase, each short", () => {
    expect(Object.keys(SCENE_LINES).sort()).toEqual(SCENES.map((s) => s.id).sort());
    const all = [...Object.values(SCENE_LINES), ...PRACTICE_STANCES.map((s) => OWN_LINES[s])];
    for (const phases of all) {
      for (const phase of SCENE_PHASES) {
        expect(phases[phase].length).toBeGreaterThanOrEqual(2);
        expect(phases[phase].length).toBeLessThanOrEqual(3);
        for (const line of phases[phase]) {
          expect(line.length, line).toBeLessThanOrEqual(SCENE_LINE_MAX);
          expect(line.trim()).toBe(line);
          expect(line).not.toMatch(/[—–]|\[|\{/);
        }
      }
    }
  });
});

const AT = "2026-11-20T09:00:00.000Z";
const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "My Daily Scrum",
  self: true,
  about: "Will runs the Daily Scrum as a status report. Mail me at a@b.co.",
  kind: "status-daily",
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("the talk's input", () => {
  const turns: CoachTurn[] = [
    { role: "coach", text: "What do you want?", step: "goal", source: "ai" },
    { role: "me", text: "Priya Sharma to run it.", step: "goal" },
    { role: "coach", text: "What's happening now?", step: "reality", source: "ai" },
  ];

  it("swaps names and takes out emails, in a fixed order, then adds the typed answer", () => {
    const { input, map } = coachTalkInputFor(
      session(),
      { step: "reality", turns },
      "Will talks to me, not the team.",
      ROSTER
    );
    expect(input.about).toBe(
      "Teammate A runs the Daily Scrum as a status report. Mail me at [redacted:email]."
    );
    expect(input.turns.map((t) => t.text)).toEqual([
      "What do you want?",
      "Teammate B to run it.",
      "What's happening now?",
      "Teammate A talks to me, not the team.",
    ]);
    expect(input.turns[3]).toMatchObject({ role: "me", step: "reality" });
    expect(input).toMatchObject({ model: "grow", kind: "status-daily", step: "reality" });
    expect(input).not.toHaveProperty("focus");
    expect(map).toEqual({ "Teammate A": "Will", "Teammate B": "Priya Sharma" });
    expect(coachNextQuestionTask.input.safeParse(input).success).toBe(true);
  });

  it("starts on the model's first step, and sends Clean Language's picked words", () => {
    const { input } = coachTalkInputFor(
      session({ model: "clean" }),
      null,
      "",
      ROSTER,
      "a wall Will built"
    );
    expect(input.step).toBe("outcome");
    expect(input.turns).toEqual([]);
    expect(input.focus).toBe("a wall Teammate A built");
  });

  it("cuts each text to its cap after the swap", () => {
    const long = `${"Will ".repeat(400)}`;
    const { input } = coachTalkInputFor(session({ about: long }), null, "", ROSTER);
    expect(input.about.length).toBeLessThanOrEqual(COACH_TALK_MAX.about);
    expect(sendable([{ text: " hi ", max: 1 }], []).texts).toEqual(["h"]);
  });

  it("adds the typed answer only while a question waits, and counts the questions", () => {
    expect(awaitingAnswer(turns)).toBe(true);
    expect(questionsAsked(turns)).toBe(2);
    expect(turnsWithAnswer(turns, "  ")).toHaveLength(3);
    expect(turnsWithAnswer(turns.slice(0, 2), "More")).toHaveLength(2);
    const { input } = coachSumUpInputFor(session(), turns, "It's a report.", ROSTER);
    expect(input.turns).toHaveLength(4);
    expect(coachSumUpTask.input.safeParse(input).success).toBe(true);
  });
});

const plan = (over: Partial<PracticePlan> = {}): PracticePlan => ({
  id: "practice_1",
  scene: "po-mid-sprint",
  who: "our Product Owner",
  about: "Will keeps adding work. Call 07700 900123.",
  want: "Agree when new work waits.",
  stance: "calm",
  push: "realistic",
  takeaways: [],
  practices: 0,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("the practice", () => {
  it("checks the setup and fills it from a scene, keeping what was changed", () => {
    const bad = validatePractice(EMPTY_PRACTICE);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toMatchObject({
        scene: "Pick a scene, or My own talk.",
        who: "Say who you'll talk to, by their role.",
        about: "Say what the talk is about.",
        want: "Say what you want from it.",
      });
    }
    const filled = withScene(EMPTY_PRACTICE, "missing-daily");
    expect(filled).toMatchObject({ who: "a developer on the team" });
    const changed = withScene({ ...filled, who: "our newest developer" }, "status-reports");
    expect(changed.who).toBe("our newest developer");
    expect(changed.about).toBe(SCENES.find((s) => s.id === "status-reports")!.about);
    expect(withScene(filled, OWN_SCENE)).toMatchObject({ who: "", about: "", want: "" });
    const ok = validatePractice(filled);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      const p = blankPlan({ id: "practice_x", values: ok.values, now: AT });
      expect(p).toMatchObject({ scene: "missing-daily", practices: 0, takeaways: [] });
      expect(withPractised(p, AT)).toMatchObject({ practices: 1, lastPractisedAt: AT });
    }
  });

  it("keeps takeaways once each, at most 12, with Undo putting one back where it was", () => {
    const first = addTakeaways(
      plan(),
      [
        { kind: "went-well", text: "Asked a question." },
        { kind: "went-well", text: "asked a  question." },
        { kind: "opener", text: "Can we talk?" },
      ],
      AT
    );
    expect(first.added).toHaveLength(2);
    // The repeat is held back, not refused for room.
    expect(first.held).toBe(1);
    expect(first.skipped).toBe(0);
    const p1 = first.plan!;
    expect(addTakeaways(p1, [{ kind: "opener", text: "can we  talk?" }], AT)).toMatchObject({
      plan: null,
      held: 1,
      skipped: 0,
    });
    const full = addTakeaways(
      p1,
      Array.from({ length: 12 }, (_, i) => ({ kind: "note" as const, text: `Note ${i}` })),
      AT
    );
    expect(full.plan!.takeaways).toHaveLength(COACHING_MAX.takeaways);
    expect(full.skipped).toBe(2);
    expect(TAKEAWAYS_FULL).toContain("12 takeaways");
    const [t] = p1.takeaways;
    const without = withoutTakeaways(p1, [t.id], AT)!;
    expect(without.takeaways).toHaveLength(1);
    expect(withTakeawayBack(without, t, 0, AT)!.takeaways[0]).toEqual(t);
  });

  it("builds the reply's input from the setup and the talk, names and numbers out", () => {
    const { input, map } = practiceInputFor(
      plan(),
      [
        { role: "me", text: "Hi." },
        { role: "them", text: "Go on.", mood: "calm", source: "ai" },
      ],
      "Priya Sharma asked me to raise it.",
      ROSTER
    );
    expect(input.scene).toMatchObject({
      kind: "po-mid-sprint",
      who: "our Product Owner",
      about: "Teammate A keeps adding work. Call [redacted:phone].",
    });
    expect(input.turns[2]).toEqual({ role: "me", text: "Teammate B asked me to raise it." });
    expect(map["Teammate B"]).toBe("Priya Sharma");
    expect(practiceReplyTask.input.safeParse(input).success).toBe(true);
    const own = practiceDebriefInputFor(plan({ scene: "not-a-scene" }), [], ROSTER);
    expect(own.input.scene.kind).toBe(OWN_SCENE);
  });

  it("keeps a reply's input to its turn cap", () => {
    const turns = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 === 0 ? "me" : "them") as "me" | "them",
      text: `Line ${i}`,
    }));
    const { input } = practiceInputFor(plan(), turns, "Last.", ROSTER);
    expect(input.turns.length).toBeLessThanOrEqual(PRACTICE_TALK_MAX.replyTurns);
    expect(input.turns[input.turns.length - 1]).toEqual({ role: "me", text: "Last." });
  });

  it("counts your lines and where the replies came from", () => {
    const turns = [
      { role: "me" as const, text: "Hi." },
      { role: "them" as const, text: "Hello.", source: "ai" as const },
      { role: "me" as const, text: "So." },
      { role: "them" as const, text: "Yes.", source: "fallback" as const },
    ];
    expect(linesSaid(turns)).toBe(2);
    expect(runSource(turns)).toBe("mixed");
    expect(runSource(turns.slice(0, 2))).toBe("ai");
    expect(runSource([])).toBe("fallback");
  });

  it("hints at a line before you say it, in our own sentences, with no AI", () => {
    expect(lineHints("You always do this and you should stop.")).toEqual({
      helps: [],
      watch: [
        "“always” can sound like blame. Name one time instead.",
        "“you should” tells them what to do. Try asking.",
      ],
    });
    const good = lineHints("I noticed three requests on Monday. How do you see it?");
    expect(good.helps).toContain("You ask how they see it.");
    expect(good.helps).toContain("You name something specific: “three”.");
    expect(good.watch).toEqual([]);
    const long = lineHints(Array.from({ length: 61 }, () => "word").join(" "));
    expect(long.watch).toEqual(["That's 61 words. Try one thing at a time."]);
  });
});
