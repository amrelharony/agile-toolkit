/**
 * The assessment engine's views (components/assessments, components/charts/
 * radar-figure): the shared radar, the bars, the statement table, the
 * results, the trend, the comparison and the check picker, each with its
 * accessible name and its table, bands in words, thin statements withheld.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  RADAR_AXES,
  RadarFigure,
  radarFits,
  radarLabelPlacement,
  wrapRadarLabel,
} from "@/components/charts/radar-figure";
import { CHART_COLORS } from "@/components/charts/chart-theme";
import { AssessmentResults, leadingText, resultsSummary } from "@/components/assessments/results";
import { DimensionBars } from "@/components/assessments/dimension-bars";
import { ItemTable, itemTableOf } from "@/components/assessments/item-table";
import {
  AssessmentTrend,
  TOO_FEW_FOR_DIRECTION,
  lineLook,
  lineWidth,
  trendDirections,
} from "@/components/assessments/assessment-trend";
import { RoundCompare, compareTableOf } from "@/components/assessments/round-compare";
import {
  InstrumentPicker,
  LIVE_PICKER_REASON,
  aloneOnRow,
  useLoadedInstruments,
} from "@/components/assessments/instrument-picker";
import { scoreRound, trendOf, type RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { check, every, teamRound } from "../team-assessments/fixtures";
import { SAMPLE, countsFrom, round, sampleCopy, sheetAll } from "./fixtures";

afterEach(cleanup);

const scoreOf = (inst: AssessmentInstrument, r: AssessmentRound): RoundScore => scoreRound(inst, r);

/** `n` people all at point index `i` on every statement. */
const roundAt = (n: number, i: number, o: Partial<AssessmentRound> = {}) =>
  round({
    responses: n,
    counts: countsFrom(
      SAMPLE,
      Array.from({ length: n }, () => sheetAll(SAMPLE, i))
    ),
    ...o,
  });

const table = () => {
  fireEvent.click(screen.getByRole("button", { name: /View as table/ }));
  return screen.getByRole("table");
};

describe("RadarFigure", () => {
  const axes = [
    { id: "a", label: "Shared focus" },
    { id: "b", label: "Helping each other" },
    { id: "c", label: "Steady pace" },
  ];

  it("draws 3 to 12 axes, and nothing outside that", () => {
    expect(RADAR_AXES).toEqual({ min: 3, max: 12 });
    expect([2, 3, 12, 13].map(radarFits)).toEqual([false, true, true, false]);
    const { container } = render(
      <RadarFigure
        label="Scores"
        axes={axes.slice(0, 2)}
        range={{ min: 1, max: 5 }}
        series={[{ label: "This round", values: [3, 4] }]}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("is a named figure with a summary and a table, the drawing hidden", () => {
    render(
      <RadarFigure
        label="Scores by dimension"
        axes={axes}
        range={{ min: 1, max: 5 }}
        series={[
          { label: "This round", values: [2.5, 4, null] },
          { label: "Previous round", values: [3, 3.5, 3] },
        ]}
      />
    );
    const figure = screen.getByRole("figure", { name: "Scores by dimension" });
    expect(figure).toHaveAccessibleDescription(
      "This round, of 5: Shared focus 2.5, Helping each other 4, Steady pace no score. The dashed line is previous round."
    );
    expect(screen.getByTestId("radar-figure")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector('[data-series="current"]')).not.toBeNull();
    expect(document.querySelector('[data-series="compare"]')).not.toBeNull();
    // The axis without a score says so beside its spoke.
    expect(document.querySelector('[data-axis="c"]')?.textContent).toContain("no score");
    const t = table();
    expect(
      within(t)
        .getAllByRole("columnheader")
        .map((c) => c.textContent)
    ).toEqual(["Dimension", "This round", "Previous round"]);
    expect(within(t).getByRole("rowheader", { name: "Steady pace" })).toBeInTheDocument();
  });

  it("wraps long labels onto three short lines and grows them away from the spoke", () => {
    expect(wrapRadarLabel("Helping each other")).toEqual(["Helping each", "other"]);
    const long = wrapRadarLabel("A very long dimension label that keeps on going");
    expect(long).toHaveLength(3);
    expect(long[2].endsWith("…")).toBe(true);
    const top = radarLabelPlacement(0, 6, "Shared focus", true);
    expect(top.anchor).toBe("middle");
    expect(radarLabelPlacement(1, 6, "Shared focus", true).anchor).toBe("start");
    expect(radarLabelPlacement(5, 6, "Shared focus", true).anchor).toBe("end");
    expect(radarLabelPlacement(0, 6, "Shared focus", false).lines.at(-1)).toBe("no score");
  });
});

describe("AssessmentResults", () => {
  it("draws the radar from 3 scored dimensions, with each band in words", () => {
    const score = scoreOf(SAMPLE, roundAt(5, 3));
    render(<AssessmentResults instrument={SAMPLE} score={score} />);
    expect(screen.getByText("5 people answered; totals only, nothing per person.")).toBeVisible();
    expect(screen.getByRole("figure", { name: "Scores by dimension" })).toBeInTheDocument();
    expect(screen.getByTestId("radar-figure")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "What each dimension says" });
    // Point index 3 is "Mostly" (4): focus-split is reversed, so focus scores 3.
    expect(within(list).getByText("3 of 5, Finding it")).toBeInTheDocument();
    expect(within(list).getAllByText("4 of 5, Strong")).toHaveLength(1);
    expect(screen.getByText(/^Overall: /)).toBeInTheDocument();
  });

  it("names the statements that keep a dimension out of its band", async () => {
    const fluency = await check("fluency-zones");
    const r = teamRound(fluency, { ...every(fluency, 3), delivering: 4 });
    r.counts["delivering-3"] = [0, 5, 5, 0];
    const { rerender } = render(
      <AssessmentResults instrument={fluency} score={scoreOf(fluency, r)} />
    );
    const list = screen.getByRole("list", { name: "What each dimension says" });
    const said = () =>
      within(list)
        .getAllByRole("listitem")
        .flatMap((li) => /Lowest: .*/.exec(li.textContent ?? "") ?? []);
    expect(said()).toEqual(["Lowest: “Our code stays easy to change as it grows.”"]);
    r.counts["delivering-2"] = [0, 4, 6, 0];
    rerender(<AssessmentResults instrument={fluency} score={scoreOf(fluency, r)} />);
    expect(said()).toEqual([
      "Lowest: “Our code stays easy to change as it grows.” and “Few bugs reach the people who use our product.”",
    ]);
  });

  it("draws bars when fewer than 3 dimensions score", () => {
    const r = roundAt(5, 3);
    const counts = { ...r.counts };
    delete counts["pace-steady"];
    delete counts["pace-rush"];
    const score = scoreOf(SAMPLE, { ...r, counts });
    render(<AssessmentResults instrument={SAMPLE} score={score} />);
    expect(screen.queryByTestId("radar-figure")).toBeNull();
    expect(screen.getByTestId("dimension-bars")).toBeInTheDocument();
    expect(screen.getByText("Too few answers to score")).toBeInTheDocument();
    expect(resultsSummary(score)).toContain("1 dimension has too few answers to score.");
  });

  it("names no highest and lowest when every dimension scores the same", () => {
    const score = scoreOf(SAMPLE, roundAt(5, 3));
    const same = (n: number) => ({
      ...score,
      dimensions: score.dimensions.map((d, i) => ({
        ...score.dimensions[0],
        id: d.id,
        label: d.label,
        score: i < n ? 3 : null,
      })),
    });
    expect(resultsSummary(same(3))).toMatch(/^All 3 score the same: 3 of 5( \(.+\))?\.$/);
    expect(resultsSummary(same(2))).toMatch(/^Both score the same: 3 of 5/);
    expect(resultsSummary(score)).toMatch(/^Highest: .+ Lowest: /);
  });

  it("shows only the count below the round's minimum", () => {
    const score = scoreOf(SAMPLE, roundAt(5, 3, { minN: 6 }));
    render(<AssessmentResults instrument={SAMPLE} score={score} />);
    expect(screen.getByText("Fewer than 6 answered, so no results show.")).toBeInTheDocument();
    expect(screen.queryByRole("figure")).toBeNull();
    expect(screen.queryByTestId("assessment-item-table")).toBeNull();
  });

  it("says when questions changed since the round, and names the profile's leader", () => {
    const inst = { ...sampleCopy(), scoring: { kind: "profile" as const } };
    const score = scoreRound(inst, { ...roundAt(5, 3), version: 1 });
    expect(score.versionDiffers).toBe(true);
    render(<AssessmentResults instrument={inst} score={score} self />);
    expect(screen.getByText("Some questions changed since this round.")).toBeInTheDocument();
    expect(screen.queryByText(/people answered/)).toBeNull();
    expect(leadingText(score)).toMatch(/^Most like: /);
    expect(screen.getByText(leadingText(score) as string)).toBeInTheDocument();
  });

  it("dashes the compared round and names its biggest change", () => {
    const before = scoreOf(SAMPLE, roundAt(5, 1));
    const now = scoreOf(SAMPLE, roundAt(5, 3));
    render(
      <AssessmentResults
        instrument={SAMPLE}
        score={now}
        compare={{ score: before, label: "Previous round" }}
      />
    );
    expect(document.querySelector('[data-series="compare"]')).not.toBeNull();
    expect(resultsSummary(now, { score: before, label: "Previous round" })).toMatch(
      /Against previous round, the biggest change is .+: up 2\./
    );
  });
});

describe("DimensionBars", () => {
  it("is a named figure with its table and a dashed mark for the compared round", () => {
    const now = scoreOf(SAMPLE, roundAt(5, 3));
    const before = scoreOf(SAMPLE, roundAt(5, 2));
    render(
      <DimensionBars
        label="Scores by dimension"
        dimensions={now.dimensions}
        range={now.range}
        compare={before.dimensions}
        summary="Two dimensions."
        table={{ columns: ["Dimension", "Score"], rows: [["Shared focus", "3"]] }}
      />
    );
    expect(screen.getByRole("figure", { name: "Scores by dimension" })).toHaveAccessibleDescription(
      "Two dimensions."
    );
    expect(document.querySelectorAll('[data-series="compare"]')).toHaveLength(3);
    expect(within(table()).getByRole("rowheader", { name: "Shared focus" })).toBeInTheDocument();
  });
});

describe("ItemTable", () => {
  it("collapses the statements, and a thin one says fewer than minN answered", () => {
    const r = roundAt(5, 3);
    const counts = { ...r.counts, "help-offer": [0, 0, 1, 1, 0] };
    const score = scoreOf(SAMPLE, { ...r, counts });
    render(<ItemTable instrument={SAMPLE} score={score} />);
    const details = screen.getByTestId("assessment-item-table");
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Each statement (6)")).toBeInTheDocument();
    const rows = itemTableOf(SAMPLE, score).rows;
    expect(rows.find((row) => row[0] === "People offer help before anyone asks.")).toEqual([
      "People offer help before anyone asks.",
      "Helping each other",
      "Fewer than 3 answered",
      2,
    ]);
    expect(rows[1][0]).toBe(
      "Our work pulls us in too many directions at once. (scored the other way)"
    );
    expect(within(details).getByRole("table")).toBeInTheDocument();
  });
});

describe("AssessmentTrend", () => {
  const dated = (day: string, i: number, n = 5) =>
    roundAt(n, i, { id: `asmt_${day}`, date: day, createdAt: `${day}T09:00:00.000Z` });

  it("asks for one more round with only one", () => {
    render(<AssessmentTrend instrument={SAMPLE} rounds={[dated("2026-11-02", 3)]} />);
    expect(screen.getByRole("status")).toHaveTextContent("Save 1 more round to see it over time.");
    expect(screen.queryByRole("figure")).toBeNull();
  });

  it("draws from 2 rounds but calls no direction before 6", () => {
    render(
      <AssessmentTrend
        instrument={SAMPLE}
        rounds={[dated("2026-11-02", 2), dated("2026-11-09", 3)]}
      />
    );
    const figure = screen.getByRole("figure", { name: "Scores over time" });
    expect(figure).toHaveAccessibleDescription(`2 rounds so far. ${TOO_FEW_FOR_DIRECTION}`);
    const t = table();
    expect(
      within(t)
        .getAllByRole("rowheader")
        .map((c) => c.textContent)
    ).toEqual(["2 Nov 2026", "9 Nov 2026"]);
  });

  it("gives each of eight dimensions a line of its own look", () => {
    const looks = Array.from({ length: 8 }, (_, i) => lineLook(i));
    // The seventh chart colour is a darker first: not one a line may take undashed.
    expect(looks.filter((l) => l.color === CHART_COLORS[6])).toEqual([]);
    expect(new Set(looks.map((l) => `${l.color} ${l.dash ?? "solid"}`)).size).toBe(8);
  });

  it("shows a line on both sides of the one that runs over it", () => {
    const at = (dims: Record<string, number | null>) => ({ dims }) as never;
    const ids = ["a", "b", "c"];
    const widths = (...points: Record<string, number | null>[]) =>
      ids.map((_, i) => lineWidth(points.map(at), ids, i));
    expect(widths({ a: 3, b: 3, c: 1 }, { a: 4, b: 4, c: 4 })).toEqual([6, 2, 2]);
    expect(widths({ a: 3, b: 3, c: 3 }, { a: 4, b: 4, c: 4 })).toEqual([10, 6, 2]);
    // Lines that only cross, or have no score, hide nothing.
    expect(widths({ a: 3, b: 3, c: null }, { a: 4, b: 2, c: null })).toEqual([2, 2, 2]);
  });

  it("calls a direction from 6 rounds, a notable change only", () => {
    const days = ["01", "02", "03", "04", "05", "06"].map((d) => `2026-10-${d}`);
    // Everyone at the same point: focus and pace each hold a reversed
    // statement, so only Helping each other moves (2, then 4).
    const rounds = days.map((d, k) => dated(d, k < 3 ? 1 : 3));
    const dirs = trendDirections(SAMPLE, trendOf(SAMPLE, rounds));
    expect(dirs.map((d) => d.direction)).toEqual(["steady", "rising", "steady"]);
    expect(dirs[1].delta).toBe(2);
    expect(
      trendDirections(SAMPLE, trendOf(SAMPLE, rounds.slice(0, 5))).map((d) => d.direction)
    ).toEqual([null, null, null]);
    const steady = days.map((d) => dated(d, 2));
    expect(trendDirections(SAMPLE, trendOf(SAMPLE, steady)).map((d) => d.direction)).toEqual([
      "steady",
      "steady",
      "steady",
    ]);
    render(<AssessmentTrend instrument={SAMPLE} rounds={rounds} />);
    expect(screen.getByRole("figure", { name: "Scores over time" })).toHaveAccessibleDescription(
      "Over 6 rounds: Shared focus steady, Helping each other rising (up 2), Steady pace steady."
    );
  });
});

describe("RoundCompare", () => {
  it("reads each change in words and marks a notable one with a word", () => {
    const before = scoreOf(SAMPLE, roundAt(5, 2));
    const now = scoreOf(SAMPLE, roundAt(5, 3));
    const from = { score: before, label: "Previous round" };
    const to = { score: now, label: "This round" };
    render(<RoundCompare from={from} to={to} />);
    expect(screen.getByText("1 notable change against previous round.")).toBeInTheDocument();
    const t = screen.getByRole("table");
    expect(
      within(t)
        .getAllByRole("columnheader")
        .map((c) => c.textContent)
    ).toEqual(["Dimension", "Previous round", "This round", "Change"]);
    expect(compareTableOf(from, to).rows[1]).toEqual([
      "Helping each other",
      "3",
      "4",
      "up 1. Notable change",
    ]);
    expect(compareTableOf(to, from, "Views differ").rows[1][3]).toBe("down 1. Views differ");
  });

  it("says when nothing notable changed", () => {
    const a = scoreOf(SAMPLE, roundAt(5, 3));
    render(
      <RoundCompare
        from={{ score: a, label: "Stakeholders" }}
        to={{ score: a, label: "The team" }}
        notableWord="Views differ"
      />
    );
    expect(screen.getByText("No notable change against stakeholders.")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByText("no change")).toHaveLength(3);
  });
});

describe("InstrumentPicker", () => {
  it("sets families of one check side by side, and gives an odd one the row", () => {
    const alone = [true, true, true, true, false, false, true];
    expect(aloneOnRow([3, 2, 1, 2, 1, 1, 1])).toEqual(alone);
    expect(aloneOnRow([1, 1, 1, 1])).toEqual([false, false, false, false]);
    expect(aloneOnRow([])).toEqual([]);
  });

  const other: AssessmentInstrument = {
    ...sampleCopy(),
    id: "other-check",
    name: "Other check",
    family: "Team stage",
    credit: { text: "After a public model", url: "https://example.org/model" },
  };

  it("groups the cards by family, each with a unique Use button, the one in use pressed", () => {
    const picked: string[] = [];
    render(
      <InstrumentPicker
        instruments={[SAMPLE, other]}
        value="_sample"
        onPick={(id) => picked.push(id)}
        details={(i) => <p>Ways for {i.name}</p>}
      />
    );
    const group = screen.getByRole("group", { name: "Choose a check" });
    expect(within(group).getByRole("list", { name: "Sample" })).toBeInTheDocument();
    expect(within(group).getByRole("list", { name: "Team stage" })).toBeInTheDocument();
    const use = screen.getByRole("button", { name: "Use Sample check" });
    expect(use).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("In use")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use Other check" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByText("Ways for Other check")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /After a public model/ })).toHaveAttribute(
      "href",
      "https://example.org/model"
    );
    fireEvent.click(screen.getByRole("button", { name: "Use Other check" }));
    expect(picked).toEqual(["other-check"]);
  });

  it("disables every card while a live round is open, saying why once", () => {
    render(
      <InstrumentPicker
        instruments={[SAMPLE, other]}
        value="_sample"
        onPick={() => {}}
        disabledReason={LIVE_PICKER_REASON}
      />
    );
    expect(screen.getAllByText(LIVE_PICKER_REASON)).toHaveLength(1);
    for (const b of screen.getAllByRole("button", { name: /^Use / })) {
      expect(b).toBeDisabled();
      expect(b).toHaveAccessibleDescription(LIVE_PICKER_REASON);
    }
  });

  it("loads the checks a tool lists, in order, leaving out unknown ids", async () => {
    function Probe({ ids }: { ids: string[] }) {
      const loaded = useLoadedInstruments(ids);
      return (
        <p data-testid="probe">
          {loaded.status}:{loaded.instruments.map((i) => i.id).join(",")}
        </p>
      );
    }
    render(<Probe ids={["_sample", "nope"]} />);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("ready:_sample"));
  });
});
