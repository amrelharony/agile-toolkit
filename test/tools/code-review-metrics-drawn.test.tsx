import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { planReviewTrack, ReviewTrack } from "@/app/(tools)/code-review-metrics/review-track";
import { countedSpan, WorkWeek } from "@/app/(tools)/code-review-metrics/work-week";
import { windowMinutes } from "@/lib/quality/review";

/** Code Review Metrics, drawn: the way from opened to merged, and the week that counts. */

const drawn = (review: number | null, merge: number | null) => {
  const plan = planReviewTrack(review, merge);
  if (!plan) throw new Error("nothing to draw");
  const { container } = render(<ReviewTrack plan={plan} />);
  return {
    container,
    dots: Array.from(container.querySelectorAll<HTMLElement>("[data-dot]")).map((d) =>
      parseFloat(d.style.left)
    ),
    words: Array.from(container.querySelectorAll("span"))
      .map((s) => s.textContent?.replace(/\s+/g, " ").trim())
      .filter(Boolean),
  };
};

describe("the way from opened to merged", () => {
  it("puts each median at its share of the longer one", () => {
    const { container, dots, words } = drawn(4.5, 18);
    expect(dots).toEqual([0, 25, 100]);
    expect(words).toEqual(["Opened", "Half reviewed: 4.5 h", "Half merged: 18 h"]);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it("warns only when waiting takes more than what follows it", () => {
    expect(planReviewTrack(9, 18)?.mostlyWaiting).toBe(false);
    expect(planReviewTrack(9.1, 18)?.mostlyWaiting).toBe(true);
    expect(planReviewTrack(9.1, null)?.mostlyWaiting).toBe(false);
  });

  it("draws what is known: one median, a review at once, a merge before the review", () => {
    expect(planReviewTrack(7, null)?.stops.map((s) => [s.kind, s.at])).toEqual([["reviewed", 1]]);
    expect(planReviewTrack(null, 7)).toMatchObject({ waits: null, stops: [{ kind: "merged" }] });
    expect(planReviewTrack(0, 12)?.stops.map((s) => s.at)).toEqual([0, 1]);
    expect(planReviewTrack(12, 6)?.stops.map((s) => [s.kind, s.at])).toEqual([
      ["merged", 0.5],
      ["reviewed", 1],
    ]);
  });

  it("draws nothing without a time", () => {
    expect(planReviewTrack(null, null)).toBeNull();
    expect(planReviewTrack(0, 0)).toBeNull();
  });
});

describe("the week that counts", () => {
  const span = (start: string, end: string) => countedSpan(windowMinutes({ start, end }));
  const [top, bottom] = countedSpan(undefined);
  const share = (y: number) => (y - top) / (bottom - top);

  it("paints the counted hours at their place in a day from midnight to midnight", () => {
    const [from, to] = span("06:00", "18:00");
    expect(share(from)).toBeCloseTo(0.25);
    expect(share(to)).toBeCloseTo(0.75);
    expect(share(span("00:00", "12:00")[0])).toBe(0);
  });

  it("paints the working days and leaves the days off empty", () => {
    const window = { start: "09:00", end: "17:30" };
    const { container } = render(
      <WorkWeek days={[0, 1, 3]} window={window} minutes={windowMinutes(window)} />
    );
    const painted = Array.from(container.querySelectorAll("[data-counted]")).map((p) =>
      p.closest("[data-day]")?.getAttribute("data-day")
    );
    expect(painted).toEqual(["Mon", "Wed", "Sun"]);
    expect(container.querySelectorAll("[data-day]")).toHaveLength(7);
    expect(container.textContent).toContain("09:00");
    expect(container.textContent).toContain("17:30");
  });

  it("counts whole days without a window, and names no hours", () => {
    const { container } = render(<WorkWeek days={[1]} window={undefined} minutes={undefined} />);
    const [from, to] = countedSpan(undefined);
    expect(container.querySelector("[data-counted]")?.getAttribute("d")).toContain(`V${to}`);
    expect(to).toBeGreaterThan(from);
    expect(container.textContent).not.toMatch(/\d/);
  });
});
