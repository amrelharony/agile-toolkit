/** What Flow Insights draws: every length and count comes from the numbers beside it. */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RepeatColumn } from "@/app/(tools)/flow-insights/components/failure-section";
import {
  GapMeter,
  MixBar,
  TargetTube,
  targetParts,
} from "@/app/(tools)/flow-insights/components/mix-art";
import { TeamStrip } from "@/app/(tools)/flow-insights/components/team-strip";
import type { MixItem, MixPeriod, TargetGap } from "@/lib/flow/distribution";
import type { StabilityRow } from "@/lib/flow/stability";
import type { WorkType } from "@/lib/stores/workspace-types";

const item = (id: string, type: WorkType | null, guessed = false): MixItem => ({
  kind: "story",
  id,
  title: id,
  doneOn: "2026-10-05",
  type,
  typeBy: type ? (guessed ? "keywords" : "set") : null,
  failure: false,
  failureWhy: null,
  reopened: false,
  demand: null,
});

const period = (items: MixItem[]): MixPeriod => ({
  id: "s1",
  label: "Sprint 1",
  end: null,
  items,
  finished: items.length,
  counts: { feature: 0, defect: 0, debt: 0, risk: 0 },
  unsorted: 0,
  guessed: 0,
  failure: 0,
  failurePct: null,
});

const gap = (delivered: number | null, target: number): TargetGap => ({
  type: "debt",
  target,
  delivered,
  gap: delivered === null ? null : delivered - target,
  count: 1,
  guessed: 0,
  sorted: delivered === null ? 0 : 4,
});

const row = (over: Partial<StabilityRow>): StabilityRow => ({
  sprintId: "s",
  name: "Sprint",
  endDate: null,
  people: 5,
  stayed: 5,
  joined: [],
  left: [],
  pct: 100,
  source: "capacity",
  rough: false,
  pointsCompleted: null,
  ...over,
});

const widths = (root: Element) => Array.from(root.children, (c) => (c as HTMLElement).style.width);

describe("a period's bar", () => {
  it("gives each kind its share, with the strip as long as the guessed part of it", () => {
    const { container } = render(
      <MixBar
        period={period([
          item("a", "feature"),
          item("b", "defect", true),
          item("c", "defect"),
          item("d", null),
        ])}
      />
    );
    const [bar, strips] = Array.from(container.querySelector("[data-mix-bar]")!.children);
    expect(widths(bar)).toEqual(["25%", "50%", "25%"]);
    expect(bar).toHaveTextContent("121");
    expect(widths(strips)).toEqual(["25%", "50%", "25%"]);
    expect(widths(strips.children[1])).toEqual(["50%"]);
    expect(strips.children[0].children).toHaveLength(0);
  });

  it("leaves the count out where it has no room, and is empty with nothing finished", () => {
    const many = Array.from({ length: 60 }, (_, i) => item(`f${i}`, "feature"));
    const { container, rerender } = render(
      <MixBar period={period([...many, item("r", "risk")])} />
    );
    expect(container).toHaveTextContent(/^60$/);
    rerender(<MixBar period={period([])} />);
    expect(container.querySelector(".meter")!.children).toHaveLength(0);
  });
});

describe("a kind against its target", () => {
  const bracket = (g: TargetGap) => {
    const { container } = render(<GapMeter gap={g} />);
    return container.querySelector<HTMLElement>("[data-gap] > div:last-child > span");
  };

  it("brackets the gap from five points on, on either side of the flag", () => {
    expect(bracket(gap(40, 15))).toHaveStyle({ left: "15%", width: "25%" });
    expect(bracket(gap(10, 15))).toHaveStyle({ left: "10%", width: "5%" });
    expect(bracket(gap(16, 15))).toBeNull();
    expect(bracket(gap(null, 15))).toBeNull();
  });
});

describe("the four shares adding up", () => {
  const draft = (feature: string, defect: string, debt: string, risk: string) => ({
    feature,
    defect,
    debt,
    risk,
  });

  it("ends on the line at exactly 100, short of it under and past it over", () => {
    const end = (d: Record<WorkType, string>) => {
      const { parts, line } = targetParts(d);
      return Math.round((parts.reduce((n, p) => n + p.width, 0) - line) * 100) / 100;
    };
    expect(end(draft("60", "15", "15", "10"))).toBeCloseTo(0, 5);
    expect(end(draft("30", "15", "15", "10"))).toBe(-25);
    expect(end(draft("66", "20", "14", "12"))).toBe(10);
    // Far over, the whole tube is the sum and the line moves in.
    expect(targetParts(draft("400", "0", "0", "0")).line).toBe(25);
  });

  it("counts a blank, a bad or a negative number as nothing", () => {
    const { container } = render(<TargetTube draft={draft("", "x", "-5", "30")} />);
    const paint = container.querySelector("[data-target-tube]")!.children[1];
    expect(widths(paint)).toEqual(["25%"]);
  });
});

describe("the repeat work's column", () => {
  it("is as tall as what finished, painted up to the repeat part", () => {
    const { container, rerender } = render(<RepeatColumn finished={5} repeat={2} most={10} />);
    const column = () => container.querySelector<HTMLElement>("[data-column]")!;
    expect(column().style.height).toBe("2.5rem");
    expect((column().firstElementChild as HTMLElement).style.height).toBe("40%");
    rerender(<RepeatColumn finished={10} repeat={0} most={10} />);
    expect(column().style.height).toBe("5rem");
    expect(column().children).toHaveLength(0);
  });
});

describe("who stayed, joined and left", () => {
  it("draws a head for each who stayed and a badge for each who came or went", () => {
    const { container } = render(
      <TeamStrip
        rows={[
          row({ sprintId: "a", people: 3, stayed: 0, pct: null }),
          row({ sprintId: "b", people: 3, stayed: 2, joined: ["Fay"], left: ["Eli"], pct: 50 }),
        ]}
      />
    );
    const [first, second] = Array.from(container.querySelector("[data-team-strip]")!.children);
    expect(first.querySelector("[data-tally]")).toHaveAttribute("data-tally", "3/3");
    expect(second.querySelector("[data-tally]")).toHaveAttribute("data-tally", "2/2");
    expect(second.querySelectorAll("[data-joined]")).toHaveLength(1);
    expect(second.querySelectorAll("[data-left]")).toHaveLength(1);
    expect(second).toHaveTextContent("50%");
  });

  it("cuts a long team and says how many more there are", () => {
    const names = Array.from({ length: 8 }, (_, i) => `Person ${i}`);
    const { container } = render(
      <TeamStrip rows={[row({ people: 38, stayed: 30, joined: names, left: names })]} />
    );
    expect(container.querySelectorAll("[data-joined]")).toHaveLength(5);
    expect(container.querySelectorAll("[data-left]")).toHaveLength(5);
    expect(container).toHaveTextContent("+18");
    expect(container.textContent!.match(/\+3/g)).toHaveLength(2);
  });
});
