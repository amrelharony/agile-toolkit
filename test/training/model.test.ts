// @vitest-environment node
/**
 * Training Planner's model (src/lib/training/model.ts, roti.ts and
 * calendar.ts): how a stored plan reads (a module over 240 minutes trimmed,
 * practice first), the default split through splitSeconds, totals and the
 * schedule, What to check, the forms' checks, the ROTI's numbers and round,
 * what an AI draft adds, and the calendar entry.
 */

import { describe, expect, it } from "vitest";
import {
  FOUR_CS,
  TRAINING_MODULE_MAX_MINUTES,
  type TrainingModule,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";
import { trainingCalendarEntry } from "@/lib/training/calendar";
import {
  MODULE_TOO_LONG,
  blankModule,
  calendarProblem,
  dayLabel,
  draftPartsFor,
  durationWords,
  liveQuestionLink,
  moduleMinutes,
  movedModule,
  newPlanFrom,
  normalizeTrainingPlan,
  partsText,
  planTotals,
  readPlans,
  rotiAverage,
  rotiResponses,
  schedule,
  splitMinutes,
  trainingGaps,
  validateDelivery,
  validateTrainingPlan,
  withDetails,
  withDraftedPart,
  withPart,
  EMPTY_PLAN_DRAFT,
} from "@/lib/training/model";
import { planFromRoundId, rotiCountsFrom, rotiRound } from "@/lib/training/roti";
import { ROTI_POINT_LABELS } from "@/lib/training/parts";
import { presetById } from "@/lib/quick-vote/presets";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";

const mod = (
  id: string,
  minutes: number[],
  over: Partial<TrainingModule> = {}
): TrainingModule => ({
  id,
  title: `Module ${id}`,
  parts: FOUR_CS.map((c, i) => ({ c, minutes: minutes[i], activity: `Do ${c}` })),
  ...over,
});

const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: "tplan_a",
  title: "Scrum basics",
  objectives: [],
  modules: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("reading a stored plan", () => {
  it("drops a row with no id or no title", () => {
    expect(normalizeTrainingPlan({ id: "", title: "x" })).toBeNull();
    expect(normalizeTrainingPlan({ id: "a", title: " " })).toBeNull();
    expect(readPlans([{ id: "a", title: "A", modules: "junk" }, null, 3])).toHaveLength(1);
  });

  it("gives every module its four parts once each, in order", () => {
    const read = normalizeTrainingPlan({
      ...plan(),
      modules: [
        {
          id: "m1",
          title: "Mixed up",
          parts: [
            { c: "practice", minutes: 20, activity: "Try it" },
            { c: "practice", minutes: 99, activity: "Twice" },
            { c: "connections", minutes: 5.4, activity: "Hi", tool: "Bad Tool!" },
            { c: "nope", minutes: 5, activity: "x" },
          ],
        },
      ],
    })!;
    const [m] = read.modules;
    expect(m.parts.map((p) => p.c)).toEqual([...FOUR_CS]);
    expect(m.parts.map((p) => p.minutes)).toEqual([5, 0, 20, 0]);
    expect(m.parts[2].activity).toBe("Try it");
    expect(m.parts[0].tool).toBeUndefined();
  });

  it("trims a stored module over 240 minutes, practice first", () => {
    const read = normalizeTrainingPlan(plan({ modules: [mod("m1", [30, 60, 200, 20])] }))!;
    expect(read.modules[0].parts.map((p) => p.minutes)).toEqual([30, 60, 130, 20]);
    expect(moduleMinutes(read.modules[0])).toBe(TRAINING_MODULE_MAX_MINUTES);
    const worse = normalizeTrainingPlan(plan({ modules: [mod("m1", [100, 200, 240, 30])] }))!;
    expect(worse.modules[0].parts.map((p) => p.minutes)).toEqual([100, 110, 0, 30]);
  });

  it("keeps serves and moduleIds to the plan's own, and repairs a delivery", () => {
    const read = normalizeTrainingPlan(
      plan({
        objectives: [
          { id: "o1", text: "Know the events" },
          { id: "o1", text: "Twice" },
          { id: "o2", text: "  " },
        ],
        modules: [mod("m1", [5, 10, 15, 5], { serves: ["o1", "gone"] })],
        deliveries: [
          {
            id: "d1",
            date: "2026-11-01",
            source: "nope" as never,
            roti: [1, 2, 3],
            people: 0,
            moduleIds: ["m1", "m9"],
            createdAt: "bad",
          },
          { id: "d2", date: "2026-02-30", source: "count", createdAt: AT },
        ],
      })
    )!;
    expect(read.objectives).toEqual([{ id: "o1", text: "Know the events" }]);
    expect(read.modules[0].serves).toEqual(["o1"]);
    expect(read.deliveries).toEqual([
      {
        id: "d1",
        date: "2026-11-01",
        source: "typed",
        moduleIds: ["m1"],
        createdAt: "2026-11-01T00:00:00.000Z",
      },
    ]);
  });
});

describe("minutes", () => {
  it.each([
    [5, [1, 1, 2, 1]],
    [30, [4, 8, 14, 4]],
    [60, [9, 15, 27, 9]],
    [61, [9, 15, 28, 9]],
    [240, [36, 60, 108, 36]],
  ])("splits %i minutes the default way, adding up exactly", (minutes, parts) => {
    expect(splitMinutes(minutes)).toEqual(parts);
    expect(splitMinutes(minutes).reduce((a, b) => a + b, 0)).toBe(minutes);
    expect(splitMinutes(minutes).every(Number.isInteger)).toBe(true);
  });

  it("puts a module under 4 minutes into its heaviest parts", () => {
    expect(splitMinutes(3)).toEqual([1, 1, 1, 0]);
    expect(splitMinutes(0)).toEqual([0, 0, 0, 0]);
  });

  it("starts a module with the default split and empty activities", () => {
    const m = blankModule("m1", "  Why Scrum ", 30, ["o1"]);
    expect(m.title).toBe("Why Scrum");
    expect(m.parts.map((p) => p.activity)).toEqual(["", "", "", ""]);
    expect(moduleMinutes(m)).toBe(30);
    expect(m.serves).toEqual(["o1"]);
  });

  it("refuses a part that takes the module past 240", () => {
    const m = mod("m1", [10, 20, 200, 10]);
    expect(withPart(m, "practice", { minutes: 201 })).toEqual({
      ok: false,
      message: MODULE_TOO_LONG,
    });
    const ok = withPart(m, "practice", {
      minutes: 199,
      tool: "card-decks",
      structure: "ls-troika",
    });
    expect(ok.ok && ok.module.parts[2]).toMatchObject({ minutes: 199, tool: "card-decks" });
    expect(ok.ok && ok.module.parts[2].structure).toBeUndefined();
  });

  it("totals modules and the breaks between them, against the time you have", () => {
    const p = plan({
      minutes: 60,
      modules: [
        mod("a", [5, 10, 15, 5], { breakAfter: 10 }),
        mod("b", [5, 5, 10, 5], { breakAfter: 15 }),
      ],
    });
    expect(planTotals(p)).toEqual({ modules: 60, breaks: 10, total: 70, over: 10 });
    expect(partsText(p.modules[0])).toBe(
      "Connections 5 min, Concepts 10 min, Concrete practice 15 min, Conclusions 5 min"
    );
  });

  it("schedules each module from the start time, breaks included", () => {
    const p = plan({
      startTime: "09:00",
      modules: [mod("a", [5, 10, 30, 5], { breakAfter: 10 }), mod("b", [5, 5, 10, 5])],
    });
    expect(schedule(p)).toEqual([
      { moduleId: "a", start: "09:00", end: "09:50" },
      { moduleId: "b", start: "10:00", end: "10:25" },
    ]);
    expect(schedule({ ...p, startTime: undefined })).toEqual([]);
  });

  it("moves a module up and down, never past an end", () => {
    const p = plan({ modules: [mod("a", [1, 1, 1, 1]), mod("b", [1, 1, 1, 1])] });
    expect(movedModule(p, "b", -1).modules.map((m) => m.id)).toEqual(["b", "a"]);
    expect(movedModule(p, "a", -1)).toBe(p);
  });

  it("words a duration", () => {
    expect(durationWords(1)).toBe("1 minute");
    expect(durationWords(45)).toBe("45 minutes");
    expect(durationWords(60)).toBe("1 hour");
    expect(durationWords(150)).toBe("2 hours 30 minutes");
  });
});

describe("What to check", () => {
  it("is quiet for a sound plan", () => {
    const p = plan({
      minutes: 90,
      objectives: [{ id: "o1", text: "Know the events" }],
      modules: [mod("a", [10, 15, 40, 10], { serves: ["o1"] })],
    });
    expect(trainingGaps(p)).toEqual([]);
  });

  it("names every rule of thumb", () => {
    const p = plan({
      title: "Scrum for [team]",
      minutes: 60,
      objectives: [{ id: "o1", text: "Know the events" }],
      modules: [
        {
          id: "a",
          title: "Talk",
          parts: [
            { c: "connections", minutes: 10, activity: "" },
            { c: "concepts", minutes: 30, activity: "Long talk" },
            { c: "practice", minutes: 20, activity: "Try [thing]" },
            { c: "conclusions", minutes: 10, activity: "" },
          ],
        },
        mod("b", [5, 10, 20, 5]),
      ],
      questions: [{ id: "q1", text: "Ask [someone]" }],
    });
    const gaps = trainingGaps(p);
    expect(gaps.map((g) => g.kind)).toEqual([
      "objective",
      "empty",
      "practice",
      "concepts",
      "over",
      "break",
      "placeholder",
      "placeholder",
      "placeholder",
    ]);
    expect(gaps.map((g) => g.text)).toEqual([
      "No module serves “Know the events”.",
      "“Talk”: Connections and Conclusions have no activity yet.",
      "In “Talk”, practice (20 min) is shorter than concepts (30 min). Give practice the most time.",
      "Concepts run 30 minutes in one go in “Talk”. Try a short practice in the middle.",
      "The plan runs 1 hour 50 minutes, 50 minutes more than the 1 hour you have.",
      "No break in 1 hour 50 minutes.",
      "The plan's details still hold a [placeholder].",
      "“Talk” still holds a [placeholder].",
      "An open question still holds a [placeholder].",
    ]);
  });

  it("counts a break between modules, and not after the last", () => {
    const p = plan({
      modules: [
        mod("a", [10, 15, 40, 10], { breakAfter: 10 }),
        mod("b", [10, 15, 40, 10], { breakAfter: 30 }),
      ],
    });
    expect(trainingGaps(p).map((g) => g.kind)).toEqual([]);
    expect(planTotals(p).breaks).toBe(10);
  });
});

describe("the forms", () => {
  it("checks the start form", () => {
    expect(validateTrainingPlan(EMPTY_PLAN_DRAFT)).toEqual({
      ok: false,
      errors: { title: "Give the plan a title." },
    });
    const bad = validateTrainingPlan({
      ...EMPTY_PLAN_DRAFT,
      title: "x",
      minutes: "10",
      date: "2026-02-30",
      startTime: "25:00",
      objectives: Array.from({ length: 7 }, (_, i) => ({ id: `o${i}`, text: `Objective ${i}` })),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(Object.keys(bad.errors).sort()).toEqual([
        "date",
        "minutes",
        "objectives",
        "startTime",
      ]);
    }
    const good = validateTrainingPlan({
      ...EMPTY_PLAN_DRAFT,
      title: "  Scrum  in a morning ",
      minutes: "180",
      objectives: [
        { id: "o1", text: " Know the events " },
        { id: "o2", text: "" },
      ],
    });
    expect(good).toEqual({
      ok: true,
      values: {
        title: "Scrum in a morning",
        minutes: 180,
        objectives: [{ id: "o1", text: "Know the events" }],
      },
    });
  });

  it("edits a plan, dropping a removed objective from what modules serve", () => {
    const p = plan({
      minutes: 90,
      objectives: [
        { id: "o1", text: "One" },
        { id: "o2", text: "Two" },
      ],
      modules: [
        mod("a", [1, 1, 1, 1], { serves: ["o1", "o2"] }),
        mod("b", [1, 1, 1, 1], { serves: ["o2"] }),
      ],
    });
    const next = withDetails(p, { title: "New", objectives: [{ id: "o1", text: "One" }] }, "later");
    expect(next.minutes).toBeUndefined();
    expect(next.modules.map((m) => m.serves)).toEqual([["o1"], undefined]);
    expect(next.updatedAt).toBe("later");
    const made = newPlanFrom(
      { title: "T", objectives: [], communityId: "cop_1" },
      { id: "tplan_x", now: AT, skillId: "s1" }
    );
    expect(made).toMatchObject({ id: "tplan_x", communityId: "cop_1", skillId: "s1", modules: [] });
  });

  it("checks Log a session: today or before, whole counts", () => {
    const draft = {
      date: "2026-11-21",
      people: "",
      roti: ["", "", "", "", ""],
      change: "",
      moduleIds: [],
    };
    expect(
      validateDelivery(
        { ...draft, date: "2026-11-20", people: "1", roti: ["", "", "", "", "3"] },
        "2026-11-20"
      )
    ).toMatchObject({
      ok: false,
      errors: { roti: expect.stringContaining("3 answers for 1 attendee") },
    });
    expect(rotiAverage([0, 0, 0, 0, 3], 1)).toBeNull();
    expect(rotiAverage([0, 0, 0, 0, 3], 3)).toBe(4);
    expect(validateDelivery(draft, "2026-11-20").ok).toBe(false);
    expect(validateDelivery({ ...draft, date: "2026-11-20", people: "0" }, "2026-11-20").ok).toBe(
      false
    );
    expect(
      validateDelivery({ ...draft, date: "2026-11-20", roti: ["1", "x", "", "", ""] }, "2026-11-20")
        .ok
    ).toBe(false);
    expect(
      validateDelivery(
        { ...draft, date: "2026-11-20", people: "12", roti: ["0", "1", "3", "", "2"] },
        "2026-11-20"
      )
    ).toEqual({
      ok: true,
      values: { date: "2026-11-20", people: 12, roti: [0, 1, 3, 0, 2], moduleIds: [] },
    });
  });
});

describe("the ROTI", () => {
  it("averages from 3 answers, to one decimal", () => {
    expect(rotiResponses([0, 1, 3, 5, 2])).toBe(11);
    expect(rotiAverage([0, 1, 3, 5, 2])).toBe(2.7);
    expect(rotiAverage([0, 0, 1, 1, 0])).toBeNull();
    expect(rotiAverage(undefined)).toBeNull();
  });

  it("builds Quick Vote's ROTI round, its id naming the plan", () => {
    const round = rotiRound("tplan_ab12cd34")!;
    expect(round.questionnaire.id).toBe("qv:roti:tp-tplan_ab12cd34");
    expect(round.questionnaire.scale.points.map((p) => p.value)).toEqual([0, 1, 2, 3, 4]);
    expect(round.minN).toBe(3);
    expect(planFromRoundId(round.questionnaire.id)).toBe("tplan_ab12cd34");
    expect(planFromRoundId("qv:roti")).toBeNull();
    expect(rotiRound("x".repeat(60))).toBeNull();
    expect(rotiRound(exampleId("plan-1"))?.questionnaire.id).toBe("qv:roti:tp-example-plan-1");
  });

  it("words Log a session's counts as Quick Vote's ROTI format does", () => {
    expect(presetById("roti")?.points?.map((p) => p.label)).toEqual([...ROTI_POINT_LABELS]);
  });

  it("keeps the five counts, or nothing when held back", () => {
    expect(rotiCountsFrom({ questions: [{ distribution: [0, 1, 2, 3, 4] }] })).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(rotiCountsFrom({ questions: [{ distribution: null }] })).toBeNull();
    expect(rotiCountsFrom({ questions: [{ distribution: [0, 0, 0, 0, 0] }] })).toBeNull();
  });
});

describe("open questions", () => {
  it("counts a question sent only while its topic is still there", () => {
    const q = { sentTo: [{ route: "community-topic" as const, targetId: "t1", at: AT }] };
    const community = {
      id: "cop_1",
      name: "Testing guild",
      kind: "guild",
      status: "active",
      sections: {},
      topics: [{ id: "t1", title: "Q", votes: 0, status: "open", createdAt: AT }],
      createdAt: AT,
      updatedAt: AT,
    };
    expect(liveQuestionLink(q, [community])).toBe(true);
    expect(liveQuestionLink(q, [{ ...community, topics: [] }])).toBe(false);
    expect(liveQuestionLink({}, [community])).toBe(false);
  });
});

describe("what an AI draft adds", () => {
  const m = mod("m1", [5, 10, 10, 5], {
    parts: [
      { c: "connections", minutes: 5, activity: "" },
      { c: "concepts", minutes: 10, activity: "" },
      { c: "practice", minutes: 10, activity: "Already planned" },
      { c: "conclusions", minutes: 5, activity: "" },
    ],
  });

  it("keeps one suggestion per part and drops unknown tools", () => {
    const draft = draftPartsFor(
      m,
      {
        parts: [
          { c: "concepts", minutes: 10, activity: "A short talk", tool: "quiz" },
          { c: "concepts", minutes: 12, activity: "A second one" },
          { c: "connections", minutes: 5, activity: "Pair talk", tool: "kanban" },
          { c: "conclusions", minutes: 5, activity: "One thing", tool: "picker" },
        ],
      },
      (id) => id !== "picker"
    );
    expect(draft.parts).toEqual([
      { c: "connections", minutes: 5, activity: "Pair talk" },
      { c: "concepts", minutes: 10, activity: "A short talk", tool: "quiz" },
      { c: "conclusions", minutes: 5, activity: "One thing" },
    ]);
    expect(draft.note).toBeNull();
  });

  it("says when the minutes don't add up, without rescaling", () => {
    const draft = draftPartsFor(m, { parts: [{ c: "concepts", minutes: 20, activity: "Talk" }] });
    expect(draft.after).toBe(40);
    expect(draft.note).toBe("Adds up to 40 of 30 minutes.");
    expect(draft.parts[0].minutes).toBe(20);
  });

  it("refuses an accept past 240 minutes", () => {
    const big = mod("m2", [10, 10, 200, 10]);
    expect(withDraftedPart(big, { c: "concepts", minutes: 30, activity: "x" })).toEqual({
      ok: false,
      message: MODULE_TOO_LONG,
    });
  });
});

describe("Add to calendar", () => {
  it("needs a date, a time and a module with minutes", () => {
    expect(calendarProblem(plan())).toBe("Give the plan a date and a start time first.");
    expect(calendarProblem(plan({ date: "2026-12-01", startTime: "09:30" }))).toBe(
      "Give the plan a module with minutes first."
    );
  });

  it("makes one timed entry as long as the plan", () => {
    const p = plan({
      date: "2026-12-01",
      startTime: "09:30",
      audience: "the new team",
      modules: [mod("a", [10, 15, 40, 10], { breakAfter: 15 }), mod("b", [5, 5, 10, 5])],
    });
    const entry = trainingCalendarEntry(p, "https://example.test/")!;
    expect(entry.when).toEqual({
      type: "timed",
      start: new Date("2026-12-01T09:30:00"),
      end: new Date(new Date("2026-12-01T09:30:00").getTime() + 115 * 60_000),
    });
    expect(entry.summary).toBe("Scrum basics");
    expect(entry.url).toBe("https://example.test/training-planner?plan=tplan_a");
    expect(entry.description).toContain("Training session, 1 hour 55 minutes, for the new team.");
    expect(dayLabel("2026-12-01")).toBe("1 Dec 2026");
  });
});
