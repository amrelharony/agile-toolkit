import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  ChangeFlow,
  ChangeTrail,
  PatternMark,
  QuarterCards,
  flowOf,
  teamPaint,
  teamPlace,
  trailOf,
} from "@/app/(tools)/reteaming/change-picture";
import { lanePaint } from "@/components/boards/board-art";
import { PATTERN_ART } from "@/lib/ink/drawings/options/reteaming";
import { PATTERNS } from "@/lib/reteaming/patterns";
import type { Reteaming, ReteamingPerson } from "@/lib/stores/workspace-types";

const TODAY = "2026-12-28";

const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "r1",
  title: "Payments in two",
  pattern: "grow-and-split",
  status: "idea",
  teams: ["Payments", "Cards"],
  people: [],
  checklist: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

const person = (id: string, from?: string, to?: string): ReteamingPerson => ({
  id,
  label: id,
  ...(from ? { from } : {}),
  ...(to ? { to } : {}),
});

describe("a pattern's picture", () => {
  it("is there for every pattern the page offers", () => {
    for (const p of PATTERNS) expect(PATTERN_ART[p.id], p.id).toBeDefined();
  });

  it("is ticked once the change is done", () => {
    const { container, rerender } = render(<PatternMark r={change({ status: "planned" })} />);
    expect(container.querySelector("[data-chosen]")).toBeNull();
    expect(container.querySelector("[data-ink]")).toHaveAttribute("data-ink", "grow-and-split");
    rerender(<PatternMark r={change({ status: "done" })} />);
    expect(container.querySelector("[data-chosen]")).not.toBeNull();
  });
});

describe("a team's place and paint", () => {
  const r = change();

  it("goes by the team's name, whatever its case", () => {
    expect(teamPlace(r, "cards ")).toBe(1);
    expect(teamPaint(r, "CARDS")).toBe(lanePaint(1));
  });

  it("is none for a team the change doesn't list, or for no team", () => {
    expect(teamPlace(r, "Checkout")).toBeNull();
    expect(teamPlace(r, undefined)).toBeNull();
    expect(teamPaint(r, undefined)).toBeUndefined();
  });
});

describe("who goes where", () => {
  it("counts every person once, from their team before to their team after", () => {
    const r = change({
      people: [
        person("a", "Payments", "Payments"),
        person("b", "Payments", "Cards"),
        person("c", undefined, "Cards"),
        person("d", "Payments"),
      ],
    });
    expect(flowOf(r)).toEqual([
      { from: 0, to: 0 },
      { from: 0, to: 1 },
      { from: null, to: 1 },
      { from: 0, to: null },
    ]);
    const { container } = render(<ChangeFlow r={r} />);
    const picture = container.firstElementChild!;
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(picture.textContent).toBe(
      "BeforeAfterPayments3Cards0Not in these teams1Payments1Cards2Not in these teams1"
    );
  });

  it("is left out while nobody is listed", () => {
    const { container } = render(<ChangeFlow r={change()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("where the change stands", () => {
  const states = (r: Reteaming) => trailOf(r, TODAY).map((s) => s.state);

  it("walks the trail as far as the status says", () => {
    expect(states(change())).toEqual(["now", "next", "next", "next"]);
    expect(states(change({ status: "planned" }))).toEqual(["done", "now", "next", "next"]);
    expect(states(change({ status: "done", date: "2026-12-20" }))).toEqual([
      "done",
      "done",
      "done",
      "next",
    ]);
  });

  it("stands at the check-in from its day on", () => {
    const r = change({ status: "done", date: "2026-11-30" });
    expect(trailOf(r, TODAY)[3]).toMatchObject({ day: "2026-12-28", state: "now", late: true });
    expect(trailOf(r, "2026-12-27")[3]).toMatchObject({ day: "2026-12-28", state: "next" });
  });

  it("ends where the change was dropped", () => {
    const steps = trailOf(change({ status: "dropped", date: "2027-01-10" }), TODAY);
    expect(steps.map((s) => s.label)).toEqual(["Idea", "Dropped"]);
    expect(steps[1].end).toBe(true);
  });

  it("has a leaf for each day there is, and is hidden from assistive tech", () => {
    const { container, rerender } = render(<ChangeTrail r={change()} today={TODAY} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll("[data-leaf]")).toHaveLength(0);
    rerender(<ChangeTrail r={change({ date: "2027-01-18" })} today={TODAY} />);
    expect(
      Array.from(container.querySelectorAll("[data-leaf]"), (leaf) => leaf.textContent)
    ).toEqual(["Jan18", "Feb15"]);
  });
});

describe("changes done by quarter", () => {
  const tallies = (quarters: { quarter: string; count: number }[]) => {
    const { container } = render(<QuarterCards quarters={quarters} />);
    return Array.from(container.querySelectorAll("[data-tally]"), (t) =>
      t.getAttribute("data-tally")
    );
  };

  it("lays a card for each change, the newest quarter last", () => {
    expect(
      tallies([
        { quarter: "2026 Q4", count: 3 },
        { quarter: "2026 Q3", count: 1 },
      ])
    ).toEqual(["1/1", "3/3"]);
  });

  it("shows six quarters at most, and nothing without any", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ quarter: `Q${i}`, count: i + 1 }));
    expect(tallies(many)).toEqual(["6/6", "5/5", "4/4", "3/3", "2/2", "1/1"]);
    expect(tallies([])).toEqual([]);
  });
});
