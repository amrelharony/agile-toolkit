/**
 * What the vote kit draws beside its words is worked out from the round: rings
 * on the leaders, a sticker per dot, strokes for typed counts, the number line's
 * places, the plane's pins, the slips in the ballot box, and a picture for every
 * answer of a scale or for none of them.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CountHands } from "@/app/(tools)/quick-vote/count-hands";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { choiceArt, scaleArt } from "@/components/collab/vote-room/answer-art";
import { STICKERS_MAX, Stickers, leaders } from "@/components/collab/vote-room/marks";
import {
  NumberLine,
  bucketSpan,
  numberPlace,
  numberTicks,
} from "@/components/collab/vote-room/number-line";
import { pairArt } from "@/components/collab/vote-room/pair-art";
import { PairGridBackdrop } from "@/components/collab/vote-room/pair-grid-board";
import { planePercent } from "@/components/collab/vote-room/pair-grid-results";
import { pinTurns } from "@/components/collab/vote-room/plane-pins";
import { VoteLiveCount } from "@/components/collab/vote-room/vote-live-count";
import { psychSafetyQuestionnaire } from "@/lib/psych-safety/instrument";
import { draftFromPreset, validateRoundDraft } from "@/lib/quick-vote/draft";
import { FEELINGS, QUICK_VOTE_PRESETS, type PresetId } from "@/lib/quick-vote/presets";
import { roundFor } from "@/lib/quick-vote/sheets";
import {
  numberBucketOf,
  numberBucketRange,
  numberSpan,
  numberToSteps,
  type NumberSheet,
  type NumberSpread,
} from "@/lib/realtime/vote-room/number";
import { KANO_PAIR_ANSWERS } from "@/lib/realtime/vote-room/pair";

afterEach(cleanup);

const sheet = (min: number, max: number, decimals: 0 | 1 | 2 = 0): NumberSheet => ({
  id: "guess",
  title: "How many?",
  min,
  max,
  decimals,
  unit: "",
});

describe("the ring on the leading answer", () => {
  it("goes on the highest count, and on a tie of a few", () => {
    expect(leaders([1, 0, 4, 2])).toEqual([false, false, true, false]);
    expect(leaders([4, 4, 1])).toEqual([true, true, false]);
  });

  it("goes on nothing when nobody answered or everybody ties", () => {
    expect(leaders([0, 0, 0])).toEqual([false, false, false]);
    expect(leaders([2, 2, 2, 2])).toEqual([false, false, false, false]);
    expect(leaders([])).toEqual([]);
  });
});

describe("stickers and strokes", () => {
  const stuck = (count: number, places: number) => {
    const { container } = render(<Stickers count={count} places={places} sheet />);
    return container.querySelector("[data-stickers]")!.getAttribute("data-stickers");
  };
  it("draw one sticker per dot, never more than there are places", () => {
    expect(stuck(0, 3)).toBe("0/3");
    expect(stuck(2, 3)).toBe("2/3");
    expect(stuck(8, 5)).toBe("5/5");
    expect(stuck(-1, 5)).toBe("0/5");
    expect(stuck(STICKERS_MAX, STICKERS_MAX)).toBe(`${STICKERS_MAX}/${STICKERS_MAX}`);
  });

  const strokes = (typed: string) => {
    cleanup();
    const { container } = render(
      <CountHands
        sheet={{ id: "s", title: "T", mode: "single", limit: 1, options: [{ id: "a", text: "A" }] }}
        minN={3}
        onSave={() => true}
      />
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: typed } });
    return container.querySelector("[data-strokes]")!.getAttribute("data-strokes");
  };
  it("mark a typed count, and nothing for what isn't one or is past counting", () => {
    expect(strokes("")).toBe("0");
    expect(strokes("0")).toBe("0");
    expect(strokes("12")).toBe("12");
    expect(strokes("25")).toBe("25");
    expect(strokes("26")).toBe("0");
    expect(strokes("3.5")).toBe("0");
    expect(strokes("-2")).toBe("0");
    expect(strokes("two")).toBe("0");
  });
});

describe("the number line", () => {
  const RANGES = [sheet(0, 100), sheet(1, 5), sheet(-3, 12), sheet(0, 1, 2), sheet(0, 1_000_000)];

  it("gives every answer the same width, and nothing a place off the line", () => {
    expect(numberPlace(0, sheet(0, 100))).toBeCloseTo(0.5 / 101);
    expect(numberPlace(50, sheet(0, 100))).toBeCloseTo(0.5);
    expect(numberPlace(100, sheet(0, 100))).toBeCloseTo(100.5 / 101);
    expect(numberPlace(0.5, sheet(0, 1, 1))).toBeCloseTo(0.5);
    expect(numberPlace(101, sheet(0, 100))).toBeNull();
    expect(numberPlace(-1, sheet(0, 100))).toBeNull();
    expect(numberPlace(Number.NaN, sheet(0, 100))).toBeNull();
  });

  it("covers itself with the buckets, end to end, each answer in its own", () => {
    for (const s of RANGES) {
      const spans = Array.from({ length: 10 }, (_, k) => {
        const range = numberBucketRange(k, s);
        return range && bucketSpan(range, s);
      });
      const filled = spans.filter((x) => x !== null);
      expect(filled[0][0]).toBeCloseTo(0);
      expect(filled.at(-1)![1]).toBeCloseTo(1);
      filled.slice(1).forEach((x, i) => expect(x[0]).toBeCloseTo(filled[i][1]));
      for (const v of [s.min, (s.min + s.max) / 2, s.max]) {
        const steps = numberToSteps(v, s);
        if (steps === null) continue;
        const [from, to] = spans[numberBucketOf(steps, numberSpan(s))]!;
        expect(numberPlace(v, s)).toBeGreaterThan(from);
        expect(numberPlace(v, s)).toBeLessThan(to);
      }
    }
  });

  it("letters the line with even steps inside the range, few enough for a phone", () => {
    expect(numberTicks(sheet(1, 5))).toEqual([1, 2, 3, 4, 5]);
    expect(numberTicks(sheet(0, 100))).toEqual([0, 20, 40, 60, 80, 100]);
    for (const s of RANGES) {
      const ticks = numberTicks(s);
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.length).toBeLessThan(12);
      expect(ticks.every((v) => v >= s.min && v <= s.max)).toBe(true);
      expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
    }
  });

  const SPREAD: NumberSpread = {
    min: 3,
    q1: 5,
    q3: 12,
    max: 20,
    histogram: [3, 2, 1, 0, 0, 0, 0, 0, 0, 0],
  };
  const line = (spread: NumberSpread | null, realAnswer?: number | null) => {
    const { container } = render(
      <NumberLine
        sheet={sheet(0, 100)}
        revealed={{ count: 6, median: 8, spread }}
        realAnswer={realAnswer}
      />
    );
    return (mark: string) => container.querySelector<HTMLElement>(`[data-${mark}]`);
  };
  /** The share of the line a mark is set to, from its `calc(…% - …px)`. */
  const placed = (el: HTMLElement | null) => parseFloat(el!.style.left.replace("calc(", "")) / 100;

  it("puts the median, the middle half and the real answer on their values", () => {
    const mark = line(SPREAD, 11);
    expect(placed(mark("median"))).toBeCloseTo(8.5 / 101);
    expect(placed(mark("middle-half"))).toBeCloseTo(5.5 / 101);
    expect(parseFloat(mark("middle-half")!.style.width.replace("calc(", ""))).toBeCloseTo(
      (100 * 7) / 101
    );
    expect(placed(mark("real-answer"))).toBeCloseTo(11.5 / 101);
  });

  it("leaves out a real answer off the line, and one nobody typed", () => {
    expect(line(SPREAD, 140)("real-answer")).toBeNull();
    expect(line(SPREAD, null)("real-answer")).toBeNull();
    expect(line(SPREAD)("real-answer")).toBeNull();
  });

  it("shows only the median while the spread is kept back", () => {
    const mark = line(null, 11);
    expect(mark("median")).not.toBeNull();
    expect(mark("middle-half")).toBeNull();
    expect(mark("real-answer")).toBeNull();
  });
});

describe("pins on the plane", () => {
  it("stand on the average, from one end of the scale to the other", () => {
    const [low, high] = [planePercent(0, 5), planePercent(4, 5)];
    expect(low).toBeGreaterThan(0);
    expect(high).toBeLessThan(100);
    expect(planePercent(2, 5)).toBeCloseTo((low + high) / 2);
    expect(planePercent(0.5, 2)).toBeCloseTo(50);
    expect(planePercent(1, 5) - low).toBeCloseTo((high - low) / 4);
  });

  /** A head's middle, in pixels from the bottom left of a phone's plane. */
  const heads = (spots: { x: number; y: number }[]) =>
    pinTurns(spots).map(({ turn, stem }, i) => {
      const a = (turn * Math.PI) / 180;
      return [spots[i].x * 2.3 + Math.sin(a) * stem, spots[i].y * 2.3 + Math.cos(a) * stem];
    });

  it("stand upright alone, and apart when several share a spot", () => {
    expect(pinTurns([])).toEqual([]);
    expect(pinTurns([{ x: 50, y: 50 }])).toEqual([{ turn: 0, stem: 23 }]);
    const many = heads(Array.from({ length: 8 }, () => ({ x: 50, y: 50 })));
    many.forEach(([x, y], i) =>
      many
        .slice(i + 1)
        .forEach(([ox, oy]) => expect(Math.hypot(ox - x, oy - y)).toBeGreaterThanOrEqual(26))
    );
  });

  it("keep their heads on the plane at its edges", () => {
    const spots = [16, 84].flatMap((x) => [16, 84].flatMap((y) => [0, 1].map(() => ({ x, y }))));
    for (const [x, y] of heads(spots)) {
      expect(Math.min(x, y)).toBeGreaterThan(8);
      expect(Math.max(x, y)).toBeLessThan(222);
    }
  });
});

describe("the picture under the pins", () => {
  it("stays on paper, as pen lines", () => {
    const { container } = render(<PairGridBackdrop backdrop="mountain" />);
    const picture = container.querySelector("[data-ink]");
    expect(picture).not.toBeNull();
    // InkArt `prints`: globals.css hides every other drawing on paper.
    expect(picture?.getAttribute("data-paper")).toBe("lines");
  });
});

describe("the slips in the ballot box", () => {
  const box = (ballots: number, present: number, phase: "open" | "revealed" = "open") => {
    const { container } = render(
      <LiveAnnouncerProvider>
        <VoteLiveCount ballots={ballots} present={present} minN={3} phase={phase} />
      </LiveAnnouncerProvider>
    );
    return container;
  };
  const answersIn = (c: HTMLElement) =>
    c.querySelector("[data-answers-in]")?.getAttribute("data-answers-in");
  const tallies = (c: HTMLElement) =>
    Array.from(c.querySelectorAll("[data-tally]"), (x) => x.getAttribute("data-tally"));

  it("has a place for everyone in the room, or for the number results need", () => {
    expect(answersIn(box(0, 1))).toBe("0/3");
    expect(answersIn(box(2, 9))).toBe("2/9");
    expect(answersIn(box(4, 2))).toBe("4/4");
    expect(answersIn(box(5, 9, "revealed"))).toBe("5/5");
    expect(answersIn(box(0, 0, "revealed"))).toBeUndefined();
  });

  it("splits the slips at the number that lets the results show", () => {
    expect(tallies(box(2, 9))).toEqual(["2/3", "0/6"]);
    expect(tallies(box(4, 9))).toEqual(["3/3", "1/6"]);
  });

  it("turns into a tube in a full room, with the flag at the same number", () => {
    const c = box(14, 30);
    expect(tallies(c)).toEqual([]);
    expect(parseFloat(c.querySelector<HTMLElement>(".meter-fill")!.style.width)).toBeCloseTo(
      1400 / 30
    );
    const flag = c.querySelector<HTMLElement>("[data-answers-in] svg")!;
    expect(parseFloat(flag.style.left.replace("calc(", ""))).toBeCloseTo(10);
  });
});

describe("a picture for each answer", () => {
  const TYPED = { optionsText: "Pizza\nSushi\nTacos", itemsText: "One\nTwo" };
  const PICTURED: PresetId[] = [
    "fist-of-five",
    "roman",
    "confidence",
    "roti",
    "consent",
    "elmo",
    "esvp",
    "safety-check",
    "feelings",
  ];
  const roundOf = (id: PresetId, extra: Record<string, unknown> = {}) => {
    const preset = QUICK_VOTE_PRESETS.find((p) => p.id === id)!;
    const checked = validateRoundDraft({ ...draftFromPreset(preset), ...extra });
    if (!checked.ok) throw new Error(`${id}: ${JSON.stringify(checked)}`);
    return roundFor(checked.values);
  };
  const artOf = (id: PresetId, extra?: Record<string, unknown>) => {
    const round = roundOf(id, extra);
    if (round.kind === "scale") {
      const { id: sheetId, scale } = round.questionnaire;
      return { art: scaleArt(sheetId, scale), steps: scale.points.length };
    }
    if (round.kind === "choice")
      return { art: choiceArt(round.sheet), steps: round.sheet.options.length };
    return { art: null, steps: 0 };
  };

  it("covers every step of the formats it knows, each with its own", () => {
    for (const id of PICTURED) {
      const { art, steps } = artOf(id);
      expect(art, id).toHaveLength(steps);
      expect(new Set(art).size, id).toBe(steps);
    }
  });

  it("gives each core feeling the face of its own name", () => {
    expect(artOf("feelings").art!.map((a) => a.name)).toEqual(
      FEELINGS.map((f) => f.core.toLowerCase())
    );
  });

  it("holds up as many fingers as the step is worth", () => {
    expect(artOf("fist-of-five").art!.map((a) => a.name)).toEqual(
      [0, 1, 2, 3, 4, 5].map((n) => expect.stringMatching(new RegExp(`${n}$`)))
    );
    // Confidence starts at one.
    expect(artOf("confidence").art![0]).toBe(artOf("fist-of-five").art![1]);
  });

  it("has none for the host's own words, nor for a feeling's finer ones", () => {
    expect(artOf("poll", { optionsText: TYPED.optionsText }).art).toBeNull();
    expect(artOf("dots", { optionsText: TYPED.optionsText }).art).toBeNull();
    expect(artOf("custom-scale").art).toBeNull();
    expect(artOf("perfection").art).toBeNull();
    expect(
      choiceArt({ id: "qv:feelings", options: [{ text: "Joyful" }, { text: "Proud" }] })
    ).toBeNull();
  });

  it("has none for statements worded both ways, where a smile could lie", () => {
    const { id, scale } = psychSafetyQuestionnaire();
    expect(scaleArt(id, scale)).toBeNull();
  });

  it("gives Kano's five answers faces, for those words only", () => {
    expect(pairArt(KANO_PAIR_ANSWERS)).toHaveLength(KANO_PAIR_ANSWERS.length);
    expect(pairArt(["Low", "High"])).toBeNull();
    expect(pairArt([...KANO_PAIR_ANSWERS].reverse())).toBeNull();
  });
});
