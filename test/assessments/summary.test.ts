// @vitest-environment node
/**
 * The AI summary's zod-free half (lib/assessments/summary): the input
 * holds scores only (no round name, subject, note, sprint, pair or any
 * name), the fallback answers within the schema at its caps and throws
 * outside them, the largest input fits the body budget in 3-byte text, and
 * an accepted answer becomes a stored summary of the input's dimensions.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { TOOL_LIST_MAX } from "@/lib/stores/workspace-types";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import { scoreRound } from "@/lib/assessments/score";
import {
  ASSESSMENT_NOTHING_TO_READ,
  ASSESSMENT_SUMMARY_MAX as MAX,
  ASSESSMENT_SUMMARY_SAMPLE,
  assessmentSummaryFallback,
  assessmentSummaryInputFor,
  assessmentSummaryOf,
  summaryInputProblem,
  type AssessmentSummaryInput,
} from "@/lib/assessments/summary";
import { assessmentSummarySchemas } from "@/lib/assessments/summary-schema";
import { ASSESSMENT_ROUND_MAX } from "@/lib/assessments/types";
import { SAMPLE, countsFrom, round, sheetAll } from "./fixtures";

const { input: inputSchema, output: outputSchema } = assessmentSummarySchemas();

/** The largest input the caps allow, every string in 3-byte text. */
function largest(): AssessmentSummaryInput {
  const w = (n: number) => "界".repeat(n);
  const dims = Array.from({ length: MAX.dimensions }, (_, k) => ({
    id: `${String(k).padStart(2, "0")}${"d".repeat(MAX.id - 2)}`,
    label: w(MAX.label),
    score: -99.99,
    band: w(MAX.band),
    next: w(MAX.next),
    toolId: ASSESSMENT_NEXT_TOOLS[k],
    delta: -199.99,
  }));
  return {
    instrumentId: "i".repeat(MAX.id),
    version: MAX.version,
    audience: "stakeholders",
    responses: MAX.responses,
    scale: { min: -100, max: 100 },
    dimensions: dims,
    items: Array.from({ length: MAX.items }, (_, k) => ({
      id: `${String(k).padStart(2, "0")}${"s".repeat(MAX.id - 2)}`,
      dimensionId: dims[k].id,
      mean: -99.99,
    })),
    leading: dims.map((d) => d.id),
    compare: "stakeholders",
  };
}

describe("the caps", () => {
  it("match the stored summary's", () => {
    expect(MAX.summaryOut).toBe(ASSESSMENT_ROUND_MAX.summaryText);
    expect(MAX.focusOut).toBe(ASSESSMENT_ROUND_MAX.focus);
    expect(MAX.focusOut).toBe(TOOL_LIST_MAX.assessmentFocus);
    expect(MAX.focusText).toBe(ASSESSMENT_ROUND_MAX.focusText);
    expect(MAX.questionsOut).toBe(ASSESSMENT_ROUND_MAX.questions);
    expect(MAX.questionText).toBe(ASSESSMENT_ROUND_MAX.questionText);
    expect(MAX.dimensions).toBe(TOOL_LIST_MAX.assessmentDimensions);
  });
});

describe("assessmentSummaryInputFor", () => {
  const planted = round({
    name: "PLANTED-NAME Sam's round",
    note: "PLANTED-NOTE about Alex",
    sprintId: "PLANTED-SPRINT",
    pairId: "PLANTED-PAIR",
    subject: "PLANTED-SUBJECT",
    date: "2026-11-02",
  });

  it("never holds a round name, note, sprint, pair, subject, date or summary", () => {
    const score = scoreRound(SAMPLE, planted);
    const json = JSON.stringify(assessmentSummaryInputFor(SAMPLE, score, { audience: "team" }));
    for (const word of ["PLANTED", "Sam", "Alex", "2026-11-02", "Round 1"]) {
      expect(json).not.toContain(word);
    }
    expect(Object.keys(JSON.parse(json)).sort()).toEqual(
      ["audience", "dimensions", "instrumentId", "items", "responses", "scale", "version"].sort()
    );
  });

  it("sends each dimension's score, band, next step and change, rounded", () => {
    const before = scoreRound(
      SAMPLE,
      round({
        counts: countsFrom(
          SAMPLE,
          Array.from({ length: 5 }, () => sheetAll(SAMPLE, 2))
        ),
      })
    );
    const i = assessmentSummaryInputFor(SAMPLE, scoreRound(SAMPLE, round()), {
      audience: "team",
      previous: before,
    });
    expect(inputSchema.safeParse(i).success).toBe(true);
    expect(i.compare).toBe("previous");
    expect(i.scale).toEqual({ min: 1, max: 5 });
    expect(i.dimensions[0]).toEqual({
      id: "focus",
      label: "Shared focus",
      score: 3,
      band: "Finding it",
      next: "Check the Sprint Goal at each Daily Scrum for a week.",
      toolId: "sprint-goal",
      delta: 0,
    });
    expect(i.dimensions[1]).toEqual({
      id: "help",
      label: "Helping each other",
      score: 4,
      band: "Strong",
      delta: 1,
    });
    expect(i.items).toHaveLength(6);
    expect(i.items[0]).toEqual({ id: "focus-split", dimensionId: "focus", mean: 2 });
  });

  it("sends the 4 lowest and 4 highest statements of a long check", () => {
    const score = scoreRound(SAMPLE, round());
    const many = {
      ...score,
      items: Array.from({ length: 12 }, (_, k) => ({
        id: `s${k}`,
        dimensionId: "help",
        responses: 5,
        mean: k / 3 + 1,
        shown: true,
        distribution: [1, 1, 1, 1, 1],
      })),
    };
    const i = assessmentSummaryInputFor(SAMPLE, many, { audience: "team" });
    expect(i.items.map((x) => x.id)).toEqual(["s0", "s1", "s2", "s3", "s8", "s9", "s10", "s11"]);
  });

  it("names the comparison it is given, and the result of profile scoring", () => {
    const score = { ...scoreRound(SAMPLE, round()), leading: ["help"] };
    const i = assessmentSummaryInputFor(SAMPLE, score, {
      audience: "self",
      previous: score,
      compare: "others",
    });
    expect(i.compare).toBe("others");
    expect(i.leading).toEqual(["help"]);
  });
});

describe("assessmentSummaryFallback", () => {
  it("names the strongest and lowest, focuses on the lowest from their bands, and asks our questions", () => {
    const out = assessmentSummaryFallback(ASSESSMENT_SUMMARY_SAMPLE);
    expect(outputSchema.safeParse(out).success).toBe(true);
    expect(out.summary).toBe(
      "The strongest area is Helping each other at 4.17 of 5 (Strong); the lowest is Shared focus at 2.42 of 5 (Scattered). The biggest change from the round before is in Shared focus: down 0.5."
    );
    expect(out.focus).toEqual([
      {
        dimensionId: "focus",
        text: "Agree one Sprint Goal and say no to one piece of side work.",
        toolId: "sprint-goal",
      },
      {
        dimensionId: "pace",
        text: "Ask what lies behind the spread at the next retro.",
        toolId: "retro",
      },
    ]);
    expect(out.questions).toEqual([
      "What would make Shared focus one step better next sprint?",
      "What would make Steady pace one step better next sprint?",
      "What keeps Helping each other going well, and could it help elsewhere?",
    ]);
  });

  it("reads one scored dimension alone, and words a focus line without a next step", () => {
    const one: AssessmentSummaryInput = {
      ...ASSESSMENT_SUMMARY_SAMPLE,
      dimensions: [
        { id: "focus", label: "Shared focus", score: null },
        { id: "help", label: "Helping each other", score: 2 },
      ],
      items: [],
      compare: undefined,
    };
    const out = assessmentSummaryFallback(one);
    expect(out.summary).toBe(
      "Helping each other at 2 of 5 is the only area with enough answers to read."
    );
    expect(out.focus).toEqual([
      {
        dimensionId: "help",
        text: "Talk about one small step that would make Helping each other better.",
      },
    ]);
    expect(out.questions).toHaveLength(1);
    expect(outputSchema.safeParse(out).success).toBe(true);
  });

  it("answers within the schema at its caps, and the largest input fits the body budget", () => {
    const big = largest();
    expect(inputSchema.safeParse(big).success).toBe(true);
    expect(summaryInputProblem(big)).toBeNull();
    const out = assessmentSummaryFallback(big);
    expect(outputSchema.safeParse(out).success).toBe(true);
    expect(out.focus).toHaveLength(3);
    expect(jsonBytes({ task: "team-assessments.summary", input: big })).toBeLessThanOrEqual(
      TOOL_AI_BODY_BUDGET
    );
  });

  it("throws on what the schema refuses, and on a round where nothing scores", () => {
    const nothing = {
      ...ASSESSMENT_SUMMARY_SAMPLE,
      dimensions: ASSESSMENT_SUMMARY_SAMPLE.dimensions.map((d) => ({ ...d, score: null })),
    };
    expect(() => assessmentSummaryFallback(nothing)).toThrow(ASSESSMENT_NOTHING_TO_READ);
    expect(inputSchema.safeParse(nothing).success).toBe(false);
    for (const bad of [
      { ...ASSESSMENT_SUMMARY_SAMPLE, dimensions: [] },
      { ...ASSESSMENT_SUMMARY_SAMPLE, instrumentId: "" },
      { ...ASSESSMENT_SUMMARY_SAMPLE, responses: 0 },
      { ...ASSESSMENT_SUMMARY_SAMPLE, audience: "boss" },
      { ...ASSESSMENT_SUMMARY_SAMPLE, scale: { min: 5, max: 1 } },
      {
        ...ASSESSMENT_SUMMARY_SAMPLE,
        dimensions: [{ ...ASSESSMENT_SUMMARY_SAMPLE.dimensions[0], label: "l".repeat(61) }],
      },
      {
        ...ASSESSMENT_SUMMARY_SAMPLE,
        dimensions: [{ ...ASSESSMENT_SUMMARY_SAMPLE.dimensions[0], score: 6 }],
      },
      {
        ...ASSESSMENT_SUMMARY_SAMPLE,
        dimensions: [{ ...ASSESSMENT_SUMMARY_SAMPLE.dimensions[0], toolId: "canvas" }],
      },
      { ...ASSESSMENT_SUMMARY_SAMPLE, items: [{ id: "x", dimensionId: "nope", mean: 3 }] },
      { ...ASSESSMENT_SUMMARY_SAMPLE, leading: ["nope"] },
      { ...ASSESSMENT_SUMMARY_SAMPLE, compare: "yesterday" },
      {
        ...ASSESSMENT_SUMMARY_SAMPLE,
        items: Array.from({ length: 9 }, () => ASSESSMENT_SUMMARY_SAMPLE.items[0]),
      },
      {
        ...ASSESSMENT_SUMMARY_SAMPLE,
        dimensions: [
          ASSESSMENT_SUMMARY_SAMPLE.dimensions[0],
          ASSESSMENT_SUMMARY_SAMPLE.dimensions[0],
        ],
      },
    ]) {
      expect(inputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 80)).toBe(false);
      expect(() => assessmentSummaryFallback(bad as AssessmentSummaryInput)).toThrow();
    }
  });
});

describe("assessmentSummaryOf", () => {
  it("keeps focus lines for the input's own dimensions, once each, with listed tools only", () => {
    const s = assessmentSummaryOf(
      ASSESSMENT_SUMMARY_SAMPLE,
      {
        summary: `  ${"s".repeat(700)}  `,
        focus: [
          { dimensionId: "focus", text: "Agree a goal.", toolId: "sprint-goal" },
          { dimensionId: "focus", text: "Again." },
          { dimensionId: "nope", text: "Not a dimension." },
          { dimensionId: "pace", text: "Slow down.", toolId: "canvas" as never },
          { dimensionId: "help", text: "   " },
        ],
        questions: ["Why?", " ", "How?"],
      },
      { source: "ai", at: "2026-11-02T11:00:00.000Z" }
    );
    expect(s.text).toHaveLength(MAX.summaryOut);
    expect(s.focus).toEqual([
      { dimensionId: "focus", text: "Agree a goal.", toolId: "sprint-goal" },
      { dimensionId: "pace", text: "Slow down." },
    ]);
    expect(s.questions).toEqual(["Why?", "How?"]);
    expect(s).toMatchObject({ source: "ai", at: "2026-11-02T11:00:00.000Z" });
  });

  it("leaves questions out when there are none", () => {
    const s = assessmentSummaryOf(
      ASSESSMENT_SUMMARY_SAMPLE,
      { summary: "Fine.", focus: [], questions: [] },
      { source: "fallback", at: "2026-11-02T11:00:00.000Z" }
    );
    expect(s).toEqual({
      text: "Fine.",
      focus: [],
      source: "fallback",
      at: "2026-11-02T11:00:00.000Z",
    });
  });
});

describe("the sample", () => {
  it("passes the input schema and its own checks", () => {
    expect(inputSchema.safeParse(ASSESSMENT_SUMMARY_SAMPLE).success).toBe(true);
    expect(summaryInputProblem(ASSESSMENT_SUMMARY_SAMPLE)).toBeNull();
  });
});
