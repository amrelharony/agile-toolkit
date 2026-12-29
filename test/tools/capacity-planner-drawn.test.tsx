/** What the Capacity Planner draws: every level, height and square comes from the plan's numbers. */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DaySquares, dayCells } from "@/app/(tools)/capacity-planner/day-squares";
import {
  HoursJug,
  JUG,
  JugMark,
  hoursLevel,
  jugBands,
} from "@/app/(tools)/capacity-planner/hours-jug";
import { hoursBreakdown, type HoursBreakdown } from "@/app/(tools)/capacity-planner/model";
import { PILE, PointsPile, pileMarks } from "@/app/(tools)/capacity-planner/points-pile";
import { placeLabels } from "@/app/(tools)/capacity-planner/side-labels";
import type { PointsForecast } from "@/lib/sprints/capacity";

const CONFIG = {
  sprintDays: 10,
  ceremonyOverhead: 15,
  focusFactor: 0.8,
  hoursPerDay: 8,
  pointsCommitted: "",
};
const person = (id: string, availability: number, daysOff: number) => ({
  id,
  name: id,
  role: "",
  availability,
  daysOff,
});
const plan = (...members: ReturnType<typeof person>[]) => ({ members, config: CONFIG });

const forecast = (ratio: number | null, points: number | null): PointsForecast => ({
  ratio,
  points,
  personDays: 40,
  days: 10,
  normal: ratio === null ? null : { from: "usual", personDays: 50, sprints: 0, days: 10 },
});

describe("the jug", () => {
  it("empties band by band from full time down to the capacity", () => {
    const b = hoursBreakdown(plan(person("a", 50, 0), person("b", 100, 5)));
    const bands = jugBands(b);
    expect(bands.map((d) => d.name)).toEqual([
      "Days off",
      "Time away",
      "Scrum events",
      "Interruptions",
    ]);
    expect(bands[0].from).toBe(JUG.top);
    for (let i = 1; i < bands.length; i++) expect(bands[i].from).toBe(bands[i - 1].to);
    expect(bands[3].to).toBeCloseTo(hoursLevel(b.capacity, b.fullTime), 5);
    // 40 of 160 hours are days off: a quarter of the glass.
    expect(bands[0].to - bands[0].from).toBeCloseTo((JUG.ground - JUG.top) / 4, 5);
  });

  it("has no band for a deduction that takes nothing, and none with no team", () => {
    const b = { ...hoursBreakdown(plan(person("a", 100, 0))), ceremonyHours: 0 };
    expect(jugBands(b).map((d) => d.name)).toEqual(["Interruptions"]);
    expect(jugBands(hoursBreakdown(plan()))).toEqual([]);
    const { container } = render(<HoursJug breakdown={hoursBreakdown(plan())} />);
    expect(container.firstElementChild).toHaveTextContent("");
  });

  it("stands at the top mark with nothing taken, and at the ground with nothing left", () => {
    expect(hoursLevel(80, 80)).toBe(JUG.top);
    expect(hoursLevel(0, 80)).toBe(JUG.ground);
    expect(hoursLevel(0, 0)).toBe(JUG.ground);
    const spent: HoursBreakdown = {
      ...hoursBreakdown(plan(person("a", 100, 0))),
      ceremonyHours: 80,
      interruptionHours: 0,
      capacity: 0,
    };
    render(<HoursJug breakdown={spent} />);
    expect(screen.getByText("0 h")).toBeInTheDocument();
  });

  it("is filled to the share in the small one too", () => {
    const { container, rerender } = render(<JugMark share={0.5} />);
    const level = () => container.querySelector("[data-jug]")!.getAttribute("data-jug");
    expect(level()).toBe("27");
    rerender(<JugMark share={0} />);
    expect(level()).toBe("43");
    rerender(<JugMark share={3} />);
    expect(level()).toBe("11");
  });
});

describe("the words beside the marks", () => {
  it("stay level with their marks where there is room", () => {
    const labels = [20, 80, 150].map((at) => ({ at, height: 18 }));
    expect(placeLabels(labels, 0, 190)).toEqual([20, 80, 150]);
  });

  it("move apart where the marks are close, and stay inside", () => {
    const labels = [180, 181, 182].map((at) => ({ at, height: 18 }));
    expect(placeLabels(labels, 0, 190)).toEqual([145, 163, 181]);
    expect(placeLabels([{ at: 0, height: 18 }], 0, 190)).toEqual([9]);
  });
});

describe("the pile of story cards", () => {
  const share = (y: number) => (PILE.ground - y) / (PILE.ground - PILE.top);

  it("is as high as the points, against the velocity and the commitment", () => {
    const [pile, usual, committed] = pileMarks(forecast(0.9, 27), 30, 24);
    expect(share(pile.y)).toBeCloseTo(0.9, 5);
    expect(share(usual.y)).toBe(1);
    expect(share(committed.y)).toBeCloseTo(0.8, 5);
  });

  it("makes room for a commitment over the velocity", () => {
    const [pile, usual, committed] = pileMarks(forecast(1, 30), 30, 60);
    expect([pile, usual, committed].map((m) => share(m.y))).toEqual([0.5, 0.5, 1]);
  });

  it("measures against a normal sprint without a velocity, and shows no commitment", () => {
    const marks = pileMarks(forecast(0.82, null), null, 24);
    expect(marks.map((m) => m.figure ?? m.text)).toEqual(["82%", "A normal sprint"]);
    expect(share(marks[0].y)).toBeCloseTo(0.82, 5);
  });

  it("is an empty place with no team, and lies flat with nobody in", () => {
    expect(pileMarks(forecast(null, null), 30, 24)).toEqual([]);
    expect(share(pileMarks(forecast(0, 0), 30, null)[0].y)).toBe(0);
    const { container } = render(
      <PointsPile forecast={forecast(null, null)} velocity={null} committed={null} />
    );
    expect(container.querySelectorAll("[data-pile-mark]")).toHaveLength(0);
  });
});

describe("a person's days", () => {
  const here = (days: number, off: number) => dayCells(days, off).map((c) => c.here);

  it("strikes the days off from the end, halves too", () => {
    expect(here(5, 0)).toEqual([1, 1, 1, 1, 1]);
    expect(here(5, 1.5)).toEqual([1, 1, 1, 0.5, 0]);
    expect(here(5, 9)).toEqual([0, 0, 0, 0, 0]);
  });

  it("has a square for each day of a long sprint, and a part of one for a half", () => {
    expect(dayCells(60, 0)).toHaveLength(60);
    expect(dayCells(7.5, 0).map((c) => c.size)).toEqual([1, 1, 1, 1, 1, 1, 1, 0.5]);
    expect(dayCells(0, 0)).toEqual([]);
  });

  it("fills a square as far as the availability", () => {
    const { container, rerender } = render(
      <DaySquares sprintDays={5} daysOff={0} availability={100} />
    );
    const tall = () =>
      Number(container.querySelector("[data-day] rect:nth-of-type(2)")?.getAttribute("height"));
    const full = tall();
    rerender(<DaySquares sprintDays={5} daysOff={0} availability={50} />);
    expect(tall()).toBeCloseTo(full / 2, 5);
    rerender(<DaySquares sprintDays={5} daysOff={0} availability={0} />);
    expect(container.querySelectorAll("rect")).toHaveLength(5);
  });
});
