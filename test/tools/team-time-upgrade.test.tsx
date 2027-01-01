import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  WORKING_AGREEMENT_ID,
  type MeetingAudit,
  type TeamTimeAnswer,
  type TeamTimePoll,
  type TeamTimeRotation,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { TEAM_TIME_ACTIONS } from "@/lib/history/event-actions";
import { canonicalZone } from "@/lib/team-time/zones";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";
import { london, newYork, person, tokyo } from "../team-time/fixtures";

/**
 * Team Time on workspace.teamTimePeople / teamTimePolls / teamTimeRotations:
 * the empty state and the example (in memory only: it never reaches the
 * workspace, and nothing is logged), the roster's people with "Set time
 * zone", the zone check, one row per person, edit and delete with Undo; the
 * shared hours as strips and as a list, the core-hours band and the tips
 * without AI; a poll created, answered (even after its times have passed),
 * filled from hours and chosen with Undo, its Quick Vote link and calendar
 * file; a rotation planned, held and skipped; the office days; the export
 * and Clear with Undo. Times are shown in UTC throughout, so the machine's
 * own zone never matters.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const cheers = vi.hoisted(() => [] as unknown[][]);
const ics = vi.hoisted(() => [] as { text: string; name: string }[]);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/team-time",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (...args: unknown[]) => cheers.push(args),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/lib/utils/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils/export")>();
  return {
    ...actual,
    exportToICS: (text: string, name: string) => ics.push({ text, name }),
  };
});
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));

import { TeamTimeClient } from "@/app/(tools)/team-time/team-time-client";
import { peopleCsv } from "@/app/(tools)/team-time/markdown";

// The shared-hours lines name the clock they're on, and say "your time" when
// that clock is this browser's own. The example and these fixtures show UTC,
// so a runner set to UTC (CI) reads "your time" where one elsewhere reads
// "UTC". Expect whichever the page will show here.
const UTC_CLOCK =
  canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone) === "UTC" ? "your time" : "UTC";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-16T00:00:00.000Z";
const FAR = "2031-03-04T14:00:00.000Z";
const FAR2 = "2031-03-05T14:00:00.000Z";

const poll = (over: Partial<TeamTimePoll> = {}): TeamTimePoll => ({
  id: "poll1",
  title: "Review",
  minutes: 60,
  slots: [
    { id: "a", start: FAR },
    { id: "b", start: FAR2 },
  ],
  answers: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const rotation = (over: Partial<TeamTimeRotation> = {}): TeamTimeRotation => ({
  id: "rot1",
  meeting: "Retro",
  minutes: 60,
  everyWeeks: 1,
  startDate: "2026-11-16",
  mode: "in-turn",
  options: [
    { id: "A", label: "Europe morning", weekday: 2, time: "09:00", timeZone: "Europe/London" },
    {
      id: "B",
      label: "Americas afternoon",
      weekday: 2,
      time: "15:00",
      timeZone: "America/New_York",
    },
  ],
  held: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

type Tab = "people" | "shared" | "find" | "rotate" | "office";
/** The page's own view (this browser): times in UTC, on `tab`. */
const seedView = (tab: Tab = "people") =>
  localStorage.setItem(
    "agile-toolkit:team-time",
    JSON.stringify({ state: { displayZone: "UTC", tab, weekOffset: 0 }, version: 0 })
  );

/** The page on `tab`, once it has loaded (role queries over the whole page are slow). */
const renderPage = async (tab: Tab = "people") => {
  seedView(tab);
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <TeamTimeClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("tab", { name: "People" }, { timeout: 5000 });
  return view;
};

const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const logged = (action: string) => logs.filter((l) => l.action === action);
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  cheers.length = 0;
  ics.length = 0;
  localStorage.clear();
  useWorkspaceStore.setState({
    teamTimePeople: [],
    teamTimePolls: [],
    teamTimeRotations: [],
    teamMembers: [],
    ceremonyCadences: [],
    workingAgreements: [],
    meetingAudits: [],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the empty page and the example", () => {
  it("says where to start and loads the example in memory only, logging nothing", async () => {
    await renderPage();
    expect(await screen.findByText(/No one's time zone yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      await screen.findByText(/Example: a checkout team from Toronto to Sydney/)
    ).toBeInTheDocument();
    expect(screen.getAllByText("Priya (PM)").length).toBeGreaterThan(0);
    expect(ws().teamTimePeople).toEqual([]);
    expect(ws().teamTimePolls).toEqual([]);
    expect(ws().teamTimeRotations).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("changes only the example while it is loaded, and clears it with Undo", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Priya (PM)" }));
    expect(screen.queryByRole("button", { name: "Remove Priya (PM)" })).toBeNull();
    expect(ws().teamTimePeople).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(await screen.findByText(/No one's time zone yet/)).toBeInTheDocument();
    undoLast();
    expect(await screen.findByText(/Example: a checkout team/)).toBeInTheDocument();
    expect(logs).toEqual([]);
  });

  it("shows the example's all-but-one window and the London anchor day", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    tab("Shared hours");
    expect(
      await screen.findByText(
        new RegExp(`All but Lee \\(iOS\\): 13:00–14:00 ${UTC_CLOCK}, Mon–Thu`)
      )
    ).toBeInTheDocument();
    tab("Office days");
    expect(await screen.findByText(/Anchor day: Thu, when 2 of 2 are in/)).toBeInTheDocument();
  });

  it("links to the Async Standup, where the hand-overs between places live", async () => {
    await renderPage();
    const link = screen.getByRole("link", { name: "Async Standup" });
    expect(link).toHaveAttribute("href", "/async-standup");
    expect(link.closest("p")).toHaveTextContent(
      "Follow-the-sun hand-overs between places live in the Async Standup."
    );
  });
});

describe("People", () => {
  it("lists the roster with Set time zone, and saves a row linked to the member", async () => {
    useWorkspaceStore.setState({ teamMembers: [{ id: "m1", name: "Lee" }] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Set time zone for Lee" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.change(within(form).getByLabelText(/Time zone/), { target: { value: "Asia/Tokyo" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    const [row] = ws().teamTimePeople ?? [];
    expect(row).toMatchObject({
      teamMemberId: "m1",
      name: "Lee",
      timeZone: canonicalZone("Asia/Tokyo"),
      start: "09:00",
      end: "17:00",
      workingDays: [1, 2, 3, 4, 5],
    });
    expect(row.id).toMatch(/^ttp_/);
    expect(logged(TEAM_TIME_ACTIONS.PERSON_SAVED)).toEqual([
      { action: "person_saved", payload: { personId: row.id, people: 1 } },
    ]);
    expect(
      await screen.findByText(/Now (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d\d:\d\d/)
    ).toBeInTheDocument();
  });

  it("links someone added under a roster name, so a rename on the roster keeps one row", async () => {
    useWorkspaceStore.setState({ teamMembers: [{ id: "m1", name: "Sam" }] });
    const view = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.change(within(form).getByLabelText(/^Name/), { target: { value: "sam" } });
    fireEvent.change(within(form).getByLabelText(/Time zone/), { target: { value: "UTC" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(ws().teamTimePeople).toHaveLength(1);
    expect(ws().teamTimePeople?.[0]).toMatchObject({ teamMemberId: "m1" });
    act(() => useWorkspaceStore.setState({ teamMembers: [{ id: "m1", name: "Samuel" }] }));
    const list = within(view.container).getByRole("list", { name: "People" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Samuel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set time zone for Samuel" })).toBeNull();
  });

  it("edits a linked row by its current name and accepts a guest with the old name", async () => {
    useWorkspaceStore.setState({
      teamMembers: [{ id: "m1", name: "Louise" }],
      teamTimePeople: [{ ...london, teamMemberId: "m1" }],
      teamTimePolls: [poll({ answers: [{ name: "Lou", picks: { a: "maybe" } }] })],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Louise" }));
    expect(
      within(screen.getByRole("form", { name: "Person" })).getByLabelText(/^Name/)
    ).toHaveValue("Louise");
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.change(within(form).getByLabelText(/^Name/), { target: { value: "Lou" } });
    fireEvent.change(within(form).getByLabelText(/Time zone/), { target: { value: "UTC" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(ws().teamTimePeople).toHaveLength(2);
    expect(ws().teamTimePolls![0].answers[0].personId).toBe(london.id);
  });

  it("links a row the page matched to a member by name when it is edited", async () => {
    useWorkspaceStore.setState({
      teamMembers: [{ id: "m1", name: "Lou" }],
      teamTimePeople: [london],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Lou" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(ws().teamTimePeople?.[0]).toMatchObject({ id: "london", teamMemberId: "m1" });
  });

  it("refuses a zone it doesn't know and puts focus on it", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.change(within(form).getByLabelText(/^Name/), { target: { value: "Ana" } });
    const zone = within(form).getByLabelText(/Time zone/);
    fireEvent.change(zone, { target: { value: "Mars/Base" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(await within(form).findByText(/isn't a time zone/)).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(zone));
    expect(ws().teamTimePeople).toEqual([]);
  });

  it("offers matching zones for a typed city", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    const zone = within(form).getByLabelText(/Time zone/);
    fireEvent.change(zone, { target: { value: "toky" } });
    fireEvent.click(within(form).getByRole("button", { name: /^Tokyo/ }));
    expect(zone).toHaveValue(canonicalZone("Asia/Tokyo"));
  });

  it("finds a zone by today's city where the runtime keeps an old spelling", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    const zone = within(form).getByLabelText(/Time zone/);
    fireEvent.change(zone, { target: { value: "Kyiv" } });
    expect(
      within(form).getByRole("button", { name: /^Kyiv \(Europe\/Kyiv\)/ })
    ).toBeInTheDocument();
    fireEvent.change(zone, { target: { value: "Kolkata" } });
    fireEvent.click(within(form).getByRole("button", { name: /^Kolkata \(Asia\/Kolkata\)/ }));
    expect(zone).toHaveValue(canonicalZone("Asia/Kolkata"));
  });

  it("keeps one row per person", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
    const form = screen.getByRole("form", { name: "Person" });
    fireEvent.change(within(form).getByLabelText(/^Name/), { target: { value: "lou" } });
    fireEvent.change(within(form).getByLabelText(/Time zone/), { target: { value: "UTC" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(await within(form).findByText(/already has a row/)).toBeInTheDocument();
    expect(ws().teamTimePeople).toHaveLength(1);
  });

  it("edits a person's hours, and lets office days be working days only", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Lou" }));
    const form = screen.getByRole("form", { name: "Person" });
    const office = within(form).getByRole("group", { name: "Office days" });
    expect(within(office).getByRole("checkbox", { name: "Sat" })).toBeDisabled();
    fireEvent.click(within(office).getByRole("checkbox", { name: "Thu" }));
    fireEvent.change(within(form).getByLabelText(/Day starts/), { target: { value: "08:00" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(ws().teamTimePeople?.[0]).toMatchObject({
      id: "london",
      start: "08:00",
      officeDays: [4],
    });
  });

  it("saves a day ticked here together with the ones another tab ticked meanwhile", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [{ ...london, officeDays: [1] }] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Lou" }));
    const form = screen.getByRole("form", { name: "Person" });
    const day = (name: string) =>
      within(within(form).getByRole("group", { name: "Office days" })).getByRole("checkbox", {
        name,
      });
    fireEvent.click(day("Thu"));
    act(() => useWorkspaceStore.setState({ teamTimePeople: [{ ...london, officeDays: [1, 2] }] }));
    expect(day("Tue")).toBeChecked();
    expect(day("Thu")).toBeChecked();
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(ws().teamTimePeople?.[0].officeDays).toEqual([1, 2, 4]);
  });

  it("removes a person with Undo", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove Lou" }));
    expect(ws().teamTimePeople?.map((p) => p.id)).toEqual(["ny"]);
    expect(logged(TEAM_TIME_ACTIONS.PERSON_REMOVED)).toEqual([
      { action: "person_removed", payload: { personId: "london" } },
    ]);
    undoLast();
    expect(
      ws()
        .teamTimePeople?.map((p) => p.id)
        .sort()
    ).toEqual(["london", "ny"]);
  });
});

describe("Shared hours", () => {
  it("lists the week's windows and draws a strip per person", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("shared");
    expect(
      await screen.findByText(`Everyone: 14:00–17:30 ${UTC_CLOCK}, Mon–Fri`)
    ).toBeInTheDocument();
    const strips = screen.getAllByRole("img");
    expect(strips.map((s) => s.getAttribute("aria-label"))).toEqual(
      expect.arrayContaining([expect.stringMatching(/^Lou: /), expect.stringMatching(/^Noor: /)])
    );
    const link = screen.getByRole("link", { name: "Make these your core hours" });
    expect(link.getAttribute("href")).toMatch(
      /^\/working-agreement\?template=core-hours&coreWeek=\d{4}-\d{2}-\d{2}&coreZone=UTC$/
    );
    const start = link.getAttribute("href");
    fireEvent.click(screen.getByRole("button", { name: "Later week" }));
    expect(link.getAttribute("href")).not.toBe(start);
  });

  it("names who is left out of the all-but-one window", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork, tokyo] });
    await renderPage("shared");
    expect(
      await screen.findByText(`All but Taro: 14:00–17:30 ${UTC_CLOCK}, Mon–Fri`)
    ).toBeInTheDocument();
  });

  // T149: the core-hours link followed an all-but-one window without saying who it leaves out.
  it("names who the core hours would fall outside of, beside the link", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork, tokyo] });
    await renderPage("shared");
    const link = await screen.findByRole("link", { name: "Make these your core hours" });
    expect(link.closest("p")).toHaveTextContent(
      "Make these your core hours in the Working Agreement. They fall outside Taro's working hours."
    );
  });

  it("names nobody when everyone shares the hours", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("shared");
    const link = await screen.findByRole("link", { name: "Make these your core hours" });
    expect(link.closest("p")).toHaveTextContent(
      /^Make these your core hours in the Working Agreement\.$/
    );
  });

  it("doesn't offer the example's hours as your core hours", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    tab("Shared hours");
    expect(
      await screen.findByText(
        new RegExp(`All but Lee \\(iOS\\): 13:00–14:00 ${UTC_CLOCK}, Mon–Thu`)
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Make these your core hours" })).toBeNull();
  });

  it("draws the charter's core hours when the template is applied", async () => {
    const agreement = {
      id: WORKING_AGREEMENT_ID,
      rules: [],
      meta: { version: 0 },
      templates: {
        coreHours: {
          start: "14:00",
          end: "16:00",
          timeZone: "UTC",
          days: [0, 1, 2, 3, 4, 5, 6],
          purposes: ["meetings"],
          appliedAt: AT,
        },
      },
    } as unknown as WorkingAgreement;
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      workingAgreements: [agreement],
    });
    await renderPage("shared");
    expect(
      await screen.findByRole("img", { name: /^Core hours: 14:00–16:00/ })
    ).toBeInTheDocument();
  });

  it("writes tips without AI, from the places and the shared time", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("shared");
    fireEvent.click(screen.getByRole("button", { name: "Get tips" }));
    expect(await screen.findByText("Written without AI")).toBeInTheDocument();
    expect(
      screen.getByText(/^The team works in 2 places, from London to New York/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Keep the team's meetings inside the shared hours/)
    ).toBeInTheDocument();
    expect(ws().teamTimePeople).toHaveLength(2);
    expect(logs).toEqual([]);
  });

  it("shows Amr's answer as his when AI runs", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            source: "ai",
            data: {
              note: "You share three and a half hours.",
              tips: ["Meet after lunch in London."],
            },
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("shared");
    fireEvent.click(screen.getByRole("button", { name: "Ask Amr for tips" }));
    expect(await screen.findByText("Amr's note (AI, not saved)")).toBeInTheDocument();
    expect(screen.getByText("Meet after lunch in London.")).toBeInTheDocument();
    const init = fetchMock.mock.calls[0][1];
    expect(String(init?.body)).toContain("team-time.schedule_note");
    expect(String(init?.body)).not.toMatch(/Lou|Noor/);
  });
});

describe("Find a time", () => {
  it("marks the time everyone can make over one more people prefer, and none nobody can", async () => {
    const answers = (picks: [TeamTimeAnswer, TeamTimeAnswer][]) =>
      picks.map(([a, b], i) => ({ name: `P${i + 1}`, picks: { a, b } }));
    useWorkspaceStore.setState({
      teamTimePolls: [
        poll({
          answers: answers([
            ["yes", "yes"],
            ["yes", "maybe"],
            ["no", "maybe"],
          ]),
        }),
      ],
    });
    await renderPage("find");
    const times = () =>
      within(screen.getByRole("list", { name: "Times for Review" })).getAllByRole("listitem");
    expect(times()[0]).toHaveTextContent("2 yes · 0 if needed · 1 no");
    expect(times()[0]).not.toHaveTextContent("most can make it");
    expect(times()[1]).toHaveTextContent("most can make it");
    expect(times()[1]).toHaveTextContent("1 yes · 2 if needed · 0 no");
    expect(screen.getByTestId("export-markdown")).toHaveTextContent(
      "1 yes, 2 if needed, 0 no (best so far)"
    );
    act(() => {
      useWorkspaceStore.setState({ teamTimePolls: [poll({ answers: answers([["no", "no"]]) })] });
    });
    expect(screen.queryByText("most can make it")).toBeNull();
    expect(screen.queryByText("best so far")).toBeNull();
  });

  it("says most can make the best time only when more than half can", async () => {
    // Seven people answered: how many can make Tuesday ("a"), and none Wednesday.
    const show = (can: TeamTimeAnswer[]) =>
      useWorkspaceStore.setState({
        teamTimePolls: [
          poll({
            answers: Array.from({ length: 7 }, (_, i) => ({
              name: `P${i + 1}`,
              picks: { a: can[i] ?? "no", b: "no" as const },
            })),
          }),
        ],
      });
    show(["yes"]);
    await renderPage("find");
    const first = () =>
      within(screen.getByRole("list", { name: "Times for Review" })).getAllByRole("listitem")[0];
    expect(first()).toHaveTextContent("1 yes · 0 if needed · 6 no");
    expect(first()).toHaveTextContent("best so far");
    expect(first()).not.toHaveTextContent("most can make it");
    act(() => show(["yes", "yes", "maybe"]));
    expect(first()).toHaveTextContent("best so far");
    act(() => show(["yes", "yes", "maybe", "maybe"]));
    expect(first()).toHaveTextContent("most can make it");
  });

  it("creates a poll from suggested times", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "New poll" }));
    const form = screen.getByRole("form", { name: "New poll" });
    fireEvent.change(within(form).getByLabelText(/What it's for/), { target: { value: "Review" } });
    fireEvent.click(within(form).getByRole("button", { name: "Suggest times" }));
    const boxes = within(form).getAllByRole("checkbox");
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    fireEvent.click(within(form).getByRole("button", { name: "Create poll with 2 times" }));
    const [saved] = ws().teamTimePolls ?? [];
    expect(saved).toMatchObject({ title: "Review", minutes: 60, status: "open", answers: [] });
    expect(saved.slots).toHaveLength(2);
    expect(saved.id).toMatch(/^ttpoll_/);
    expect(logged(TEAM_TIME_ACTIONS.POLL_CREATED)).toEqual([
      { action: "poll_created", payload: { pollId: saved.id, slots: 2, minutes: 60 } },
    ]);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Created the poll “Review” with 2 times"
      )
    );
  });

  it("invalidates a short meeting's suggestions when the duration changes, keeping explicit choices", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "New poll" }));
    const form = within(screen.getByRole("form", { name: "New poll" }));
    fireEvent.click(form.getByRole("button", { name: "Suggest times" }));
    fireEvent.click(form.getAllByRole("checkbox")[0]);
    fireEvent.change(form.getByLabelText(/Length in minutes/), { target: { value: "480" } });
    expect(form.queryAllByRole("checkbox")).toHaveLength(0);
    expect(form.getByRole("button", { name: "Create poll with 1 time" })).toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Suggest times" }));
    expect(form.getAllByRole("checkbox").length).toBeGreaterThan(0);
    expect(form.queryByText(/in everyone's hours/)).toBeNull();
  });

  it("requires a real local time instead of moving a spring gap to 02:00", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("find");
    fireEvent.change(screen.getByLabelText("Show times on"), {
      target: { value: "Europe/London" },
    });
    fireEvent.click(screen.getByRole("button", { name: "New poll" }));
    const form = within(screen.getByRole("form", { name: "New poll" }));
    fireEvent.change(form.getByLabelText("Date"), { target: { value: "2030-03-31" } });
    for (const time of ["01:30", "01:45"]) {
      fireEvent.change(form.getByLabelText("Time"), { target: { value: time } });
      fireEvent.click(form.getByRole("button", { name: "Add time" }));
      expect(form.getByText(/does not exist in London/)).toBeInTheDocument();
      expect(form.queryByRole("list", { name: "Times offered" })).toBeNull();
    }
    fireEvent.change(form.getByLabelText("Time"), { target: { value: "02:00" } });
    fireEvent.click(form.getByRole("button", { name: "Add time" }));
    expect(form.getByRole("list", { name: "Times offered" })).toBeInTheDocument();
  });

  it("says one time, not times, for a poll with a single time", async () => {
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "New poll" }));
    const form = screen.getByRole("form", { name: "New poll" });
    fireEvent.change(within(form).getByLabelText(/What it's for/), { target: { value: "Review" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add time" }));
    fireEvent.click(within(form).getByRole("button", { name: "Create poll with 1 time" }));
    await waitFor(() =>
      expect(screen.getByTestId("live-polite").textContent).toMatch(
        /Created the poll “Review” with 1 time$/
      )
    );
  });

  it("refuses a poll with no times, and a typed time in the past", async () => {
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "New poll" }));
    const form = screen.getByRole("form", { name: "New poll" });
    fireEvent.change(within(form).getByLabelText(/What it's for/), { target: { value: "Review" } });
    fireEvent.click(within(form).getByRole("button", { name: "Create poll" }));
    expect(await within(form).findByText("Add at least one time.")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Date"), { target: { value: "2020-01-07" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add time" }));
    expect(
      await within(form).findByText("A new time has to be in the future.")
    ).toBeInTheDocument();
    expect(ws().teamTimePolls).toEqual([]);
  });

  it("records an answer, even on a poll whose times have passed", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimePolls: [poll({ slots: [{ id: "a", start: "2020-01-07T14:00:00.000Z" }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Answers" }));
    const select = screen.getByRole("combobox", { name: /^Lou, / });
    expect(select).toBeEnabled();
    fireEvent.change(select, { target: { value: "maybe" } });
    expect(ws().teamTimePolls?.[0].answers).toEqual([
      { personId: "london", name: "Lou", picks: { a: "maybe" } },
    ]);
    expect(screen.getByText("0 yes · 1 if needed · 0 no")).toBeInTheDocument();
    expect(logged(TEAM_TIME_ACTIONS.POLL_ANSWERED)).toEqual([
      { action: "poll_answered", payload: { pollId: "poll1", answers: 1 } },
    ]);
  });

  it("fills the answers from everyone's hours, with Undo", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork], teamTimePolls: [poll()] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Fill from hours" }));
    expect(ws().teamTimePolls?.[0].answers).toEqual([
      { personId: "london", name: "Lou", picks: { a: "yes", b: "yes" } },
      { personId: "ny", name: "Noor", picks: { a: "yes", b: "yes" } },
    ]);
    undoLast();
    expect(ws().teamTimePolls?.[0].answers).toEqual([]);
  });

  it("keeps an answer given since the fill when it is undone", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimePolls: [poll({ answers: [{ name: "Lou", picks: { a: "no" } }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Fill from hours" }));
    const p = ws().teamTimePolls![0];
    act(() =>
      ws().upsertTeamTimePoll({
        ...p,
        answers: [
          ...p.answers.map((a) =>
            a.name === "Lou" ? { ...a, picks: { ...a.picks, b: "maybe" as const } } : a
          ),
          { name: "A guest", picks: { a: "yes" } },
        ],
      })
    );
    undoLast();
    expect(ws().teamTimePolls![0].answers).toEqual([
      { name: "Lou", picks: { a: "no", b: "maybe" } },
      { name: "A guest", picks: { a: "yes" } },
    ]);
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Review” since.", {
      kind: "warning",
    });
  });

  it("says who Fill from hours left out when the poll is full", async () => {
    const people = Array.from({ length: 50 }, (_, i) => ({
      ...london,
      id: `p${i}`,
      name: `P${i}`,
    }));
    useWorkspaceStore.setState({
      teamTimePeople: people,
      teamTimePolls: [poll({ answers: [{ name: "Kim", picks: { a: "yes" } }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Fill from hours" }));
    expect(ws().teamTimePolls?.[0].answers).toHaveLength(50);
    expect(
      screen.getByText("A poll keeps up to 50 people's answers, so 1 person wasn't filled in.")
    ).toHaveAttribute("role", "status");
  });

  it.each([
    ["Lou", "Lou", "Louise", "Lou"],
    ["Lou", "Louise", "Louisa", "Louise"],
    ["Lou", "Louise", "Louise", "Lou"],
  ])(
    "preserves a legacy ballot for %s shown as %s through rename to %s and reuse of %s",
    async (saved, shown, next, guest) => {
      useWorkspaceStore.setState({
        teamMembers: [{ id: "m1", name: shown }],
        teamTimePeople: [{ ...london, name: saved, teamMemberId: "m1" }],
        teamTimePolls: [poll({ answers: [{ name: guest, picks: { a: "maybe" } }] })],
      });
      ws().upsertTeamMember({ id: "m1", name: next });
      ws().upsertTeamTimePerson({ ...tokyo, id: "other", name: guest });
      await renderPage("find");
      fireEvent.click(screen.getAllByRole("button", { name: "Answers" })[0]);
      expect(screen.getByRole("combobox", { name: new RegExp(`^${next}, `) })).toHaveValue("maybe");
      expect(screen.getByRole("combobox", { name: new RegExp(`^${guest}, `) })).toHaveValue("");
      expect(ws().teamTimePolls![0].answers).toEqual([
        { name: guest, personId: london.id, picks: { a: "maybe" } },
      ]);
    }
  );

  it("does not guess the owner of an ambiguous legacy vote on rename", () => {
    const answers = [{ name: "Lou", picks: { a: "maybe" as const } }];
    useWorkspaceStore.setState({
      teamMembers: [{ id: "m1", name: "Lou" }],
      teamTimePeople: [
        { ...london, teamMemberId: "m1" },
        { ...tokyo, name: "Lou" },
      ],
      teamTimePolls: [poll({ answers })],
    });
    ws().upsertTeamMember({ id: "m1", name: "Louise" });
    expect(ws().teamTimePolls![0].answers).toEqual(answers);
  });

  it("binds a legacy name-only answer before a guest is removed and another uses that name", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london],
      teamTimePolls: [poll({ answers: [{ name: "Lou", picks: { a: "maybe" } }] })],
    });
    ws().removeTeamTimePerson(london.id);
    ws().upsertTeamTimePerson({ ...tokyo, id: "other", name: "Lou" });
    await renderPage("find");
    fireEvent.click(screen.getAllByRole("button", { name: "Answers" })[0]);
    expect(screen.getByRole("combobox", { name: /^Lou, / })).toHaveValue("");
    expect(ws().teamTimePolls![0].answers).toEqual([
      { name: "Lou", personId: london.id, picks: { a: "maybe" } },
    ]);
  });

  it("keeps one answer per person through a guest rename and name reuse", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork], teamTimePolls: [poll()] });
    await renderPage("find");
    fireEvent.click(screen.getAllByRole("button", { name: "Answers" })[0]);
    fireEvent.change(screen.getByRole("combobox", { name: /^Lou, / }), {
      target: { value: "maybe" },
    });
    act(() => ws().upsertTeamTimePerson({ ...london, name: "Lou Jones" }));
    expect(screen.getByRole("combobox", { name: /^Lou Jones, / })).toHaveValue("maybe");
    fireEvent.click(screen.getByRole("button", { name: "Fill from hours" }));
    expect(ws().teamTimePolls![0].answers).toHaveLength(2);
    act(() => ws().upsertTeamTimePerson({ ...tokyo, id: "other", name: "Lou" }));
    expect(screen.getByRole("combobox", { name: /^Lou, / })).toHaveValue("");
    expect(screen.queryByText(/Also answered/)).toBeNull();
  });

  it("keeps a person's answers after the roster renames them, counting them once", async () => {
    useWorkspaceStore.setState({
      teamMembers: [{ id: "m1", name: "Louise" }],
      teamTimePeople: [{ ...london, teamMemberId: "m1" }],
      teamTimePolls: [poll({ answers: [{ name: "Lou", picks: { a: "maybe" } }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getAllByRole("button", { name: "Answers" })[0]);
    expect(screen.getByRole("combobox", { name: /^Louise, / })).toHaveValue("maybe");
    expect(screen.queryByText(/Also answered/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fill from hours" }));
    expect(ws().teamTimePolls?.[0].answers).toEqual([
      { personId: "london", name: "Louise", picks: { a: "maybe", b: "yes" } },
    ]);
    expect(screen.getByText("0 yes · 1 if needed · 0 no")).toBeInTheDocument();
  });

  it("chooses a time with Amr's cheer, and Undo reopens the poll", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london], teamTimePolls: [poll()] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Choose Tue 4 Mar 14:00 UTC" }));
    expect(ws().teamTimePolls?.[0]).toMatchObject({ status: "closed", chosenSlotId: "a" });
    expect(logged(TEAM_TIME_ACTIONS.SLOT_CHOSEN)).toEqual([
      { action: "slot_chosen", payload: { pollId: "poll1", slotId: "a" } },
    ]);
    expect(cheers).toEqual([["team-time", "agreed"]]);
    expect(await screen.findByText(/^Chosen:/)).toBeInTheDocument();
    undoLast();
    expect(ws().teamTimePolls?.[0].status).toBe("open");
    expect(ws().teamTimePolls?.[0]).not.toHaveProperty("chosenSlotId");
  });

  it("keeps an answer that came in after a time was chosen or removed, on Undo", async () => {
    useWorkspaceStore.setState({
      teamTimePolls: [
        poll({ slots: [...poll().slots, { id: "c", start: "2031-03-06T14:00:00.000Z" }] }),
      ],
    });
    await renderPage("find");
    const stored = () => ws().teamTimePolls![0];
    const answer = (name: string) =>
      act(() =>
        ws().upsertTeamTimePoll({
          ...stored(),
          answers: [...stored().answers, { name, picks: { b: "yes" } }],
        })
      );
    fireEvent.click(screen.getByRole("button", { name: "Remove Tue 4 Mar 14:00 UTC" }));
    answer("A guest");
    undoLast();
    expect(stored().slots.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(stored().answers.map((a) => a.name)).toContain("A guest");
    fireEvent.click(screen.getByRole("button", { name: "Choose Tue 4 Mar 14:00 UTC" }));
    answer("Another guest");
    undoLast();
    expect(stored().status).toBe("open");
    expect(stored().answers.map((a) => a.name)).toContain("Another guest");
  });

  it("keeps the time chosen since when an older choice is undone, and says so", async () => {
    useWorkspaceStore.setState({ teamTimePolls: [poll()] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Choose Tue 4 Mar 14:00 UTC" }));
    const first = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose Wed 5 Mar 14:00 UTC" }));
    act(() => first.action.onClick());
    expect(ws().teamTimePolls![0]).toMatchObject({ status: "closed", chosenSlotId: "b" });
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "Not undone: the chosen time changed again since."
    );
  });

  it("puts back an answer that went with a removed time, beside one given since", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london],
      teamTimePolls: [poll({ answers: [{ name: "Lou", picks: { a: "no" } }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Remove Tue 4 Mar 14:00 UTC" }));
    const removed = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.click(screen.getByRole("button", { name: "Answers" }));
    fireEvent.change(screen.getByRole("combobox", { name: /^Lou, / }), {
      target: { value: "yes" },
    });
    act(() => removed.action.onClick());
    expect(ws().teamTimePolls![0].slots.map((s) => s.id)).toEqual(["a", "b"]);
    expect(ws().teamTimePolls![0].answers).toEqual([
      { personId: "london", name: "Lou", picks: { b: "yes", a: "no" } },
    ]);
  });

  it("saves the chosen time as a calendar file and offers the invite", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london],
      teamTimePolls: [poll({ status: "closed", chosenSlotId: "a" })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
    expect(ics).toHaveLength(1);
    expect(ics[0].text).toContain("UID:team-time-poll-poll1@agile.amrelharony.com");
    expect(ics[0].text).toContain("DTSTART:20310304T140000Z");
    expect(ics[0].text.replace(/\r\n /g, "")).toContain("/team-time");
    expect(screen.getByRole("button", { name: "Copy invite" })).toBeInTheDocument();
  });

  it("links an open poll to Quick Vote with its first 12 times in UTC", async () => {
    const slots = Array.from({ length: 14 }, (_, i) => ({
      id: `s${i}`,
      start: new Date(Date.parse(FAR) + i * 3_600_000).toISOString(),
    }));
    useWorkspaceStore.setState({ teamTimePolls: [poll({ slots })] });
    await renderPage("find");
    const link = screen.getByRole("link", { name: "Vote on it in Quick Vote" });
    const url = new URL(link.getAttribute("href")!, "https://x.test");
    // The poll's title and times ride after the # sign, which never reaches a server.
    expect(url.pathname + url.search).toBe("/quick-vote");
    const params = new URLSearchParams(url.hash.slice(1));
    expect(params.get("preset")).toBe("poll");
    expect(params.get("question")).toBe("Review");
    const options = params.get("options")!.split("\n");
    expect(options).toHaveLength(12);
    expect(options[0]).toBe("Tue 4 Mar 14:00 UTC");
  });

  it("deletes a poll with Undo", async () => {
    useWorkspaceStore.setState({ teamTimePolls: [poll()] });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Delete the poll Review" }));
    expect(ws().teamTimePolls).toEqual([]);
    expect(logged(TEAM_TIME_ACTIONS.POLL_REMOVED)).toHaveLength(1);
    undoLast();
    expect(ws().teamTimePolls).toHaveLength(1);
  });

  it("keeps focus in the polls after a delete: the next poll's Delete, then New poll", async () => {
    useWorkspaceStore.setState({
      teamTimePolls: [poll(), poll({ id: "poll2", title: "Planning" })],
    });
    await renderPage("find");
    const first = screen.getByRole("button", { name: "Delete the poll Review" });
    first.focus();
    fireEvent.click(first);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Deleted the poll “Review”");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete the poll Planning" })).toHaveFocus()
    );
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Deleted the poll “Review”")
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete the poll Planning" }));
    expect(ws().teamTimePolls).toEqual([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "New poll" })).toHaveFocus());
  });

  it("says a removed time, with Undo, and moves focus to the next time", async () => {
    const third = "2031-03-06T14:00:00.000Z";
    useWorkspaceStore.setState({
      teamTimePolls: [poll({ slots: [...poll().slots, { id: "c", start: third }] })],
    });
    await renderPage("find");
    fireEvent.click(screen.getByRole("button", { name: "Remove Tue 4 Mar 14:00 UTC" }));
    expect(ws().teamTimePolls?.[0].slots.map((s) => s.id)).toEqual(["b", "c"]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "Removed Tue 4 Mar 14:00 UTC from the poll “Review”"
    );
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Removed Tue 4 Mar 14:00 UTC from the poll “Review”"
      )
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove Wed 5 Mar 14:00 UTC" })).toHaveFocus()
    );
    // The last time but one: with one left there's no Remove, so its Answers takes focus.
    fireEvent.click(screen.getByRole("button", { name: "Remove Thu 6 Mar 14:00 UTC" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Answers" })).toHaveFocus());
    undoLast();
    expect(ws().teamTimePolls?.[0].slots.map((s) => s.id)).toEqual(["b", "c"]);
  });
});

describe("Rotate", () => {
  it("creates a rotation and plans its next 8 meetings", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "New rotation" }));
    const form = screen.getByRole("form", { name: "New rotation" });
    fireEvent.change(within(form).getByLabelText(/^Meeting/), { target: { value: "Retro" } });
    fireEvent.click(within(form).getByRole("button", { name: "Create rotation" }));
    const [saved] = ws().teamTimeRotations ?? [];
    expect(saved).toMatchObject({ meeting: "Retro", minutes: 60, everyWeeks: 2, mode: "in-turn" });
    expect(saved.options).toHaveLength(2);
    expect(logged(TEAM_TIME_ACTIONS.ROTATION_SAVED)).toEqual([
      { action: "rotation_saved", payload: { rotationId: saved.id, options: 2, mode: "in-turn" } },
    ]);
    const list = await screen.findByRole("list", { name: "The next meetings of Retro" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
  });

  it("refuses two of the same time", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london] });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "New rotation" }));
    const form = screen.getByRole("form", { name: "New rotation" });
    fireEvent.change(within(form).getByLabelText(/^Meeting/), { target: { value: "Retro" } });
    fireEvent.change(within(form).getByLabelText("Time 2: time"), { target: { value: "09:00" } });
    fireEvent.click(within(form).getByRole("button", { name: "Create rotation" }));
    expect(await within(form).findByText(/Two of the times are the same/)).toBeInTheDocument();
    expect(ws().teamTimeRotations).toEqual([]);
  });

  it("offers the Meeting Audit's own meetings, never its example ones", async () => {
    const audit = (id: string, meeting: string): MeetingAudit => ({
      id,
      meeting,
      cadence: "weekly",
      minutes: 45,
      attendees: 6,
      purpose: "",
      ratings: {},
      createdAt: AT,
      updatedAt: AT,
    });
    useWorkspaceStore.setState({
      teamTimePeople: [london],
      meetingAudits: [audit("ma1", "Design review"), audit("example-meeting-1", "Example sync")],
    });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "New rotation" }));
    const form = screen.getByRole("form", { name: "New rotation" });
    const pick = within(form).getByLabelText(/^Or pick one/);
    const names = within(pick)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(names).toEqual(["Choose a meeting…", "Design review (45 min)"]);
  });

  it("refuses a rotation nobody attends", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "New rotation" }));
    const form = screen.getByRole("form", { name: "New rotation" });
    fireEvent.change(within(form).getByLabelText(/^Meeting/), { target: { value: "Retro" } });
    const who = within(form).getByRole("group", { name: "Who attends" });
    fireEvent.click(within(who).getByRole("checkbox", { name: "Lou" }));
    fireEvent.click(within(who).getByRole("checkbox", { name: "Noor" }));
    fireEvent.click(within(form).getByRole("button", { name: "Create rotation" }));
    expect(
      await within(who).findByText("Pick at least one person who attends.")
    ).toBeInTheDocument();
    expect(ws().teamTimeRotations).toEqual([]);
  });

  it("marks the next meeting held, then skips one and keeps the turn", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimeRotations: [rotation()],
    });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "Mark held" }));
    const held = ws().teamTimeRotations?.[0].held ?? [];
    expect(held).toHaveLength(1);
    expect(held[0]).not.toHaveProperty("skipped");
    expect(logged(TEAM_TIME_ACTIONS.OCCURRENCE_HELD)).toEqual([
      { action: "occurrence_held", payload: { rotationId: "rot1", optionId: held[0].optionId } },
    ]);
    const nextOption = held[0].optionId === "A" ? "B" : "A";
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    const after = ws().teamTimeRotations?.[0].held ?? [];
    expect(after[1]).toMatchObject({ optionId: nextOption, skipped: true });
    expect(logged(TEAM_TIME_ACTIONS.OCCURRENCE_SKIPPED)).toEqual([
      { action: "occurrence_skipped", payload: { rotationId: "rot1" } },
    ]);
    // A skip uses no turn: the next meeting takes the same time.
    const list = screen.getByRole("list", { name: "The next meetings of Retro" });
    const label = nextOption === "A" ? "Europe morning" : "Americas afternoon";
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent(label);
  });

  it("keeps a meeting marked since when an earlier mark is undone", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimeRotations: [rotation()],
    });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "Mark held" }));
    const first = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    const [, skipped] = ws().teamTimeRotations![0].held;
    act(() => first.action.onClick());
    expect(ws().teamTimeRotations![0].held).toEqual([skipped]);
  });

  it("saves a time relabelled here together with one another tab added, and its meetings", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimeRotations: [rotation()],
    });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "Edit the rotation for Retro" }));
    const form = screen.getByRole("form", { name: "Edit the rotation for Retro" });
    fireEvent.change(within(form).getByLabelText("Time 1: label"), {
      target: { value: "Early" },
    });
    const [a, b] = rotation().options;
    const added = { id: "C", label: "Friday", weekday: 5, time: "12:00", timeZone: "UTC" };
    const held = [{ date: "2026-11-20", optionId: "C" }];
    act(() =>
      useWorkspaceStore.setState({
        teamTimeRotations: [rotation({ options: [a, b, added], held })],
      })
    );
    expect(within(form).getByLabelText("Time 3: label")).toHaveValue("Friday");
    expect(within(form).getByLabelText("Time 1: label")).toHaveValue("Early");
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(ws().teamTimeRotations?.[0].options).toEqual([{ ...a, label: "Early" }, b, added]);
    expect(ws().teamTimeRotations?.[0].held).toEqual(held);
  });

  it("says who carries the late and night points", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimeRotations: [rotation()],
    });
    await renderPage("rotate");
    const card = screen.getByRole("list", { name: "Rotations" });
    expect(
      within(card).getByText(/(carries \d+ of \d+ late or night points|calls are shared)/)
    ).toBeInTheDocument();
  });

  it("names the office that takes every night call, on the page and in the Markdown", async () => {
    const sydney = (id: string) => person({ id, timeZone: "Australia/Sydney" });
    useWorkspaceStore.setState({
      teamTimePeople: [london, person({ id: "Ana", timeZone: "Europe/London" })].concat(
        sydney("Eli"),
        sydney("Fay")
      ),
      teamTimeRotations: [
        rotation({
          options: [
            { id: "A", weekday: 2, time: "10:00", timeZone: "Europe/London" },
            { id: "B", weekday: 2, time: "16:00", timeZone: "Europe/London" },
          ],
        }),
      ],
    });
    await renderPage("rotate");
    const said =
      /Your 2 people in Sydney carry all \d+ late or night points; nobody else has any\. Add a time that suits Sydney\./;
    const card = screen.getByRole("list", { name: "Rotations" });
    expect(within(card).getByText(said)).toHaveAttribute("role", "status");
    expect(within(card).queryByText(/are shared/)).toBeNull();
    expect(screen.getByTestId("export-markdown")).toHaveTextContent(said);
  });

  it("deletes a rotation with Undo", async () => {
    useWorkspaceStore.setState({ teamTimeRotations: [rotation()] });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "Delete the rotation for Retro" }));
    expect(ws().teamTimeRotations).toEqual([]);
    undoLast();
    expect(ws().teamTimeRotations).toHaveLength(1);
  });

  it("keeps focus in the rotations after a delete: the one before at the end, then New rotation", async () => {
    useWorkspaceStore.setState({
      teamTimeRotations: [rotation(), rotation({ id: "rot2", meeting: "Review" })],
    });
    await renderPage("rotate");
    fireEvent.click(screen.getByRole("button", { name: "Delete the rotation for Review" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete the rotation for Retro" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete the rotation for Retro" }));
    expect(ws().teamTimeRotations).toEqual([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "New rotation" })).toHaveFocus());
  });
});

describe("Office days", () => {
  it("finds the anchor day per office and who never meets", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [
        { ...london, site: "London office", officeDays: [1] },
        { ...london, id: "l2", name: "Mo", site: "London office", officeDays: [2] },
        { ...london, id: "l3", name: "Kit", site: "London office", officeDays: [1, 2] },
      ],
    });
    await renderPage("office");
    expect(
      await screen.findByText(/Anchor day: Mon or Tue, when 2 of 3 are in/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Never in on the same day: Lou and Mo/)).toBeInTheDocument();
  });

  it("says there is no shared day when no two people are in together", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [
        { ...london, site: "London office", officeDays: [1, 2] },
        { ...london, id: "l2", name: "Mo", site: "London office", officeDays: [5] },
      ],
    });
    await renderPage("office");
    expect(
      await screen.findByText("No shared office day yet: no two people are in on the same day.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Anchor day/)).toBeNull();
    expect(screen.getByText(/Never in on the same day: Lou and Mo/)).toBeInTheDocument();
    expect(screen.getByTestId("export-markdown")).toHaveTextContent(
      "London office: Mon 1, Tue 1, Fri 1. No shared office day yet."
    );
  });
});

describe("export and clear", () => {
  it("exports the people, the shared hours, the polls and the rotations as Markdown", async () => {
    useWorkspaceStore.setState({
      teamTimePeople: [london, newYork],
      teamTimePolls: [poll()],
      teamTimeRotations: [rotation()],
    });
    await renderPage();
    const md = (await screen.findByTestId("export-markdown")).textContent ?? "";
    expect(md).toMatch(/^# Team Time/);
    expect(md).toContain("| Lou | Europe/London | 09:00–17:30 | Mon–Fri | – | – |");
    expect(md).toContain("- Everyone: 14:00–17:30 (UTC), Mon–Fri");
    expect(md).toContain("### Review (1 h, open)");
    expect(md).toContain("### Retro (every week, in turn)");
  });

  it("names a zone in the CSV as the page and the Markdown do", () => {
    const zone = canonicalZone("Asia/Kolkata") ?? "";
    expect(peopleCsv([{ ...london, timeZone: zone }], []).rows[0][1]).toBe("Asia/Kolkata");
  });

  it("clears Team Time with Undo, logging the counts", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london], teamTimePolls: [poll()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear Team Time" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear Team Time" }));
    expect(ws().teamTimePeople).toEqual([]);
    expect(ws().teamTimePolls).toEqual([]);
    expect(logged(TEAM_TIME_ACTIONS.TEAM_TIME_RESET)).toEqual([
      { action: "team_time_reset", payload: { people: 1, polls: 1, rotations: 0 } },
    ]);
    undoLast();
    expect(ws().teamTimePeople).toHaveLength(1);
    expect(ws().teamTimePolls).toHaveLength(1);
  });

  it("keeps someone set up since when Clear Team Time is undone", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london], teamTimePolls: [poll()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear Team Time" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear Team Time" }));
    act(() => useWorkspaceStore.setState({ teamTimePeople: [{ ...newYork, id: "since" }] }));
    undoLast();
    expect(ws().teamTimePeople?.map((p) => p.id)).toEqual([london.id, "since"]);
    expect(ws().teamTimePolls).toHaveLength(1);
  });

  it("doesn't list a person set up again since twice when Clear Team Time is undone", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear Team Time" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear Team Time" }));
    const again = { ...london, id: "since", start: "10:00" };
    act(() => useWorkspaceStore.setState({ teamTimePeople: [again] }));
    undoLast();
    // Her new hours, under the id a restored rotation lists her by.
    expect(ws().teamTimePeople).toEqual([{ ...again, id: london.id }, newYork]);
  });

  it("keeps newer ballots linked when Undo reconciles a new row with its old id", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear Team Time" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear Team Time" }));
    act(() =>
      useWorkspaceStore.setState({
        teamTimePeople: [{ ...london, id: "since" }],
        teamTimePolls: [
          poll({ answers: [{ personId: "since", name: "Lou", picks: { a: "yes" } }] }),
        ],
      })
    );
    undoLast();
    expect(ws().teamTimePeople?.map((p) => p.id)).toEqual([london.id]);
    expect(ws().teamTimePolls![0].answers).toEqual([
      { personId: london.id, name: "Lou", picks: { a: "yes" } },
    ]);
  });

  it("keeps a person in a rotation started since when Clear Team Time is undone", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear Team Time" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear Team Time" }));
    const since = [
      { ...london, id: "lou-2" },
      { ...newYork, id: "new", name: "Someone new", teamMemberId: undefined },
    ];
    act(() =>
      useWorkspaceStore.setState({
        teamTimePeople: since,
        teamTimeRotations: [rotation({ id: "since", attendees: ["lou-2", "new"] })],
      })
    );
    undoLast();
    const { teamTimePeople: people = [], teamTimeRotations: [kept] = [] } = ws();
    const names = (kept.attendees ?? []).map((id) => people.find((p) => p.id === id)?.name);
    expect(names).toEqual([london.name, "Someone new"]);
  });

  it("keeps the tab and the clock for this browser", async () => {
    useWorkspaceStore.setState({ teamTimePeople: [london, newYork] });
    await renderPage();
    tab("Rotate");
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem("agile-toolkit:team-time") ?? "{}").state.tab).toBe(
        "rotate"
      )
    );
    expect(screen.getByLabelText("Show times on")).toHaveValue("UTC");
  });
});
