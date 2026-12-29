import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  BurdenCaught,
  BurdenHead,
  BurdenRow,
  COLUMNS_MAX,
  POINTS_ROWS,
  PointsChart,
} from "@/app/(tools)/team-time/burden-sign";
import { SheetHours, SheetRow, nightsOf, type SheetDay } from "@/app/(tools)/team-time/day-sheet";
import { DESKS_DRAWN, OfficeDesks } from "@/app/(tools)/team-time/office-desks";
import { HANDS_MAX, VoteHands } from "@/app/(tools)/team-time/vote-hands";
import type { Burden } from "@/lib/team-time/slots";

/** Team Time's drawings: every place, length and count of them is worked out from the data. */

const at = (iso: string) => Date.parse(iso);
const dayOf = (from: string, to: string, more: Partial<SheetDay> = {}): SheetDay => ({
  from: at(from),
  to: at(to),
  zone: "Europe/London",
  shared: [],
  everyone: true,
  ...more,
});
const JAN = dayOf("2026-01-14T00:00:00Z", "2026-01-15T00:00:00Z");
const boxes = (root: Element, selector: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(selector)).map((x) => [
    Math.round(parseFloat(x.style.left) * 10) / 10,
    Math.round(parseFloat(x.style.width) * 10) / 10,
  ]);

describe("the day sheet", () => {
  it("puts the hours, the night and the shared time where they fall, and says the times", () => {
    const { container } = render(
      <SheetRow
        day={{
          ...JAN,
          shared: [{ start: at("2026-01-14T12:00:00Z"), end: at("2026-01-14T15:00:00Z") }],
        }}
        label="Sam"
        spans={[{ start: at("2026-01-14T06:00:00Z"), end: at("2026-01-14T18:00:00Z") }]}
        className="bg-accent/30"
        emptyText="not working"
        timeZone="Europe/London"
      />
    );
    expect(screen.getByRole("img", { name: "Sam: 06:00–18:00" })).toBeInTheDocument();
    const strip = container.querySelector("[data-day-strip]")!;
    expect(boxes(strip, ".bg-accent\\/30")).toEqual([[25, 50]]);
    // Night until 07:00 and from 22:00.
    expect(boxes(strip, ".bg-text\\/10")).toEqual([
      [0, 29.2],
      [91.7, 8.3],
    ]);
    expect(boxes(strip, "[data-shared]")).toEqual([[50, 12.5]]);
    expect(strip).not.toHaveTextContent("not working");
  });

  it("cuts a shift that runs past midnight at the day's edges", () => {
    const { container } = render(
      <SheetRow
        day={JAN}
        label="Lee"
        spans={[
          { start: at("2026-01-13T20:00:00Z"), end: at("2026-01-14T06:00:00Z") },
          { start: at("2026-01-15T00:00:00Z"), end: at("2026-01-15T06:00:00Z") },
        ]}
        className="bg-accent/30"
        emptyText="not working"
      />
    );
    expect(boxes(container, ".bg-accent\\/30")).toEqual([[0, 25]]);
  });

  it("writes on an empty strip what its name says", () => {
    render(
      <SheetRow day={JAN} label="Everyone" spans={[]} className="" emptyText="no shared time" />
    );
    expect(screen.getByRole("img", { name: "Everyone: no shared time" })).toHaveTextContent(
      "no shared time"
    );
  });

  it("reads the clock on a day it changes: 23 hours, and an hour on after the change", () => {
    const { container, rerender } = render(<SheetHours day={JAN} label="Wed 14 Jan" />);
    expect(container).toHaveTextContent("Wed 14 Jan0006121824");
    // London goes from 01:00 to 02:00 on 29 March 2026.
    const spring = dayOf("2026-03-29T00:00:00Z", "2026-03-29T23:00:00Z");
    rerender(<SheetHours day={spring} label="Sun 29 Mar" />);
    expect(container).toHaveTextContent("Sun 29 Mar00071319");
  });

  it("counts a night on the person's own clock", () => {
    // Sydney is eleven hours ahead: its 22:00 is 11:00 UTC.
    expect(nightsOf("Australia/Sydney", JAN.from, JAN.to)).toEqual([
      { start: at("2026-01-14T11:00:00Z"), end: at("2026-01-14T20:00:00Z") },
    ]);
  });
});

describe("what a meeting costs each person", () => {
  it("has a sign per person in their order, under their badge", () => {
    const { container } = render(
      <>
        <BurdenHead names={["Ana", "Lee", "Sam"]} />
        <BurdenRow burdens={[0, 2, 1]} />
      </>
    );
    expect(container).toHaveTextContent("ALS");
    const signs = Array.from(container.querySelectorAll("[data-burden]"));
    expect(signs.map((s) => s.getAttribute("data-burden"))).toEqual(["0", "2", "1"]);
  });

  it("shows on a narrow page only whom it catches, each with their badge", () => {
    const { container, rerender } = render(
      <BurdenCaught names={["Ana", "Lee", "Sam"]} burdens={[0, 2, 1]} />
    );
    expect(container).toHaveTextContent(/^LS$/);
    const signs = Array.from(container.querySelectorAll("[data-burden]"));
    expect(signs.map((s) => s.getAttribute("data-burden"))).toEqual(["2", "1"]);
    rerender(<BurdenCaught names={["Ana", "Lee"]} burdens={[0, 0]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("counts the people it catches once a team has too many for columns", () => {
    const many: Burden[] = Array.from({ length: COLUMNS_MAX + 40 }, (_, i) =>
      i < 7 ? 2 : i < 10 ? 1 : 0
    );
    const { container } = render(
      <>
        <BurdenHead names={many.map((_, i) => `Person ${i}`)} />
        <BurdenRow burdens={many} />
      </>
    );
    expect(
      Array.from(container.querySelectorAll("[data-n]")).map((n) => n.getAttribute("data-n"))
    ).toEqual(["7", "3"]);
    expect(container.querySelectorAll("[data-burden]")).toHaveLength(2);
  });
});

describe("the points", () => {
  const rows = (points: number[]) =>
    points.map((p, i) => ({ id: `p${i}`, name: `Person ${i}`, points: p }));
  const bars = (root: Element) =>
    Array.from(root.querySelectorAll<HTMLElement>("[data-points]")).map((row) => {
      const bar = row.querySelector<HTMLElement>(".bg-accent\\/30")!;
      return bar.classList.contains("hidden") ? "none" : bar.style.width;
    });

  it("are lines of one scale, and nobody's nothing has none", () => {
    const { container } = render(<PointsChart rows={rows([5, 10, 0])} />);
    expect(bars(container)).toEqual(["50%", "100%", "none"]);
  });

  it("stay lines at zero for all, and past the marks", () => {
    const { container, rerender } = render(<PointsChart rows={rows([0, 0])} />);
    expect(bars(container)).toEqual(["none", "none"]);
    rerender(<PointsChart rows={rows([200, 50])} />);
    expect(bars(container)).toEqual(["100%", "25%"]);
    expect(container.querySelectorAll(".border-l")).toHaveLength(0);
  });

  it("show the most loaded of a big team", () => {
    const { container } = render(
      <PointsChart rows={rows(Array.from({ length: 50 }, (_, i) => i))} />
    );
    const shown = Array.from(container.querySelectorAll("[data-points]"));
    expect(shown).toHaveLength(POINTS_ROWS);
    expect(shown[0]).toHaveAttribute("data-points", "49");
  });
});

describe("the hands of a poll", () => {
  const hands = (root: Element) =>
    Array.from(root.querySelectorAll("[data-hand]")).map((h) => h.getAttribute("data-hand"));

  it("are one per answer, and a ring for whoever hasn't said", () => {
    const { container } = render(<VoteHands tally={{ yes: 2, maybe: 1, no: 1 }} waiting={2} />);
    expect(hands(container)).toEqual(["up", "up", "side", "down"]);
    expect(container.querySelectorAll("[data-waiting]")).toHaveLength(2);
  });

  it("become lengths when there are too many to count", () => {
    const { container } = render(
      <VoteHands tally={{ yes: HANDS_MAX, maybe: 0, no: 5 }} waiting={5} />
    );
    expect(hands(container)).toEqual(["up", "down"]);
    expect(container.querySelector("[data-hands=lengths]")).not.toBeNull();
  });

  it("are nothing for a poll without people", () => {
    const { container } = render(<VoteHands tally={{ yes: 0, maybe: 0, no: 0 }} waiting={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the desks of an office", () => {
  const desks = (root: Element) =>
    Array.from(root.querySelectorAll("[data-desk]")).map((d) => d.getAttribute("data-desk"));

  it("seat who is in and leave the others empty", () => {
    const { container } = render(<OfficeDesks names={["Ana", "Lee"]} seats={3} anchor={false} />);
    expect(desks(container)).toEqual(["taken", "taken", "empty"]);
  });

  it("of a big office say how many more are taken, and how many are empty", () => {
    const people = (n: number) => Array.from({ length: n }, (_, i) => `Person ${i}`);
    const office = (into: number, seats: number) => {
      const { container, unmount } = render(
        <OfficeDesks names={people(into)} seats={seats} anchor />
      );
      const drawn = desks(container);
      const more = Array.from(container.textContent!.matchAll(/\+(\d+)/g), (m) => Number(m[1]));
      unmount();
      return { each: drawn.filter((d) => d === "taken").length, all: drawn.length, more };
    };
    expect(office(8, 8)).toEqual({ each: 8, all: DESKS_DRAWN, more: [] });
    expect(office(30, 40)).toEqual({ each: 6, all: DESKS_DRAWN, more: [24, 10] });
    expect(office(8, 20)).toEqual({ each: 6, all: DESKS_DRAWN, more: [2, 12] });
    expect(office(3, 20)).toEqual({ each: 3, all: 4, more: [17] });
    expect(office(8, 9)).toEqual({ each: 6, all: DESKS_DRAWN, more: [2] });
    expect(office(20, 20)).toEqual({ each: 7, all: DESKS_DRAWN, more: [13] });
  });
});
