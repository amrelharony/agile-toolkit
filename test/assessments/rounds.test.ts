// @vitest-environment node
/**
 * Stored rounds (lib/assessments/rounds): the reader on bad, oversized and
 * foreign rows, an old round's retired counts kept, `subject` kept on Team
 * Types' rows only, the reader's floor (`effectiveMinN`, `roundsFor`), the
 * respondent rule, and the drafts a run panel saves.
 */

import { describe, expect, it, vi } from "vitest";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";

// A self check beside the sample, for the respondent rule (the base ships only `_sample`).
vi.mock("@/lib/assessments/catalog", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/assessments/catalog")>();
  const self = {
    ...real.instrumentMeta("_sample")!,
    id: "_self",
    toolId: "sm-growth",
    respondent: "self",
    minResponses: 1,
  };
  return {
    ...real,
    instrumentMeta: (id: string) => (id === "_self" ? self : real.instrumentMeta(id)),
  };
});
import { TOOL_LIST_MAX, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";
import { instrumentMeta } from "@/lib/assessments/catalog";
import {
  ASSESSMENT_ROUND_ID_PREFIX,
  defaultRoundName,
  draftFromVoteResult,
  effectiveMinN,
  minNFor,
  newAssessmentRoundId,
  readAssessmentRound,
  roundDateProblem,
  roundsFor,
} from "@/lib/assessments/rounds";
import { ASSESSMENT_ROUND_MAX, type InstrumentMeta } from "@/lib/assessments/types";
import { SAMPLE, round, sampleCopy } from "./fixtures";

const META = instrumentMeta("_sample") as InstrumentMeta;

describe("the round caps", () => {
  it("mirror the store's", () => {
    expect(ASSESSMENT_ROUND_MAX.note).toBe(TOOL_TEXT_MAX.text);
    expect(ASSESSMENT_ROUND_MAX.focus).toBe(TOOL_LIST_MAX.assessmentFocus);
  });
});

describe("readAssessmentRound", () => {
  it("keeps a good row as it is", () => {
    const r = round({ sprintId: "sprint_1", pairId: "ask_1", note: "Talk at retro." });
    expect(readAssessmentRound(r)).toEqual(r);
  });

  it.each<[string, Record<string, unknown>]>([
    ["no id", { id: "" }],
    ["an unknown tool", { toolId: "retro" }],
    ["an unknown instrument", { instrumentId: "nope" }],
    ["a version newer than the catalog's", { version: 3 }],
    ["a version of 0", { version: 0 }],
    ["a date that isn't a day", { date: "2026-02-30" }],
    ["a time for a date", { date: "2026-11-02T10:00" }],
    ["an unknown audience", { audience: "boss" }],
    ["an unknown source", { source: "email" }],
    ["no responses", { responses: 0 }],
    ["too many responses", { responses: 1000 }],
    ["a self round of five", { audience: "self", source: "self", responses: 5 }],
    ["one person's answers that aren't self", { audience: "team", source: "self", responses: 1 }],
  ])("refuses %s", (_label, patch) => {
    expect(readAssessmentRound({ ...round(), ...patch })).toBeNull();
  });

  it("refuses what isn't a row", () => {
    for (const raw of [null, undefined, "round", 3, [round()]]) {
      expect(readAssessmentRound(raw)).toBeNull();
    }
  });

  it("drops unknown fields and cuts the caps", () => {
    const r = readAssessmentRound({
      ...round(),
      extra: "x",
      name: `  ${"n".repeat(100)}  `,
      note: "x".repeat(2000),
      pairId: "p".repeat(60),
      sprintId: "   ",
    });
    expect(r).not.toHaveProperty("extra");
    expect(r?.name).toHaveLength(ASSESSMENT_ROUND_MAX.name);
    expect(r?.note).toHaveLength(ASSESSMENT_ROUND_MAX.note);
    expect(r?.pairId).toHaveLength(ASSESSMENT_ROUND_MAX.pairId);
    expect(r).not.toHaveProperty("sprintId");
  });

  it("trims counts to the check's statements and points, bad numbers read as 0", () => {
    const r = readAssessmentRound({
      ...round(),
      counts: {
        "focus-goal": [1, 1, 1, 1, 1, 9],
        "help-ask": [2, "x", -1, 1.5],
        "pace-late": [3, 0, 0, 0, 0],
        nope: [1, 1, 1, 1, 1],
        "help-offer": "five",
      },
    });
    expect(r?.counts).toEqual({
      "focus-goal": [1, 1, 1, 1, 1],
      "help-ask": [2, 0, 0, 0, 0],
      "pace-late": [3, 0, 0, 0, 0],
    });
  });

  it("keeps an old round's retired counts", () => {
    const r = readAssessmentRound({
      ...round({ version: 1 }),
      counts: { "pace-late": [1, 2, 2, 0, 0] },
    });
    expect(r?.counts["pace-late"]).toEqual([1, 2, 2, 0, 0]);
    expect(r?.version).toBe(1);
  });

  it("drops a statement with more answers than people", () => {
    const r = readAssessmentRound({
      ...round({ responses: 3 }),
      counts: { "focus-goal": [2, 2, 0, 0, 0], "help-ask": [1, 1, 1, 0, 0] },
    });
    expect(r?.counts).toEqual({ "help-ask": [1, 1, 1, 0, 0] });
  });

  it("keeps subject on Team Types' rows only", () => {
    expect(readAssessmentRound(round({ subject: "team_1" }))).not.toHaveProperty("subject");
    expect(
      readAssessmentRound(round({ toolId: "feedback-studio", subject: "Sam" }))
    ).not.toHaveProperty("subject");
    const tt = readAssessmentRound(
      round({ toolId: "team-topologies", subject: `t${"x".repeat(50)}` })
    );
    expect(tt?.subject).toHaveLength(ASSESSMENT_ROUND_MAX.subject);
  });

  it("keeps a summary within its caps and drops one that breaks them", () => {
    const summary = {
      text: "Focus is the lowest area.",
      focus: [
        {
          dimensionId: "focus",
          text: "Agree one Sprint Goal.",
          toolId: "sprint-goal",
          sentTo: [
            { route: "retro-action", targetId: "a1", at: "2026-11-02T11:00:00.000Z" },
            { route: "nowhere", targetId: "x", at: "" },
          ],
        },
      ],
      questions: ["What would help?"],
      source: "fallback",
      at: "2026-11-02T11:00:00.000Z",
    };
    const kept = readAssessmentRound(round({ summary: summary as never }));
    expect(kept?.summary?.focus[0].sentTo).toEqual([
      { route: "retro-action", targetId: "a1", at: "2026-11-02T11:00:00.000Z" },
    ]);
    expect(kept?.summary?.questions).toEqual(["What would help?"]);
    for (const bad of [
      { ...summary, text: "t".repeat(601) },
      {
        ...summary,
        focus: [summary.focus[0], summary.focus[0], summary.focus[0], summary.focus[0]],
      },
      { ...summary, focus: [{ ...summary.focus[0], toolId: "canvas" }] },
      { ...summary, focus: [{ ...summary.focus[0], text: "x".repeat(201) }] },
      { ...summary, questions: ["a", "b", "c", "d"] },
      { ...summary, source: "model" },
    ]) {
      expect(readAssessmentRound(round({ summary: bad as never }))).not.toHaveProperty("summary");
    }
  });

  it("keeps the round's own sends when they are well formed", () => {
    const r = readAssessmentRound({
      ...round(),
      sentTo: [{ route: "retro-topic", targetId: "c1", at: "2026-11-02T11:00:00.000Z" }, "x"],
    });
    expect(r?.sentTo).toEqual([
      { route: "retro-topic", targetId: "c1", at: "2026-11-02T11:00:00.000Z" },
    ]);
  });

  it("sets a self round's minN to 1, and repairs a missing minN to the check's", () => {
    const self = readAssessmentRound(
      round({ audience: "self", source: "self", responses: 1, minN: 7 })
    );
    expect(self?.minN).toBe(1);
    expect(readAssessmentRound({ ...round(), minN: "three" })?.minN).toBe(META.minResponses);
  });
});

describe("effectiveMinN and the floor in roundsFor", () => {
  it("is the most of the row's, the check's, the anonymous floor and the tool's room floor", () => {
    expect(effectiveMinN(META, "team-assessments", 0)).toBe(3);
    expect(effectiveMinN(META, "team-assessments", 4)).toBe(4);
    expect(effectiveMinN({ ...META, minResponses: 5 }, "team-assessments", 3)).toBe(5);
    expect(effectiveMinN(META, "feedback-studio", 3)).toBe(5);
    expect(effectiveMinN(META, "sm-growth", 1)).toBe(3);
    expect(effectiveMinN({ ...META, respondent: "self" }, "sm-growth", 9)).toBe(1);
    expect(effectiveMinN(META, "feedback-studio", 5, "self")).toBe(1);
  });

  it("drops a row under its floor and reads a kept one at it", () => {
    const strict = { ...META, minResponses: 5 };
    // A 3-response row of a 5-floor check is dropped: the sample's floor is 3,
    // so Feedback Studio's room floor of 5 stands in for it here.
    const thin = round({ id: "thin", toolId: "feedback-studio", responses: 3, minN: 3 });
    const ok = round({ id: "ok", toolId: "feedback-studio", responses: 5, minN: 3, counts: {} });
    const read = roundsFor([thin, ok], "feedback-studio");
    expect(read.map((r) => r.id)).toEqual(["ok"]);
    expect(read[0].minN).toBe(5);
    expect(effectiveMinN(strict, "team-assessments", 3)).toBe(5);
    // A team row of 4 at minN 3 stays, read at 3; one row asking 4 is read at 4.
    const team = roundsFor(
      [round({ id: "a", responses: 4 }), round({ id: "b", responses: 4, minN: 4 })],
      "team-assessments"
    );
    expect(team.map((r) => [r.id, r.minN])).toEqual([
      ["a", 3],
      ["b", 4],
    ]);
  });

  it("keeps self rows of any check at 1", () => {
    const own = round({
      id: "own",
      toolId: "feedback-studio",
      audience: "self",
      source: "self",
      responses: 1,
      minN: 1,
    });
    expect(roundsFor([own], "feedback-studio").map((r) => [r.id, r.minN])).toEqual([["own", 1]]);
  });
});

describe("roundsFor", () => {
  it("filters by tool, check and audience, oldest first by date then save time", () => {
    const rows = [
      round({ id: "c", date: "2026-11-09" }),
      round({ id: "b", date: "2026-11-02", createdAt: "2026-11-02T12:00:00.000Z" }),
      round({ id: "a", date: "2026-11-02", createdAt: "2026-11-02T08:00:00.000Z" }),
      round({ id: "s", audience: "stakeholders" }),
      round({ id: "f", toolId: "feedback-studio", responses: 5 }),
      { junk: true },
      null,
    ];
    expect(roundsFor(rows, "team-assessments").map((r) => r.id)).toEqual(["a", "s", "b", "c"]);
    expect(roundsFor(rows, "team-assessments", "_sample", "stakeholders").map((r) => r.id)).toEqual(
      ["s"]
    );
    expect(roundsFor(rows, "team-assessments", "other")).toEqual([]);
    expect(roundsFor(rows, "feedback-studio").map((r) => r.id)).toEqual(["f"]);
    expect(roundsFor(undefined, "team-assessments")).toEqual([]);
  });

  it("drops a self check's rows whose audience isn't self, and keeps a team check's own views", () => {
    const rows = [
      round({ id: "team", instrumentId: "_self", toolId: "sm-growth" }),
      round({
        id: "own",
        instrumentId: "_self",
        toolId: "sm-growth",
        audience: "self",
        source: "self",
        responses: 1,
        minN: 1,
      }),
    ];
    expect(roundsFor(rows, "sm-growth").map((r) => r.id)).toEqual(["own"]);
    // On a team check, a self row is one person's own view (Feedback Studio's), and stays.
    const team = [
      round({ id: "team" }),
      round({ id: "own", audience: "self", source: "self", responses: 1, minN: 1 }),
    ];
    expect(
      roundsFor(team, "team-assessments")
        .map((r) => r.id)
        .sort()
    ).toEqual(["own", "team"]);
  });
});

describe("the small helpers", () => {
  it("makes ids, names and checks dates", () => {
    expect(newAssessmentRoundId()).toMatch(
      new RegExp(`^${ASSESSMENT_ROUND_ID_PREFIX}[A-Za-z0-9_-]{8}$`)
    );
    expect(newAssessmentRoundId()).not.toBe(newAssessmentRoundId());
    expect(
      defaultRoundName(
        [round(), round({ instrumentId: "other" }), round({ toolId: "sm-growth" })],
        "team-assessments",
        "_sample"
      )
    ).toBe("Round 2");
    expect(defaultRoundName(undefined, "team-assessments", "_sample")).toBe("Round 1");
    // Round 1 of three was deleted: the next is not a second "Round 3".
    expect(
      defaultRoundName(
        [round({ name: "Round 2" }), round({ name: "Round 3" })],
        "team-assessments",
        "_sample"
      )
    ).toBe("Round 4");
    expect(roundDateProblem("2026-11-02", "2026-11-30")).toBeNull();
    expect(roundDateProblem("2026-11-30", "2026-11-30")).toBeNull();
    expect(roundDateProblem("2026-12-01", "2026-11-30")).toMatch(/future/);
    expect(roundDateProblem("2026-02-30", "2026-11-30")).toBe("Pick a day.");
    expect(roundDateProblem(undefined, "2026-11-30")).toBe("Pick a day.");
  });

  it("asks 1 of a self check, else the check's own or the room's floor", () => {
    const self = sampleCopy();
    self.respondent = "self";
    self.minResponses = 1;
    expect(minNFor(self, "team-assessments")).toBe(1);
    expect(minNFor(SAMPLE)).toBe(3);
    expect(minNFor(SAMPLE, "team-assessments")).toBe(3);
    expect(minNFor(SAMPLE, "feedback-studio")).toBe(5);
    expect(minNFor({ respondent: "team", minResponses: 5 }, "team-assessments")).toBe(5);
  });
});

describe("draftFromVoteResult", () => {
  const result = (o: Partial<VoteRoundResult> = {}): VoteRoundResult => ({
    roundId: "round_000001",
    tool: "team-assessments",
    questionnaireId: "_sample:v2",
    title: "Sample check",
    scale: SAMPLE.scale,
    closedAt: "2026-11-02T10:00:00.000Z",
    minN: 3,
    ballots: 4,
    source: "live",
    questions: [
      { id: "focus-goal", text: "", responses: 4, distribution: [0, 1, 1, 2, 0] },
      { id: "help-ask", text: "", responses: 0, distribution: null },
    ],
    ...o,
  });

  it("drafts a live round with the room's totals", () => {
    expect(draftFromVoteResult(SAMPLE, result(), "team")).toEqual({
      instrumentId: "_sample",
      version: 2,
      audience: "team",
      source: "room",
      responses: 4,
      minN: 3,
      counts: { "focus-goal": [0, 1, 1, 2, 0] },
    });
  });

  it("drafts typed-in counts as a count, at the tool's floor, withholding thin statements", () => {
    const d = draftFromVoteResult(
      SAMPLE,
      result({
        tool: "feedback-studio",
        source: "facilitator",
        ballots: 6,
        questions: [
          { id: "focus-goal", text: "", responses: 6, distribution: [1, 1, 1, 2, 1] },
          { id: "help-ask", text: "", responses: 4, distribution: [1, 1, 1, 1, 0] },
        ],
      }),
      "others"
    );
    expect(d).toMatchObject({ source: "count", minN: 5, audience: "others" });
    expect(d?.counts).toEqual({ "focus-goal": [1, 1, 1, 2, 1] });
  });

  it("refuses another version, and a round nobody answered", () => {
    expect(
      draftFromVoteResult(SAMPLE, result({ questionnaireId: "_sample:v1" }), "team")
    ).toBeNull();
    expect(draftFromVoteResult(SAMPLE, result({ ballots: 0 }), "team")).toBeNull();
  });
});
