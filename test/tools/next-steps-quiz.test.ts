/**
 * Quiz's next steps, through the registered lazy rule
 * (lib/tools/next-steps.ts → lib/quiz-tool/next-step): check a quiz's
 * drafted questions, go over what most of the team missed in a recent live
 * or one-screen run, and practise a weak topic again. Example quizzes and
 * runs never count, another tool's quizzes never show, a topic travels
 * after the "#", and every step links to the Quiz page.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { quizNextSteps } from "@/lib/quiz-tool/next-step";
import {
  emptyWorkspace,
  type QuizBank,
  type QuizItem,
  type QuizRun,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

beforeAll(async () => {
  await loadNextStepRule("quiz");
});

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("quiz");
  if (!rule) throw new Error("no rule for quiz");
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};
const ids = (ws: Partial<Workspace>) => steps(ws).map((s) => s.id);
/** The steps on a fixed day (the rule reads the real today), for the cases that depend on dates. */
const on = (ws: Partial<Workspace>, today = TODAY): NextStep[] =>
  quizNextSteps({ banks: ws.quizBanks, runs: ws.quizRuns }, today);
const onIds = (ws: Partial<Workspace>) => on(ws).map((s) => s.id);

const AT = "2026-11-28T10:00:00.000Z";
const TODAY = "2026-11-30";
const question = (id: string, over: Partial<QuizItem> = {}): QuizItem => ({
  id,
  kind: "single",
  prompt: `Question ${id}?`,
  options: ["Yes", "No"],
  answer: [0],
  ...over,
});
const quiz = (over: Partial<QuizBank> & Pick<QuizBank, "id">): QuizBank => ({
  toolId: "quiz",
  title: "Our Definition of Done",
  questions: [question("qq_1")],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const run = (over: Partial<QuizRun> & Pick<QuizRun, "id">): QuizRun => ({
  source: { builtInId: "scrum-guide" },
  title: "The Scrum Guide",
  mode: "practice",
  day: "2026-11-28",
  finishedAt: AT,
  questions: [{ prompt: "Q", answered: 1, right: 1 }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const weakRun = (id: string, topic: string, source: QuizRun["source"] = { builtInId: "flow" }) =>
  run({
    id,
    source,
    questions: Array.from({ length: 4 }, (_, i) => ({
      prompt: `${topic} ${i}`,
      topic,
      answered: 1,
      right: i === 0 ? 1 : 0,
    })),
  });

describe("quiz next steps", () => {
  it("says nothing with no quizzes or results", () => {
    expect(steps({})).toEqual([]);
    expect(quizNextSteps({ banks: undefined, runs: undefined }, TODAY)).toEqual([]);
  });

  it("asks to check a quiz's drafted questions, naming how many", () => {
    const s = steps({
      quizBanks: [
        quiz({
          id: "quiz_dod",
          questions: [
            question("qq_1"),
            question("qq_2", { checked: false, source: "ai" }),
            question("qq_3", { checked: false, source: "bank" }),
          ],
        }),
      ],
    });
    expect(s[0]).toMatchObject({
      id: "quiz-check-drafts",
      label: "Check 2 drafted questions in Our Definition of Done",
      href: "/quiz?quiz=quiz_dod",
    });
    const one = quizNextSteps(
      {
        banks: [quiz({ id: "quiz_a", questions: [question("qq_9", { checked: false })] })],
        runs: [],
      },
      TODAY
    );
    expect(one[0].label).toBe("Check 1 drafted question in Our Definition of Done");
  });

  it("never counts the example, or another tool's quiz", () => {
    const drafts = [question("qq_2", { checked: false })];
    expect(
      ids({
        quizBanks: [
          quiz({ id: exampleId("quiz-dod"), questions: drafts }),
          quiz({ id: "quiz_ice", toolId: "icebreaker", questions: drafts }),
        ],
        quizRuns: [
          weakRun(exampleId("r1"), "Artifacts"),
          weakRun("qrun_x", "Flow", { quizId: exampleId("q") }),
        ],
      })
    ).toEqual([]);
  });

  it("asks to go over what most of the team missed in a live or one-screen run of the last 14 days", () => {
    const live = run({
      id: "qrun_live",
      mode: "live",
      players: 9,
      day: "2026-11-25",
      questions: [
        { prompt: "a", answered: 9, right: 8 },
        { prompt: "b", answered: 8, right: 3 },
      ],
    });
    expect(on({ quizRuns: [live] })[0]).toMatchObject({
      id: "quiz-team-missed",
      label: "Go over what most of the team missed",
      href: "/quiz?run=qrun_live",
    });
    // Too old, too few answers, or a practice run: nothing to go over.
    expect(onIds({ quizRuns: [{ ...live, day: "2026-11-10" }] })).toEqual([]);
    expect(
      onIds({ quizRuns: [{ ...live, questions: [{ prompt: "b", answered: 2, right: 0 }] }] })
    ).toEqual([]);
    expect(
      onIds({
        quizRuns: [
          { ...live, mode: "practice", questions: [{ prompt: "b", answered: 1, right: 0 }] },
        ],
      })
    ).toEqual([]);
  });

  it("asks to practise a weak topic again, the topic after the #", () => {
    const s = steps({ quizRuns: [weakRun("qrun_w", "Work in progress")] });
    expect(s[0]).toMatchObject({
      id: "quiz-weak-topic",
      label: "Practise Work in progress again",
      href: "/quiz?practice=flow#topic=Work%20in%20progress",
    });
    expect(s[0].href.indexOf("#")).toBeGreaterThan(s[0].href.indexOf("?"));
  });

  it("orders the steps: drafts, then the team's misses, then a weak topic", () => {
    expect(
      onIds({
        quizBanks: [quiz({ id: "quiz_a", questions: [question("qq_2", { checked: false })] })],
        quizRuns: [
          weakRun("qrun_w", "Artifacts"),
          run({
            id: "qrun_live",
            mode: "screen",
            players: 4,
            day: "2026-11-29",
            questions: [{ prompt: "b", answered: 4, right: 1 }],
          }),
        ],
      })
    ).toEqual(["quiz-check-drafts", "quiz-team-missed", "quiz-weak-topic"]);
  });

  it("reads old or bad rows through the readers without breaking", () => {
    expect(
      ids({
        quizBanks: [{ id: "bad id" }, null, "junk"] as unknown as QuizBank[],
        quizRuns: [{ id: "qrun_x", mode: "party" }] as unknown as QuizRun[],
      })
    ).toEqual([]);
  });
});
