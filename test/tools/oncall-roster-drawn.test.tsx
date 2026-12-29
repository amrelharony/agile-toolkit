import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { RateGauge } from "@/app/(tools)/oncall-roster/rota-art";
import { layoutRota, SPAN_MAX, type RotaShift } from "@/app/(tools)/oncall-roster/rota";
import { rotaLoad } from "@/lib/oncall/load";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";

/** Where the shifts, the weeks and today stand on the On-Call Roster's calendar. */

const TODAY = "2026-10-19"; // a Monday
const day = (n: number) => isoFromDayNumber(isoDayNumber(TODAY)! + n);
const shift = (id: string, person: string, from: number, to: number): RotaShift => ({
  id,
  person,
  startDate: day(from),
  endDate: day(to),
});
const paged = (shiftId: string, n: number, on: number) =>
  Array.from({ length: n }, () => ({ shiftId, ts: `${day(on)}T12:00:00` }));
const lay = (shifts: RotaShift[], pages: { shiftId: string; ts: string }[] = [], width = 700) =>
  layoutRota(shifts, rotaLoad(shifts, pages, TODAY).byShift, TODAY, width);

describe("the rota on the calendar", () => {
  it("runs each shift from its first day to the end of its last, in its person's lane", () => {
    // 28 days: 25 px each.
    const rota = lay(
      [shift("a", "Ana", -14, -8), shift("b", "Ben", -7, -1), shift("c", "Ana", 0, 13)],
      paged("a", 7, -12)
    )!;
    expect(rota.lanes.map((l) => l.person)).toEqual(["Ana", "Ben"]);
    const [a, c] = rota.lanes[0].bars;
    expect(a).toMatchObject({ x: 0, width: 175, served: 175, band: "risk", pages: 7, row: 0 });
    expect(a.count).toBeCloseTo(87.5);
    expect(rota.lanes[1].bars[0]).toMatchObject({ x: 175, width: 175, band: "light" });
    // On its first day: one day of the fourteen is served.
    expect(c).toMatchObject({ x: 350, width: 350, served: 25, planned: false });
    expect(rota.today!.x).toBe(362.5);
    expect(rota.weeks.map((w) => w.x)).toEqual([0, 175, 350, 525]);
    expect(rota.weeks.map((w) => w.label)).toEqual(["Oct 5", "Oct 12", null, "Oct 26"]);
  });

  it("leaves a planned shift without a band, a served part or a count", () => {
    const rota = lay([shift("a", "Ana", -7, -1), shift("p", "Ben", 7, 13)])!;
    expect(rota.lanes[1].bars[0]).toMatchObject({
      planned: true,
      band: null,
      served: 0,
      count: null,
    });
  });

  it("keeps a page count clear of today's line, and leaves it out with no room", () => {
    const running = lay([shift("a", "Ana", -9, 10)], paged("a", 4, -3))!;
    const bar = running.lanes[0].bars[0];
    expect(Math.abs(bar.count! - running.today!.x)).toBeGreaterThan(7);
    const thin = lay([shift("a", "Ana", -300, -300), shift("b", "Ben", 0, 0)], [], 300)!;
    expect(thin.lanes[0].bars[0].count).toBeNull();
    expect(thin.lanes[0].bars[0].width).toBeGreaterThanOrEqual(1);
  });

  it("writes no counts at all where most of the bars have no room for one", () => {
    // Nine shifts of a day and one of ten, over 100 days in 300 px.
    const days = Array.from({ length: 9 }, (_, i) => shift(`d${i}`, "Ana", -99 + i, -99 + i));
    const counts = (all: RotaShift[], width: number) =>
      lay([...all, shift("long", "Ben", -20, -11), shift("p", "Ben", 0, 0)], [], width)!
        .lanes.flatMap((l) => l.bars)
        .filter((b) => b.count !== null)
        .map((b) => b.id);
    expect(counts(days, 300)).toEqual([]);
    expect(counts([], 300)).toContain("long");
    expect(counts(days, 3000)).toHaveLength(11);
  });

  it("sets one person's overlapping shifts one under the other, three rows at most", () => {
    const rota = lay([
      shift("a", "Ana", -6, 2),
      shift("b", "Ana", -2, 5),
      shift("c", "Ana", 3, 8),
      ...[0, 1, 2, 3].map((i) => shift(`m${i}`, "Ben", 0, 5)),
    ])!;
    expect(rota.lanes[0].bars.map((b) => b.row)).toEqual([0, 1, 0]);
    expect(rota.lanes[1].rows).toBe(3);
  });

  it("shows a gap up to today when nobody has been on call for a while", () => {
    const rota = lay([shift("a", "Ana", -20, -14)])!;
    expect(rota.today!.x).toBeCloseTo(700 - 700 / 21 / 2);
    expect(lay([shift("a", "Ana", -90, -84)])!.today).toBeNull();
  });

  it("shows the year round today of a longer roster, and says there is more", () => {
    const years = Array.from({ length: 160 }, (_, i) =>
      shift(`w${i}`, `P${i % 5}`, (i - 80) * 7, (i - 80) * 7 + 6)
    );
    const rota = lay(years)!;
    expect(rota.before).toBe(true);
    expect(rota.after).toBe(true);
    expect(rota.today!.x / 700).toBeCloseTo(0.5, 1);
    const bars = rota.lanes.flatMap((l) => l.bars);
    expect(bars.length).toBeLessThanOrEqual(SPAN_MAX / 7 + 1);
    for (const b of bars) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(700.5);
    }
  });

  it("leaves out a shift whose dates can't be read, and draws nothing without one that can", () => {
    const odd = { id: "x", person: "Zed", startDate: "soon", endDate: "" };
    expect(lay([odd, shift("a", "Ana", -3, 3)])!.lanes.map((l) => l.person)).toEqual(["Ana"]);
    expect(lay([odd])).toBeNull();
    expect(lay([])).toBeNull();
    expect(lay([shift("a", "Ana", 0, 6)], [], 0)).toBeNull();
  });
});

describe("the dial of pages per 7 days", () => {
  it.each([
    [0, "0"],
    [4, "40"],
    [23, "100"],
    [null, "empty"],
  ])("puts %s at %s", (rate, at) => {
    const { container } = render(<RateGauge rate={rate} />);
    expect(container.querySelector("[data-gauge]")).toHaveAttribute("data-gauge", at);
  });
});
