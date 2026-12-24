// @vitest-environment node
/**
 * The golden tests for the Hiring Kit's AI tasks, hiring-kit.draft_questions
 * and hiring-kit.review_questions: a typical answer reads into questions or
 * reviews; an over-long, empty or broken answer is salvaged or refused (and
 * the route then answers without AI); the answers without AI come from the
 * bank and the question checks and are valid; the page's filters drop an
 * AI question that isn't about the work, repeats, unknown ids and more than
 * 20 reviews; input the schemas refuse throws; the largest input fits the
 * body budget in 3-byte text; and no input or prompt ever holds an
 * interviewer, a candidate, a note or a score.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  HIRING_AI_CAPS,
  fallbackDraftQuestions,
  fallbackReviewQuestions,
  hiringDraftQuestionsTask,
  hiringReviewQuestionsTask,
  type HiringDraftQuestionsInput,
  type HiringReviewQuestionsInput,
} from "@/lib/ai/tasks/hiring-kit";
import {
  draftQuestionsInput,
  keptDrafts,
  reviewQuestionsInput,
  reviewsFor,
} from "@/lib/ai/tasks/hiring-kit.lite";
import {
  hiringDraftQuestionsPrompt,
  hiringReviewQuestionsPrompt,
} from "@/lib/ai/tasks/hiring-kit.server";
import { bankFor, bankForTemplate } from "@/lib/hiring/bank";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { buildExample } from "@/app/(tools)/hiring-kit/example";

const draft = (over: Partial<HiringDraftQuestionsInput> = {}): HiringDraftQuestionsInput => ({
  ...hiringDraftQuestionsTask.sample,
  ...over,
});

describe("the tasks", () => {
  it("are list tasks any visitor may use: a full draft and a quick review", () => {
    expect(hiringDraftQuestionsTask).toMatchObject({
      id: "hiring-kit.draft_questions",
      toolId: "hiring-kit",
      tier: "full",
      effort: "low",
      maxTokens: 6144,
    });
    expect(hiringReviewQuestionsTask).toMatchObject({
      id: "hiring-kit.review_questions",
      toolId: "hiring-kit",
      tier: "flash",
      effort: "low",
      maxTokens: 8192,
    });
    expect(hiringDraftQuestionsTask.ownerOnly).toBeUndefined();
    expect(hiringReviewQuestionsTask.ownerOnly).toBeUndefined();
  });

  it("cap their inputs and outputs", () => {
    const ok = draft();
    expect(hiringDraftQuestionsTask.input.safeParse(ok).success).toBe(true);
    expect(hiringDraftQuestionsTask.input.safeParse({ ...ok, role: "" }).success).toBe(false);
    expect(hiringDraftQuestionsTask.input.safeParse({ ...ok, role: "r".repeat(121) }).success).toBe(
      false
    );
    expect(
      hiringDraftQuestionsTask.input.safeParse({ ...ok, existing: Array(41).fill("Q") }).success
    ).toBe(false);
    expect(
      hiringDraftQuestionsTask.input.safeParse({ ...ok, kinds: ["past", "past", "past", "past"] })
        .success
    ).toBe(false);
    const q = { text: "Tell me about it.", kind: "past", lookFor: ["One"] };
    expect(hiringDraftQuestionsTask.output.safeParse({ questions: [q] }).success).toBe(true);
    expect(hiringDraftQuestionsTask.output.safeParse({ questions: Array(7).fill(q) }).success).toBe(
      false
    );
    expect(
      hiringDraftQuestionsTask.output.safeParse({ questions: [{ ...q, lookFor: [] }] }).success
    ).toBe(false);
    const rv = hiringReviewQuestionsTask;
    expect(rv.input.safeParse({ role: "PO", questions: [] }).success).toBe(false);
    expect(
      rv.output.safeParse({ reviews: Array(21).fill({ id: "q1", issues: ["closed"] }) }).success
    ).toBe(false);
    expect(rv.output.safeParse({ reviews: [{ id: "q1", issues: ["rude"] }] }).success).toBe(false);
  });

  it("refuse in their fallbacks the input their schemas refuse", () => {
    expect(() => fallbackDraftQuestions({ ...draft(), role: "" })).toThrow();
    expect(() =>
      fallbackDraftQuestions({ ...draft(), competency: { name: "", why: "", low: "", high: "" } })
    ).toThrow();
    expect(() => fallbackReviewQuestions({ role: "PO", questions: [] })).toThrow();
  });
});

describe("hiring-kit.draft_questions", () => {
  it("reads a typical model answer", () => {
    const answer =
      'Here you go:\n```json\n{"questions": [{"text": " Tell me about a Daily Scrum you changed. ", "kind": "past", "lookFor": ["Named the problem", "Checked it helped"], "followUps": ["What did the team say?"]}]}\n```';
    expect(parseAnswer(answer, hiringDraftQuestionsTask.output)).toEqual({
      ok: true,
      data: {
        questions: [
          {
            text: "Tell me about a Daily Scrum you changed.",
            kind: "past",
            lookFor: ["Named the problem", "Checked it helped"],
            followUps: ["What did the team say?"],
          },
        ],
      },
    });
  });

  it("salvages an answer: six kept, long text shortened, broken items dropped", () => {
    const good = { text: "Tell me about a time you ran planning.", kind: "past", lookFor: ["x"] };
    const items: unknown[] = Array.from({ length: 9 }, () => good);
    items[1] = { text: "y".repeat(400), kind: "situation", lookFor: ["z".repeat(300)] };
    items[2] = { text: "Missing look-fors", kind: "past" };
    items[3] = "nonsense";
    const parsed = parseAnswer(
      JSON.stringify({ questions: items }),
      hiringDraftQuestionsTask.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.questions.length).toBeLessThanOrEqual(HIRING_AI_CAPS.drafted);
      expect(parsed.data.questions[1].text).toHaveLength(HIRING_AI_CAPS.text);
      expect(parsed.data.questions[1].lookFor[0]).toHaveLength(HIRING_AI_CAPS.line);
    }
    expect(parseAnswer("I can't help with that.", hiringDraftQuestionsTask.output)).toEqual({
      ok: false,
    });
  });

  it("falls back to the bank's questions for the competency, less the plan's own", () => {
    const facilitation = bankFor("sm-facilitation");
    const out = fallbackDraftQuestions(draft());
    expect(out.questions.map((q) => q.text)).toEqual(facilitation.map((q) => q.text));
    expect(hiringDraftQuestionsTask.output.safeParse(out).success).toBe(true);
    const less = fallbackDraftQuestions(
      draft({ existing: [`  ${facilitation[0].text.toUpperCase()} `] })
    );
    expect(less.questions.map((q) => q.text)).toEqual(facilitation.slice(1).map((q) => q.text));
  });

  it("matches a competency by shared words, then the role's questions, the kinds asked first", () => {
    const words = fallbackDraftQuestions(
      draft({
        template: "other",
        competency: { name: "Backlog ordering", why: "", low: "", high: "" },
      })
    );
    expect(words.questions[0].text).toBe(bankFor("po-ordering")[0].text);
    const general = fallbackDraftQuestions(
      draft({
        template: "product-owner",
        competency: { name: "Kubernetes upgrades", why: "", low: "", high: "" },
      })
    );
    expect(general.questions).toHaveLength(6);
    expect(general.questions[0].text).toBe(bankForTemplate("product-owner")[0].text);
    const exercise = fallbackDraftQuestions(draft({ kinds: ["exercise"] }));
    expect(exercise.questions[0].kind).toBe("exercise");
    const blank = fallbackDraftQuestions(
      draft({
        template: "other",
        competency: { name: "Kubernetes upgrades", why: "", low: "", high: "" },
      })
    );
    expect(blank).toEqual({ questions: [] });
  });

  it("offers only questions about the work, and none the plan already has", () => {
    const { questions, dropped } = keptDrafts(
      {
        questions: [
          {
            text: "Tell me about your family and the hours you can work.",
            kind: "past",
            lookFor: ["x"],
          },
          { text: "Tell me about a sprint goal you set.", kind: "past", lookFor: ["x"] },
          { text: "tell me about a SPRINT goal you set. ", kind: "past", lookFor: ["x"] },
          { text: "How would you run a review nobody attends?", kind: "situation", lookFor: ["x"] },
        ],
      },
      ["How would you run a review nobody attends?"]
    );
    expect(dropped).toBe(1);
    expect(questions.map((q) => q.text)).toEqual(["Tell me about a sprint goal you set."]);
  });

  it("drops a clean question whose follow-up or look-for asks about something else", () => {
    const clean = "Tell me about a time you changed how a team planned its work.";
    const { questions, dropped } = keptDrafts(
      {
        questions: [
          {
            text: clean,
            kind: "past",
            lookFor: ["Names what changed"],
            followUps: ["Will childcare affect the hours you can work?"],
          },
          {
            text: "Tell me about a review you rescued for a stakeholder.",
            kind: "past",
            lookFor: ["Says whether they have children"],
          },
          {
            text: "Tell me about a sprint goal you set.",
            kind: "past",
            lookFor: ["Names the goal"],
            followUps: ["How did the team know it was met?"],
          },
        ],
      },
      []
    );
    expect(dropped).toBe(2);
    expect(questions.map((q) => q.text)).toEqual(["Tell me about a sprint goal you set."]);
  });

  it("builds its input from the plan: never an interviewer", () => {
    const [plan] = buildExample(new Date("2026-11-30T09:00:00.000Z"));
    const input = draftQuestionsInput(plan, plan.competencies[0]);
    expect(hiringDraftQuestionsTask.input.safeParse(input).success).toBe(true);
    expect(input.existing).toHaveLength(plan.questions.length);
    const text = JSON.stringify(input);
    for (const name of plan.stages.flatMap((s) => s.interviewers)) expect(text).not.toContain(name);
    expect(Object.keys(input).sort()).toEqual([
      "competency",
      "existing",
      "role",
      "summary",
      "template",
    ]);
  });

  it("fits the body budget at its largest, in 3-byte text", () => {
    const t = (n: number) => "語".repeat(n);
    const largest: HiringDraftQuestionsInput = {
      role: t(HIRING_AI_CAPS.role),
      template: "product-owner",
      summary: t(HIRING_AI_CAPS.summary),
      competency: {
        name: t(HIRING_AI_CAPS.name),
        why: t(HIRING_AI_CAPS.why),
        low: t(HIRING_AI_CAPS.line),
        high: t(HIRING_AI_CAPS.line),
      },
      kinds: ["past", "situation", "exercise"],
      existing: Array.from({ length: HIRING_AI_CAPS.existing }, () => t(HIRING_AI_CAPS.text)),
    };
    expect(hiringDraftQuestionsTask.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: hiringDraftQuestionsTask.id, input: largest })).toBeLessThanOrEqual(
      TOOL_AI_BODY_BUDGET
    );
  });

  it("builds a prompt that keeps the plan's words as data and says what never to ask", () => {
    const system = buildTaskSystem(hiringDraftQuestionsTask, hiringDraftQuestionsPrompt);
    expect(system).toMatch(/Never ask about age, family/);
    // What the page's own check drops from a draft, the prompt never asks for.
    expect(system).toContain("what someone earns or has earned, arrests or a criminal record");
    const user = buildTaskUser(hiringDraftQuestionsPrompt, draft({ existing: ["Old question?"] }));
    expect(user).toContain("Role: Scrum Master, payments team");
    expect(user).toContain("Template: Scrum Master");
    expect(user).toContain("Competency: Facilitation");
    expect(user).toContain("- Old question?");
    expect(user.startsWith("<user_content>\n")).toBe(true);
  });
});

describe("hiring-kit.review_questions", () => {
  const input: HiringReviewQuestionsInput = hiringReviewQuestionsTask.sample;

  it("reads a typical model answer", () => {
    const answer = JSON.stringify({
      reviews: [
        {
          id: "q1",
          issues: ["closed"],
          rewrite: "Tell me about a stakeholder you found hard to work with.",
        },
        { id: "q3", issues: ["two-in-one"] },
      ],
    });
    const parsed = parseAnswer(answer, hiringReviewQuestionsTask.output);
    expect(parsed).toEqual({
      ok: true,
      data: {
        reviews: [
          {
            id: "q1",
            issues: ["closed"],
            rewrite: "Tell me about a stakeholder you found hard to work with.",
          },
          { id: "q3", issues: ["two-in-one"] },
        ],
      },
    });
  });

  it("falls back to the question checks: flagged questions only, with no rewrite", () => {
    const out = fallbackReviewQuestions(input);
    expect(out).toEqual({
      reviews: [
        { id: "q1", issues: ["closed"] },
        { id: "q3", issues: ["two-in-one"] },
      ],
    });
    expect(hiringReviewQuestionsTask.output.safeParse(out).success).toBe(true);
    const many: HiringReviewQuestionsInput = {
      role: "PO",
      questions: Array.from({ length: 30 }, (_, i) => ({
        id: `q${i}`,
        text: `Do you like task ${i}?`,
      })),
    };
    expect(fallbackReviewQuestions(many).reviews).toHaveLength(HIRING_AI_CAPS.reviews);
    const worst = fallbackReviewQuestions({
      role: "PO",
      questions: [{ id: "w", text: "Do kids? Married, right?" }],
    });
    expect(worst.reviews[0].issues[0]).toBe("not-about-work");
    expect(worst.reviews[0].issues.length).toBeLessThanOrEqual(HIRING_AI_CAPS.issues);
  });

  it("shows only reviews of the plan's questions, once each, at most 20, with fair rewrites", () => {
    const shown = reviewsFor(input, {
      reviews: [
        { id: "ghost", issues: ["closed"] },
        {
          id: "q1",
          issues: ["closed"],
          rewrite: "Tell me about the last stakeholder you disagreed with.",
        },
        { id: "q1", issues: ["vague"] },
        { id: "q2", issues: ["vague"], rewrite: "Tell me about your family life outside work." },
        {
          id: "q3",
          issues: ["two-in-one"],
          rewrite: "  how do you order the backlog AND how do you write items? ",
        },
      ],
    });
    expect(shown).toEqual([
      {
        id: "q1",
        issues: ["closed"],
        rewrite: "Tell me about the last stakeholder you disagreed with.",
      },
      { id: "q2", issues: ["vague"] },
      { id: "q3", issues: ["two-in-one"] },
    ]);
    const forty: HiringReviewQuestionsInput = {
      role: "PO",
      questions: Array.from({ length: 40 }, (_, i) => ({ id: `q${i}`, text: `Question ${i}` })),
    };
    expect(
      reviewsFor(forty, {
        reviews: forty.questions.map((q) => ({ id: q.id, issues: ["vague" as const] })),
      })
    ).toHaveLength(HIRING_AI_CAPS.reviews);
  });

  it("builds its input from the plan: ids and words only", () => {
    const [plan] = buildExample(new Date("2026-11-30T09:00:00.000Z"));
    const built = reviewQuestionsInput(plan);
    expect(hiringReviewQuestionsTask.input.safeParse(built).success).toBe(true);
    expect(built.questions).toEqual(plan.questions.map((q) => ({ id: q.id, text: q.text })));
    const text = JSON.stringify(built);
    for (const name of plan.stages.flatMap((s) => s.interviewers)) expect(text).not.toContain(name);
  });

  it("fits the body budget at its largest, in 3-byte text", () => {
    const largest: HiringReviewQuestionsInput = {
      role: "語".repeat(HIRING_AI_CAPS.role),
      questions: Array.from({ length: HIRING_AI_CAPS.existing }, (_, i) => ({
        id: `${i}`.padStart(HIRING_AI_CAPS.id, "x"),
        text: "語".repeat(HIRING_AI_CAPS.text),
      })),
    };
    expect(hiringReviewQuestionsTask.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: hiringReviewQuestionsTask.id, input: largest })).toBeLessThanOrEqual(
      TOOL_AI_BODY_BUDGET
    );
  });

  it("builds a prompt with each question's id", () => {
    const system = buildTaskSystem(hiringReviewQuestionsTask, hiringReviewQuestionsPrompt);
    expect(system).toContain('"not-about-work"');
    const user = buildTaskUser(hiringReviewQuestionsPrompt, input);
    expect(user).toContain("- q2: Tell me about a time you said no to an important stakeholder.");
  });
});
