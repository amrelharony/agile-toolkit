import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HandoversPanel, type HandoverRow } from "@/app/(tools)/standup/handovers";
import { AGE_LEVEL, Letters, MemberBadge } from "@/app/(tools)/standup/marks";
import { blockerAge } from "@/lib/standup/blockers";
import { ageTone } from "@/app/(tools)/standup/model";
import { ParticipationChart, postedShare } from "@/app/(tools)/standup/participation-chart";
import { startWalk, turnShare } from "@/app/(tools)/standup/walk";
import type { StandupEntry } from "@/lib/stores/workspace-types";

/** The standup's drawn parts say what the words beside them say. */

const TODAY = "2026-12-28";
const entry = (id: string, date: string): StandupEntry => ({
  id,
  member: id,
  date,
  yesterday: "",
  today: "Work",
  blockers: "",
  timestamp: 1,
});

const row = (
  label: string,
  localTime: string,
  next: string,
  extra: Partial<HandoverRow> = {}
): HandoverRow => ({
  place: { label, zone: label } as HandoverRow["place"],
  localTime,
  people: [],
  notes: [],
  next: { label: next, zone: next } as HandoverRow["next"],
  nextPosted: false,
  ...extra,
});

describe("the hand-overs' relay", () => {
  const rows = [
    row("Sydney", "Tue 23:10", "Cairo", {
      nextPosted: true,
      people: ["Sky (iOS)", "Lee"],
      notes: [{ member: "Sky (iOS)", date: TODAY, text: "Build is on staging" }],
    }),
    row("Cairo", "Tue 15:10", "London"),
    row("London", "", "Sydney", {
      notes: [{ member: "Lou", date: TODAY, text: "Notes drafted" }],
    }),
  ];

  it("draws a whole way where the next shift has posted, and a baton where one was left", () => {
    render(<HandoversPanel rows={rows} today={TODAY} />);
    const shifts = Array.from(
      screen.getByRole("list", { name: "Shifts, east to west" }).children
    ) as HTMLElement[];
    expect(shifts).toHaveLength(3);
    expect(
      shifts.map((li) => [
        li.querySelector("[data-leg]")?.getAttribute("data-leg"),
        li.querySelectorAll("[data-baton]").length,
        li.querySelector("[data-day-clock]")?.getAttribute("data-day-clock") ?? null,
      ])
    ).toEqual([
      ["posted", 1, "night"],
      ["waiting", 0, "day"],
      // Its time isn't known: no clock rather than a wrong one.
      ["waiting", 1, null],
    ]);
    expect(within(shifts[0]).getByText("Sky (iOS), Lee")).toBeInTheDocument();
    expect(within(shifts[0]).getByText("Cairo has posted today.")).toBeInTheDocument();
  });
});

describe("the last 14 days as a calendar", () => {
  it("paints a day to the share of the team that posted", () => {
    expect(postedShare(0, 5)).toBe(0);
    expect(postedShare(2, 5)).toBe(0.4);
    expect(postedShare(7, 5)).toBe(1);
    expect(postedShare(0, 0)).toBe(0);
  });

  it("paints nothing on an empty day, and pins today", () => {
    const { container } = render(
      <ParticipationChart
        entries={[
          entry("a", TODAY),
          entry("b", TODAY),
          entry("c", "2026-12-24"),
          entry("d", "2026-12-24"),
          entry("e", "2026-12-24"),
          entry("f", "2026-12-24"),
        ]}
        today={TODAY}
        teamSize={4}
      />
    );
    const day = (date: string) => container.querySelector(`[data-day="${date}"]`)!;
    const paint = (date: string) =>
      day(date).querySelector<HTMLElement>("[data-posted]")?.style.height ?? null;
    expect(container.querySelectorAll("[data-day]")).toHaveLength(14);
    expect([paint(TODAY), paint("2026-12-24"), paint("2026-12-25")]).toEqual(["50%", "100%", null]);
    expect(container.querySelectorAll("[data-pin]")).toHaveLength(1);
    expect(day(TODAY).querySelector("[data-pin]")).not.toBeNull();
  });

  it("measures against the busiest day while there is no team", () => {
    const { container } = render(
      <ParticipationChart
        entries={[entry("a", TODAY), entry("b", "2026-12-27"), entry("c", "2026-12-27")]}
        today={TODAY}
        teamSize={0}
      />
    );
    expect(
      Array.from(container.querySelectorAll<HTMLElement>("[data-posted]")).map(
        (p) => p.style.height
      )
    ).toEqual(["100%", "50%"]);
  });
});

describe("the turn's dial", () => {
  it("holds the share of the turn that is left, and never less than none or more than all", () => {
    const walk = startWalk(["Mona", "Bo"], TODAY, 120, 0);
    expect([120, 90, 0, -30, 400].map((left) => turnShare(walk, left))).toEqual([1, 0.75, 0, 0, 1]);
    expect(turnShare({ ...walk, turnSeconds: 0 }, 10)).toBe(0);
  });
});

describe("the small pictures", () => {
  const letters = (count: number, posted: boolean) =>
    render(<Letters count={count} posted={posted} />).container;

  it("draws an envelope for each update, twelve at most, and says nothing", () => {
    expect(letters(0, true).querySelectorAll("svg")).toHaveLength(0);
    expect(letters(5, true).querySelectorAll("svg")).toHaveLength(5);
    expect(letters(40, false).querySelectorAll("svg")).toHaveLength(12);
    expect(letters(40, false)).toHaveTextContent("");
  });

  it("paints a barrier further with each age the words are coloured by", () => {
    const level = (date: string) => AGE_LEVEL[ageTone(blockerAge(date, TODAY))];
    expect([level(TODAY), level("2026-12-26"), level("2026-12-20")]).toEqual([1, 2, 4]);
  });

  it("keeps the role out of a badge's initials, there or away", () => {
    expect(render(<MemberBadge name="Priya (PM)" />).container.textContent).toBe("P");
    expect(render(<MemberBadge name="Mona Hassan" away />).container.textContent).toBe("MH");
  });
});
