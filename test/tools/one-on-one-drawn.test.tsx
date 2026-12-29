import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SinceMeter } from "@/app/(tools)/one-on-one/one-on-one-art";
import { cadenceByReport, type ReportCadence } from "@/app/(tools)/one-on-one/model";
import { AHEAD_MAX, layoutRhythm, TIMELINE_DAYS } from "@/app/(tools)/one-on-one/rhythm";

/** Where the 1:1s stand on their lanes, and how full a report's cadence is. */

const TODAY = "2026-12-28";
const day = (n: number) => new Date(Date.UTC(2026, 11, 28 + n)).toISOString().slice(0, 10);
const LAST = TIMELINE_DAYS - 1;

type Row = Parameters<typeof layoutRhythm>[0][number];
const row = (name: string, dates: number[], over: Partial<Row> = {}): Row => ({
  key: name,
  name,
  dates: dates.map(day),
  overdueBy: null,
  nextDate: null,
  ...over,
});

describe("the 26 weeks of 1:1s", () => {
  it("puts a dot at each day's share of the span, today at the end", () => {
    const { lanes, today, ticks } = layoutRhythm([row("Raj", [-LAST, -28, 0])], TODAY);
    expect(today).toBe(1);
    expect(lanes[0].dots[0]).toBe(0);
    expect(lanes[0].dots[1]).toBeCloseTo((LAST - 28) / LAST);
    expect(lanes[0].dots[2]).toBe(1);
    expect(lanes[0].lapse).toBeNull();
    expect(lanes[0].next).toBeNull();
    expect(ticks).toHaveLength(6);
    expect(ticks[5]).toBeCloseTo((LAST - 28) / LAST);
  });

  it("leaves out days before the span, after today, and that can't be read", () => {
    const odd = {
      ...row("Raj", [-TIMELINE_DAYS, 3]),
      dates: [day(-TIMELINE_DAYS), day(3), "soon"],
    };
    expect(layoutRhythm([odd], TODAY).lanes[0].dots).toEqual([]);
    expect(layoutRhythm([], TODAY).lanes).toEqual([]);
  });

  it("marks the days since one was due, from the lane's start at most", () => {
    const { lanes } = layoutRhythm(
      [row("Raj", [-19], { overdueBy: 5 }), row("Zed", [], { overdueBy: 400 })],
      TODAY
    );
    expect(lanes[0].lapse!.from).toBeCloseTo((LAST - 5) / LAST);
    expect(lanes[0].lapse!.to).toBe(1);
    expect(lanes[1].lapse).toEqual({ from: 0, to: 1 });
  });

  it("runs on past today to the next 1:1, and only points at one far off", () => {
    const near = layoutRhythm([row("Raj", [-7], { nextDate: day(14) }), row("Lee", [0])], TODAY);
    expect(near.today).toBeCloseTo(LAST / (LAST + 14));
    expect(near.lanes[0].next).toEqual({ at: 1, beyond: false });
    expect(near.lanes[1].dots[0]).toBeCloseTo(near.today);
    const far = layoutRhythm([row("Raj", [-7], { nextDate: day(90) })], TODAY);
    expect(far.today).toBeCloseTo(LAST / (LAST + AHEAD_MAX));
    expect(far.lanes[0].next).toEqual({ at: 1, beyond: true });
  });
});

describe("the days since the last 1:1 against the cadence", () => {
  const meeting = (ago: number) => ({
    id: `m${ago}`,
    date: day(-ago),
    manager: "Mia",
    report: "Raj",
    agenda: [],
    notes: "",
  });
  const raj = (ago: number, cadence: Record<string, number>): ReportCadence =>
    cadenceByReport([meeting(ago)] as never, cadence as never, [], TODAY)[0];
  const meterOf = (r: ReportCadence) => render(<SinceMeter row={r} />).container;

  it("fills to the cadence, and spills once it's past", () => {
    const half = meterOf(raj(7, { raj: 14 }));
    expect(half.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("50%");
    expect(half.querySelector("[data-over]")).toBeNull();
    const full = meterOf(raj(14, { raj: 14 }));
    expect(full.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("100%");
    expect(full.querySelector("[data-over]")).toBeNull();
    const over = meterOf(raj(19, { raj: 14 }));
    expect(over.querySelector("[data-over]")).not.toBeNull();
    expect(over.querySelector(".meter-fill")).toHaveClass("bg-danger");
  });

  it("is not drawn without a cadence to hold them to", () => {
    expect(meterOf(raj(19, {}))).toBeEmptyDOMElement();
  });
});
