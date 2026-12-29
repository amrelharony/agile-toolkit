/**
 * What the Sprint Goal Builder draws from the goal itself: the flag its words are
 * written on, the way across the steps, the rungs and the tubes. Decorative, so
 * these read the markup; the words have their own tests.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { GoalSheet } from "@/app/(tools)/sprint-goal/goal-sheet";
import { OkrMeter } from "@/app/(tools)/sprint-goal/okr-meter";
import { StepOnTrail } from "@/app/(tools)/sprint-goal/step-trail";
import type { Okr } from "@/lib/stores/workspace-types";

const okr = (id: string, current: number | null): Okr =>
  ({
    id,
    objective: `Objective ${id}`,
    quarter: "2026 Q4",
    keyResults:
      current === null ? [] : [{ id: `${id}-kr`, title: "Sign-ups", current, target: 100 }],
  }) as Okr;

const sheet = (props: Partial<ComponentProps<typeof GoalSheet>> = {}) =>
  render(
    <GoalSheet
      objective=""
      goal=""
      checks={[true, false, true, true, false]}
      missing={["Measurable", "Time-bound"]}
      criteria={[]}
      okrs={[]}
      notes={[]}
      {...props}
    />
  ).container;

const widths = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>(".meter-fill")).map((f) => f.style.width);

describe("the goal sheet", () => {
  it("flies the flag once there is a goal, and leaves it unpainted before", () => {
    const empty = sheet();
    expect(empty.querySelector('[data-cloth="unset"] .ink-tint')).toBeNull();
    expect(empty.querySelectorAll("[data-tick]")).toHaveLength(0);
    expect(sheet({ goal: "  " }).querySelector('[data-cloth="flying"]')).toBeNull();
    const set = sheet({ goal: "Pay in one tap" });
    expect(set.querySelector('[data-cloth="flying"] .ink-tint')).not.toBeNull();
    expect(screen.getAllByText("Pay in one tap")).toHaveLength(1);
  });

  it("ticks the checks that pass, in their order, and says the same count", () => {
    const root = sheet({ goal: "Pay in one tap" });
    expect(
      Array.from(root.querySelectorAll("[data-tick]")).map((t) => t.getAttribute("data-tick"))
    ).toEqual(["done", "open", "done", "done", "open"]);
    expect(root).toHaveTextContent("Checks 3/5, missing Measurable, Time-bound");
  });

  it("numbers a rung for each criterion", () => {
    const criteria = Array.from({ length: 12 }, (_, i) => ({
      id: `c${i}`,
      text: `Criterion ${i + 1}`,
      relevantChecked: false,
    }));
    const root = sheet({ criteria });
    // Read out too, as a numbered list's own numbers are.
    expect(screen.getAllByRole("listitem").map((li) => li.firstElementChild?.textContent)).toEqual(
      criteria.map((_, i) => String(i + 1))
    );
    expect(root.querySelector("ol > li > [aria-hidden]")).toBeNull();
  });

  it("fills each linked OKR's tube to its own share, and dashes the one with nothing to measure", () => {
    const root = sheet({ okrs: [okr("a", 40), okr("b", 0), okr("c", 250), okr("d", null)] });
    expect(widths(root)).toEqual(["40%", "0%", "100%"]);
    expect(root.querySelectorAll("[data-unmeasured]")).toHaveLength(1);
  });
});

describe("the tubes and the trail", () => {
  it("stands the target's flag at the tube's end", () => {
    const { container } = render(<OkrMeter percent={66} />);
    expect(widths(container)).toEqual(["66%"]);
    expect(container.querySelector<SVGElement>('[style*="100%"]')).not.toBeNull();
  });

  it("ticks a step once it is written, and inks the path on from it", () => {
    const written = [true, false, true, false];
    const stop = (index: number) =>
      render(<StepOnTrail index={index} written={written} />).container;
    const paths = (root: Element) =>
      Array.from(root.querySelectorAll('svg[viewBox="0 0 100 6"] path')).map((p) =>
        p.classList.contains("ink-tone-ink")
      );
    expect(paths(stop(0))).toEqual([true]);
    expect(paths(stop(1))).toEqual([true, false]);
    expect(paths(stop(2))).toEqual([false, true]);
    expect(paths(stop(3))).toEqual([true]);
  });
});
