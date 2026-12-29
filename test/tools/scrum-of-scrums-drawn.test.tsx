/**
 * What Scrum of Scrums draws from its log: the days an entry has been open on a ruler,
 * the last meetings as leaves of the calendar, and who waits on whom. Decorative, so
 * these read the places; the words have their own tests.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DaysOpen, daysMarks, daysScale } from "@/app/(tools)/scrum-of-scrums/days-open";
import { MeetingLeaves, meetingsShown } from "@/app/(tools)/scrum-of-scrums/meeting-leaves";
import { TeamWaits } from "@/app/(tools)/scrum-of-scrums/team-waits";

describe("the ruler of days open", () => {
  it("has one scale for the agenda: whole weeks up to the oldest, at most four", () => {
    expect(daysScale([])).toBe(7);
    expect(daysScale([0, 1])).toBe(7);
    expect(daysScale([7, 2])).toBe(7);
    expect(daysScale([8])).toBe(14);
    expect(daysScale([3, 400])).toBe(28);
  });

  it("paints what a blocker is past its gate of three days", () => {
    expect(daysMarks(7, 14, true)).toEqual([
      { kind: "range", from: 3, to: 7, color: "var(--warning)" },
      { kind: "gate", at: 3 },
      { kind: "now", at: 7, color: "var(--warning)" },
    ]);
  });

  it("paints nothing before the gate, and at the gate only the mark", () => {
    expect(daysMarks(2, 7, true)).toEqual([
      { kind: "gate", at: 3 },
      { kind: "now", at: 2, color: undefined },
    ]);
    expect(daysMarks(3, 7, true).map((m) => m.kind)).toEqual(["gate", "now"]);
  });

  it("has no gate for a dependency: only blockers go stale", () => {
    expect(daysMarks(21, 28, false)).toEqual([{ kind: "now", at: 21, color: undefined }]);
  });

  it("goes on in an arrow past the end instead of a mark that isn't true", () => {
    const marks = daysMarks(40, 28, true);
    expect(marks.map((m) => m.kind)).toEqual(["range", "gate", "move"]);
    expect(marks[0]).toMatchObject({ from: 3, to: 28 });
  });

  it("is hidden from screen readers: the days are written beside it", () => {
    const { container } = render(<DaysOpen age={5} scale={7} blocker />);
    expect(container.querySelector("[data-ruler]")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the last meetings", () => {
  /** Newest first, as the page has them. */
  const days = [7, 6, 5, 4, 3, 2, 1].map((d) => `2026-03-0${d}`);

  it("are the last five, oldest first", () => {
    expect(meetingsShown(days, "2026-03-07")).toEqual([
      "2026-03-03",
      "2026-03-04",
      "2026-03-05",
      "2026-03-06",
      "2026-03-07",
    ]);
  });

  it("always have the one on screen among them", () => {
    expect(meetingsShown(days, "2026-03-01")[0]).toBe("2026-03-01");
    expect(meetingsShown(days, "2026-03-01")).toHaveLength(5);
    expect(meetingsShown(days, "2026-03-04")).toContain("2026-03-04");
    // A day nothing is logged for: the newest ones.
    expect(meetingsShown(days, "2026-09-09")).toContain("2026-03-07");
  });

  it("ring the one on screen, with its entries under it, and only from two up", () => {
    const { container, rerender } = render(
      <MeetingLeaves days={days} selected="2026-03-06" countOf={(d) => (d === days[1] ? 1 : 4)} />
    );
    const row = container.querySelector("[data-meetings]");
    expect(row).toHaveAttribute("aria-hidden", "true");
    const shown = container.querySelectorAll("[data-shown]");
    expect(shown).toHaveLength(1);
    expect(shown[0]).toHaveTextContent("Mar61 entry");
    rerender(<MeetingLeaves days={days.slice(0, 1)} selected={days[0]} countOf={() => 1} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a team that waits on another", () => {
  it("is two badges and an arrow, with a barrier across it for a blocker", () => {
    const { container, rerender } = render(
      <TeamWaits team="Mobile" needs="Data Platform" blocked />
    );
    const row = container.querySelector("[data-waits]");
    expect(row).toHaveAttribute("aria-hidden", "true");
    expect(row).toHaveAttribute("data-waits", "blocked");
    expect(row).toHaveTextContent("MDP");
    const pictures = container.querySelectorAll("svg").length;
    rerender(<TeamWaits team="Mobile" needs="Data Platform" blocked={false} />);
    expect(container.querySelectorAll("svg")).toHaveLength(pictures - 1);
  });
});
