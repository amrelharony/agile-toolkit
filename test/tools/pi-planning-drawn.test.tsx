/**
 * What PI Planning draws from its numbers: the strings from a dependency to the
 * team it waits on, how full an iteration is, the ROAM sheet's signs, the load
 * scale, the vote's average and the run of closed PIs. Each at nothing, at an
 * ordinary number and past the end.
 */

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProgramBoard } from "@/app/(tools)/pi-planning/board";
import {
  MARKS_MAX,
  hangStrings,
  stringLinks,
  type StringLink,
} from "@/app/(tools)/pi-planning/board-strings";
import type { DependencyView } from "@/app/(tools)/pi-planning/load";
import { LoadChart, loadScale } from "@/app/(tools)/pi-planning/load-chart";
import { ClosedPis } from "@/app/(tools)/pi-planning/predictability-section";
import { RoamSheet } from "@/app/(tools)/pi-planning/roam-sheet";
import { SavedVotes } from "@/app/(tools)/pi-planning/saved-votes";
import type { PiItem, PiRecord, PiState, PiTeam } from "@/lib/pi-planning/model";
import { roamGroups } from "@/lib/pi-planning/roam";

const team = (id: string, name: string, velocity?: number): PiTeam => ({
  id,
  name,
  ...(velocity ? { velocity } : {}),
});
const item = (id: string, over: Partial<PiItem> = {}): PiItem => ({
  id,
  title: `Item ${id}`,
  teamId: "a",
  iteration: 0,
  kind: "feature",
  ...over,
});
const board = (over: Partial<PiState> = {}): PiState => ({
  teams: [team("a", "Cards", 10), team("b", "Payments", 20)],
  items: [],
  iterations: 2,
  objectives: [],
  ...over,
});
const view = (id: string, waitsOn: string, over: Partial<DependencyView> = {}): DependencyView => ({
  item: item(id, { kind: "dependency" }),
  waitsOn,
  overdue: false,
  ...over,
});
const views = (...list: DependencyView[]) => new Map(list.map((v) => [v.item.id, v]));
const show = (node: React.ReactElement) => render(<TooltipProvider>{node}</TooltipProvider>);

describe("strings to the team a dependency waits on", () => {
  it("go to a team on the board, by its name", () => {
    const links = stringLinks(
      board(),
      views(
        view("1", " payments ", { status: "open" }),
        view("2", "Payments", { status: "open", overdue: true }),
        view("3", "Payments"),
        view("4", "Legal", { status: "open" }),
        view("5", "Cards", { status: "open" }),
        view("6", "")
      )
    );
    // Not to a team that isn't here, nor to the slip's own.
    expect(links).toEqual([
      { itemId: "1", teamId: "b", state: "open" },
      { itemId: "2", teamId: "b", state: "overdue" },
      { itemId: "3", teamId: "b", state: null },
    ]);
  });

  const slip = { x: 100, y: 200, gap: 110 };
  const strips = new Map([
    ["above", { top: 0, bottom: 40 }],
    ["below", { top: 500, bottom: 540 }],
  ]);
  const link = (i: number, teamId: string): StringLink => ({
    itemId: String(i),
    teamId,
    state: "open",
  });

  it("start at the slip and end on the nearest edge of the team's strip", () => {
    const slips = new Map([
      ["0", slip],
      ["1", slip],
    ]);
    const [down, up] = hangStrings([link(0, "below"), link(1, "above")], slips, strips);
    expect(down.from).toEqual({ x: 100, y: 200 });
    expect(down.to.y).toBe(500);
    expect(up.to.y).toBe(40);
    // Side by side, within the gap (5 px each way from its middle, and the slip's own margin).
    expect(down.to.x).not.toBe(up.to.x);
    for (const s of [down, up]) expect(Math.abs(s.to.x - slip.gap)).toBeLessThanOrEqual(6);
  });

  it("are left out where nothing is laid out, and lose their marks when there are too many", () => {
    expect(hangStrings([], new Map(), strips)).toEqual([]);
    expect(hangStrings([link(0, "below")], new Map(), strips)).toEqual([]);
    expect(hangStrings([link(0, "gone")], new Map([["0", slip]]), strips)).toEqual([]);
    const many = Array.from({ length: MARKS_MAX + 1 }, (_, i) => link(i, "below"));
    const slips = new Map(many.map((l) => [l.itemId, slip]));
    const few = hangStrings(many.slice(0, 3), slips, strips).map((s) => s.to.y);
    expect(few).toEqual([500, 485, 470]);
    // With no marks to stand under each other, every line reaches the strip.
    expect(new Set(hangStrings(many, slips, strips).map((s) => s.to.y))).toEqual(new Set([500]));
  });
});

describe("the board", () => {
  const open = (state: PiState) => {
    const nothing = vi.fn();
    return show(
      <ProgramBoard
        state={state}
        views={new Map()}
        today="2026-12-28"
        editing={null}
        setEditing={nothing}
        onClose={nothing}
        refFor={() => nothing}
        actions={{
          saveTeam: nothing,
          removeTeam: nothing,
          addItem: nothing,
          saveItem: nothing,
          moveItem: nothing,
          removeItem: nothing,
          setStatus: nothing,
          relink: nothing,
        }}
      />
    );
  };
  const fills = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>(".meter-fill")).map((f) => f.style.width);

  it("fills each iteration's tube with its share of the capacity, and spills over it", () => {
    open(board({ items: [item("1", { points: 4 }), item("2", { iteration: 1, points: 15 })] }));
    const cards = screen.getByRole("region", { name: "Cards" });
    expect(fills(cards)).toEqual(["40%", "100%"]);
    expect(cards.querySelectorAll("[data-over]")).toHaveLength(1);
    expect(within(cards).getByText("Over capacity by 5 pts")).toBeInTheDocument();
    expect(fills(screen.getByRole("region", { name: "Payments" }))).toEqual(["0%", "0%"]);
  });

  it("draws no tube without a velocity, and keeps points as words", () => {
    open(board({ teams: [team("a", "Cards")], items: [item("1", { points: 12.5 })] }));
    const cards = screen.getByRole("region", { name: "Cards" });
    expect(cards.querySelector(".meter")).toBeNull();
    expect(cards).toHaveTextContent("Feature12.5 pts");
  });
});

describe("the load scale", () => {
  it("ends at a full PI, or at the most loaded team", () => {
    expect(loadScale(board({ teams: [] }))).toBe(100);
    expect(loadScale(board({ items: [item("1", { points: 5 })] }))).toBe(100);
    // 30 of 20 points: every tube is ruled to 150%, its flag at two thirds.
    const over = board({ items: [item("1", { points: 30 })] });
    expect(loadScale(over)).toBe(150);
    const { container } = show(<LoadChart state={over} />);
    const widths = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill")).map(
      (f) => f.style.width
    );
    expect(widths).toEqual(["100%", "0%"]);
  });
});

describe("the ROAM sheet", () => {
  it("has a sign for every risk in its corner, and a number past eight", () => {
    const risks = [
      item("1", { kind: "risk", roam: "owned" }),
      ...Array.from({ length: 11 }, (_, i) => item(`m${i}`, { kind: "risk", roam: "mitigated" })),
    ];
    const { container } = render(<RoamSheet groups={roamGroups(board({ items: risks }))} />);
    const corners = Array.from(container.querySelectorAll<HTMLElement>("[data-signs]"));
    expect(corners.map((c) => c.dataset.signs)).toEqual(["0", "1", "0", "11"]);
    expect(corners.map((c) => c.querySelectorAll("svg").length)).toEqual([0, 1, 0, 8]);
    expect(corners[3]).toHaveTextContent("+3");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });
});

describe("the vote and the closed PIs", () => {
  it("put the average on its line from 1 to 5", () => {
    const { container } = show(
      <SavedVotes
        state={board({
          confidence: [
            {
              id: "v",
              at: "2026-12-20T10:00:00.000Z",
              scope: "train",
              scopeName: "Whole train",
              counts: [0, 0, 1, 1, 0],
              ballots: 2,
              source: "facilitator",
            },
          ],
        })}
        update={vi.fn()}
      />
    );
    expect(container.querySelector<HTMLElement>("[data-average]")?.dataset.average).toBe("3.5");
    expect(container.querySelectorAll("[data-hand]")).toHaveLength(5);
  });

  const closed = (id: string, actual: number, planned = 100): PiRecord => ({
    id,
    name: `PI ${id}`,
    closedAt: "2026-06-01",
    teams: [{ teamId: "a", name: "Cards", plannedBv: planned, actualBv: actual }],
  });
  const run = (history: PiRecord[]) =>
    show(<ClosedPis history={history} update={vi.fn()} />).container.querySelector<HTMLElement>(
      "[data-run]"
    );

  it("run from the oldest once two have a number", () => {
    expect(run([])).toBeNull();
    // One planned nothing, so it has no percentage and no dot.
    expect(run([closed("1", 85), closed("2", 0, 0)])).toBeNull();
    const dots = run([closed("1", 60), closed("2", 140)]);
    expect(dots?.dataset.run).toBe("2");
    expect(dots?.textContent).toMatch(/80–100%60%140%PI 1PI 2/);
  });
});
