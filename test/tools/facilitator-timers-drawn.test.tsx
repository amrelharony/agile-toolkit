/**
 * The pictures of Facilitator Timers that are worked out from the time: the coffee,
 * the wall clock, the coin jar, the rounds, the folded sheet and the agenda's ruler.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { AgendaRuler } from "@/app/(tools)/facilitator-timers/agenda-ruler";
import {
  BackClock,
  CoffeeMug,
  coffeeLevel,
  minutesOnFace,
} from "@/app/(tools)/facilitator-timers/break-pictures";
import { CoinJar, jarOf } from "@/app/(tools)/facilitator-timers/coin-jar";
import {
  RoundTomatoes,
  SketchSheet,
  sheetFolds,
} from "@/app/(tools)/facilitator-timers/run-pictures";

const HOUR = 3_600_000;
const at = new Date(2026, 5, 1, 10, 10).getTime();

describe("the coffee of a break", () => {
  it("stands as high as the share of the time left, and never outside the glass", () => {
    const [full, empty] = [coffeeLevel(1), coffeeLevel(0)];
    expect(coffeeLevel(0.5)).toBeCloseTo((full + empty) / 2, 1);
    expect(coffeeLevel(1.4)).toBe(full);
    expect(coffeeLevel(-0.2)).toBe(empty);
  });

  it("leaves a stain and no steam at the end", () => {
    const steaming = render(<CoffeeMug left={0.9} />).container;
    const empty = render(<CoffeeMug left={0} />).container;
    expect(steaming.querySelector(".ink-tone-wood")).toBeNull();
    expect(empty.querySelector(".ink-tone-wood")).not.toBeNull();
    expect(empty.querySelector(".ink-paint.ink-fill-wood")).toBeNull();
  });
});

describe("the clock to be back by", () => {
  it("covers the minutes left, or the minutes over, up to an hour", () => {
    expect(minutesOnFace(at, at - HOUR / 4)).toBe(0.25);
    expect(minutesOnFace(at, at + HOUR / 10)).toBeCloseTo(0.1);
    expect(minutesOnFace(at, at)).toBe(0);
    expect(minutesOnFace(at, at - 3 * HOUR)).toBe(1);
  });

  it("has its hands at the return time, and none while the break is paused", () => {
    const set = render(<BackClock backAt={at} now={at - HOUR / 4} />).container;
    expect(set.querySelector("svg")).toHaveAttribute("data-back-clock", "10:10");
    const paused = render(<BackClock now={at} />).container;
    expect(paused.querySelector("svg")).toHaveAttribute("data-back-clock", "none");
    expect(paused.querySelector(".ink-paint")).toBeNull();
  });

  it("paints the minutes over in the warning's colour", () => {
    const over = render(<BackClock backAt={at} now={at + HOUR / 10} />).container;
    expect(over.querySelector(".ink-paint")).toHaveClass("ink-fill-warning");
  });
});

describe("the coin jar", () => {
  it("drops a coin a minute and sets a full jar aside each hour", () => {
    expect(jarOf(0)).toEqual({ full: 0, coins: 0 });
    expect(jarOf(59)).toEqual({ full: 0, coins: 0 });
    expect(jarOf(23 * 60 + 5)).toEqual({ full: 0, coins: 23 });
    expect(jarOf(3600)).toEqual({ full: 1, coins: 0 });
    expect(jarOf(-5)).toEqual({ full: 0, coins: 0 });
  });

  it("keeps the shelf short after a very long day", () => {
    const { container } = render(<CoinJar seconds={30 * 3600} running />);
    expect(container.querySelectorAll("svg")).toHaveLength(5);
  });
});

describe("the run's own pictures", () => {
  it("ripens a tomato a finished round, and the one that's on by its share", () => {
    const { container } = render(<RoundTomatoes rounds={4} done={2} spent={0.25} />);
    expect(container.querySelector("[data-tomatoes]")).toHaveAttribute("data-tomatoes", "2/4");
    const ripening = Array.from(container.querySelectorAll("span"), (el) => el.style.clipPath);
    expect(ripening.filter(Boolean)).toEqual(["inset(75% 0 0 0)"]);
  });

  it("folds the sheet so every sketch has a frame", () => {
    expect(sheetFolds(8)).toEqual({ cols: 4, rows: 2 });
    for (let n = 1; n <= 12; n++) {
      const { cols, rows } = sheetFolds(n);
      expect(cols * rows).toBeGreaterThanOrEqual(n);
      expect(cols * rows - n).toBeLessThan(cols);
    }
  });

  it("paints the finished frames and no more", () => {
    const { container } = render(<SketchSheet count={8} done={3} spent={0} />);
    expect(container.querySelectorAll("rect")).toHaveLength(3);
  });
});

describe("the agenda's ruler", () => {
  const seg = (...minutes: number[]) =>
    minutes.map((m, i) => ({ id: `s${i}`, label: `Part ${i}`, minutes: m }));
  const widths = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>("[data-block]"), (b) => parseFloat(b.style.width));

  it("draws each segment as long as its minutes", () => {
    const { container } = render(<AgendaRuler segments={seg(10, 30, 60)} planned={100} />);
    expect(widths(container)).toEqual([10, 30, 60]);
    expect(container.querySelector("[data-free]")).toBeNull();
  });

  it("leaves the minutes nobody planned open", () => {
    const { container } = render(<AgendaRuler segments={seg(30, 30)} planned={80} />);
    expect(widths(container)).toEqual([37.5, 37.5]);
    expect(container.querySelector("[data-free]")).toHaveAttribute("data-free", "20");
  });

  it("runs past the plan when the draft is too long", () => {
    const { container } = render(<AgendaRuler segments={seg(60, 60)} planned={60} />);
    expect(widths(container)).toEqual([50, 50]);
    expect(container.querySelector("[data-agenda-ruler]")).toHaveAttribute(
      "data-agenda-ruler",
      "120/120"
    );
  });

  it("draws nothing without a minute to draw", () => {
    const { container } = render(<AgendaRuler segments={[]} planned={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
