import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * The pictures of the Estimation Guide: the hill of a three-point estimate stands
 * where its numbers say and balances at the expected size, the card beside it is the
 * one the sentence names, every size has its playing card, a pinned story's pin tells
 * whether it still fits, and the tubes of days show the table's own numbers.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

import { EstimationGuideClient } from "@/app/(tools)/estimation-guide/estimation-guide-client";
import { initialState, useEstimationGuideStore } from "@/app/(tools)/estimation-guide/store";
import { DaysTube, StoryPin } from "@/app/(tools)/estimation-guide/guide-art";
import {
  FROM,
  ThreePointPicture,
  TO,
  hillAt,
  placeOf,
  rulerMarks,
} from "@/app/(tools)/estimation-guide/three-point-art";
import { threePoint, type ThreePointInput } from "@/lib/estimation/three-point";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

const cases = (optimistic: number, likely: number, pessimistic: number): ThreePointInput => ({
  optimistic,
  likely,
  pessimistic,
});

beforeEach(() => {
  window.localStorage.clear();
  useEstimationGuideStore.setState({ ...initialState });
  useWorkspaceStore.setState({ stories: [], pokerEstimationLogs: [], pokerAsyncRounds: [] });
});

describe("the three-point hill", () => {
  it("stands highest at the likely case and nowhere outside best and worst", () => {
    for (const v of [cases(2, 5, 13), cases(1, 1, 13), cases(1, 13, 13), cases(0, 0.5, 40)]) {
      expect(hillAt(v, v.likely)).toBeCloseTo(1);
      expect(hillAt(v, v.optimistic - 0.1)).toBe(0);
      expect(hillAt(v, v.pessimistic + 0.1)).toBe(0);
      for (let i = 0; i <= 50; i++) {
        const n = v.optimistic + ((v.pessimistic - v.optimistic) * i) / 50;
        expect(hillAt(v, n)).toBeGreaterThanOrEqual(0);
        expect(hillAt(v, n)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it("balances at the expected size, where the wedge stands", () => {
    for (const v of [cases(2, 5, 13), cases(8, 21, 34), cases(1, 3, 40), cases(1, 1, 13)]) {
      let weight = 0;
      let moment = 0;
      const steps = 20_000;
      for (let i = 0; i < steps; i++) {
        const n = v.optimistic + ((v.pessimistic - v.optimistic) * (i + 0.5)) / steps;
        const h = hillAt(v, n);
        weight += h;
        moment += h * n;
      }
      expect(moment / weight).toBeCloseTo(threePoint(v)!.expected, 2);
    }
  });

  it("measures from nothing to the worst case", () => {
    expect(placeOf(0, 13)).toBe(FROM);
    expect(placeOf(13, 13)).toBe(TO);
    expect(placeOf(6.5, 13)).toBe((FROM + TO) / 2);
    expect(placeOf(0, 0)).toBe(FROM);
  });

  it("marks its ruler with a dozen round steps at most", () => {
    expect(rulerMarks(13)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(rulerMarks(5)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    expect(rulerMarks(0)).toEqual([0]);
    for (const worst of [0.1, 0.5, 1, 3, 12, 13, 21, 34, 40, 100, 999, 1000]) {
      const marks = rulerMarks(worst);
      expect(marks.length).toBeGreaterThan(1);
      expect(marks.length).toBeLessThanOrEqual(13);
      expect(marks[marks.length - 1]).toBeLessThanOrEqual(worst + 1e-9);
    }
  });

  it("draws every set of cases it is given, the narrowest and the widest too", () => {
    const all = [
      cases(0, 0, 0),
      cases(5, 5, 5),
      cases(0, 0, 10),
      cases(0, 10, 10),
      cases(20, 21, 22),
      cases(999, 1000, 1000),
      cases(0.1, 0.25, 0.5),
    ];
    for (const v of all) {
      const result = threePoint(v)!;
      const { container, unmount } = render(
        <ThreePointPicture values={v} result={result} card="8" />
      );
      expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
      const at = Number(container.querySelector("[data-expected]")!.getAttribute("x"));
      expect(at).toBeCloseTo(placeOf(result.expected, v.pessimistic), 0);
      expect(at).toBeGreaterThanOrEqual(FROM);
      expect(at).toBeLessThanOrEqual(TO);
      unmount();
    }
  });

  it("is a dashed pattern until there are three numbers, then shows them and their card", () => {
    const { container } = render(<EstimationGuideClient />);
    const section = screen.getByRole("region", { name: "Three-point check" });
    fireEvent.click(within(section).getByRole("button", { name: "Three-point check" }));
    const hill = () => container.querySelector("[data-hill]")!;
    const answer = () => container.querySelector("[data-answer]")!.getAttribute("data-answer");
    const type = (name: string, value: string) =>
      fireEvent.change(within(section).getByLabelText(name), { target: { value } });

    expect(hill()).toHaveAttribute("data-hill", "pattern");
    expect(hill().textContent).toBe("");
    expect(answer()).toBe("");
    type("Best case", "2");
    type("Likely", "5");
    expect(hill()).toHaveAttribute("data-hill", "pattern");
    type("Worst case", "13");
    expect(hill()).toHaveAttribute("data-hill", "drawn");
    expect(Array.from(hill().querySelectorAll("text"), (t) => t.textContent)).toEqual([
      "2",
      "13",
      "5",
      "5.8",
    ]);
    expect(answer()).toBe("8");
    // Past the largest card no card fits, so none is dealt.
    type("Worst case", "500");
    expect(answer()).toBe("");
    // The whole picture only repeats the sentence.
    expect(hill().closest("[aria-hidden='true']")).not.toBeNull();
  });
});

describe("the cards and pins of the guide", () => {
  const done = (id: string, points: number, more: Partial<Story> = {}): Story => ({
    id,
    title: `Story ${id}`,
    points,
    status: "done",
    ...more,
  });

  it("deals the card of every size on the scale, its value said once", () => {
    const { container } = render(<EstimationGuideClient />);
    const dealt = Array.from(container.querySelectorAll("[data-index]"));
    expect(dealt.map((c) => c.getAttribute("data-index"))).toEqual([
      "1",
      "2",
      "3",
      "5",
      "8",
      "13",
      "21",
    ]);
    for (const card of dealt) expect(card.textContent).toBe(card.getAttribute("data-index"));
  });

  it("sticks the pin in while the story fits, and shows it loose once it doesn't", () => {
    useWorkspaceStore.setState({ stories: [done("a", 5), done("b", 8), done("c", 3)] });
    useEstimationGuideStore.setState({ referenceStoryIds: { "Fibonacci:5": ["a", "b"] } });
    render(<EstimationGuideClient />);
    const pin = (words: RegExp) =>
      screen
        .getAllByRole("listitem")
        .find((li) => words.test(li.textContent ?? ""))!
        .querySelector("[data-pin]")!;
    expect(pin(/^Story a$/)).toHaveAttribute("data-pin", "in");
    expect(pin(/^Story b\(now 8 pts\)$/)).toHaveAttribute("data-pin", "loose");
    const offer = screen.getByRole("button", { name: "Pin “Story c” as a reference for 3" });
    expect(offer.querySelector("[data-pin]")).toHaveAttribute("data-pin", "out");
  });

  it("paints a pin that is in use only", () => {
    const { container } = render(
      <>
        <StoryPin state="in" />
        <StoryPin state="out" />
      </>
    );
    const [used, free] = Array.from(container.querySelectorAll("[data-pin]"));
    expect(used.querySelector(".ink-paint")).not.toBeNull();
    expect(free.querySelector(".ink-paint")).toBeNull();
  });
});

describe("the tubes of days", () => {
  it("lay the shortest, the typical and the longest on one scale", () => {
    const { container } = render(
      <DaysTube points={3} shortest={5} typical={6} longest={9} scale={20} stuck={false} />
    );
    const [, bar, card] = Array.from(
      container.querySelector("[data-days]")!.children
    ) as HTMLElement[];
    expect(bar.style.left).toBe("25%");
    expect(bar.style.width).toBe("20%");
    expect(card.style.left).toBe("30%");
    expect(card.textContent).toBe("3");
    expect(container.querySelector("[data-stuck]")).toBeNull();
  });

  it("ring the size that is no slower than the one before it", () => {
    const day = (n: number) => new Date(Date.UTC(2026, 10, 2 + n)).toISOString();
    let n = 0;
    const took = (points: number, days: number): Story => {
      n += 1;
      return {
        id: `s${n}`,
        title: `Story ${n}`,
        points,
        status: "done",
        startedAt: day(0),
        doneAt: day(days - 1),
      };
    };
    // Threes typically take 6 days, fives 5 and eights 14.
    const stories = [
      ...[5, 6, 9].map((d) => took(3, d)),
      ...[4, 5, 6].map((d) => took(5, d)),
      ...[9, 14, 18, 20].map((d) => took(8, d)),
    ];
    useWorkspaceStore.setState({ stories });
    const { container } = render(<EstimationGuideClient />);
    const table = screen.getByRole("table", { name: /Days from start to done/ });
    const tubes = Array.from(table.querySelectorAll("[data-days]"));
    expect(tubes.map((t) => t.getAttribute("data-days"))).toEqual(["3", "5", "8"]);
    expect(tubes.map((t) => t.querySelector("[data-stuck]") !== null)).toEqual([
      false,
      true,
      false,
    ]);
    // On a phone the same tubes stand under the table; both are hidden from reading.
    expect(container.querySelectorAll("[data-days]")).toHaveLength(6);
    for (const t of Array.from(container.querySelectorAll("[data-days]")))
      expect(t).toHaveAttribute("aria-hidden", "true");
  });
});
