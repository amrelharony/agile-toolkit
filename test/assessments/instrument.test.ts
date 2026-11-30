// @vitest-environment node
/**
 * The assessment engine's instrument rules (lib/assessments/instrument):
 * every rule of `instrumentProblems`, the live-round questionnaire against
 * the vote room's limits, the caps pinned to the ones they mirror, and the
 * scale and band helpers.
 */

import { describe, expect, it } from "vitest";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { VOTE_LIMITS, questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { TOOL_LIST_MAX } from "@/lib/stores/workspace-types";
import {
  ASSESSMENT_WIRE_MAX,
  QUESTIONNAIRE_TITLE_MAX,
  adjustedValue,
  bandOf,
  bandsFor,
  defaultBands,
  instrumentProblems,
  metaOf,
  questionnaireOf,
  scaleRange,
} from "@/lib/assessments/instrument";
import { ASSESSMENT_LIMITS, type AssessmentInstrument } from "@/lib/assessments/types";
import { SAMPLE, sampleCopy } from "./fixtures";

/** The problems after `change` is applied to a fresh copy of the sample. */
function problemsAfter(change: (i: AssessmentInstrument) => void): string[] {
  const inst = sampleCopy();
  change(inst);
  return instrumentProblems(inst);
}

/** A mutable, untyped view of part of an instrument, for tests that break its rules. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loose = (x: object) => x as Record<string, any>;

describe("the caps mirror the ones they stand for", () => {
  it("pins the statement and dimension caps to the store's and the vote room's", () => {
    expect(TOOL_LIST_MAX.assessmentItems).toBe(VOTE_LIMITS.maxQuestions);
    expect(ASSESSMENT_LIMITS.items).toBe(TOOL_LIST_MAX.assessmentItems);
    expect(ASSESSMENT_LIMITS.dimensions).toBe(TOOL_LIST_MAX.assessmentDimensions);
    expect(ASSESSMENT_LIMITS.itemText).toBe(VOTE_LIMITS.maxQuestionChars);
    expect(ASSESSMENT_LIMITS.hint).toBe(VOTE_LIMITS.maxHintChars);
    expect(ASSESSMENT_LIMITS.label).toBe(VOTE_LIMITS.maxPointLabelChars);
    expect(ASSESSMENT_LIMITS.minPoints).toBe(VOTE_LIMITS.minPoints);
    expect(ASSESSMENT_LIMITS.maxPoints).toBe(VOTE_LIMITS.maxPoints);
    expect(ASSESSMENT_LIMITS.minPointValue).toBe(VOTE_LIMITS.minPointValue);
    expect(ASSESSMENT_LIMITS.maxPointValue).toBe(VOTE_LIMITS.maxPointValue);
    expect(ASSESSMENT_LIMITS.maxResponses).toBe(VOTE_LIMITS.maxTallyBallots);
    expect(ASSESSMENT_LIMITS.minResponsesTeam).toBe(MIN_SAMPLE.anonymous);
    expect(ASSESSMENT_LIMITS.minResponsesSensitive).toBe(MIN_SAMPLE.psychSafety);
  });
});

describe("instrumentProblems", () => {
  it("passes the sample", () => {
    expect(instrumentProblems(SAMPLE)).toEqual([]);
  });

  it.each<[string, (i: AssessmentInstrument) => void, RegExp]>([
    ["a bad id", (i) => (loose(i).id = "Team Check"), /id/],
    ["an id over 40", (i) => (loose(i).id = `a${"b".repeat(40)}`), /id/],
    ["a version of 0", (i) => (loose(i).version = 0), /version/],
    ["an unknown tool", (i) => (loose(i).toolId = "retro"), /tool that runs checks/],
    ["a blank name", (i) => (loose(i).name = " "), /name/],
    ["a long name", (i) => (loose(i).name = "n".repeat(61)), /name/],
    ["a long description", (i) => (loose(i).about = "a".repeat(301)), /about/],
    ["a blank use-when", (i) => (loose(i).useWhen = ""), /When to use/],
    ["a long time", (i) => (loose(i).time = "t".repeat(41)), /time/],
    ["a long family", (i) => (loose(i).family = "f".repeat(31)), /family/],
    ["an unknown respondent", (i) => (loose(i).respondent = "boss"), /respondent/],
    ["a bad scale id", (i) => (loose(i).scale = { ...i.scale, id: "Agree 5" }), /scale's id/],
    [
      "one point",
      (i) => (loose(i).scale = { ...i.scale, points: [{ value: 1, label: "One" }] }),
      /2 to 11 answers/,
    ],
    [
      "twelve points",
      (i) =>
        (loose(i).scale = {
          ...i.scale,
          points: Array.from({ length: 12 }, (_, k) => ({ value: k, label: `P${k}` })),
        }),
      /2 to 11 answers/,
    ],
    [
      "a value that isn't whole",
      (i) => (i.scale.points[2] = { value: 3.5, label: "Somewhat" }),
      /whole-number value/,
    ],
    [
      "a value out of range",
      (i) => (i.scale.points[4] = { value: 101, label: "Completely" }),
      /whole-number value/,
    ],
    [
      "values not ascending",
      (i) => (i.scale.points[1] = { value: 1, label: "A little" }),
      /worth more than the one before/,
    ],
    [
      "a long point label",
      (i) => (i.scale.points[0] = { value: 1, label: "x".repeat(41) }),
      /label on the scale/,
    ],
    ["no dimensions", (i) => (loose(i).dimensions = []), /1 to 12 dimensions/],
    [
      "thirteen dimensions",
      (i) =>
        (loose(i).dimensions = Array.from({ length: 13 }, (_, k) => ({
          id: `d${k}`,
          label: `D${k}`,
          about: "About.",
        }))),
      /1 to 12 dimensions/,
    ],
    ["a bad dimension id", (i) => (loose(i.dimensions[1]).id = "Help"), /dimension id/],
    [
      "two dimensions with one id",
      (i) => (loose(i.dimensions[2]).id = "help"),
      /share the id "help"/,
    ],
    ["a blank dimension label", (i) => (loose(i.dimensions[0]).label = ""), /label/],
    [
      "a long dimension description",
      (i) => (loose(i.dimensions[0]).about = "a".repeat(201)),
      /description/,
    ],
    ["one statement", (i) => (loose(i).items = [i.items[0]]), /2 to 32 statements/],
    [
      "33 statements",
      (i) =>
        (loose(i).items = Array.from({ length: 33 }, (_, k) => ({
          id: `s${k}`,
          text: `Statement ${k}.`,
          dimension: i.dimensions[k % 3].id,
        }))),
      /2 to 32 statements/,
    ],
    ["a bad statement id", (i) => (loose(i.items[0]).id = "Focus goal"), /statement id/],
    ["two statements with one id", (i) => (loose(i.items[1]).id = "focus-goal"), /share the id/],
    ["a blank statement", (i) => (loose(i.items[0]).text = ""), /Statement "focus-goal"/],
    [
      "a long statement",
      (i) => (loose(i.items[0]).text = "s".repeat(201)),
      /Statement "focus-goal"/,
    ],
    ["a long hint", (i) => (loose(i.items[3]).hint = "h".repeat(201)), /hint/],
    ["an unknown dimension", (i) => (loose(i.items[0]).dimension = "nope"), /isn't a dimension/],
    [
      "a dimension without statements",
      (i) =>
        (loose(i).items = i.items.map((it) =>
          it.dimension === "pace" ? { ...it, dimension: "help" } : it
        )),
      /Dimension "pace" has no statements/,
    ],
    ["a retired id reused", (i) => (loose(i).retiredItemIds = ["focus-goal"]), /never reused/],
    ["a retired id twice", (i) => (loose(i).retiredItemIds = ["old", "old"]), /listed twice/],
    ["a bad retired id", (i) => (loose(i).retiredItemIds = ["Old One"]), /retired id/],
    [
      "one band",
      (i) => (loose(i).bands = [{ min: 1, max: 5, label: "All", meaning: "Everything." }]),
      /2 to 6 bands/,
    ],
    [
      "bands that don't reach the top",
      (i) => (loose(i).bands = [i.bands![0], { ...i.bands![1], max: 4.5 }]),
      /run from 1 to 5/,
    ],
    [
      "bands with a gap",
      (i) => (loose(i).bands = [i.bands![0], { ...i.bands![1], min: 2.6 }, i.bands![2]]),
      /where the band before it ends/,
    ],
    [
      "a band that ends where it starts",
      (i) =>
        (loose(i).bands = [{ ...i.bands![0], max: 1 }, { ...i.bands![1], min: 1 }, i.bands![2]]),
      /start below where it ends/,
    ],
    [
      "a band without a meaning",
      (i) => (loose(i).bands = [{ ...i.bands![0], meaning: "" }, i.bands![1], i.bands![2]]),
      /meaning/,
    ],
    [
      "a band's tool that isn't on the list",
      (i) =>
        (loose(i.dimensions[0]).bands = [
          { ...i.dimensions[0].bands![0], toolId: "canvas" },
          ...i.dimensions[0].bands!.slice(1),
        ]),
      /"canvas"/,
    ],
    [
      "profile scoring with one dimension",
      (i) => {
        loose(i).dimensions = [i.dimensions[0]];
        loose(i).items = i.items.map((it) => ({ ...it, dimension: "focus" }));
        loose(i).scoring = { kind: "profile" };
      },
      /Profile scoring needs 2/,
    ],
    [
      "a ladder mark off the scale",
      (i) => (loose(i).scoring = { kind: "ladder", at: 6, mode: "unbroken" }),
      /ladder's mark/,
    ],
    [
      "an unknown ladder mode",
      (i) => (loose(i).scoring = { kind: "ladder", at: 4, mode: "first" }),
      /unbroken/,
    ],
    ["an unknown scoring", (i) => (loose(i).scoring = { kind: "sum" }), /Scoring is/],
    ["a team check from 2 answers", (i) => (loose(i).minResponses = 2), /3 answers or more/],
    [
      "a self check from 3 answers",
      (i) => {
        loose(i).respondent = "self";
        loose(i).minResponses = 3;
      },
      /from 1 answer/,
    ],
    [
      "a sensitive check from 3 answers",
      (i) => (loose(i).sensitive = true),
      /sensitive check shows from 5/,
    ],
    [
      "an http credit link",
      (i) => (loose(i).credit = { text: "After someone", url: "http://example.com" }),
      /https/,
    ],
    [
      "a placeholder",
      (i) => (loose(i.items[2]).text = "Asking [who] for a hand feels normal."),
      /placeholder/,
    ],
  ])("refuses %s", (_label, change, problem) => {
    const problems = problemsAfter(change);
    expect(problems.length, JSON.stringify(problems)).toBeGreaterThan(0);
    expect(problems.join(" ")).toMatch(problem);
  });

  it("accepts a sensitive check from 5 answers, a self check from 1 and a ladder inside the scale", () => {
    expect(
      problemsAfter((i) => Object.assign(loose(i), { sensitive: true, minResponses: 5 }))
    ).toEqual([]);
    expect(
      problemsAfter((i) => Object.assign(loose(i), { respondent: "self", minResponses: 1 }))
    ).toEqual([]);
    expect(
      problemsAfter((i) => (loose(i).scoring = { kind: "ladder", at: 4, mode: "highest" }))
    ).toEqual([]);
    expect(
      problemsAfter(
        (i) => (loose(i).credit = { text: "After someone", url: "https://example.com" })
      )
    ).toEqual([]);
  });

  it("refuses a check whose questions are too big for the wire", () => {
    const problems = problemsAfter((i) => {
      loose(i).items = Array.from({ length: 32 }, (_, k) => ({
        id: `s${k}`,
        text: "w".repeat(200),
        hint: "h".repeat(200),
        dimension: i.dimensions[k % 3].id,
      }));
    });
    expect(problems.join(" ")).toMatch(new RegExp(`over ${ASSESSMENT_WIRE_MAX}`));
  });
});

describe("questionnaireOf", () => {
  it("asks the items in order, on the scale, under a versioned id the vote room carries", () => {
    const q = questionnaireOf(SAMPLE);
    expect(q.id).toBe("_sample:v2");
    expect(ID_RE.test(q.id)).toBe(true);
    expect(q.title).toBe("Sample check");
    expect(q.scale).toEqual(SAMPLE.scale);
    expect(q.questions.map((x) => x.id)).toEqual(SAMPLE.items.map((i) => i.id));
    expect(q.questions[3]).toEqual({
      id: "help-offer",
      text: "People offer help before anyone asks.",
      hint: "Think of the last two weeks.",
    });
    expect(q.questions[5].optional).toBe(true);
    expect(q.questions[0]).not.toHaveProperty("reversed");
    expect(questionnaireProblem(q)).toBeNull();
  });

  it("takes a title, cut to the vote room's cap, and falls back to the name when blank", () => {
    expect(questionnaireOf(SAMPLE, { title: "Feedback for Sam" }).title).toBe("Feedback for Sam");
    const long = questionnaireOf(SAMPLE, { title: "t".repeat(200) }).title;
    expect(long).toHaveLength(VOTE_LIMITS.maxTitleChars);
    expect(questionnaireOf(SAMPLE, { title: "   " }).title).toBe("Sample check");
    // questionnaire.ts keeps the cap as a plain number, off the protocol.
    expect(QUESTIONNAIRE_TITLE_MAX).toBe(VOTE_LIMITS.maxTitleChars);
  });

  it("fits the vote room's id rule at the longest instrument id and version", () => {
    const id = `${"a".repeat(40)}:v999`;
    expect(ID_RE.test(id)).toBe(true);
  });
});

describe("metaOf", () => {
  it("holds what the catalog needs, with its defaults", () => {
    expect(metaOf(SAMPLE)).toEqual({
      id: "_sample",
      version: 2,
      toolId: "team-assessments",
      name: "Sample check",
      respondent: "team",
      points: 5,
      itemIds: ["focus-goal", "focus-split", "help-ask", "help-offer", "pace-steady", "pace-rush"],
      retiredItemIds: ["pace-late"],
      minResponses: 3,
      listed: false,
      sensitive: false,
    });
  });
});

describe("the scale and its bands", () => {
  it("reads the range and turns a reversed item round", () => {
    expect(scaleRange(SAMPLE.scale)).toEqual({ min: 1, max: 5 });
    expect(adjustedValue(SAMPLE, { reversed: true }, 2)).toBe(4);
    expect(adjustedValue(SAMPLE, { reversed: true }, 2.5)).toBe(3.5);
    expect(adjustedValue(SAMPLE, {}, 2)).toBe(2);
    const wide = {
      scale: {
        id: "x",
        points: [
          { value: -2, label: "a" },
          { value: 2, label: "b" },
        ],
      },
    };
    expect(adjustedValue(wide, { reversed: true }, -1)).toBe(1);
  });

  it("gives three default bands that cover the scale and pass the rules", () => {
    const bands = defaultBands(SAMPLE.scale);
    expect(bands.map((b) => b.label)).toEqual(["Needs attention", "Mixed", "Strong"]);
    expect(bands[0].min).toBe(1);
    expect(bands[2].max).toBe(5);
    expect(bands[0].max).toBe(bands[1].min);
    expect(problemsAfter((i) => (loose(i).bands = defaultBands(i.scale)))).toEqual([]);
  });

  it("reads bands half-open, the last one closed, at their edges", () => {
    const bands = SAMPLE.bands!;
    expect(bandOf(bands, 1)?.label).toBe("Needs attention");
    expect(bandOf(bands, 2.4999)?.label).toBe("Needs attention");
    expect(bandOf(bands, 2.5)?.label).toBe("Mixed");
    expect(bandOf(bands, 3.75)?.label).toBe("Strong");
    expect(bandOf(bands, 5)?.label).toBe("Strong");
    expect(bandOf(bands, 5.01)).toBeNull();
    expect(bandOf(bands, 0.5)).toBeNull();
    expect(bandOf(bands, null)).toBeNull();
    expect(bandOf(bands, Number.NaN)).toBeNull();
  });

  it("takes a dimension's own bands first, then the check's, then the default", () => {
    expect(bandsFor(SAMPLE, SAMPLE.dimensions[0])[0].label).toBe("Scattered");
    expect(bandsFor(SAMPLE, SAMPLE.dimensions[1])[0].label).toBe("Needs attention");
    expect(bandsFor({ scale: SAMPLE.scale }, null)).toEqual(defaultBands(SAMPLE.scale));
  });
});
