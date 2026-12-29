import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/oncall-roster";

/**
 * On-Call Roster: filling in next quarter's rota used to turn the past
 * green. Planned shifts now say "Planned", without a colour, and are in no
 * tile, rate or average; and one page on a first day is no burnout risk.
 * People and the team are judged on the last 12 weeks: a quiet half year
 * used to hide a bad month.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";

const shift = (id: string, person: string, startDate: string, endDate: string) => ({
  id,
  person,
  startDate,
  endDate,
});
const pages = (shiftId: string, n: number, day: string) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${shiftId}-p${i}`,
    shiftId,
    ts: `${day}T1${i % 10}:00:00`,
    severity: "sev3",
  }));

/** Monday 19 October 2026. Ana's week with 7 pages is over; Ben is on his first day. */
const WEEK = shift("done", "Ana", "2026-10-12", "2026-10-18");
const PLANNED = Array.from({ length: 26 }, (_, i) => {
  const from = new Date(Date.UTC(2026, 9, 26 + i * 7));
  const to = new Date(Date.UTC(2026, 10, 1 + i * 7));
  return shift(
    `plan${i}`,
    i % 2 ? "Cleo" : "Ana",
    from.toISOString().slice(0, 10),
    to.toISOString().slice(0, 10)
  );
});

/** 26 weeks up to Sunday 18 October, four people in turns: 1 page a week, then 10 for four. */
const HALF_YEAR = Array.from({ length: 26 }, (_, i) => {
  const from = new Date(Date.UTC(2026, 9, 12 - (25 - i) * 7));
  const to = new Date(Date.UTC(2026, 9, 18 - (25 - i) * 7));
  return shift(
    `w${i}`,
    ["Ana", "Ben", "Chen", "Dee"][i % 4],
    from.toISOString().slice(0, 10),
    to.toISOString().slice(0, 10)
  );
});
const BAD_MONTH = {
  shifts: HALF_YEAR,
  pages: HALF_YEAR.flatMap((s, i) => pages(s.id, i < 22 ? 1 : 10, s.startDate)),
};

const show = (doc: Record<string, unknown>) => {
  useWorkspaceStore.setState({
    oncallRosters: [{ id: "oncallRoster:current", pages: [], ...doc }],
  } as never);
  return render(<OncallRosterClient />);
};
const tile = (label: string) => screen.getByText(label).parentElement!.parentElement!;
const row = (person: string) => screen.getByRole("row", { name: new RegExp(`^${person}`) });
/** What a row says: without the initials of the badge before its name. */
const said = (el: HTMLElement) => {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((drawn) => drawn.remove());
  return copy.textContent;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 12));
});
afterEach(() => vi.useRealTimers());

describe("planned shifts on the page", () => {
  it("change no tile, rate or colour", () => {
    const done = { shifts: [WEEK], pages: pages("done", 7, "2026-10-14") };
    const before = show(done);
    const tileBefore = tile("Pages per 7 days on call").textContent;
    expect(tileBefore).toBe(
      "Pages per 7 days on call7.0each person, over the last 12 weeks; the team got 7 in the last week"
    );
    before.unmount();

    show({ ...done, shifts: [WEEK, ...PLANNED] });
    expect(tile("Pages per 7 days on call").textContent).toBe(tileBefore);
    // Pages a shift, then pages per 7 days in their badge.
    expect(within(row("Ana")).getAllByText("7.00")).toHaveLength(2);
    expect(row("Ana")).toHaveTextContent("1 and 13 planned");
    expect(within(row("Ana")).getAllByText("7.00")[1].className).toMatch(/text-danger/);
    expect(screen.getByTestId("shift-done").className).toMatch(/text-danger/);
  });

  it("say Planned, without a colour or a rate", () => {
    show({ shifts: [WEEK, ...PLANNED], pages: pages("done", 7, "2026-10-14") });
    const planned = screen.getByTestId("shift-plan0");
    expect(planned).toHaveTextContent(/Planned$/);
    expect(planned).not.toHaveTextContent("/ 7 days");
    expect(planned.className).not.toMatch(/success|warning|danger/);
    expect(said(row("Cleo"))).toBe("Cleo13 planned————");
  });

  it("leave the tile without a number until someone has been on call", () => {
    show({ shifts: PLANNED });
    expect(tile("Pages per 7 days on call").textContent).toBe(
      "Pages per 7 days on call—no shift has started yet"
    );
  });
});

describe("a bad month after a quiet half year", () => {
  const RATE = "Pages per 7 days on call";

  it("shows in the tile and in each person's rate", () => {
    show(BAD_MONTH);
    // It was 2.4 "each person, on average", with everybody in green.
    expect(tile(RATE).textContent).toBe(
      `${RATE}4.0each person, over the last 12 weeks; the team got 10.0 a week over the last 4 weeks`
    );
    expect(within(tile(RATE)).getByText("4.0").className).toMatch(/text-warning/);
    for (const person of ["Ana", "Ben", "Chen", "Dee"])
      expect(within(row(person)).getByText("4.00").className).toMatch(/text-warning/);
    // Shifts, days and pages are everything so far, and no colour is on them.
    expect(said(row("Ana"))).toBe("Ana749162.294.00");
    expect(within(row("Ana")).getByText("16").className).not.toMatch(/success|warning|danger/);
    expect(
      screen.getByRole("columnheader", { name: "Pages / 7 days, last 12 weeks" })
    ).toBeInTheDocument();
  });

  it("is set beside the expected load too", () => {
    show({ ...BAD_MONTH, expectedPagesPerWeek: 5 });
    expect(tile(RATE).textContent).toBe(
      `${RATE}4.0each person, over the last 12 weeks; the team got 10.0 a week over the last 4 weeks, 5 a week expected`
    );
  });

  it("gives no colour to someone with no shift in the last 12 weeks, and says so", () => {
    const stayed = HALF_YEAR.filter((s) => s.person !== "Dee" || s.endDate < "2026-07-27");
    show({ shifts: stayed, pages: stayed.flatMap((s) => pages(s.id, 6, s.startDate)) });
    expect(said(row("Dee"))).toBe("Dee321186.00No shift in the last 12 weeks");
    expect(row("Dee").innerHTML).not.toMatch(/success|warning|danger/);
    expect(within(row("Ana")).getAllByText("6.00")[1].className).toMatch(/text-danger/);
  });

  it("gives no rate when nobody has been on call in the last 12 weeks", () => {
    const spring = HALF_YEAR.slice(0, 13);
    show({ shifts: spring, pages: spring.flatMap((s) => pages(s.id, 6, s.startDate)) });
    expect(tile(RATE).textContent).toBe(
      `${RATE}—no shift in the last 12 weeks; the team got 0.0 a week over the last 4 weeks`
    );
    expect(within(tile(RATE)).getByText("—").className).not.toMatch(/warning|destructive/);
  });
});

describe("a rate on one or two pages", () => {
  it("has no colour and says why", () => {
    show({
      shifts: [shift("today", "Ben", "2026-10-19", "2026-10-25")],
      pages: pages("today", 1, "2026-10-19"),
    });
    const today = screen.getByTestId("shift-today");
    // Was "7.0 / 7 days" in red.
    expect(today).toHaveTextContent("1pagein 1 day, too few to judge");
    expect(today.className).not.toMatch(/success|warning|danger/);
    expect(row("Ben")).toHaveTextContent("Too few to judge");
    expect(tile("Pages per 7 days on call").textContent).toBe(
      "Pages per 7 days on call—1 page in 1 day, too few to judge"
    );
  });
});

describe("the expected load", () => {
  it("is set beside what the team gets", () => {
    show({
      shifts: [
        shift("a", "Ana", "2026-10-05", "2026-10-18"),
        shift("b", "Ben", "2026-10-05", "2026-10-18"),
      ],
      pages: [...pages("a", 5, "2026-10-06"), ...pages("b", 3, "2026-10-07")],
      expectedPagesPerWeek: 1,
    });
    // Two people share the pages: 2.0 each, 4.0 a week for the team.
    expect(tile("Pages per 7 days on call").textContent).toBe(
      "Pages per 7 days on call2.0each person, over the last 12 weeks; the team got 4.0 a week over the last 2 weeks, 1 a week expected"
    );
  });

  it("isn't lost when a shift is removed", () => {
    show({
      shifts: [WEEK, shift("next", "Cleo", "2026-10-26", "2026-11-01")],
      pages: pages("done", 4, "2026-10-14"),
      expectedPagesPerWeek: 2,
    });
    const before = tile("Pages per 7 days on call").textContent;
    expect(before).toBe(
      "Pages per 7 days on call4.0each person, over the last 12 weeks; the team got 4 in the last week, 2 a week expected"
    );
    fireEvent.click(screen.getByRole("button", { name: /^Remove shift for Cleo/ }));
    expect(screen.queryByTestId("shift-next")).toBeNull();
    expect(tile("Pages per 7 days on call").textContent).toBe(before);
    expect(useWorkspaceStore.getState().oncallRosters?.[0].expectedPagesPerWeek).toBe(2);
  });
});

describe("the top-paged person", () => {
  it("is nobody without a page, and counts one page as one", () => {
    const quiet = show({ shifts: [WEEK] });
    // It named Ana, with "0 pages".
    expect(tile("Top-paged person").textContent).toBe("Top-paged person—no pages logged");
    quiet.unmount();
    show({ shifts: [WEEK], pages: pages("done", 1, "2026-10-14") });
    expect(tile("Top-paged person").textContent).toBe("Top-paged personAna1 page");
  });
});

describe("the agent's list_state", () => {
  const listState = async () =>
    (await registry
      .get("tool.oncall_roster.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as Record<
      string,
      unknown
    >;

  it("gives the page's rates, and planned shifts apart", async () => {
    show({
      shifts: [WEEK, ...PLANNED],
      pages: pages("done", 7, "2026-10-14"),
      expectedPagesPerWeek: 2,
    });
    const r = await listState();
    expect(r).toMatchObject({
      asOf: "2026-10-19",
      totalShifts: 27,
      plannedShifts: 26,
      team: { pages: 7, daysOnCall: 7, pagesPer7Days: 7, load: "risk" },
      teamPagesPerWeek: 7,
      expectedPagesPerWeek: 2,
    });
    expect((r.people as unknown[])[0]).toEqual({
      person: "Ana",
      shifts: 1,
      plannedShifts: 13,
      pages: 7,
      daysOnCall: 7,
      recentPages: 7,
      recentDaysOnCall: 7,
      pagesPer7Days: 7,
      load: "risk",
    });
    expect((r.people as { load: unknown }[])[1].load).toBeNull();
  });

  it("judges people and the team on the last 12 weeks", async () => {
    show(BAD_MONTH);
    const r = await listState();
    // It was 2.4, light, for the team and for everyone.
    expect(r).toMatchObject({
      team: {
        pages: 62,
        daysOnCall: 182,
        recentPages: 48,
        recentDaysOnCall: 84,
        pagesPer7Days: 4,
        load: "heavy",
      },
      teamPagesPerWeek: 10,
    });
    expect((r.people as { load: unknown }[]).map((p) => p.load)).toEqual(Array(4).fill("heavy"));
  });
});
