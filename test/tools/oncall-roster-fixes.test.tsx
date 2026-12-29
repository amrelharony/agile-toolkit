import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OncallPage, OncallShift } from "@/lib/stores/workspace-types";

/**
 * On-call roster: the burnout heatmap coloured each shift by its raw page
 * count, so 4 pages looked the same on a 1-day shift and a 14-day one. It
 * now colours by pages per 7 days on call.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const prompt = vi.hoisted(() => ({ text: "" }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    prompt.text = config.prompts.map((p) => p.prompt).join("\n");
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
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

const pages = (shiftId: string, n: number, day: string): OncallPage[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${shiftId}-p${i}`,
    shiftId,
    ts: `${day}T1${i % 10}:00:00`,
    severity: "sev3",
  }));

beforeEach(() => {
  // Local noon on 2026-10-19, after every shift below has ended.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 12));
  useWorkspaceStore.setState({
    oncallRosters: [
      {
        id: "oncallRoster:current",
        shifts: [
          // 4 pages in 1 day = 28 / 7 days: red.
          { id: "short", person: "ana", startDate: "2026-10-01", endDate: "2026-10-01" },
          // 4 pages in 14 days = 2 / 7 days: green (was amber on the raw count).
          { id: "long", person: "ben", startDate: "2026-10-02", endDate: "2026-10-15" },
        ],
        pages: [...pages("short", 4, "2026-10-01"), ...pages("long", 4, "2026-10-05")],
      },
    ] as never,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("On-call burnout heatmap", () => {
  it("colours by pages per 7 days on call, not raw count", () => {
    render(<OncallRosterClient />);
    const short = screen.getByTestId("shift-short");
    const long = screen.getByTestId("shift-long");

    expect(short.className).toMatch(/text-danger/);
    expect(short).toHaveTextContent("28.0 / 7 days");
    expect(long.className).toMatch(/text-success/);
    expect(long).toHaveTextContent("2.0 / 7 days");
    expect(screen.getByText(/colored by pages per 7 days on call/)).toBeInTheDocument();
  });
});

/**
 * "Top-paged person" named the first person in the roster when nobody had
 * been paged yet (audit T060: "Indigo / 0 pages"). It shows a dash until
 * someone has a page.
 */
describe("On-call top-paged person", () => {
  // The label's span, its row, then the card body holding label, value and hint.
  const card = () => screen.getByText("Top-paged person").parentElement!.parentElement!;

  it("is a dash while nobody has been paged", () => {
    useWorkspaceStore.setState({
      oncallRosters: [
        {
          id: "oncallRoster:current",
          shifts: [
            { id: "i", person: "Indigo", startDate: "2026-10-19", endDate: "2026-10-19" },
            { id: "y", person: "Yellow", startDate: "2026-10-19", endDate: "2026-10-19" },
          ],
          pages: [],
        },
      ],
    });
    render(<OncallRosterClient />);
    expect(card()).toHaveTextContent("Top-paged person—no pages logged");
    expect(card()).not.toHaveTextContent(/Indigo|Yellow/);
  });

  it("names who has the most pages once someone is paged", () => {
    render(<OncallRosterClient />);
    expect(card()).toHaveTextContent("Top-paged personana and ben4 pages each");
  });

  it("names everybody who ties, not just the first, and counts one page as one", () => {
    const people = ["Ana", "Bob", "Cy", "Di"];
    const seed = (n: number) =>
      useWorkspaceStore.setState({
        oncallRosters: [
          {
            id: "oncallRoster:current",
            shifts: people.map((person) => ({
              id: person,
              person,
              startDate: "2026-10-19",
              endDate: "2026-10-19",
            })),
            pages: people.slice(0, n).map((person) => ({
              id: `p-${person}`,
              shiftId: person,
              ts: "2026-10-19T09:00:00",
              severity: "sev3" as const,
            })),
          },
        ],
      });
    seed(1);
    render(<OncallRosterClient />);
    expect(card()).toHaveTextContent("Top-paged personAna1 page");
    expect(card()).not.toHaveTextContent("1 pages");
    expect(screen.getByTestId("shift-Ana")).toHaveTextContent(/1page(?!s)/);
    act(() => seed(2));
    expect(card()).toHaveTextContent("Top-paged personAna and Bob1 page each");
    act(() => seed(4));
    expect(card()).toHaveTextContent("Top-paged person4 people1 page each");
  });
});

/**
 * Every planned shift counted as one day on call and one shift, so putting
 * next quarter on the calendar turned a red row amber and the team's average
 * towards zero, with nobody paged less.
 */
describe("On-call shifts still to come", () => {
  const avg = () => screen.getByText("Pages per 7 days on call").parentElement!.parentElement!;
  const row = (person: string) =>
    within(screen.getByRole("cell", { name: person }).closest("tr")!)
      .getAllByRole("cell")
      .map((c) => {
        // What the cell says: without the initials of the badge before the name.
        const copy = c.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[aria-hidden="true"]').forEach((drawn) => drawn.remove());
        return copy.textContent;
      });
  const roster = (shifts: OncallShift[], paged: OncallPage[] = []) =>
    useWorkspaceStore.setState({
      oncallRosters: [{ id: "oncallRoster:current", shifts, pages: paged }],
    });
  const week = (id: string, person: string, startDate: string, endDate: string): OncallShift => ({
    id,
    person,
    startDate,
    endDate,
  });

  it("leaves planned shifts out of the averages, and gives who has only those none", () => {
    roster(
      [
        week("past", "Omar", "2026-10-13", "2026-10-19"),
        week("next", "Omar", "2026-10-20", "2026-10-26"),
        week("later", "Omar", "2026-11-03", "2026-11-09"),
        week("mona", "Mona", "2026-10-27", "2026-11-02"),
      ],
      pages("past", 6, "2026-10-15")
    );
    render(<OncallRosterClient />);
    expect(row("Omar")).toEqual(["Omar", "1 and 2 planned", "7", "6", "6.00", "6.00"]);
    expect(row("Mona")).toEqual(["Mona", "1 planned", "—", "—", "—", "—"]);
    expect(avg()).toHaveTextContent("Pages per 7 days on call6.0");
    // Shifts so far, planned, days on call, pages, and the last 12 weeks' rate.
    expect(prompt.text).toContain("| Omar | 1 | 2 | 7 | 6 | 6.0 |");
  });

  it("says no shift has begun, not NaN or a 0; one that begins today counts", () => {
    roster([week("next", "Omar", "2026-10-20", "2026-10-26")]);
    const { unmount } = render(<OncallRosterClient />);
    expect(avg()).toHaveTextContent("Pages per 7 days on call—no shift has started yet");
    unmount();
    roster([week("now", "Omar", "2026-10-19", "2026-10-25")], pages("now", 2, "2026-10-19"));
    render(<OncallRosterClient />);
    expect(row("Omar")).toEqual(["Omar", "1", "1", "2", "2.00", "Too few to judge"]);
  });
});

describe("a name with no space to wrap at, on a phone", () => {
  it("breaks where the page names who is on call, rather than widen the page", () => {
    const person = "abdelrahman.mohamed.elsayed@engineering.example.com";
    useWorkspaceStore.setState({
      oncallRosters: [
        {
          id: "oncallRoster:current",
          shifts: [{ id: "now", person, startDate: "2026-10-18", endDate: "2026-10-20" }],
          pages: [],
        },
      ] as never,
    });
    render(<OncallRosterClient />);
    const row = within(screen.getByTestId("shift-now")).getByText(person);
    const assigned = within(screen.getByText(/^Page will be assigned to/)).getByText(person);
    expect(row).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(assigned).toHaveClass("[overflow-wrap:anywhere]");
  });
});
