// @vitest-environment node
/**
 * Golden tests for Coaching Studio's talk tasks (Talk it through): the
 * prompt the server builds (fixed system text, the guide's steps and the
 * talk as data), a typical answer read into the output, a bad one salvaged
 * or refused, the guide's questions without a model for every model and
 * step, the sum-up without a model, the largest input at its caps in 3-byte
 * text inside the body budget, and samples with no names.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  COACH_TALK_MAX,
  TAKE_AWAY_QUESTION,
  cleanFocus,
  coachNextQuestionTask,
  coachSumUpTask,
  cutAtSentence,
  firstStep,
  nextQuestionFallback,
  stepQuotas,
  sumUpFallback,
  type NextQuestionInput,
  type SumUpInput,
} from "@/lib/ai/tasks/coaching-studio";
import { coachNextQuestionPrompt, coachSumUpPrompt } from "@/lib/ai/tasks/coaching-studio.server";
import { COACH_FORMATS } from "@/lib/coaching/models";
import { HELP_TOOLS, SITUATIONS } from "@/lib/coaching/situations";
import { COACH_MODELS, type CoachModel } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const ABOUT = "Our Daily Scrum has turned into a status report. It runs about 25 minutes.";

const talk = (over: Partial<NextQuestionInput> = {}): NextQuestionInput =>
  coachNextQuestionTask.input.parse({
    model: "grow",
    about: ABOUT,
    step: "goal",
    turns: [],
    ...over,
  });

describe("coaching-studio.next_question", () => {
  it("is a full-tier task the owner and visitors can use, with room to think", () => {
    expect(coachNextQuestionTask).toMatchObject({
      toolId: "coaching-studio",
      tier: "full",
      effort: "low",
      maxTokens: 4096,
    });
    expect(coachNextQuestionTask.ownerOnly).toBeUndefined();
  });

  it("keeps a fixed system text and sends the guide, the step and the talk as data", () => {
    const system = buildTaskSystem(coachNextQuestionTask, coachNextQuestionPrompt);
    expect(coachNextQuestionPrompt.system).not.toMatch(/[{}]/);
    expect(system).toContain("Ask exactly one open question");
    expect(system).toContain("Teammate A");
    expect(system).toContain("set concern to true");
    // The AI knows the talk's budget, so it reaches the last step within it.
    expect(system).toContain(
      `at most ${COACH_TALK_MAX.questions} questions in all (count the Coach lines so far)`
    );
    const user = buildTaskUser(
      coachNextQuestionPrompt,
      coachNextQuestionTask.input.parse(coachNextQuestionTask.sample)
    );
    expect(user).toContain("Guide: GROW");
    expect(user).toContain("- reality: Reality. See what's happening now, without judging it.");
    expect(user).toContain("Situation starter: The Daily Scrum has turned into a status report");
    expect(user).toContain("Step now: goal");
    expect(user).toContain("Coach: What do you want to be different when this is sorted?");
    expect(user).toContain("Me: A Daily Scrum the developers run for themselves");
    // Clean Language names the words to ask about; the others don't.
    expect(user).not.toContain("Words to ask about");
    const clean = buildTaskUser(
      coachNextQuestionPrompt,
      talk({ model: "clean", step: "explore", focus: "stuck in mud" })
    );
    expect(clean).toContain("Words to ask about: stuck in mud");
    // The system text is the same whatever the input.
    expect(buildTaskSystem(coachNextQuestionTask, coachNextQuestionPrompt)).toBe(system);
  });

  it("reads a typical answer, shortens an over-long question and keeps an unknown step as text", () => {
    const ok = parseAnswer(
      '```json\n{"question":"What would a good Daily Scrum look like to you?","step":"goal","why":"Get the goal clear."}\n```',
      coachNextQuestionTask.output
    );
    expect(ok).toEqual({
      ok: true,
      data: {
        question: "What would a good Daily Scrum look like to you?",
        step: "goal",
        why: "Get the goal clear.",
      },
    });
    const long = parseAnswer(
      JSON.stringify({ question: "Why ".repeat(100), step: "somewhere-else" }),
      coachNextQuestionTask.output
    );
    expect(long.ok).toBe(true);
    if (long.ok) {
      expect(long.data.question.length).toBeLessThanOrEqual(COACH_TALK_MAX.question);
      // The page keeps the talk's own step when the answer names another.
      expect(long.data.step).toBe("somewhere-else");
    }
    expect(parseAnswer("I can't answer that.", coachNextQuestionTask.output).ok).toBe(false);
    expect(parseAnswer('{"step":"goal"}', coachNextQuestionTask.output).ok).toBe(false);
  });

  it("asks the guide's own questions in order, two a step, each once", () => {
    const first = nextQuestionFallback(talk());
    expect(first).toMatchObject({
      question: COACH_FORMATS.grow.sections[0].questions[0],
      step: "goal",
      why: COACH_FORMATS.grow.sections[0].purpose,
      finish: false,
      concern: false,
    });
    const second = nextQuestionFallback(
      talk({
        turns: [
          { role: "coach", text: first.question, step: "goal" },
          { role: "me", text: "A shorter one.", step: "goal" },
        ],
      })
    );
    expect(second.question).toBe(COACH_FORMATS.grow.sections[0].questions[1]);
    const third = nextQuestionFallback(
      talk({
        turns: [
          { role: "coach", text: first.question, step: "goal" },
          { role: "me", text: "A shorter one.", step: "goal" },
          { role: "coach", text: second.question, step: "goal" },
          { role: "me", text: "It matters to the team.", step: "goal" },
        ],
      })
    );
    expect(third).toMatchObject({
      step: "reality",
      question: COACH_FORMATS.grow.sections[1].questions[0],
    });
  });

  /** A talk the guide asks alone, from the first step to the cap: the steps it asked on. */
  const guideOnlyTalk = (
    model: CoachModel,
    before: NextQuestionInput["turns"] = [],
    step = firstStep(model)
  ): string[] => {
    const turns = [...before];
    let at = step;
    const steps: string[] = [];
    while (turns.filter((t) => t.role === "coach").length < COACH_TALK_MAX.questions) {
      const out = nextQuestionFallback(talk({ model, step: at, turns }));
      if (out.finish) break;
      steps.push(out.step);
      turns.push(
        { role: "coach", text: out.question, step: out.step },
        { role: "me", text: "An answer.", step: out.step }
      );
      at = out.step;
    }
    return steps;
  };

  it("fits the guide's questions a step to the 8-question cap, so every step is reached", () => {
    for (const model of COACH_MODELS) {
      const quotas = stepQuotas(model);
      const total = Array.from(quotas.values()).reduce((a, b) => a + b, 0);
      expect(total, model).toBeLessThanOrEqual(COACH_TALK_MAX.questions);
      const asked = guideOnlyTalk(model);
      expect(asked.length, model).toBeLessThanOrEqual(COACH_TALK_MAX.questions);
      for (const s of COACH_FORMATS[model].sections) {
        expect(asked, `${model} ${s.id}`).toContain(s.id);
      }
    }
    // OSKAR's six steps: one question each, two on the outcome and two on the action.
    expect(guideOnlyTalk("oskar")).toEqual([
      "outcome",
      "outcome",
      "scaling",
      "know-how",
      "affirm",
      "action",
      "action",
      "review",
    ]);
    // GROW and Clean Language keep two a step (four on Clean's exploring step).
    expect(guideOnlyTalk("grow")).toEqual([
      "goal",
      "goal",
      "reality",
      "reality",
      "options",
      "options",
      "will",
      "will",
    ]);
    expect(stepQuotas("clean").get("explore")).toBe(4);
  });

  it("still reaches the action step when Amr used most of the questions first", () => {
    const earlier = (step: string, n: number) =>
      Array.from({ length: n }, (_, i) => [
        { role: "coach" as const, text: `Amr's question ${step} ${i}?`, step },
        { role: "me" as const, text: "An answer.", step },
      ]).flat();
    // Six of OSKAR's 8 asked by Amr on the first two steps, then the AI paused.
    const rest = guideOnlyTalk(
      "oskar",
      [...earlier("outcome", 3), ...earlier("scaling", 3)],
      "scaling"
    );
    expect(rest).toEqual(["affirm", "action"]);
    // One question left on GROW's first step: the guide goes straight to Will.
    expect(guideOnlyTalk("grow", earlier("goal", 7), "goal")).toEqual(["will"]);
  });

  it("finishes past the last step with the take-away question", () => {
    const steps = COACH_FORMATS.grow.sections;
    const turns = steps.flatMap((s) =>
      s.questions.slice(0, 2).flatMap((q) => [
        { role: "coach" as const, text: q, step: s.id },
        { role: "me" as const, text: "An answer.", step: s.id },
      ])
    );
    const out = nextQuestionFallback(talk({ step: "will", turns }));
    expect(out).toMatchObject({ question: TAKE_AWAY_QUESTION, step: "will", finish: true });
  });

  it("asks Clean Language's frames about the words picked, or the last words said", () => {
    const picked = nextQuestionFallback(
      talk({
        model: "clean",
        step: "explore",
        focus: "a wall",
        turns: [
          { role: "coach", text: "What would you like, in your own words?", step: "outcome" },
          { role: "me", text: "It feels like hitting a wall every sprint.", step: "outcome" },
        ],
      })
    );
    expect(picked.question).toBe("What is “a wall” like for you?");
    expect(cleanFocus("", "It feels like hitting a wall every sprint.")).toBe(
      "like hitting a wall every sprint"
    );
    expect(cleanFocus(undefined, "Stuck.")).toBe("Stuck");
    // The same frame is never asked twice, whatever words filled it.
    const next = nextQuestionFallback(
      talk({
        model: "clean",
        step: "explore",
        turns: [
          { role: "coach", text: "What is “a wall” like for you?", step: "explore" },
          { role: "me", text: "Heavy and grey.", step: "explore" },
        ],
      })
    );
    expect(next.question).toBe("What more do you notice about “Heavy and grey”?");
  });

  it("gives a valid answer for every model and step", () => {
    for (const model of COACH_MODELS) {
      for (const step of COACH_FORMATS[model].sections) {
        const out = nextQuestionFallback(talk({ model, step: step.id }));
        expect(coachNextQuestionTask.output.safeParse(out).success, `${model} ${step.id}`).toBe(
          true
        );
        expect(out.question).not.toContain("{X}");
      }
    }
    expect(firstStep("grow")).toBe("goal");
    expect(firstStep("clean")).toBe("outcome");
  });

  it("flags a concern from the last answer, and refuses input its schema refuses", () => {
    const out = nextQuestionFallback(
      talk({
        turns: [
          { role: "coach", text: "What's happening now?", step: "reality" },
          { role: "me", text: "A teammate keeps bullying the new joiner.", step: "reality" },
        ],
        step: "reality",
      })
    );
    expect(out.concern).toBe(true);
    expect(() => nextQuestionFallback({ ...talk(), about: "" } as NextQuestionInput)).toThrow();
    expect(() =>
      nextQuestionFallback({ ...talk(), step: "explore" } as NextQuestionInput)
    ).toThrow();
    expect(coachNextQuestionTask.input.safeParse({ ...talk(), step: "explore" }).success).toBe(
      false
    );
  });

  it("fits the body budget with its largest input in 3-byte text, so it needs no fitter", () => {
    const text = (n: number) => "€".repeat(n);
    const largest = coachNextQuestionTask.input.parse({
      model: "oskar",
      kind: "mid-sprint-work",
      about: text(COACH_TALK_MAX.about),
      step: "know-how",
      focus: text(COACH_TALK_MAX.focus),
      turns: Array.from({ length: COACH_TALK_MAX.turns }, (_, i) => ({
        role: i % 2 === 0 ? "coach" : "me",
        text: text(COACH_TALK_MAX.turn),
        step: "know-how",
      })),
    });
    expect(jsonBytes({ task: coachNextQuestionTask.id, input: largest })).toBeLessThan(
      TOOL_AI_BODY_BUDGET
    );
  });
});

describe("coaching-studio.sum_up", () => {
  it("lists the steps and the tools it may name, and keeps its system text fixed", () => {
    const system = buildTaskSystem(coachSumUpTask, coachSumUpPrompt);
    expect(coachSumUpPrompt.system).not.toMatch(/[{}]/);
    expect(system).toContain("never add advice");
    expect(system).toContain("At most 4 lines a step and 20 in all");
    for (const id of HELP_TOOLS) expect(system).toContain(`${id} (`);
    const user = buildTaskUser(coachSumUpPrompt, coachSumUpTask.input.parse(coachSumUpTask.sample));
    expect(user).toContain("Guide: GROW");
    expect(user).toContain("- will: Will (a list of up to 8 lines).");
    expect(user).toContain("Me: Stand at the back of the room.");
  });

  it("reads lines and tools, dropping a malformed line and shortening an over-long one", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        lines: [
          { step: "goal", text: "I want a Daily Scrum the team runs." },
          { step: "reality" },
          { step: "options", text: "x".repeat(400) },
        ],
        tools: ["standup", "facilitator-timers"],
      }),
      coachSumUpTask.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.lines).toHaveLength(2);
      expect(parsed.data.lines[1].text.length).toBeLessThanOrEqual(COACH_TALK_MAX.line);
      expect(parsed.data.tools).toEqual(["standup", "facilitator-timers"]);
    }
    // No tools named: an empty list.
    const none = parseAnswer('{"lines":[]}', coachSumUpTask.output);
    expect(none).toEqual({ ok: true, data: { lines: [], tools: [] } });
  });

  it("puts each answer under its question's step without AI, with the starter's tools", () => {
    const out = sumUpFallback(coachSumUpTask.input.parse(coachSumUpTask.sample));
    expect(out.lines.map((l) => l.step)).toEqual(["goal", "reality", "options"]);
    expect(out.lines[0].text).toBe(
      "A Daily Scrum the developers run for themselves, in 15 minutes, about the Sprint Goal."
    );
    expect(out.tools).toEqual(["standup", "facilitator-timers"]);
    expect(coachSumUpTask.output.safeParse(out).success).toBe(true);
  });

  it("cuts a long answer at a sentence end, keeps 4 a step, and finds tools from the words", () => {
    const long = `${"We keep waiting for approval. ".repeat(10)}End.`;
    const turns: SumUpInput["turns"] = Array.from({ length: 6 }, (_, i) => [
      { role: "coach" as const, text: `Question ${i}?`, step: "reality" },
      { role: "me" as const, text: i === 0 ? long : `Answer number ${i}.`, step: "reality" },
    ]).flat();
    const out = sumUpFallback({ model: "grow", about: "The team waits for me to decide.", turns });
    expect(out.lines).toHaveLength(4);
    expect(out.lines[0].text.length).toBeLessThanOrEqual(COACH_TALK_MAX.line);
    expect(out.lines[0].text.endsWith(".")).toBe(true);
    expect(out.tools).toEqual(["working-agreement", "raci"]);
    expect(cutAtSentence("Short.", 200)).toBe("Short.");
    expect(cutAtSentence("x".repeat(300), 200)).toHaveLength(200);
  });

  it("refuses a talk with no answer, and gives valid output for every model", () => {
    expect(
      coachSumUpTask.input.safeParse({
        model: "grow",
        about: ABOUT,
        turns: [{ role: "coach", text: "What do you want?", step: "goal" }],
      }).success
    ).toBe(false);
    expect(() =>
      sumUpFallback({
        model: "grow",
        about: ABOUT,
        turns: [{ role: "coach", text: "What do you want?", step: "goal" }],
      })
    ).toThrow();
    for (const model of COACH_MODELS as readonly CoachModel[]) {
      const step = firstStep(model);
      const out = sumUpFallback({
        model,
        about: ABOUT,
        turns: [
          { role: "coach", text: "A question?", step },
          { role: "me", text: "An answer.", step },
        ],
      });
      expect(coachSumUpTask.output.safeParse(out).success, model).toBe(true);
      expect(out.lines).toEqual([{ step, text: "An answer." }]);
    }
  });

  it("fits the body budget with its largest input in 3-byte text", () => {
    const text = (n: number) => "€".repeat(n);
    const largest = coachSumUpTask.input.parse({
      model: "oskar",
      kind: "mid-sprint-work",
      about: text(COACH_TALK_MAX.about),
      turns: Array.from({ length: COACH_TALK_MAX.turns }, (_, i) => ({
        role: i % 2 === 0 ? "coach" : "me",
        text: text(COACH_TALK_MAX.turn),
        step: "know-how",
      })),
    });
    expect(jsonBytes({ task: coachSumUpTask.id, input: largest })).toBeLessThan(
      TOOL_AI_BODY_BUDGET
    );
  });
});

/** Capitalised words that don't start a sentence: where a name would show. */
function midSentenceCapitals(texts: readonly string[]): string[] {
  return texts.flatMap((t) =>
    t
      .split(/(?<=[.?!])\s+/)
      .flatMap((sentence) => sentence.split(/\s+/).slice(1))
      .filter((w) => /^[A-Z]/.test(w))
      .map((w) => w.replace(/[^A-Za-z]/g, ""))
  );
}

describe("the samples the probe sends", () => {
  it("hold no names, only roles and Scrum's own words", () => {
    const texts = [coachNextQuestionTask.sample, coachSumUpTask.sample].flatMap((s) => [
      s.about,
      ...s.turns.map((t) => t.text),
    ]);
    const allowed = new Set(["Daily", "Scrum", "Sprint", "Goal", "I"]);
    expect(midSentenceCapitals(texts).filter((w) => !allowed.has(w))).toEqual([]);
    expect(SITUATIONS.some((s) => s.id === coachNextQuestionTask.sample.kind)).toBe(true);
  });
});
