import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DecisionCard } from "@/app/(tools)/decision-log/decision-card";
import {
  DaysToDecide,
  dayScale,
  OptionTicket,
  stackedDays,
  statusArt,
  trailOf,
} from "@/app/(tools)/decision-log/record-art";
import { TemplateSwitch } from "@/app/(tools)/decision-log/template-switch";
import { daysToDecide } from "@/app/(tools)/decision-log/view";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { timeToDecide } from "@/lib/decisions/model";
import type { Decision } from "@/lib/stores/workspace-types";

/** What the decision log's sheets, trails, tabs and line of days are drawn from. */

const rec = (over: Partial<Decision> = {}): Decision => ({
  id: "d1",
  title: "Move the API",
  decision: "We move it.",
  status: "accepted",
  date: "2026-12-08",
  template: "adr",
  number: 4,
  ...over,
});

const card = (d: Decision, all: Decision[] = [d], expanded = false) =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ul>
          <DecisionCard
            decision={d}
            all={all}
            today="2026-12-28"
            roster={[]}
            expanded={expanded}
            onToggle={vi.fn()}
            onJump={vi.fn()}
            onChange={vi.fn()}
            onDelete={vi.fn()}
          />
        </ul>
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const headOf = () => screen.getByRole("button", { expanded: false });
/** What is heard: the words without the parts hidden from screen readers. */
const heard = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
  return copy.textContent;
};

describe("a record's sheet", () => {
  it("says what it said, whatever is drawn round the words", () => {
    card(rec({ decidedAt: "2026-12-14" }));
    expect(heard(headOf())).toBe(
      [
        "ADR-0004",
        "ADR",
        "Accepted",
        "Move the API",
        "Raised 2026-12-08 · decided 2026-12-14",
      ].join("")
    );
  });

  it("walks as far down the trail as the record got", () => {
    const trail = (over: Partial<Decision>) =>
      trailOf(rec(over)).map((s) => `${s.state}: ${s.words ?? "-"}`);
    expect(trail({ status: "proposed", decision: "" })).toEqual([
      "done: Raised 2026-12-08",
      "now: -",
    ]);
    // A DACI or RAPID decision is carried out too.
    expect(trail({ status: "proposed", template: "daci" })).toEqual([
      "done: Raised 2026-12-08",
      "now: -",
      "next: -",
    ]);
    expect(trail({ template: "rapid", decidedAt: "2026-12-14" })).toEqual([
      "done: Raised 2026-12-08",
      "done: decided 2026-12-14",
      "now: -",
    ]);
    expect(
      trail({ template: "rapid", decidedAt: "2026-12-14", implementedAt: "2026-12-20" })
    ).toEqual([
      "done: Raised 2026-12-08",
      "done: decided 2026-12-14",
      "done: carried out 2026-12-20",
    ]);
    // Turned down or replaced: nothing is left to carry out.
    expect(trail({ status: "rejected", template: "rapid", decidedAt: "2026-12-14" })).toEqual([
      "done: Raised 2026-12-08",
      "done: decided 2026-12-14",
    ]);
    expect(trail({ status: "superseded", template: "daci" })).toEqual([
      "done: Raised 2026-12-08",
      "done: -",
    ]);
    expect(trail({ status: "proposed", date: "", reopenedAt: "2026-12-20" })).toEqual([
      "done: Raised on an unknown day",
      "now: reopened 2026-12-20",
    ]);
  });

  it("shows the records it replaced under it: two by number, the rest counted", () => {
    const old = [1, 2, 3, 5].map((n) =>
      rec({ id: `o${n}`, number: n, status: "superseded", supersededBy: "d1" })
    );
    const { container, unmount } = card(rec(), [rec(), ...old]);
    const under = container.querySelectorAll("h3 span[aria-hidden].font-mono");
    expect(Array.from(under, (t) => t.textContent)).toEqual(["ADR-0001", "ADR-0002", "+2"]);
    expect(container.querySelector("[data-older-sheet]")).not.toBeNull();
    // The numbers aren't in the button's name: the open record says whom it supersedes.
    expect(heard(headOf())).toBe(
      ["ADR-0004", "ADR", "Accepted", "Move the API", "Raised 2026-12-08"].join("")
    );
    unmount();
    const alone = card(rec(), [rec(), rec({ id: "o9", status: "superseded", supersededBy: "x" })]);
    expect(alone.container.querySelector("[data-older-sheet]")).toBeNull();
  });

  it("letters the options and ticks the chosen one", () => {
    const options = [
      { id: "a", text: "Stay" },
      { id: "b", text: "Go" },
    ];
    const { container } = card(rec({ options, chosenOptionId: "b" }), undefined, true);
    const tickets = Array.from(container.querySelectorAll("[data-ticket]"));
    expect(tickets.map((t) => [t.textContent, t.getAttribute("data-ticket")])).toEqual([
      ["A", ""],
      ["B", "chosen"],
    ]);
    expect(tickets.every((t) => t.getAttribute("aria-hidden") === "true")).toBe(true);
    const past = render(<OptionTicket index={26} chosen={false} />);
    expect(past.container.textContent).toBe("27");
  });
});

describe("the page round the records", () => {
  it("names each form's link by its word alone", () => {
    render(<TemplateSwitch template="daci" />);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    const daci = screen.getByRole("link", { name: "DACI" });
    expect(daci).toHaveAttribute("aria-current", "page");
    expect(daci).toHaveAccessibleDescription("Driver, Approver, Contributors, Informed");
    expect(screen.getByRole("link", { name: "ADR" })).not.toHaveAttribute("aria-current");
  });

  it("leaves a status nobody has in pencil", () => {
    const paints = (n: number) =>
      statusArt("accepted", n).strokes.flatMap((s) =>
        s.fill && s.fill !== "paper" ? [s.fill] : []
      );
    expect(paints(0)).toEqual([]);
    expect(paints(1)).toEqual(["success"]);
    expect(paints(50)).toEqual(["success"]);
  });
});

describe("how long decisions took, drawn", () => {
  it("rules a line that ends on a tick, whatever the longest took", () => {
    expect([0, 1, 6, 7, 13, 33, 35, 400, 3000].map((n) => dayScale(n))).toEqual([
      { step: 1, end: 1 },
      { step: 1, end: 1 },
      { step: 1, end: 6 },
      { step: 2, end: 8 },
      { step: 5, end: 15 },
      { step: 7, end: 35 },
      { step: 7, end: 35 },
      { step: 90, end: 450 },
      { step: 730, end: 3650 },
    ]);
  });

  it("puts each dot over its own day, and on top of the one it would cover", () => {
    expect(stackedDays([10, 0, 5, 5, 5], 10)).toEqual([
      { at: 0, level: 0 },
      { at: 50, level: 0 },
      { at: 50, level: 1 },
      { at: 50, level: 2 },
      { at: 100, level: 0 },
    ]);
    expect(stackedDays([], 1)).toEqual([]);
  });

  it("counts the days the median is taken from, one dot to a record", () => {
    const all = [
      rec({ id: "a", decidedAt: "2026-12-10" }),
      rec({ id: "b", decidedAt: "2026-12-14" }),
      rec({ id: "c", decidedAt: "2026-12-08", status: "rejected" }),
      // Not decided, no day, decided before it was raised: not in the median either.
      rec({ id: "e", status: "proposed", decidedAt: "2026-12-10" }),
      rec({ id: "f" }),
      rec({ id: "g", decidedAt: "2026-12-01" }),
    ];
    const days = daysToDecide(all);
    expect([...days].sort((x, y) => x - y)).toEqual([0, 2, 6]);
    const speed = timeToDecide(all)!;
    expect(speed).toEqual({ medianDays: 2, n: 3 });
    const { container } = render(<DaysToDecide days={days} median={speed.medianDays} />);
    expect(container.querySelectorAll("[data-day-dot]")).toHaveLength(3);
    const flag = container.querySelector<HTMLElement>("[data-days-to-decide] svg[style]");
    expect(flag?.style.left).toContain("33.33");
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  it("keeps a pile of fifty as low as one of eight", () => {
    const tall = (n: number) => {
      const { container } = render(<DaysToDecide days={Array(n).fill(3)} median={3} />);
      return parseFloat(
        container.querySelector<HTMLElement>("[data-days-to-decide] .border-b-2")!.style.height
      );
    };
    expect(tall(1)).toBe(40);
    expect(tall(8)).toBeCloseTo(124);
    expect(tall(50)).toBeCloseTo(124);
  });
});
