import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EpicMark } from "@/app/(tools)/epic-roadmap/epic-mark";
import { HorizonView, flagPlace } from "@/app/(tools)/epic-roadmap/horizon-view";
import { RoadmapTimeline, quarterShare } from "@/app/(tools)/epic-roadmap/timeline";
import { epicViews, type EpicView } from "@/app/(tools)/epic-roadmap/view";
import { quartersBetween } from "@/lib/roadmap/quarters";
import type { Epic, Story } from "@/lib/stores/workspace-types";

/** What the roadmap's pictures say, against the epics they are drawn from. Now is mid 2026 Q4. */
const NOW = new Date(2026, 10, 16);

const epic = (id: string, start: string, end: string, extra: Partial<Epic> = {}): Epic => ({
  id,
  title: `Epic ${id}`,
  startQuarter: start,
  endQuarter: end,
  progress: 0,
  ...extra,
});
const views = (epics: Epic[], stories: Story[] = []): EpicView[] => epicViews(epics, stories, NOW);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the map under the timeline", () => {
  const draw = (epics: Epic[], from = "2026 Q3", to = "2027 Q2") =>
    render(
      <TooltipProvider>
        <RoadmapTimeline
          views={views(epics)}
          columns={quartersBetween(from, to)}
          summary="Epics"
          now={NOW}
        />
      </TooltipProvider>
    ).container;
  const today = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-today]");

  it("knows how much of a quarter has gone by", () => {
    expect(quarterShare(new Date(2026, 9, 1))).toBe(0);
    // 46 of the 92 days from October to December.
    expect(quarterShare(NOW)).toBeCloseTo(0.5, 2);
    expect(quarterShare(new Date(2026, 11, 31, 23, 59))).toBeGreaterThan(0.99);
    expect(quarterShare(new Date(2026, 11, 31, 23, 59))).toBeLessThan(1);
  });

  it("has a panel to a quarter, and the pin where today falls", () => {
    const el = draw([epic("a", "2026 Q4", "2027 Q1")]);
    expect(el.querySelectorAll("[data-panel]")).toHaveLength(4);
    // One and a half of four quarters in.
    expect(parseFloat(today(el)!.style.left)).toBeCloseTo(37.5, 0);
  });

  it("has no pin when today is off the map", () => {
    expect(today(draw([epic("a", "2027 Q1", "2027 Q2")], "2027 Q1", "2027 Q4"))).toBeNull();
    expect(today(draw([epic("a", "2025 Q1", "2025 Q2")], "2025 Q1", "2025 Q4"))).toBeNull();
  });

  it("plants a flag at each end in view: ticked when done, torn when late", () => {
    const el = draw([
      epic("done", "2026 Q3", "2026 Q3", { progress: 100 }),
      epic("late", "2026 Q3", "2026 Q3", { progress: 60 }),
      epic("on", "2026 Q4", "2027 Q1"),
      epic("beyond", "2026 Q4", "2028 Q4"),
    ]);
    const flags = Array.from(el.querySelectorAll("[data-flag]"), (f) =>
      f.getAttribute("data-flag")
    );
    expect(flags).toEqual(["done", "torn", "ahead"]);
  });

  it("runs a late epic's way on from its end to today", () => {
    const late = draw([epic("late", "2026 Q3", "2026 Q3")]).querySelector<HTMLElement>(
      "[data-late]"
    )!;
    expect(parseFloat(late.style.left)).toBeCloseTo(25);
    expect(parseFloat(late.style.right)).toBeCloseTo(62.5, 0);
    // To the edge of the map when today is past it.
    const early = draw([epic("late", "2026 Q1", "2026 Q1")], "2026 Q1", "2026 Q2");
    expect(parseFloat(early.querySelector<HTMLElement>("[data-late]")!.style.right)).toBe(0);
    expect(draw([epic("on", "2026 Q4", "2026 Q4")]).querySelector("[data-late]")).toBeNull();
  });
});

describe("an epic's ring", () => {
  const share = (over: Partial<Epic>, stories: Story[] = []) => {
    const [view] = views([epic("a", "2026 Q4", "2026 Q4", over)], stories);
    const { container } = render(<EpicMark view={view} />);
    return Array.from(container.querySelectorAll("g[transform] circle"), (c) =>
      c.getAttribute("stroke-dasharray")
    );
  };

  it("is painted as far as the epic is, and closed at 100%", () => {
    const story = (id: string, status: Story["status"], points: number): Story => ({
      id,
      title: id,
      status,
      points,
      epicId: "a",
    });
    expect(share({}, [story("1", "done", 2), story("2", "todo", 6)])).toEqual(["25 100"]);
    expect(share({}, [story("1", "done", 2)])).toEqual([null]);
    expect(share({}, [story("1", "todo", 2)])).toEqual([]);
  });

  it("is only an outline when the figure was typed", () => {
    expect(share({ progress: 40 })).toHaveLength(2);
    expect(share({ progress: 0 })).toHaveLength(0);
    // Too short to be hollow.
    expect(share({ progress: 3 })).toEqual(["3 100"]);
  });
});

describe("the landscape over the board", () => {
  it.each(["now", "next", "later"] as const)("has a flag for each epic in %s", (horizon) => {
    for (const n of [0, 1, 50]) {
      const { container } = render(
        <HorizonView
          horizon={horizon}
          views={views(Array.from({ length: n }, (_, i) => epic(`${i}`, "2026 Q4", "2027 Q1")))}
        />
      );
      expect(container.querySelectorAll("[data-flag]")).toHaveLength(n);
      const places = Array.from({ length: n }, (_, i) => flagPlace(horizon, i, n));
      for (const { x, y } of places) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(97);
        expect(y).toBeGreaterThan(30);
        expect(y).toBeLessThan(100);
      }
      // In the column's order, from left to right.
      expect([...places].sort((a, b) => a.x - b.x)).toEqual(places);
    }
  });
});
