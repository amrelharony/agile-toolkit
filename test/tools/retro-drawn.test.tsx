import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  ActionFlag,
  FACT_ART,
  PhaseStop,
  columnPicture,
  columnPictures,
} from "@/app/(tools)/retro/components/retro-art";
import { coffeeTop } from "@/app/(tools)/retro/components/coffee-cup";
import {
  RecorderStrip,
  dayTrace,
  downAt,
  lowestDay,
  moodDownAt,
  traceLines,
} from "@/app/(tools)/retro/components/recorder-strip";
import { SurpriseDice, faceOf } from "@/app/(tools)/retro/components/surprise-dice";
import { TeamRosette, rosette } from "@/app/(tools)/retro/components/team-rosette";
import { THUMBS_SHOWN, ThumbRows, thumbRows } from "@/app/(tools)/retro/components/thumb-rows";
import { CelebrationGridSummary } from "@/components/retro/celebration-grid-summary";
import { columnPaint, columnTone } from "@/components/retro/column-paper";
import { formatPicture, ownBoard } from "@/components/retro/retro-formats/format-art";
import { OwnerBadge } from "@/components/retro/owner-badge";
import { VOTE_DOTS, VoteDots, VoteStrip } from "@/components/retro/vote-dots";
import {
  OVERALL_RETRO_FORMAT,
  RETRO_COLUMN_PALETTE,
  retroFormats,
} from "@/lib/constants/retro-formats";
import type { MoodPoint, PlacedMoment } from "@/lib/retro/seismograph";
import type { RetroCard } from "@/lib/stores/workspace-types";

/** The retro's drawings say how many, how far and which: exactly, at nothing and past the top too. */

afterEach(cleanup);

const drawn = (ui: React.ReactElement, name: string) =>
  render(ui).container.querySelector(`[data-${name}]`)?.getAttribute(`data-${name}`) ?? null;

describe("formats and columns", () => {
  it("draws every ready-made format, and every column in it, its own way", () => {
    const formats = [...retroFormats, OVERALL_RETRO_FORMAT];
    expect(new Set(formats.map((f) => formatPicture(f).name)).size).toBe(formats.length);
    for (const format of formats) {
      const pictures = columnPictures(format.columns);
      expect(pictures, format.id).not.toBeNull();
      const names = Object.values(pictures!).map((p) => p.name);
      expect(new Set(names).size, format.id).toBe(format.columns.length);
    }
  });

  it("draws a team's own format as a board with as many columns", () => {
    const own = (n: number) => ({
      id: "custom-1",
      columns: Array.from({ length: n }, (_, i) => ({
        key: `c${i}`,
        label: `${i}`,
        color: "",
        icon: "",
      })),
    });
    expect(formatPicture(own(4)).name).toBe("own-board-4");
    expect(columnPictures(own(4).columns)).toBeNull();
    expect(columnPicture("constructor")).toBeNull();
    // Never none, and never more than there are colours for.
    expect(ownBoard(0).name).toBe("own-board-1");
    expect(ownBoard(40).name).toBe(`own-board-${RETRO_COLUMN_PALETTE.length}`);
  });

  it("paints each colour of the palette with a pigment of its own", () => {
    const tones = RETRO_COLUMN_PALETTE.map((color) => columnTone(color));
    expect(tones).not.toContain(undefined);
    expect(new Set(tones).size).toBe(RETRO_COLUMN_PALETTE.length);
    // A colour from somewhere else paints itself.
    expect(columnTone("#123456")).toBeUndefined();
    expect(columnPaint("#123456")).toBe("#123456");
  });

  it("has a picture for every fact", () => {
    expect(Object.values(FACT_ART).every(Boolean)).toBe(true);
  });
});

describe("phases", () => {
  it("ticks the phases that are over and no other", () => {
    const { container } = render(
      <>
        {(["write", "vote", "discuss", "actions"] as const).map((phase) => (
          <PhaseStop key={phase} phase={phase} current="discuss" />
        ))}
      </>
    );
    const ticked = Array.from(container.querySelectorAll("[data-phase-stop]")).map(
      (stop) => stop.querySelector("[data-chosen]") !== null
    );
    expect(ticked).toEqual([true, true, false, false]);
  });
});

describe("votes", () => {
  it("sticks one dot a vote on a card, up to as many as fit", () => {
    expect(drawn(<VoteDots votes={0} />, "vote-dots")).toBeNull();
    cleanup();
    expect(drawn(<VoteDots votes={3} />, "vote-dots")).toBe("3/3");
    cleanup();
    expect(drawn(<VoteDots votes={40} />, "vote-dots")).toBe(`${VOTE_DOTS}/${VOTE_DOTS}`);
  });

  it("tells the voter's own dots from the others'", () => {
    expect(drawn(<VoteDots votes={3} mine={1} />, "vote-dots")).toBe("1/3");
    cleanup();
    expect(drawn(<VoteDots votes={3} mine={0} />, "vote-dots")).toBe("0/3");
    cleanup();
    expect(drawn(<VoteDots votes={2} mine={9} />, "vote-dots")).toBe("2/2");
  });

  // High contrast draws no paint: a solid shape there says what paint says elsewhere.
  const solid = (ui: React.ReactElement) => {
    cleanup();
    return Array.from(render(ui).container.querySelectorAll("path")).filter((path) =>
      path.getAttribute("class")?.includes("[.hc_&]:inline")
    ).length;
  };

  it("fills the voter's own dots and a planted flag in high contrast, and nothing else", () => {
    expect(solid(<VoteDots votes={3} mine={1} />)).toBe(1);
    expect(solid(<VoteDots votes={3} mine={0} />)).toBe(0);
    // Out of the vote every dot is the same, so none stands out.
    expect(solid(<VoteDots votes={3} />)).toBe(0);
    expect(solid(<ActionFlag on />)).toBe(1);
    expect(solid(<ActionFlag on={false} />)).toBe(0);
  });

  it("leaves a dotted place on the strip for each vote that is spent", () => {
    const { container } = render(<VoteStrip left={2} of={5} />);
    expect(container.querySelector("[data-votes-left]")).toHaveAttribute("data-votes-left", "2/5");
    expect(container.querySelectorAll("[stroke-dasharray]")).toHaveLength(3);
    cleanup();
    expect(drawn(<VoteStrip left={9} of={5} />, "votes-left")).toBe("5/5");
    cleanup();
    expect(drawn(<VoteStrip left={-1} of={3} />, "votes-left")).toBe("0/3");
  });

  it("draws a hand for each thumb, and a share of them once a room is large", () => {
    expect(thumbRows({ keep: 0, move: 0 })).toEqual({ keep: 0, move: 0 });
    expect(thumbRows({ keep: 1, move: 3 })).toEqual({ keep: 1, move: 3 });
    expect(thumbRows({ keep: 3, move: 14 })).toEqual({ keep: 2, move: 7 });
    // One voice against a crowd is still there.
    const crowd = thumbRows({ keep: 1, move: 60 });
    expect(crowd).toEqual({ keep: 1, move: THUMBS_SHOWN });
    expect(thumbRows({ keep: Number.NaN, move: -2 })).toEqual({ keep: 0, move: 0 });
  });

  it("lays both sides' hands at the same distance, so the longer row is the bigger vote", () => {
    for (const votes of [
      { keep: 2, move: 3 },
      { keep: 2, move: 9 },
    ]) {
      cleanup();
      const { container } = render(<ThumbRows {...votes} />);
      const laps = Array.from(container.querySelectorAll("[data-hand]")).flatMap(
        (hand) => hand.getAttribute("class")?.match(/-ml-\S+/g) ?? []
      );
      expect(laps).toHaveLength(votes.keep + votes.move - 2);
      expect(new Set(laps).size).toBe(1);
    }
  });
});

describe("Lean Coffee's cup", () => {
  it("empties evenly with the time, and never below the foot or over the brim", () => {
    const [full, half, empty] = [1, 0.5, 0].map(coffeeTop);
    expect(full).toBeLessThan(half);
    expect(half - full).toBeCloseTo(empty - half, 0);
    expect(coffeeTop(1.7)).toBe(full);
    expect(coffeeTop(-1)).toBe(empty);
    expect(coffeeTop(Number.NaN)).toBe(empty);
  });
});

describe("the seismograph's recorder", () => {
  const at = (day: number, band: PlacedMoment["band"]) => ({ id: `${day}${band}`, day, band });
  const placed = [
    at(4, "lows"),
    at(0, "steady"),
    at(2, "highs"),
    at(3, "lows"),
    at(4, "steady"),
  ] as PlacedMoment[];

  it("runs through each day's cards, by the middle of them", () => {
    expect(dayTrace({ placed })).toEqual([
      { day: 0, lane: 2 },
      { day: 2, lane: 3 },
      { day: 3, lane: 1 },
      { day: 4, lane: 1.5 },
    ]);
    expect([3, 2, 1].map(downAt).map((n) => Math.round(n * 180))).toEqual([30, 90, 150]);
  });

  it("inks days in a row and only dots across the days nobody wrote about", () => {
    const { inked, dotted } = traceLines(dayTrace({ placed }), 10);
    expect(inked.match(/M/g)).toHaveLength(2);
    expect(dotted).toBe("M0 50L20 16.7");
    expect(traceLines([], 10)).toEqual({ inked: "", dotted: "" });
    // One day is a dot of the chart's own, with nothing to join.
    expect(traceLines([{ day: 0, lane: 2 }], 0)).toEqual({ inked: "", dotted: "" });
  });

  it("points the needle at the last day with a card, and has none on a blank strip", () => {
    const strip = (trace: ReturnType<typeof dayTrace>) =>
      drawn(
        <RecorderStrip trace={trace} lastDay={10}>
          <i />
        </RecorderStrip>,
        "needle"
      );
    expect(strip(dayTrace({ placed }))).toBe("4:1.5");
    cleanup();
    expect(strip([])).toBeNull();
  });

  it("rings the lowest day only when one day is the lowest", () => {
    const mood = (...averages: number[]) =>
      averages.map((average, day) => ({ day, average })) as MoodPoint[];
    expect(lowestDay(mood(4, 1.8, 3))?.day).toBe(1);
    expect(lowestDay(mood(2, 4, 2))).toBeNull();
    expect(lowestDay(mood(2))).toBeNull();
    expect(lowestDay([])).toBeNull();
    expect([5, 3, 1].map(moodDownAt)).toEqual([0, 0.5, 1]);
  });
});

describe("the Celebration Grid", () => {
  const GRID = retroFormats.find((f) => f.id === "celebration-grid")!;
  let n = 0;
  const cards = (columnKey: string, count: number): RetroCard[] =>
    Array.from({ length: count }, () => ({
      id: `g${n++}`,
      columnKey,
      text: "A card",
      votes: 0,
      groupedWith: null,
      isActionItem: false,
      assignee: "",
      discussing: false,
    }));

  it("lays out a cell's cards one by one, up to a dozen, and none for none", () => {
    const { container } = render(
      <CelebrationGridSummary
        board={{
          format: GRID,
          cards: [...cards("experiment-worked", 3), ...cards("practice-worked", 30)],
        }}
      />
    );
    const tallies = Array.from(container.querySelectorAll("[data-tally]")).map((t) =>
      t.getAttribute("data-tally")
    );
    expect(tallies).toEqual(["0/0", "0/0", "3/3", "0/0", "12/12", "0/0"]);
  });
});

describe("themes several teams share", () => {
  const TEAMS = ["Checkout", "Payments", "Data", "Search"];

  it("draws a ring for each team that raised it and a dotted one for each that didn't", () => {
    const { container } = render(<TeamRosette raised={["Payments", "Data"]} teams={TEAMS} />);
    expect(container.querySelector("[data-rosette]")).toHaveAttribute("data-rosette", "2/4");
    expect(container.querySelectorAll("circle")).toHaveLength(2);
    expect(Array.from(container.querySelectorAll("text"), (t) => t.textContent)).toEqual([
      "P",
      "D",
    ]);
  });

  it("tells Team A from Team B", () => {
    const teams = ["Team A", "Team B", "Team C"];
    const { container } = render(<TeamRosette raised={teams} teams={teams} />);
    expect(Array.from(container.querySelectorAll("text"), (t) => t.textContent)).toEqual([
      "A",
      "B",
      "C",
    ]);
  });

  it("keeps every ring on the middle, and inside the picture, for any number of teams", () => {
    for (let raised = 2; raised <= 12; raised++) {
      const { r, spot, rings, out } = rosette(raised, 12 - raised);
      expect(rings).toHaveLength(raised);
      for (const { x, y } of rings) {
        const far = Math.hypot(x - 40, y - 40);
        expect(far).toBeLessThan(r + spot);
        expect(far + r).toBeLessThan(31);
      }
      for (const { x, y } of out) expect(Math.hypot(x - 40, y - 40)).toBeLessThan(36);
    }
  });
});

describe("the small ones", () => {
  it("throws the same dice for the same plan", () => {
    expect(faceOf("starfish")).toBe(faceOf("starfish"));
    for (const words of ["", "4ls", "sailboat", "q-7a-7"]) {
      expect(faceOf(words)).toBeGreaterThanOrEqual(1);
      expect(faceOf(words)).toBeLessThanOrEqual(6);
    }
    expect(drawn(<SurpriseDice faces={[5, 2]} />, "dice")).toBe("5+2");
  });

  it("takes initials from the name, not from a role in brackets", () => {
    const initials = (name: string) => {
      cleanup();
      return render(<OwnerBadge name={name} />).container.textContent;
    };
    expect(initials("Priya (PM)")).toBe("P");
    expect(initials("Priya Shah (QA)")).toBe("PS");
    expect(initials("Omar")).toBe("O");
    expect(initials("(nobody)")).not.toBe("");
  });
});
