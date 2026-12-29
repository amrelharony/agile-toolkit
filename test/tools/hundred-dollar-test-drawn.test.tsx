import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Wallet } from "@/app/(tools)/hundred-dollar-test/money";
import { TeamResults, peoplePerHead } from "@/app/(tools)/hundred-dollar-test/team-results";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import {
  AllocationAnswerForm,
  Banknotes,
} from "@/components/collab/vote-room/allocation-answer-form";
import {
  AllocationResults,
  allocationMedals,
} from "@/components/collab/vote-room/allocation-results";
import type { AllocationSheet, RevealedAllocation } from "@/lib/realtime/vote-room/allocation";
import { allocationBandEdges } from "@/lib/realtime/vote-room/allocation";
import type { AllocationRound, PrioritizationItem } from "@/lib/stores/workspace-types";

/** What the $100 Test's notes, heads, flags and medals are worked out from. */

const notesOf = (el: Element) => el.querySelector("[data-notes]")?.getAttribute("data-notes");

describe("the $100 Test's money", () => {
  it("stands a note in the wallet for each $10 left, and tears one for each $10 too many", () => {
    const shown = (left: number) => {
      const { container } = render(<Wallet left={left} />);
      expect(container.innerHTML).not.toMatch(/NaN|undefined/);
      return notesOf(container);
    };
    expect([100, 34, 44.67, 0].map(shown)).toEqual(["10", "3.4", "4.467", "0"]);
    expect([-30, -5, -150].map(shown)).toEqual(["-3", "-0.5", "-10"]);
  });

  it("lays an amount out as notes, cut at the exact part of the last one", () => {
    const { container, rerender } = render(<Banknotes count={3.5} empty="ruled" />);
    expect(notesOf(container)).toBe("3.5/10");
    // Half of a 40-wide note that starts 2 into its place.
    expect(container.querySelector("svg svg")).toHaveAttribute("width", "22");
    rerender(<Banknotes count={0} empty="ruled" />);
    expect(notesOf(container)).toBe("0/10");
    expect(container.querySelector("svg svg")).toBeNull();
    rerender(<Banknotes count={25} empty="outlined" />);
    expect(notesOf(container)).toBe("10/10");
  });

  it("empties the row on the phone as amounts are typed, whatever the budget", () => {
    const sheet = (budget: number, unit: string): AllocationSheet => ({
      id: "s",
      title: "T",
      budget,
      unit,
      spendAll: true,
      items: ["Search", "Themes"].map((text) => ({ id: text, text })),
    });
    const form = (budget: number, unit: string) =>
      render(
        <LiveAnnouncerProvider>
          <AllocationAnswerForm sheet={sheet(budget, unit)} onSubmit={vi.fn()} />
        </LiveAnnouncerProvider>
      );
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });

    const hundred = form(100, "$");
    expect(notesOf(hundred.container)).toBe("10/10");
    type(/Search/, "35");
    expect(notesOf(hundred.container)).toBe("6.5/10");
    type(/Themes/, "65");
    expect(notesOf(hundred.container)).toBe("0/10");
    type(/Themes/, "90");
    expect(notesOf(hundred.container)).toBe("-2.5/10");
    hundred.unmount();

    // Seven points are seven notes; fifty are ten of five.
    const seven = form(7, "points");
    expect(notesOf(seven.container)).toBe("7/7");
    type(/Search/, "3");
    expect(notesOf(seven.container)).toBe("4/7");
    seven.unmount();
    const fifty = form(50, "points");
    type(/Search/, "20");
    expect(notesOf(fifty.container)).toBe("6/10");
  });
});

describe("a team round, drawn", () => {
  const item = (id: string, allocation?: number): PrioritizationItem => ({
    id,
    framework: "hundred-dollar",
    title: id,
    fields: allocation === undefined ? {} : { allocation },
    status: "open",
    updatedAt: "2026-10-01T09:00:00.000Z",
  });
  const round = (ballots: number, items: [string, number, number[]][]): AllocationRound => ({
    id: "allocationRound_1",
    tool: "hundred-dollar-test",
    roundId: "r",
    title: "$100 Test",
    budget: 100,
    unit: "$",
    spendAll: true,
    date: "2026-10-20",
    closedAt: "2026-10-20T10:00:00.000Z",
    minN: 3,
    ballots,
    source: "room",
    bandEdges: allocationBandEdges(100),
    items: items.map(([itemId, total, bands]) => ({
      itemId,
      text: itemId,
      total,
      backers: ballots - bands[0],
      bands,
    })),
  });
  const rows = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>("ul > li"), (li) => ({
      width: li.querySelector<HTMLElement>(".meter-fill")?.style.width,
      apart: li.querySelector<HTMLElement>("[data-apart]")?.style.cssText,
      heads: Array.from(li.querySelectorAll("[data-heads]"), (el) => el.getAttribute("data-heads")),
      half: li.querySelector("[data-middle-half]")?.getAttribute("data-middle-half"),
    }));

  it("fills each tube to the average, and brackets it once $5 or more from the agreed split", () => {
    const { container } = render(
      <TeamResults
        round={round(5, [
          ["a", 200, [0, 0, 1, 3, 1]],
          ["b", 170, [0, 0, 2, 3, 0]],
          ["c", 130, [0, 1, 2, 2, 0]],
        ])}
        rows={[item("a", 50), item("b", 30), item("c", 24)]}
      />
    );
    const [a, b, c] = rows(container);
    expect([a.width, b.width, c.width]).toEqual(["40%", "34%", "26%"]);
    expect(a.apart).toMatch(/left: 40%; width: (10|9\.9+\d*|10\.0+\d*)%/);
    expect([b.apart, c.apart]).toEqual([undefined, undefined]);
    // One head for each person, and the bands the middle half fell in.
    expect(a.heads).toEqual(["0", "0", "1", "3", "1"]);
    expect([a.half, b.half, c.half]).toEqual(["3-3", "2-3", "2-3"]);
    expect(container.textContent).not.toMatch(/Each head/);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  it("lets a head stand for several people in a big round, and says so", () => {
    expect([0, 1, 10, 11, 20, 21, 50, 51, 999].map(peoplePerHead)).toEqual([
      1, 1, 1, 2, 2, 5, 5, 10, 100,
    ]);
    const { container } = render(
      <TeamResults round={round(47, [["a", 1900, [0, 1, 5, 41, 0]]])} rows={[item("a")]} />
    );
    expect(rows(container)[0].heads).toEqual(["0", "0.2", "1", "8.2", "0"]);
    expect(container.textContent).toMatch(/Each head is 5 people\./);
  });

  it("gives the three highest totals a medal, a shared one when they are level", () => {
    expect(allocationMedals([180, 120, 120, 80, 0])).toEqual([1, 2, 2, null, null]);
    expect(allocationMedals([5, 5, 5, 5])).toEqual([1, 1, 1, 1]);
    expect(allocationMedals([10, 30, 20])).toEqual([3, 1, 2]);
    expect(allocationMedals([0, 0])).toEqual([null, null]);
    expect(allocationMedals([])).toEqual([]);
  });

  it("dashes the part of a total that is over its item's cap", () => {
    const sheet: AllocationSheet = {
      id: "s",
      title: "T",
      budget: 100,
      unit: "$",
      spendAll: true,
      items: [
        { id: "a", text: "A", cap: 60 },
        { id: "b", text: "B", cap: 500 },
        { id: "c", text: "C" },
      ],
    };
    const got = (total: number): RevealedAllocation => ({ total, backers: null, bands: null });
    const { container } = render(
      <AllocationResults
        sheet={sheet}
        revealed={[got(240), got(160), got(0)]}
        minN={3}
        ballots={4}
      />
    );
    const widthOf = (el: HTMLElement | null) =>
      el ? Math.round(parseFloat(el.style.width) * 1000) / 1000 : null;
    const tubes = Array.from(container.querySelectorAll(".meter"), (m) => [
      widthOf(m.querySelector(".meter-fill")),
      widthOf(m.querySelector("[data-refunded]")),
    ]);
    // $240 is $60 on average: a quarter of it was kept.
    expect(tubes).toEqual([
      [15, 45],
      [40, null],
      [null, null],
    ]);
  });
});
