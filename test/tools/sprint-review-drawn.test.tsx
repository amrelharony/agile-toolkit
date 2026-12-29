/**
 * What the Sprint Review Kit draws from the review: the demo as a strip of film, a
 * frame for each item as long as its minutes. Decorative, so these read the places;
 * the words have their own tests.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DemoStrip, demoFrames } from "@/app/(tools)/sprint-review/components/demo-strip";
import type { DemoFeature } from "@/app/(tools)/sprint-review/types";

const items = (...minutes: number[]): DemoFeature[] =>
  minutes.map((timeMinutes, i) => ({
    id: `f${i}`,
    name: `Item ${i + 1}`,
    description: "",
    acceptanceCriteria: "",
    timeMinutes,
  }));
const widths = (list: DemoFeature[]) => demoFrames(list).map((f) => f.width);
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe("the demo's strip of film", () => {
  it("gives each item a frame as long as its minutes, and the minute it starts at", () => {
    const frames = demoFrames(items(6, 4, 10));
    expect(frames.map((f) => f.width)).toEqual([30, 20, 50]);
    expect(frames.map((f) => f.start)).toEqual([0, 6, 10]);
    expect(frames.every((f) => !f.atLeast)).toBe(true);
  });

  it("keeps an untimed item's place in a short frame, and says 'at least' after it", () => {
    const frames = demoFrames(items(6, 0, 3));
    expect(sum(frames.map((f) => f.width))).toBeCloseTo(100);
    // The timed ones still compare with each other.
    expect(frames[0].width / frames[2].width).toBeCloseTo(2);
    expect(frames[1].minutes).toBeNull();
    expect(frames.map((f) => [f.start, f.atLeast])).toEqual([
      [0, false],
      [6, false],
      [6, true],
    ]);
  });

  it("leaves the timed ones most of the strip, however many are untimed", () => {
    const list = widths(items(5, ...Array.from({ length: 60 }, () => 0)));
    expect(list[0]).toBeCloseTo(65);
    expect(sum(list)).toBeCloseTo(100);
  });

  it("isn't drawn with nothing to compare", () => {
    expect(demoFrames([])).toEqual([]);
    expect(demoFrames(items(8))).toEqual([]);
    expect(demoFrames(items(0, 0, Number.NaN))).toEqual([]);
    expect(render(<DemoStrip features={items(0, 0)} />).container).toBeEmptyDOMElement();
  });

  it("says nothing to a screen reader: the list under it has the names and the times", () => {
    const { container } = render(<DemoStrip features={items(6, 0)} />);
    const strip = container.querySelector("[data-demo-strip]");
    expect(strip).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll("[data-frame]")).toHaveLength(2);
  });
});
