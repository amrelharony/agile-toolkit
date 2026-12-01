/**
 * lib/hiring/model: the one reader (shape repaired, malformed parts
 * dropped, nothing pruned for another collection), the form checks, the
 * plan's gaps and stage warnings, and the pure changes with their Undo:
 * a competency, a question or a stage removed and put back where it was,
 * questions added up to the caps with repeats skipped, a copy that is an
 * unlocked draft, and the status with closedAt.
 */

import { describe, expect, it } from "vitest";
import {
  HIRING_MAX,
  HIRING_SCORE_LABELS,
  competenciesInNoStage,
  competenciesWithoutQuestions,
  copyHiringPlan,
  copyRole,
  findHiringPlan,
  newHiringPlan,
  planGaps,
  plural,
  readHiringPlan,
  readHiringPlans,
  restoreCompetency,
  restoreQuestion,
  restoreStage,
  roleSlug,
  stageWarnings,
  unfairLine,
  validateCompetency,
  validateHiringPlan,
  validateQuestion,
  validateStage,
  withCompetency,
  withCompetencyChanged,
  withQuestionChanged,
  withQuestions,
  withStage,
  withStatus,
  withoutCompetency,
  withoutQuestion,
  withoutQuestionIds,
  withoutStage,
} from "@/lib/hiring/model";
import { hiringPlanLockProblem } from "@/lib/hiring/lock";
import { templateCompetencies } from "@/lib/hiring/templates";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { AT, HIRING_PLAN, LATER } from "../stores/phase44-fixtures";

const counter = () => {
  let n = 0;
  return () => `id${++n}`;
};

/** An unlocked, open plan with two competencies, three questions and one stage. */
const plan = (over: Partial<HiringPlan> = {}): HiringPlan => ({
  id: "hire_a",
  role: "Product Owner",
  template: "product-owner",
  status: "open",
  competencies: [
    { id: "c1", name: "Ordering the backlog", weight: 3, bankId: "po-ordering" },
    { id: "c2", name: "Working with stakeholders", weight: 2 },
  ],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Tell me about an order you changed.",
      kind: "past",
      lookFor: ["Value"],
    },
    {
      id: "q2",
      competencyId: "c1",
      text: "How would you order two urgent items?",
      kind: "situation",
      lookFor: ["Asks why"],
    },
    {
      id: "q3",
      competencyId: "c2",
      text: "Tell me about saying no to a stakeholder.",
      kind: "past",
      lookFor: ["Reasons"],
    },
  ],
  stages: [
    { id: "s1", name: "Panel", minutes: 60, questionIds: ["q1", "q3"], interviewers: ["Ana"] },
  ],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("readHiringPlans", () => {
  it("reads a well-formed plan as it is", () => {
    expect(readHiringPlan(HIRING_PLAN)).toEqual(HIRING_PLAN);
    expect(readHiringPlans([HIRING_PLAN])).toEqual([HIRING_PLAN]);
    expect(findHiringPlan([HIRING_PLAN], "hire_1")).toEqual(HIRING_PLAN);
    expect(findHiringPlan([HIRING_PLAN], "nope")).toBeNull();
    expect(findHiringPlan([HIRING_PLAN], null)).toBeNull();
  });

  it("repairs a malformed row and drops what can't be shown, never the plan", () => {
    const read = readHiringPlans([
      null,
      7,
      { id: "" },
      {
        id: "hire_x",
        role: "  ",
        template: "wizard",
        status: "maybe",
        competencies: [
          { id: "c1", name: "Ordering", weight: 9, why: 4 },
          { id: "c1", name: "Twin" },
          { id: "c2", name: "  " },
          "junk",
        ],
        questions: [
          {
            id: "q1",
            competencyId: "c1",
            text: "Tell me about it.",
            kind: "riddle",
            lookFor: ["  ", "Value", 3],
          },
          { id: "q2", competencyId: "gone", text: "Orphan", kind: "past", lookFor: ["x"] },
          { id: "q3", competencyId: "c1", text: "", kind: "past", lookFor: ["x"] },
        ],
        stages: [
          {
            id: "s1",
            name: "",
            minutes: 2,
            questionIds: ["q1", "q1", "q2", "zz"],
            interviewers: ["Ana", " ana ", "", 5, "Sam"],
          },
          { id: "s2", minutes: "lots" },
        ],
        lockedAt: "",
        closedAt: "not a date",
      },
      { id: "hire_x", role: "Second copy" },
    ]);
    expect(read).toHaveLength(1);
    const [p] = read;
    expect(p).toMatchObject({
      id: "hire_x",
      role: "Untitled role",
      template: "other",
      status: "draft",
    });
    expect(p.competencies).toEqual([{ id: "c1", name: "Ordering", weight: 2 }]);
    expect(p.questions).toEqual([
      { id: "q1", competencyId: "c1", text: "Tell me about it.", kind: "past", lookFor: ["Value"] },
    ]);
    expect(p.stages).toEqual([
      { id: "s1", name: "Stage 1", minutes: 10, questionIds: ["q1"], interviewers: ["Ana", "Sam"] },
      { id: "s2", name: "Stage 2", minutes: 60, questionIds: [], interviewers: [] },
    ]);
    expect(p.lockedAt).toBeUndefined();
    expect(p.closedAt).toBeUndefined();
    expect(readHiringPlans(undefined)).toEqual([]);
    expect(readHiringPlans({})).toEqual([]);
  });

  it("keeps a lock as lib/hiring/lock reads it, and cuts long text to its caps", () => {
    const p = readHiringPlan({ ...plan(), lockedAt: "yes", role: "R".repeat(300) })!;
    expect(p.lockedAt).toBe("yes");
    expect(p.role).toHaveLength(HIRING_MAX.role);
    const many = readHiringPlan({
      ...plan(),
      competencies: Array.from({ length: 12 }, (_, i) => ({
        id: `c${i}`,
        name: `C${i}`,
        weight: 2,
      })),
    })!;
    expect(many.competencies).toHaveLength(HIRING_MAX.competencies);
  });
});

describe("the words", () => {
  it("has the four score labels and a plural that reads right after 1", () => {
    expect(HIRING_SCORE_LABELS.map((s) => s.label)).toEqual([
      "No evidence of this",
      "Some evidence, with gaps",
      "Clear evidence",
      "Strong evidence, beyond what the role needs",
    ]);
    expect(plural(1, "question")).toBe("1 question");
    expect(plural(2, "competency", "competencies")).toBe("2 competencies");
    expect(unfairLine(1)).toBe("1 question asks about something that isn't the work.");
    expect(unfairLine(3)).toBe("3 questions ask about something that isn't the work.");
    expect(roleSlug("Scrum Master, payments team!")).toBe("scrum-master-payments-team");
    expect(roleSlug("***")).toBe("role");
  });
});

describe("the form checks", () => {
  it("needs a role and a template; the summary is optional and capped", () => {
    expect(validateHiringPlan({ role: " ", template: "other", summary: "" })).toEqual({
      ok: false,
      errors: { role: "Name the role." },
    });
    expect(
      validateHiringPlan({ role: "R", template: "wizard" as never, summary: "x".repeat(1001) })
    ).toEqual({
      ok: false,
      errors: {
        template: "Pick a template, or start blank.",
        summary: "Keep it to 1000 characters.",
      },
    });
    expect(
      validateHiringPlan({ role: "  Scrum   Master ", template: "scrum-master", summary: " " })
    ).toEqual({ ok: true, values: { role: "Scrum Master", template: "scrum-master" } });
  });

  it("checks a competency's name, a name taken, its weight and the caps of its lines", () => {
    const others = plan().competencies;
    expect(
      validateCompetency(
        { name: "ordering the BACKLOG", why: "", weight: 2, low: "", high: "" },
        others
      )
    ).toEqual({ ok: false, errors: { name: "ordering the BACKLOG is already in this plan." } });
    expect(
      validateCompetency({
        name: "",
        why: "w".repeat(201),
        weight: 4 as never,
        low: "",
        high: "h".repeat(201),
      })
    ).toEqual({
      ok: false,
      errors: {
        name: "Name the competency.",
        why: "Keep it to 200 characters.",
        high: "Keep it to 200 characters.",
        weight: "Pick a weight.",
      },
    });
    expect(
      validateCompetency({ name: "Focus", why: " Why ", weight: 1, low: "", high: "High" })
    ).toEqual({
      ok: true,
      values: { name: "Focus", why: "Why", weight: 1, high: "High" },
    });
  });

  it("checks a question: its words, one to four things to listen for, up to three follow-ups", () => {
    expect(
      validateQuestion({ text: "", kind: "past", lookFor: " \n ", followUps: "a\nb\nc\nd" })
    ).toEqual({
      ok: false,
      errors: {
        text: "Write the question.",
        lookFor: "Add at least one thing to listen for.",
        followUps: "Keep it to 3 lines.",
      },
    });
    expect(
      validateQuestion({ text: "Q", kind: "past", lookFor: "1\n2\n3\n4\n5", followUps: "" })
    ).toEqual({
      ok: false,
      errors: { lookFor: "Keep it to 4 lines." },
    });
    expect(
      validateQuestion({
        text: " Tell  me ",
        kind: "situation",
        lookFor: "One\n\n Two ",
        followUps: "Why?",
      })
    ).toEqual({
      ok: true,
      values: { text: "Tell me", kind: "situation", lookFor: ["One", "Two"], followUps: ["Why?"] },
    });
  });

  it("checks a stage: a name, whole minutes from 10 to 480, the plan's own questions", () => {
    const p = plan();
    expect(validateStage({ name: "", minutes: "5", interviewers: [], questionIds: [] }, p)).toEqual(
      {
        ok: false,
        errors: { name: "Name the stage.", minutes: "Use whole minutes from 10 to 480." },
      }
    );
    expect(validateStage({ name: "S", minutes: "", interviewers: [], questionIds: [] }, p)).toEqual(
      {
        ok: false,
        errors: { minutes: "Give the stage its minutes." },
      }
    );
    expect(
      validateStage(
        { name: "S", minutes: "45", interviewers: Array(7).fill("x"), questionIds: [] },
        p
      )
    ).toEqual({ ok: false, errors: { interviewers: "A stage has 6 interviewers at most." } });
    expect(
      validateStage(
        {
          name: " Panel ",
          minutes: "45",
          interviewers: [" Ana "],
          questionIds: ["q1", "zz", "q1"],
        },
        p
      )
    ).toEqual({
      ok: true,
      values: { name: "Panel", minutes: 45, interviewers: ["Ana"], questionIds: ["q1"] },
    });
  });
});

describe("gaps and warnings", () => {
  it("names a competency with no question, one asked in no stage, a tight stage and one with nobody", () => {
    const p = plan({
      competencies: [...plan().competencies, { id: "c3", name: "Outcomes", weight: 1 }],
      stages: [
        {
          id: "s1",
          name: "Panel",
          minutes: 10,
          questionIds: ["q1", "q2", "q3", "q1"].slice(0, 4),
          interviewers: [],
        },
      ],
    });
    expect(competenciesWithoutQuestions(p).map((c) => c.name)).toEqual(["Outcomes"]);
    expect(competenciesInNoStage(p).map((c) => c.name)).toEqual(["Outcomes"]);
    expect(stageWarnings(p)).toEqual([
      "Outcomes isn't asked in any stage.",
      "Panel gives under 3 minutes for each question. Give it more time or fewer questions.",
      "Panel has no interviewer yet.",
    ]);
    expect(planGaps(p)[0]).toBe("No question asks about Outcomes yet.");
  });

  it("asks for a stage once there are questions, and counts unfair questions", () => {
    const p = plan({
      stages: [],
      questions: [
        ...plan().questions,
        {
          id: "q4",
          competencyId: "c2",
          text: "Tell me about your family plans for next year.",
          kind: "past",
          lookFor: ["x"],
        },
      ],
    });
    expect(competenciesInNoStage(p)).toEqual([]);
    expect(planGaps(p)).toEqual([
      "No interview stage yet.",
      "1 question asks about something that isn't the work.",
    ]);
  });
});

describe("the changes", () => {
  it("starts a plan as a draft with the template's competencies at weight 2", () => {
    const p = newHiringPlan(
      { role: "Scrum Master", template: "scrum-master", summary: "Payments" },
      "hire_n",
      AT,
      templateCompetencies("scrum-master"),
      counter()
    );
    expect(p).toMatchObject({
      id: "hire_n",
      status: "draft",
      summary: "Payments",
      questions: [],
      stages: [],
    });
    expect(p.competencies).toHaveLength(8);
    expect(p.competencies.every((c) => c.weight === 2 && c.bankId && c.low && c.high)).toBe(true);
    expect(p.competencies[0]).toMatchObject({
      id: "id1",
      name: "Facilitation",
      bankId: "sm-facilitation",
    });
  });

  it("saves a copy as an unlocked draft that names where it came from", () => {
    const copy = copyHiringPlan(HIRING_PLAN, "hire_c", LATER);
    expect(copy).toMatchObject({
      id: "hire_c",
      role: "Scrum Master (copy)",
      status: "draft",
      copiedFrom: "hire_1",
      createdAt: LATER,
    });
    expect(copy.lockedAt).toBeUndefined();
    expect(copy.closedAt).toBeUndefined();
    expect(copy.questions).toEqual(HIRING_PLAN.questions);
    expect(copy.questions[0]).not.toBe(HIRING_PLAN.questions[0]);
    expect(copyRole("R".repeat(120))).toHaveLength(120);
  });

  it("closes with closedAt and reopens without it", () => {
    const closed = withStatus(plan(), "closed", LATER);
    expect(closed).toMatchObject({ status: "closed", closedAt: LATER });
    expect(withStatus(closed, "open", LATER).closedAt).toBeUndefined();
    const same = plan();
    expect(withStatus(same, "open", LATER)).toBe(same);
  });

  it("adds a competency up to the cap, refusing a name taken", () => {
    const p = plan();
    const next = withCompetency(p, { name: "Outcomes", weight: 1 }, "c9");
    expect(typeof next).toBe("object");
    expect((next as HiringPlan).competencies.at(-1)).toEqual({
      id: "c9",
      name: "Outcomes",
      weight: 1,
    });
    expect(withCompetency(p, { name: "ordering the backlog", weight: 2 }, "c9")).toBe(
      "ordering the backlog is already in this plan."
    );
    const full = plan({
      competencies: Array.from({ length: 8 }, (_, i) => ({
        id: `c${i}`,
        name: `C${i}`,
        weight: 2 as const,
      })),
      questions: [],
      stages: [],
    });
    expect(withCompetency(full, { name: "One more", weight: 2 }, "c9")).toBe(
      "A plan has 8 competencies at most."
    );
    const changed = withCompetencyChanged(p, "c1", {
      name: "Ordering",
      weight: 1,
      why: "Why",
    }) as HiringPlan;
    expect(changed.competencies[0]).toEqual({
      id: "c1",
      name: "Ordering",
      weight: 1,
      why: "Why",
      bankId: "po-ordering",
    });
  });

  it("removes a competency with its questions and puts them all back where they were", () => {
    const p = plan();
    const out = withoutCompetency(p, "c1")!;
    expect(out.plan.questions.map((q) => q.id)).toEqual(["q3"]);
    expect(out.plan.stages[0].questionIds).toEqual(["q3"]);
    // An edit in between survives the Undo.
    const edited = { ...out.plan, role: "Senior Product Owner" };
    const back = restoreCompetency(edited, out.removed);
    expect(back.role).toBe("Senior Product Owner");
    expect(back.competencies).toEqual(p.competencies);
    expect(back.questions).toEqual(p.questions);
    expect(back.stages[0].questionIds).toEqual(["q1", "q3"]);
    expect(restoreCompetency(back, out.removed)).toBe(back);
    expect(withoutCompetency(p, "nope")).toBeNull();
  });

  it("never drops what was added meanwhile to put a removed competency back", () => {
    const eight = plan({
      competencies: Array.from({ length: 8 }, (_, i) => ({
        id: `c${i}`,
        name: `C${i}`,
        weight: 2 as const,
      })),
      questions: [
        { id: "q0", competencyId: "c0", text: "Tell me about c0.", kind: "past", lookFor: ["x"] },
      ],
      stages: [],
    });
    const out = withoutCompetency(eight, "c0")!;
    const refilled = withCompetency(
      out.plan,
      { name: "Kubernetes", weight: 2 },
      "c9"
    ) as HiringPlan;
    expect(refilled.competencies).toHaveLength(8);
    // Full again: Undo changes nothing, rather than drop Kubernetes and orphan q0.
    expect(restoreCompetency(refilled, out.removed)).toBe(refilled);
    // The questions would pass their cap: the same.
    const p = plan();
    const gone = withoutCompetency(p, "c1")!;
    const many = Array.from({ length: HIRING_MAX.questions - 1 }, (_, i) => ({
      text: `Tell me about piece of work number ${i}.`,
      kind: "past" as const,
      lookFor: ["x"],
    }));
    const crowded = withQuestions(gone.plan, "c2", many, counter());
    if (typeof crowded === "string") throw new Error(crowded);
    expect(crowded.plan.questions).toHaveLength(HIRING_MAX.questions);
    expect(restoreCompetency(crowded.plan, gone.removed)).toBe(crowded.plan);
    // A stage filled meanwhile keeps its questions, and takes back only what fits.
    const staged = { ...gone.plan };
    const extra = Array.from({ length: 11 }, (_, i) => `x${i}`);
    staged.stages = [{ ...gone.plan.stages[0], questionIds: ["q3", ...extra] }];
    staged.questions = [
      ...gone.plan.questions,
      ...extra.map((id) => ({
        id,
        competencyId: "c2",
        text: `Tell me about ${id}.`,
        kind: "past" as const,
        lookFor: ["x"],
      })),
    ];
    const back = restoreCompetency(staged, gone.removed);
    expect(back.questions.filter((q) => q.competencyId === "c1")).toHaveLength(2);
    expect(back.stages[0].questionIds).toHaveLength(HIRING_MAX.stageQuestions);
    expect(back.stages[0].questionIds).toEqual(expect.arrayContaining(["q3", ...extra]));
  });

  it("adds questions as many as fit, skipping repeats of words or bank question", () => {
    const p = plan();
    const out = withQuestions(
      p,
      "c2",
      [
        { text: "  Tell me about saying NO to a stakeholder. ", kind: "past", lookFor: ["x"] },
        {
          text: "What would you do if a sponsor skips every review?",
          kind: "situation",
          lookFor: [" Asks why ", ""],
          followUps: ["a", "b", "c", "d"],
          bankId: "po-stakeholders-2",
        },
        {
          text: "Same bank question again, other words entirely here.",
          kind: "past",
          lookFor: ["x"],
          bankId: "po-stakeholders-2",
        },
        { text: "No look-fors here at all, so it is skipped.", kind: "past", lookFor: [] },
      ],
      counter()
    );
    if (typeof out === "string") throw new Error(out);
    expect(out.added).toEqual(["id1"]);
    expect(out.skipped).toBe(3);
    expect(out.plan.questions.at(-1)).toEqual({
      id: "id1",
      competencyId: "c2",
      text: "What would you do if a sponsor skips every review?",
      kind: "situation",
      lookFor: ["Asks why"],
      followUps: ["a", "b", "c"],
      bankId: "po-stakeholders-2",
    });
    expect(withQuestions(p, "gone", [], counter())).toBe(
      "That competency isn't in the plan any more."
    );
    expect(
      withQuestions(
        p,
        "c1",
        [{ text: "Tell me about an order you changed.", kind: "past", lookFor: ["x"] }],
        counter()
      )
    ).toBe("That question is already in the plan.");
    expect(
      withQuestions(
        p,
        "c1",
        [
          { text: "Tell me about an order you changed.", kind: "past", lookFor: ["x"] },
          { text: " tell me about an ORDER you changed. ", kind: "past", lookFor: ["x"] },
        ],
        counter()
      )
    ).toBe("Those questions are already in the plan.");
    const many = Array.from({ length: 45 }, (_, i) => ({
      text: `Tell me about piece of work number ${i}.`,
      kind: "past" as const,
      lookFor: ["x"],
    }));
    const filled = withQuestions(p, "c2", many, counter());
    if (typeof filled === "string") throw new Error(filled);
    expect(filled.plan.questions).toHaveLength(HIRING_MAX.questions);
    expect(withQuestions(filled.plan, "c2", many.slice(0, 1), counter())).toBe(
      "A plan has 40 questions at most."
    );
  });

  it("changes a question, dropping its bank id only when its words change", () => {
    const p = plan({
      questions: [{ ...plan().questions[0], bankId: "po-ordering-2", followUps: ["Old"] }],
      stages: [],
    });
    const followUps = withQuestionChanged(p, "q1", {
      text: "Tell me about an order you changed.",
      kind: "past",
      lookFor: ["Value"],
      followUps: [],
    }) as HiringPlan;
    expect(followUps.questions[0]).toEqual({
      id: "q1",
      competencyId: "c1",
      text: "Tell me about an order you changed.",
      kind: "past",
      lookFor: ["Value"],
      bankId: "po-ordering-2",
    });
    const reworded = withQuestionChanged(p, "q1", {
      text: "Tell me about the last time you reordered the backlog.",
      kind: "past",
      lookFor: ["Value"],
      followUps: [],
    }) as HiringPlan;
    expect(reworded.questions[0].bankId).toBeUndefined();
    expect(
      withQuestionChanged(p, "nope", { text: "x", kind: "past", lookFor: ["x"], followUps: [] })
    ).toBe("That question isn't in the plan any more.");
    const recased = withQuestionChanged(p, "q1", {
      text: "Tell me about an Order you changed.",
      kind: "past",
      lookFor: ["Value"],
      followUps: ["Old"],
    }) as HiringPlan;
    expect(recased.questions[0]).toMatchObject({
      text: "Tell me about an Order you changed.",
      bankId: "po-ordering-2",
    });
  });

  it("keeps what a locked plan scores against as stored, so why and follow-ups still change", () => {
    // Stored through the CRUD, which never trims: spaces the forms would trim.
    const locked = plan({
      lockedAt: AT,
      competencies: [
        {
          id: "c1",
          name: "Ordering  the backlog ",
          weight: 3,
          low: "Keeps to the agenda. ",
          high: " Orders by value.",
          bankId: "po-ordering",
        },
        { id: "c2", name: "Working with stakeholders", weight: 2 },
      ],
      questions: [
        {
          id: "q1",
          competencyId: "c1",
          text: "Tell me about an  order you changed. ",
          kind: "past",
          lookFor: [" Value ", "Asks why"],
        },
      ],
      stages: [],
    });
    const c = locked.competencies[0];
    const why = withCompetencyChanged(locked, "c1", {
      name: "Ordering the backlog",
      weight: 3,
      why: "Every sprint starts from it.",
      low: "Keeps to the agenda.",
      high: "Orders by value.",
    }) as HiringPlan;
    expect(why.competencies[0]).toEqual({ ...c, why: "Every sprint starts from it." });
    expect(hiringPlanLockProblem(why, locked)).toEqual([]);
    const q = locked.questions[0];
    const followUps = withQuestionChanged(locked, "q1", {
      text: "Tell me about an order you changed.",
      kind: "past",
      lookFor: ["Value", "Asks why"],
      followUps: ["What did the team say?"],
    }) as HiringPlan;
    expect(followUps.questions[0]).toEqual({ ...q, followUps: ["What did the team say?"] });
    expect(hiringPlanLockProblem(followUps, locked)).toEqual([]);
    // A real change to a frozen field is still a change, which the lock refuses.
    const anchor = withCompetencyChanged(locked, "c1", {
      name: "Ordering the backlog",
      weight: 3,
      low: "Keeps to a different agenda.",
      high: "Orders by value.",
    }) as HiringPlan;
    expect(anchor.competencies[0].low).toBe("Keeps to a different agenda.");
    expect(hiringPlanLockProblem(anchor, locked)).not.toEqual([]);
  });

  it("removes a question from the plan and its stages, and puts it back", () => {
    const p = plan();
    const out = withoutQuestion(p, "q1")!;
    expect(out.plan.questions.map((q) => q.id)).toEqual(["q2", "q3"]);
    expect(out.plan.stages[0].questionIds).toEqual(["q3"]);
    const back = restoreQuestion(out.plan, out.removed);
    expect(back.questions).toEqual(p.questions);
    expect(back.stages[0].questionIds).toEqual(["q1", "q3"]);
    // Not while its competency is gone.
    const noComp = {
      ...out.plan,
      competencies: out.plan.competencies.filter((c) => c.id !== "c1"),
    };
    expect(restoreQuestion(noComp, out.removed)).toBe(noComp);
  });

  it("takes added questions out again (Undo of an add), leaving a plan without them as it is", () => {
    const p = plan();
    const out = withoutQuestionIds(p, ["q1", "q9"]);
    expect(out.questions.map((q) => q.id)).toEqual(["q2", "q3"]);
    expect(out.stages[0].questionIds).toEqual(["q3"]);
    expect(withoutQuestionIds(p, ["q9"])).toBe(p);
  });

  it("adds a stage up to the cap, and removes one with Undo", () => {
    const p = plan();
    const added = withStage(
      p,
      { name: "Work sample", minutes: 90, interviewers: [], questionIds: ["q2"] },
      "s2"
    );
    expect((added as HiringPlan).stages.map((s) => s.id)).toEqual(["s1", "s2"]);
    const full = plan({
      stages: Array.from({ length: 6 }, (_, i) => ({
        id: `s${i}`,
        name: `S${i}`,
        minutes: 30,
        questionIds: [],
        interviewers: [],
      })),
    });
    expect(
      withStage(full, { name: "x", minutes: 30, interviewers: [], questionIds: [] }, "s9")
    ).toBe("A plan has 6 stages at most.");
    const out = withoutStage(p, "s1")!;
    expect(out.plan.stages).toEqual([]);
    const withoutQ1 = { ...out.plan, questions: out.plan.questions.filter((q) => q.id !== "q1") };
    expect(restoreStage(withoutQ1, out.removed).stages[0].questionIds).toEqual(["q3"]);
  });
});
