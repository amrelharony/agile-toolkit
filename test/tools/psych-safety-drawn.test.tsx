/**
 * What Psych Safety draws from a round's scores: each statement's place on the
 * radar and on its tube, the arrow of a fall, and both rounds on one ruler.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PsychSafetyRadar, radarPoint } from "@/app/(tools)/psych-safety/radar";
import { ScoreTube, moveMarks, scoreShare } from "@/app/(tools)/psych-safety/score-tube";
import { STATEMENT_ART } from "@/lib/ink/drawings/options/psych-safety";
import {
  PSYCH_SAFETY_QUESTIONS,
  PSYCH_SAFETY_QUESTION_IDS,
  type QuestionResult,
} from "@/lib/psych-safety/instrument";

afterEach(cleanup);

const results = (scores: (number | null)[]): QuestionResult[] =>
  PSYCH_SAFETY_QUESTIONS.map((q, i) => ({ ...q, n: 6, mean: scores[i], adjusted: scores[i] }));
const SEVEN = (score: number) => Array.from({ length: 7 }, () => score);

describe("the radar", () => {
  it("puts 1 at the centre, 5 at the rim and 3 half way", () => {
    const centre = radarPoint(0, 1);
    for (let i = 0; i < 7; i++) {
      const [low, mid, high] = [1, 3, 5].map((s) => radarPoint(i, s));
      expect(low.x).toBeCloseTo(centre.x);
      expect(low.y).toBeCloseTo(centre.y);
      expect(mid.x).toBeCloseTo((low.x + high.x) / 2);
      expect(mid.y).toBeCloseTo((low.y + high.y) / 2);
      // Over the top or under the bottom of the scale: on its end, never past it.
      expect(radarPoint(i, 9)).toEqual(high);
      expect(radarPoint(i, -2)).toEqual(low);
    }
  });

  const fallen = (now: number[], before: number[] | null, dropped: string[]) => {
    const { container } = render(
      <PsychSafetyRadar cur={results(now)} prev={before && results(before)} dropped={dropped} />
    );
    const found = Array.from(container.querySelectorAll("[data-fell]"), (x) =>
      x.getAttribute("data-fell")
    );
    cleanup();
    return found;
  };

  it("draws an arrow for a statement the page flags, and only with a round to fall from", () => {
    expect(fallen([2.9, ...SEVEN(4).slice(1)], SEVEN(4.2), ["q1"])).toEqual(["q1"]);
    expect(fallen(SEVEN(4), SEVEN(4.2), [])).toEqual([]);
    expect(fallen(SEVEN(2), null, ["q1"])).toEqual([]);
  });

  it("has a picture for each of the seven statements", () => {
    const art = PSYCH_SAFETY_QUESTION_IDS.map((id) => STATEMENT_ART[id]);
    expect(art.every(Boolean)).toBe(true);
    expect(new Set(art).size).toBe(7);
  });
});

describe("a statement's tube", () => {
  it("fills from 1 to 5", () => {
    expect([1, 2, 3, 5].map(scoreShare)).toEqual([0, 25, 50, 100]);
    expect(scoreShare(7)).toBe(100);
    expect(scoreShare(0)).toBe(0);
  });

  it("marks the compared round's place, and nothing on a withheld score", () => {
    const tube = (score: number | null, before: number | null) => {
      const { container } = render(<ScoreTube score={score} before={before} />);
      const at = (css: string) => container.querySelector<HTMLElement>(css)?.style;
      const out = [at(".meter-fill")?.width, at("[data-before]")?.left];
      cleanup();
      return out;
    };
    expect(tube(3, 4)).toEqual(["50%", "75%"]);
    expect(tube(3, null)).toEqual(["50%", undefined]);
    expect(tube(null, 4)).toEqual([undefined, undefined]);
  });
});

describe("two rounds on one ruler", () => {
  it("shows both places, and an arrow once there is room for one", () => {
    expect(moveMarks(4.17, 2.86, true)).toEqual([
      { kind: "move", from: 4.17, to: 2.86 },
      { kind: "before", at: 4.17 },
      { kind: "now", at: 2.86, color: "var(--danger)" },
    ]);
    expect(moveMarks(4, 4.1, false)).toEqual([
      { kind: "before", at: 4 },
      { kind: "now", at: 4.1, color: undefined },
    ]);
  });

  it("leaves out a score that is withheld", () => {
    expect(moveMarks(null, 3, false)).toEqual([{ kind: "now", at: 3, color: undefined }]);
    expect(moveMarks(3, null, false)).toEqual([{ kind: "before", at: 3 }]);
    expect(moveMarks(null, null, false)).toEqual([]);
  });
});
