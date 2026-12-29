import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { stackBoxes, rungStates, trailStops } from "@/components/assessments/ladder-shape";
import { changeMarks } from "@/components/assessments/round-compare";
import { extremesOf } from "@/components/assessments/results";
import { ScoreTrack, bandBreaks, scoreShare } from "@/components/assessments/score-track";
import { stageStandings } from "@/components/assessments/stage-path";
import { radarLayout, wrapRadarLabel } from "@/components/charts/radar-figure";
import type { RoundScore } from "@/lib/assessments/score";

/** What the results' drawings work out from a round: which steps hold, and where each mark stands. */

const dims = (...scores: (number | null)[]) =>
  scores.map((score, i) => ({ id: "abcdefgh"[i], score }));
const UNBROKEN = { kind: "ladder", mode: "unbroken", at: 3.5 } as never;
const HIGHEST = { kind: "ladder", mode: "highest", at: 3.5 } as never;
const FIVE = { min: 1, max: 5 };

describe("a ladder's steps", () => {
  it("hold up to the first one short of the mark, and are loose or short after it", () => {
    expect(rungStates(UNBROKEN, dims(4, 3.5, 3, 4.2, 2))).toEqual([
      "held",
      "held",
      "open",
      "loose",
      "short",
    ]);
    expect(rungStates(UNBROKEN, dims(4, 5, 4))).toEqual(["held", "held", "held"]);
    expect(rungStates(UNBROKEN, dims(1, 1))).toEqual(["open", "short"]);
  });

  it("pass over a step nobody could score", () => {
    expect(rungStates(UNBROKEN, dims(4, null, 3, null))).toEqual([
      "held",
      "unscored",
      "open",
      "unscored",
    ]);
    expect(rungStates(UNBROKEN, dims(null, null))).toEqual(["unscored", "unscored"]);
  });

  it("count as held up to the highest reached, and not at all when none is", () => {
    expect(rungStates(HIGHEST, dims(2, 4, 1), ["b"])).toEqual(["held", "held", "short"]);
    expect(rungStates(HIGHEST, dims(2, 1, null), [])).toEqual(["short", "short", "unscored"]);
  });

  it("stand on each other inside the width, with room on top for a flag", () => {
    for (const look of ["stones", "stair"] as const) {
      for (const width of [240, 440]) {
        const { boxes, height } = stackBoxes(look, 5, width, true);
        expect(boxes).toHaveLength(5);
        boxes.forEach((b, i) => {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(width);
          expect(b.y + b.h).toBeLessThanOrEqual(height);
          if (i > 0) expect(b.y + b.h).toBeLessThan(boxes[i - 1].y);
        });
        expect(boxes[4].y).toBeGreaterThan(stackBoxes(look, 5, width).boxes[4].y);
      }
    }
    expect(stackBoxes("stones", 0, 300).boxes).toEqual([]);
  });

  it("follow a trail upwards, one stop each", () => {
    const { stops, height } = trailStops(7);
    expect(stops).toHaveLength(7);
    expect(stops.every((s, i) => i === 0 || s.y < stops[i - 1].y)).toBe(true);
    expect(stops[0].y).toBeLessThan(height);
    expect(trailStops(12).stops).toHaveLength(12);
  });
});

describe("a team's stage", () => {
  it("marks the leader, and the ones within a quarter of a point", () => {
    expect(stageStandings(dims(2.4, 3.9, 3.7, 2.1), ["b"])).toEqual([
      "other",
      "leader",
      "close",
      "other",
    ]);
    expect(stageStandings(dims(null, null), [])).toEqual(["other", "other"]);
  });
});

describe("a score's track", () => {
  it("fills the share of the scale the score has reached, and no more than all of it", () => {
    expect(scoreShare(1, FIVE)).toBe(0);
    expect(scoreShare(3, FIVE)).toBe(50);
    expect(scoreShare(7, FIVE)).toBe(100);
    expect(scoreShare(0, FIVE)).toBe(0);
    expect(scoreShare(3, { min: 5, max: 5 })).toBe(0);
  });

  it("notches where a band ends, and is empty without a score", () => {
    expect(bandBreaks([{ min: 1 }, { min: 2.5 }, { min: 3.7 }])).toEqual([2.5, 3.7]);
    expect(bandBreaks([])).toEqual([]);
    const { container, rerender } = render(
      <ScoreTrack score={3} range={FIVE} breaks={[2, 4]} before={5} />
    );
    const left = (sel: string) =>
      Array.from(container.querySelectorAll<HTMLElement>(sel), (e) => e.style.left);
    expect(left("[data-break]")).toEqual(["25%", "75%"]);
    expect(left('[data-series="compare"]')).toEqual(["100%"]);
    expect(container.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("50%");
    rerender(<ScoreTrack score={null} range={FIVE} />);
    expect(container.querySelector(".meter-fill")).toBeNull();
    expect(container.querySelector("[data-series]")).toBeNull();
  });
});

describe("a dimension's change", () => {
  const kinds = (c: Parameters<typeof changeMarks>[0], overTime = true) =>
    changeMarks(c, FIVE, overTime).map((m) => m.kind);

  it("shows both scores, a bar when it is notable, and an arrow only over time", () => {
    expect(kinds({ from: 3, to: 4, delta: 1, notable: true })).toEqual([
      "range",
      "move",
      "before",
      "now",
    ]);
    expect(kinds({ from: 3, to: 4, delta: 1, notable: true }, false)).toEqual([
      "range",
      "before",
      "now",
    ]);
    expect(kinds({ from: 3, to: 3.25, delta: 0.25, notable: false })).toEqual([
      "move",
      "before",
      "now",
    ]);
    // Too short a way for an arrow's head.
    expect(kinds({ from: 3, to: 3.1, delta: 0.1, notable: false })).toEqual(["before", "now"]);
  });

  it("shows the one score there is", () => {
    expect(kinds({ from: null, to: 4, delta: null, notable: false })).toEqual(["now"]);
    expect(kinds({ from: 2, to: null, delta: null, notable: false })).toEqual(["before"]);
    expect(kinds({ from: null, to: null, delta: null, notable: false })).toEqual([]);
  });
});

describe("the radar", () => {
  const LABELS = [
    "Scrum and empiricism",
    "Events that work",
    "A self-managing team",
    "Quality and Done",
    "Clearing the way",
    "Helping the Product Owner",
    "Scrum in the organisation",
    "Learning and reflection",
  ];

  it("breaks a name between words or after a hyphen, and cuts only what can't fit", () => {
    expect(wrapRadarLabel("A self-managing team")).toEqual(["A self-", "managing team"]);
    expect(wrapRadarLabel("Trust")).toEqual(["Trust"]);
    const long = wrapRadarLabel("One very long name for a dimension that never seems to end", 3);
    expect(long).toHaveLength(3);
    expect(long[2].endsWith("…")).toBe(true);
  });

  it("keeps every label inside its box, on a phone and beside the list", () => {
    for (const labels of [LABELS.slice(0, 3), LABELS, [...LABELS, ...LABELS.slice(0, 4)]]) {
      for (const width of [300, 420]) {
        const at = radarLayout(
          labels,
          labels.map((_, i) => i !== 1),
          width
        );
        expect(at.places).toHaveLength(labels.length);
        expect(at.cx - at.radius).toBeGreaterThanOrEqual(0);
        expect(at.cy + at.radius).toBeLessThanOrEqual(at.height);
        for (const p of at.places) {
          expect(p.y).toBeGreaterThan(0);
          expect(p.y).toBeLessThan(at.height);
        }
      }
    }
  });

  it("rings the highest and the lowest score, and none that two dimensions share", () => {
    const score = (...s: (number | null)[]) => ({ dimensions: dims(...s) }) as RoundScore;
    expect(extremesOf(score(3, 4.5, 2, null))).toEqual(["b", "c"]);
    expect(extremesOf(score(3, 3, 3))).toEqual([]);
    expect(extremesOf(score(4, 4, 2, 3))).toEqual(["c"]);
    expect(extremesOf(score(2, 4.001, 2, 4))).toEqual([]);
    expect(extremesOf(score(3, null))).toEqual([]);
    expect(extremesOf(score(null, null))).toEqual([]);
  });
});
