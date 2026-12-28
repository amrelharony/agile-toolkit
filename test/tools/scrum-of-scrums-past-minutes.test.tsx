import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DependencyEdge, SosEntry } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * A past meeting's minutes lost a blocker once it was solved: resolved on
 * 14 January, it vanished from the minutes of 11 January, which then read
 * "Nothing logged for this meeting yet". Past minutes now list the same
 * items before and after, with the day each was resolved beside it, and
 * count ages to the meeting's day.
 */

vi.mock("@/lib/utils/toast", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ csv: { rows: [] as string[][] } }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData: csv }: { csvData?: { rows: string[][] } }) => {
    if (csv) exported.csv = csv;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ScrumOfScrumsClient } from "@/app/(tools)/scrum-of-scrums/scrum-of-scrums-client";
import {
  carriedForward,
  resolvedDay,
  staleBlockers,
  statusOf,
} from "@/app/(tools)/scrum-of-scrums/agenda";
import { toMinutes } from "@/app/(tools)/scrum-of-scrums/markdown";
import { meetingVerdict } from "@/app/(tools)/scrum-of-scrums/verdict";
import { dayFrom } from "@/app/(tools)/dependency-map/format";

const JAN4 = "2027-01-04";
const JAN11 = "2027-01-11";
const JAN14 = "2027-01-14";
const JAN15 = "2027-01-15";

const entry = (id: string, extra: Partial<SosEntry> = {}): SosEntry => ({
  id,
  meetingDate: JAN4,
  team: "Mobile",
  kind: "blocker",
  text: "Push certificates",
  status: "open",
  loggedAt: `${JAN4}T09:00:00.000Z`,
  ...extra,
});
const fixed = (on?: string, extra: Partial<SosEntry> = {}) =>
  entry("b", { status: "resolved", ...(on ? { resolvedAt: on } : {}), ...extra });
const own = (e: SosEntry) => statusOf(e);
const ids = (entries: SosEntry[], date: string) =>
  carriedForward(entries, date, own).map((e) => e.id);

describe("minutes of a past meeting", () => {
  it("list the same items before and after a later resolve", () => {
    const before = toMinutes([entry("b")], JAN11, JAN15, own);
    const after = toMinutes([fixed(JAN14)], JAN11, JAN15, own);
    expect(before).toContain(
      "- Blocker · **Mobile**: Push certificates — Open, raised 4 Jan 2027 (7 days)"
    );
    expect(after).toContain(
      "- Blocker · **Mobile**: Push certificates — Resolved 14 Jan 2027, raised 4 Jan 2027 (7 days)"
    );
    expect(meetingVerdict([entry("b")], JAN11, JAN15, own)).toBe(
      "1 open blocker (1 raised 3 or more days earlier) on the agenda."
    );
    expect(meetingVerdict([fixed(JAN14)], JAN11, JAN15, own)).toBe(
      "1 open blocker (1 raised 3 or more days earlier) on the agenda, resolved since."
    );
    // The meeting it was raised at names the day too.
    expect(toMinutes([fixed(JAN14)], JAN4, JAN15, own)).toContain(
      "- **Mobile**: Push certificates — Resolved 14 Jan 2027"
    );
  });

  it("carry what was resolved at the meeting or later, not what was done before it", () => {
    expect(ids([fixed(JAN14)], JAN11)).toEqual(["b"]);
    expect(ids([fixed(JAN11)], JAN11)).toEqual(["b"]);
    expect(ids([fixed("2027-01-10")], JAN11)).toEqual([]);
    expect(ids([fixed(JAN14)], JAN15)).toEqual([]);
    // Resolved in the meeting itself: on the list, and not open there any more.
    expect(meetingVerdict([fixed(JAN11)], JAN11, JAN15, own)).toBe(
      "No open blockers or dependencies."
    );
  });

  it("a resolved entry with no date stays off, as before", () => {
    expect(ids([fixed()], JAN11)).toEqual([]);
    expect(ids([fixed("soon")], JAN11)).toEqual([]);
    expect(toMinutes([fixed()], JAN4, JAN15, own)).toContain("Push certificates — Resolved\n");
  });

  it("say how many of several were resolved since", () => {
    const three = [
      fixed(JAN14),
      entry("c", { text: "Sandbox" }),
      entry("d", { kind: "dependency", blockedBy: "Payments" }),
    ];
    expect(meetingVerdict(three, JAN11, JAN15, own)).toBe(
      "2 open blockers (2 raised 3 or more days earlier) and 1 open dependency on the agenda; 1 of them resolved since."
    );
    const all = [fixed(JAN14), fixed(JAN14, { id: "c", text: "Sandbox" })];
    expect(meetingVerdict(all, JAN11, JAN15, own)).toBe(
      "2 open blockers (2 raised 3 or more days earlier) on the agenda, all resolved since."
    );
  });

  it("count ages to the meeting's day, not to today", () => {
    const minutes = toMinutes([entry("b")], "2027-01-05", "2027-03-01", own);
    expect(minutes).toContain("raised 4 Jan 2027 (1 day)");
    expect(minutes).toContain("**1 open blocker on the agenda.**");
    // The warning at the top of the page is about now.
    expect(staleBlockers([entry("b")], "2027-03-01", own)).toHaveLength(1);
  });

  it("follow the Dependency Map for a dependency resolved there", () => {
    const dep = entry("d", { kind: "dependency", blockedBy: "Payments" });
    const at = new Date(2027, 0, 14, 23, 30).toISOString();
    const edge = { id: "e", from: "a", to: "b", kind: "needs", status: "resolved", resolvedAt: at };
    const linked = edge as unknown as DependencyEdge;
    expect(resolvedDay(dep, linked)).toBe(JAN14);
    const status = (e: SosEntry) => statusOf(e, linked);
    const day = (e: SosEntry) => resolvedDay(e, linked);
    expect(carriedForward([dep], JAN11, status, day)).toEqual([dep]);
    expect(toMinutes([dep], JAN11, JAN15, status, day)).toContain("Resolved 14 Jan 2027");
  });
});

describe("the page", () => {
  const today = todayLocalISO();
  const back = (days: number) => dayFrom(new Date(), -days);
  const seed = (entries: SosEntry[]) => useWorkspaceStore.setState({ sosEntries: entries });
  const renderSos = () =>
    render(
      <TooltipProvider>
        <ScrumOfScrumsClient />
      </TooltipProvider>
    );
  const carried = () => screen.getByRole("list", { name: "Carried forward" });

  beforeEach(() => {
    localStorage.clear();
    useWorkspaceStore.setState({
      sosEntries: [],
      dependencyMaps: [],
      impediments: [],
      teamMembers: [],
    });
  });

  it("keeps a blocker on the agenda once it's resolved, with the day, and the focus on its button", () => {
    seed([
      entry("b", { meetingDate: back(9) }),
      entry("u", { kind: "update", text: "News", meetingDate: back(2) }),
    ]);
    renderSos();
    expect(carried()).toHaveTextContent("7 days old at this meeting, open 9 days now");
    const resolve = within(carried()).getByRole("button", { name: /^Resolve blocker/ });
    resolve.focus();
    fireEvent.click(resolve);
    expect(carried()).toHaveTextContent("Push certificates");
    expect(carried()).toHaveTextContent(/resolved \d+ \w+ \d{4}/);
    expect(within(carried()).getByRole("button", { name: /^Reopen blocker/ })).toHaveFocus();
    expect(screen.getByText(/on the agenda, resolved since; 1 update recorded\./)).toBeVisible();
    expect(useWorkspaceStore.getState().sosEntries?.[0].resolvedAt).toBe(today);
  });

  it("the CSV gives the day the page shows, from the map too", () => {
    seed([entry("d", { kind: "dependency", blockedBy: "Payments", meetingDate: back(9) })]);
    useWorkspaceStore.setState({
      dependencyMaps: [
        {
          id: "dependency-map:current",
          nodes: [
            { id: "a", label: "Mobile" },
            { id: "b", label: "Payments" },
          ],
          edges: [
            {
              id: "e",
              from: "a",
              to: "b",
              kind: "needs",
              status: "resolved",
              resolvedAt: new Date().toISOString(),
              sourceRef: { tool: "scrum-of-scrums", id: "d" },
            },
          ],
        },
      ],
    });
    renderSos();
    expect(exported.csv.rows[0].slice(-2)).toEqual(["resolved", today]);
  });

  it("says what a carried item was: open when that day began, not when the meeting did", () => {
    // Only the day is kept, so one resolved that morning is still listed.
    seed([
      fixed(back(2), { meetingDate: back(9) }),
      entry("u", { kind: "update", text: "News", meetingDate: back(2) }),
    ]);
    renderSos();
    expect(carried()).toHaveTextContent("Push certificates");
    expect(
      screen.getByText(
        /Blockers and dependencies from earlier meetings, open when this day began\./
      )
    ).toBeInTheDocument();
  });

  it("at a meeting still to come, a resolved item leaves and focus moves on", () => {
    seed([
      entry("b", { meetingDate: back(7) }),
      entry("u", { kind: "update", text: "News", meetingDate: dayFrom(new Date(), 3) }),
    ]);
    renderSos();
    fireEvent.click(within(carried()).getByRole("button", { name: /^Resolve blocker/ }));
    expect(screen.queryByRole("list", { name: "Carried forward" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Edit update/ })).toHaveFocus();
  });
});
