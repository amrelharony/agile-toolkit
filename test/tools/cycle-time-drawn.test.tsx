import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AgeKey,
  AgeMeter,
  agePlace,
  ageScale,
} from "@/app/(tools)/cycle-time/components/age-meter";
import { SlePromise, promisedCards } from "@/app/(tools)/cycle-time/components/sle-promise";
import {
  EfficiencyTube,
  WaitMarks,
  longestWait,
  partWidth,
} from "@/app/(tools)/cycle-time/components/wait-marks";
import type { ItemStageTimes } from "@/lib/flow";

/** What Cycle Time's drawings work out from the days. */

const item = (id: string, work: number, review: number): ItemStageTimes => ({
  id,
  kind: "story",
  title: id,
  startedOn: "2026-10-01",
  doneOn: "2026-10-05",
  cycleDays: 5,
  elapsedDays: work + review,
  stages: [
    { stage: "in_progress", days: work },
    { stage: "review", days: review },
  ],
});
const REVIEW = new Set(["review"]);

describe("ages on one scale", () => {
  const marks = { p50: 4, p85: 10, goal: 8 };

  it("fits the oldest item and every mark, with a little room", () => {
    expect(ageScale([2, 13], marks)).toBeCloseTo(13 * 1.08);
    expect(ageScale([2], marks)).toBeCloseTo(10 * 1.08);
    expect(ageScale([], { p50: null, p85: null, goal: null })).toBeCloseTo(1.08);
  });

  it("puts each age and mark at its own place, and never past the end", () => {
    expect(agePlace(0, 20)).toBe(0);
    expect(agePlace(5, 20)).toBe(25);
    expect(agePlace(400, 20)).toBe(100);
    const { container } = render(<AgeMeter days={5} over={false} scale={20} marks={marks} />);
    expect(container.querySelector<HTMLElement>(".meter-fill")).toHaveStyle({ width: "25%" });
    const places = Array.from(container.querySelectorAll<HTMLElement>("[style]"), (e) =>
      e.style.left.replace(/^calc\(|\s-.*$/g, "")
    ).filter(Boolean);
    expect(places).toEqual(["20%", "50%", "40%"]);
  });

  it("turns to the warning colour past the P85, and draws no mark it doesn't have", () => {
    const { container } = render(
      <AgeMeter days={9} over scale={10} marks={{ p50: null, p85: null, goal: null }} />
    );
    expect(container.querySelector(".meter-fill")).toHaveClass("bg-warning");
    expect(container.firstElementChild?.children).toHaveLength(1);
    const key = render(<AgeKey marks={{ p50: null, p85: null, goal: null }} />);
    expect(key.container).toBeEmptyDOMElement();
  });
});

describe("the service level expectation as cards", () => {
  it("fills one card of twenty for every 5%", () => {
    expect([0, 50, 70, 85, 95, 100, 130].map(promisedCards)).toEqual([0, 10, 14, 17, 19, 20, 20]);
    const { container } = render(<SlePromise pct={85} days={1} label="1 day" />);
    expect(container.querySelector("[data-tally]")).toHaveAttribute("data-tally", "17/20");
    expect(container).toHaveTextContent("85% of items finish within 1 day");
  });
});

describe("where work waits", () => {
  it("finds the longest single wait of the bars shown", () => {
    const items = [item("a", 9, 3), item("b", 1, 4), item("c", 0, 4)];
    expect(longestWait(items, REVIEW)).toEqual({ item: items[1], stage: "review" });
    expect(longestWait(items, new Set())).toBeNull();
    expect(longestWait([], REVIEW)).toBeNull();
    expect(longestWait([item("d", 2, 0)], REVIEW)).toBeNull();
  });

  it("brackets each waiting part, as wide as the bar's own", () => {
    const it4 = item("a", 9, 3);
    const { container } = render(
      <WaitMarks item={it4} waiting={REVIEW} width={100} longest="review" />
    );
    const parts = Array.from(container.querySelectorAll<HTMLElement>(".min-w-0\\.5"));
    expect(parts.map((e) => e.style.width)).toEqual(["75%", "25%"]);
    expect(parts.map((e) => e.classList.contains("border-b-2"))).toEqual([false, true]);
    expect(container.querySelectorAll("[data-longest-wait]")).toHaveLength(1);
    // No time at all: the parts share the bar evenly, as they do in it.
    expect(partWidth(item("zero", 0, 0), 0)).toBe("50%");
  });

  it("splits one tube into work and waiting", () => {
    const tube = (activeDays: number, waitingDays: number, pct: number | null) =>
      render(
        <EfficiencyTube
          efficiency={{ activeDays, waitingDays, pct, reason: pct === null ? "one_kind" : "ok" }}
        />
      ).container;
    const widths = (el: HTMLElement) =>
      Array.from(el.querySelectorAll<HTMLElement>(".meter-fill"), (e) => e.style.width);
    expect(widths(tube(6, 4, 60))).toEqual(["60%", "40%"]);
    expect(widths(tube(0, 4, null))).toEqual(["0%", "100%"]);
    expect(widths(tube(4, 0, null))).toEqual(["100%", "0%"]);
    // Work alone, or waiting alone, gives no efficiency: the tube names no figure either.
    expect(tube(6, 4, 60)).toHaveTextContent("60%40%");
    expect(tube(0, 4, null)).not.toHaveTextContent("%");
    expect(tube(0, 0, null)).toBeEmptyDOMElement();
  });
});
