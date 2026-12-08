import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * Coaching Studio's Stances tab (P3.2's stances chain): the 20-point form
 * (− and +, Log reading only at 20, a note, announced once per press); the
 * compare bars with their summary and table, Since last time, and the
 * nudge with its tool links; the readings with Delete and Undo (focus to
 * the next, examples not logged); Ask the team through the vote kit on
 * Quick Vote's room (results held back below 5, totals saved as a team
 * reading with the kit's Undo, the tab told while it's live) and Count the
 * slips with its own Undo; and a round's totals turned into a reading.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/coaching-studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));

import { StancesTab } from "@/app/(tools)/coaching-studio/stances-tab";
import { TEAM_ROUND_MIN_N, teamReadingFrom } from "@/app/(tools)/coaching-studio/team-round";
import { buildExample } from "@/app/(tools)/coaching-studio/example";
import { compareSummary, sinceText } from "@/app/(tools)/coaching-studio/stance-compare";
import { deleteLabels } from "@/app/(tools)/coaching-studio/stance-readings";
import { readStanceReadings } from "@/lib/coaching/rows";
import { STANCES_CREDIT } from "@/lib/coaching/stances";
import { stanceSheet } from "@/lib/coaching/stance-sheet";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { VOTE_ROOM_CONSENT_TEXT } from "@/components/collab/visitor-room-consent";
import { ballotAad, type VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { encodeChoice, type ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import { VOTE_ROOM_EVENTS } from "@/lib/realtime/vote-room/protocol";
import { STANCE_ROUND_LINE } from "@/lib/site/coaching-disclosure";
import { todayLocalISO } from "@/lib/utils/formatters";

// The room and the team round load with next/dynamic: warm them.
beforeAll(async () => {
  await import("@/components/collab/vote-room/host-vote-room");
  await import("@/app/(tools)/coaching-studio/team-round");
});

const ws = () => useWorkspaceStore.getState();
const readings = () => readStanceReadings(ws().stanceReadings ?? []);
const SHEET = stanceSheet();

const AT = "2026-11-20T09:00:00.000Z";
const reading = (over: Partial<StanceReading>): StanceReading => ({
  id: "stance_1",
  date: "2026-11-20",
  source: "self",
  points: { coach: 10, facilitator: 10 },
  createdAt: AT,
  ...over,
});

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
  });
}

let log: ReturnType<typeof vi.fn>;
let liveChanges: boolean[];
let crypto: VoteCrypto;

function renderTab() {
  return render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <StancesTab
          log={log as unknown as (a: string, p?: Record<string, unknown>) => void}
          onLiveChange={(on) => liveChanges.push(on)}
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

const press = (name: string, times = 1) => {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole("button", { name }));
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ stanceReadings: [] });
  fakeRealtime.reset();
  window.sessionStorage.clear();
  toastSpy.mockClear();
  log = vi.fn();
  liveChanges = [];
  crypto = fakeVoteCrypto();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("your reading", () => {
  it("spreads exactly 20 points with − and +, then logs the reading with its note", async () => {
    renderTab();
    expect(screen.getByText(/Spread 20 points over where your time went/)).toBeInTheDocument();
    const logBtn = screen.getByRole("button", { name: "Log reading" });
    expect(logBtn).toBeDisabled();
    expect(screen.getByText("20 points left to spread.")).toBeInTheDocument();
    // Nothing to take away yet.
    expect(screen.getByRole("button", { name: "Take a point from Coach" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );

    press("Add a point to Coach", 12);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Coach: 12 points. 8 points left."
      )
    );
    press("Add a point to Note taker", 7);
    expect(screen.getByText("1 point left to spread.")).toBeInTheDocument();
    press("Add a point to Facilitator");
    expect(screen.getByText("All 20 points are spread.")).toBeInTheDocument();
    // None left: every + is off, but keeps focus, and pressing it changes nothing.
    const mentor = screen.getByRole("button", { name: "Add a point to Mentor" });
    expect(mentor).toHaveAttribute("aria-disabled", "true");
    expect(mentor).toBeEnabled();
    fireEvent.click(mentor);
    expect(screen.getByText("All 20 points are spread.")).toBeInTheDocument();
    press("Take a point from Coach");
    expect(logBtn).toBeDisabled();
    press("Add a point to Coach");
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "  A sprint of chasing updates  " },
    });
    fireEvent.click(logBtn);

    const [r] = readings();
    expect(r).toMatchObject({
      source: "self",
      points: { coach: 12, "note-taker": 7, facilitator: 1 },
      note: "A sprint of chasing updates",
    });
    expect(r.id).toMatch(/^stance_/);
    expect(log).toHaveBeenCalledWith(COACHING_STUDIO_ACTIONS.STANCES_LOGGED, {
      readingId: r.id,
      source: "self",
    });
    // The form starts again, and focus goes to the readings.
    expect(screen.getByText("20 points left to spread.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Readings" })).toHaveFocus());
  });

  it("lists the eight stances, then the four easy to slip into, with the credit", () => {
    renderTab();
    const eight = screen.getByRole("group", { name: "The eight stances" });
    expect(within(eight).getAllByRole("listitem")).toHaveLength(8);
    const slip = screen.getByRole("group", { name: "Easy to slip into" });
    expect(within(slip).getByText("Team boss")).toBeInTheDocument();
    expect(within(slip).getAllByRole("listitem")).toHaveLength(4);
    expect(
      screen.getByRole("link", { name: new RegExp(STANCES_CREDIT.text.slice(0, 30)) })
    ).toHaveAttribute("href", STANCES_CREDIT.url);
  });
});

describe("where the time goes", () => {
  it("draws your latest reading beside the team's, with the summary and the table", () => {
    useWorkspaceStore.setState({ stanceReadings: buildExample().readings });
    renderTab();
    const figure = screen.getByRole("figure", { name: "Where the time goes" });
    const self = readings().find((r) => r.id.endsWith("stances-latest"))!;
    const team = readings().find((r) => r.source === "team")!;
    expect(figure).toHaveAccessibleDescription(compareSummary(self, team));
    expect(compareSummary(self, team)).toMatch(
      /^You put the most points on Facilitator \(20%\) and Coach \(20%\); the team puts the most dots on Facilitator \(20%\) and Impediment remover \(15%\)\. The stances easy to slip into take 15% of yours and 30% of the team's\.$/
    );
    expect(within(figure).getAllByText("You")).toHaveLength(12);
    expect(within(figure).getAllByText("Team")).toHaveLength(12);
    fireEvent.click(within(figure).getByRole("button", { name: /View as table/ }));
    const table = within(figure).getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Change since last time" })
    ).toBeInTheDocument();
    const coach = within(table).getByRole("row", { name: /^Coach / });
    expect(
      within(coach)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["20%", "10%", "+10%"]);
    // Since last time: the biggest rise and the biggest fall, in the person's
    // own points (Coach 2 → 4 of 20, Note taker 3 → 1), not in shares.
    expect(
      screen.getByText(
        /^Since your reading of \d{1,2} [A-Z][a-z]{2} \d{4}: Coach up 2 points, Note taker down 2 points\.$/
      )
    ).toBeInTheDocument();
  });

  it("never compares a real reading with the example's", () => {
    // Load the example, then log a reading of your own.
    useWorkspaceStore.setState({ stanceReadings: buildExample().readings });
    const view = renderTab();
    press("Add a point to Coach", 20);
    fireEvent.click(screen.getByRole("button", { name: "Log reading" }));
    const mine = readings().find((r) => r.id.startsWith("stance_"))!;
    expect(mine.points).toEqual({ coach: 20 });
    const figure = screen.getByRole("figure", { name: "Where the time goes" });
    // Your reading alone: no example team bars, no Since your reading of the example's.
    expect(within(figure).getAllByText("You")).toHaveLength(12);
    expect(within(figure).queryAllByText("Team")).toHaveLength(0);
    expect(screen.queryByText(/^Since your reading of/)).toBeNull();
    expect(figure).toHaveAccessibleDescription(compareSummary(mine, null));
    expect(
      within(screen.getByRole("list", { name: "Readings shown" })).getAllByRole("listitem")
    ).toHaveLength(1);
    view.unmount();

    // A real team round with only the example's own reading: the team's alone.
    const ours = reading({ id: "stance_ours", source: "team", points: { coach: 8 }, answers: 5 });
    useWorkspaceStore.setState({ stanceReadings: [...buildExample().readings, ours] });
    renderTab();
    const again = screen.getByRole("figure", { name: "Where the time goes" });
    expect(within(again).queryAllByText("You")).toHaveLength(0);
    expect(within(again).getAllByText("Team")).toHaveLength(12);
    expect(again).toHaveAccessibleDescription(compareSummary(null, ours));
    expect(screen.queryByText(/^Since your reading of/)).toBeNull();
  });

  it("says Since last time in the points the person moved, one as 1 point", () => {
    const before = reading({ id: "old", date: "2026-10-01" });
    expect(sinceText(reading({ points: { coach: 11, facilitator: 9 } }), before)).toBe(
      "Since your reading of 1 Oct 2026: Coach up 1 point, Facilitator down 1 point."
    );
    expect(
      sinceText(reading({ points: { coach: 7, facilitator: 10, "note-taker": 3 } }), before)
    ).toBe("Since your reading of 1 Oct 2026: Note taker up 3 points, Coach down 3 points.");
  });

  it("says what one side shows when only it has a reading", () => {
    const team = reading({ id: "t", source: "team", points: { coach: 8, mentor: 2 }, answers: 1 });
    expect(compareSummary(null, team)).toBe(
      "The team's round of 20 Nov 2026, from 1 person, puts the most dots on Coach (80%) and Mentor (20%). The stances easy to slip into take 0%."
    );
    const self = reading({});
    expect(compareSummary(self, null)).toBe(
      "Your reading of 20 Nov 2026 puts the most points on Facilitator (50%) and Coach (50%). The stances easy to slip into take 0%."
    );
    expect(compareSummary(null, null)).toBe("");
    expect(sinceText(self, reading({ id: "old", date: "2026-10-01" }))).toBe(
      "Since your reading of 1 Oct 2026, nothing has moved."
    );
  });

  it("nudges when the stances easy to slip into took more than 25%, linking a tool for each", () => {
    useWorkspaceStore.setState({
      stanceReadings: [reading({ points: { coach: 14, "note-taker": 4, "team-boss": 2 } })],
    });
    renderTab();
    expect(
      screen.getByText(
        "The stances easy to slip into took 30% of your points. Which could the team take back?"
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Picker" })).toHaveAttribute("href", "/picker");
    expect(screen.getByRole("link", { name: "RACI Matrix Builder" })).toHaveAttribute(
      "href",
      "/raci"
    );
    // Only the ones that took points.
    expect(screen.queryByRole("link", { name: /Stakeholder/ })).toBeNull();
  });

  it("doesn't nudge at 25% or less, and shows nothing with no readings", () => {
    useWorkspaceStore.setState({
      stanceReadings: [reading({ points: { coach: 15, "go-between": 5 } })],
    });
    const view = renderTab();
    expect(screen.queryByText(/Which could the team take back/)).toBeNull();
    view.unmount();
    useWorkspaceStore.setState({ stanceReadings: [] });
    renderTab();
    expect(screen.queryByRole("figure")).toBeNull();
    expect(screen.getByText("No reading yet.")).toBeInTheDocument();
  });
});

describe("the readings", () => {
  it("deletes a reading with Undo, logging only real ones, focus on the next", async () => {
    // The example dated from a fixed day: its readings fall 4, 5 and 35 days
    // before it, so none shares 1 Dec 2026 with ours whatever today is.
    const ex = buildExample(new Date("2026-12-01T12:00:00")).readings;
    useWorkspaceStore.setState({
      stanceReadings: [...ex, reading({ id: "stance_mine", date: "2026-12-01" })],
    });
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Delete your reading of 1 Dec 2026" }));
    expect(readings().some((r) => r.id === "stance_mine")).toBe(false);
    expect(log).toHaveBeenCalledWith(COACHING_STUDIO_ACTIONS.READING_REMOVED, {
      readingId: "stance_mine",
    });
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toMatch(
        /^Delete the team's round of/
      )
    );
    undo("Deleted your reading of 1 Dec 2026");
    expect(readings().some((r) => r.id === "stance_mine")).toBe(true);

    // An example reading goes without a history line.
    log.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /^Delete the team's round of/ }));
    expect(log).not.toHaveBeenCalled();
  });

  it("names two Delete buttons that would read the same apart", () => {
    const labels = deleteLabels([
      reading({ id: "a" }),
      reading({ id: "b" }),
      reading({ id: "t", source: "team" }),
    ]);
    expect(Array.from(labels.values())).toEqual([
      "Delete your reading of 20 Nov 2026 (1)",
      "Delete your reading of 20 Nov 2026 (2)",
      "Delete the team's round of 20 Nov 2026",
    ]);
  });

  it("moves focus to the heading when the last reading goes", async () => {
    useWorkspaceStore.setState({ stanceReadings: [reading({})] });
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Delete your reading of 20 Nov 2026" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Readings" })).toHaveFocus());
    expect(screen.getByText("No reading yet.")).toBeInTheDocument();
  });
});

describe("ask the team: counting paper slips", () => {
  /** Type a count for each stance (0 when not given) and how many answered. */
  function countSlips(totals: Record<string, number>, people: number) {
    for (const o of SHEET.options) {
      fireEvent.change(screen.getByRole("textbox", { name: `Dots on it: ${o.text}` }), {
        target: { value: String(totals[o.id] ?? 0) },
      });
    }
    fireEvent.change(screen.getByRole("textbox", { name: "People who answered" }), {
      target: { value: String(people) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  }

  it("says what the round is, then counts slips when live rooms are off, from 5 people", async () => {
    renderTab();
    expect(screen.getByText(STANCE_ROUND_LINE)).toBeInTheDocument();
    press("Ask the team");
    expect(screen.getByRole("button", { name: "Hide the team round" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(await screen.findByText(/Live rooms are off on this site/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `Count the slips: ${SHEET.title}` })
    ).toBeInTheDocument();

    countSlips({ coach: 10, facilitator: 10 }, 4);
    expect(
      screen.getByText("Totals show from 5 people, so nobody's answer stands out.")
    ).toBeInTheDocument();
    expect(readings()).toEqual([]);

    countSlips({ coach: 30, facilitator: 15, "note-taker": 5 }, 6);
    const [r] = readings();
    expect(r).toMatchObject({
      source: "team",
      points: { coach: 30, facilitator: 15, "note-taker": 5 },
      answers: 6,
    });
    expect(log).toHaveBeenCalledWith(COACHING_STUDIO_ACTIONS.STANCES_LOGGED, {
      readingId: r.id,
      source: "team",
      answers: 6,
    });
    // It shows in the compare below.
    expect(screen.getByRole("figure", { name: "Where the time goes" })).toBeInTheDocument();
    undo("Saved the round");
    expect(readings()).toEqual([]);
  });

  it("hides the round again with its toggle while no room is open", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    renderTab();
    press("Ask the team");
    fireEvent.click(await screen.findByRole("button", { name: "Count the slips" }));
    expect(screen.getByRole("heading", { name: /^Count the slips:/ })).toBeInTheDocument();
    press("Hide the team round");
    expect(screen.queryByRole("heading", { name: /^Count the slips:/ })).toBeNull();
    expect(liveChanges).toEqual([]);
  });
});

describe("ask the team: a live round on Quick Vote's room", () => {
  const members: FakeMember[] = ["a", "b", "c", "d", "e"].map((k, i) => ({
    id: `${k.repeat(5)}_0000000000`,
    name: `Person ${k.toUpperCase()}`,
    joinedAt: `2026-12-01T10:0${i + 1}:00Z`,
  }));
  type AnyState = Record<string, unknown> & { roundId: string; keys: { ecdh: string } };
  const lastState = (ch: FakeChannel) => ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as AnyState;

  let bid = 0;
  async function dots(ch: FakeChannel, m: FakeMember, draft: Record<string, number>) {
    const s = lastState(ch);
    const full = Object.fromEntries(SHEET.options.map((o) => [o.id, draft[o.id] ?? 0]));
    const id = `bid_${String(++bid).padStart(8, "0")}`;
    const sealed = await crypto.seal(
      s.keys.ecdh,
      ballotAad(s.roundId, m.id, id),
      encodeChoice(full, SHEET)!
    );
    await act(async () => {
      ch.deliver(VOTE_ROOM_EVENTS.ballot, {
        v: 1,
        by: m.id,
        roundId: s.roundId,
        bid: id,
        ...sealed,
      });
      for (let i = 0; i < 30; i++) await Promise.resolve();
    });
  }

  it("opens on Quick Vote's room, holds results back below 5, and saves only the totals", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    renderTab();
    press("Ask the team");
    fireEvent.click(await screen.findByRole("button", { name: "Run a live round" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleDescription(VOTE_ROOM_CONSENT_TEXT);
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
    });
    await flush();
    const ch = fakeRealtime.last();
    // Quick Vote's room, so phones see Quick Vote on /join.
    expect(ch.name).toMatch(/^visitor:quick-vote:[A-Z0-9]{12}$/);
    act(() => ch.connect());
    await flush();
    const me = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0];
    act(() =>
      ch.setPresence([{ id: me.id, name: "Hana", joinedAt: "2026-12-01T10:00:00Z" }, ...members])
    );
    await waitFor(() => expect(ch.sent(VOTE_ROOM_EVENTS.state).length).toBeGreaterThan(0));
    expect(lastState(ch)).toMatchObject({ kind: "choice", tool: "quick-vote" });
    // The tab is told it's live, and the round can't be hidden.
    expect(liveChanges).toContain(true);
    expect(screen.getByRole("button", { name: "Hide the team round" })).toBeDisabled();
    expect(screen.getByText("End the live round to hide it.")).toBeInTheDocument();

    for (const m of members.slice(0, 4)) await dots(ch, m, { coach: 6, facilitator: 4 });
    expect(screen.getByRole("button", { name: "Reveal results" })).toBeDisabled();
    await dots(ch, members[4], { "note-taker": 10 });
    const reveal = screen.getByRole("button", { name: "Reveal results" });
    await waitFor(() => expect(reveal).toBeEnabled());
    fireEvent.click(reveal);
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));

    const [r] = readings();
    expect(r).toMatchObject({
      source: "team",
      points: { coach: 24, facilitator: 16, "note-taker": 10 },
      answers: TEAM_ROUND_MIN_N,
    });
    expect(Object.keys(r).sort()).toEqual([
      "answers",
      "createdAt",
      "date",
      "id",
      "points",
      "source",
    ]);
    expect(log).toHaveBeenCalledWith(COACHING_STUDIO_ACTIONS.STANCES_LOGGED, {
      readingId: r.id,
      source: "team",
      answers: 5,
    });
    undo("Saved the round");
    expect(readings()).toEqual([]);
  });
});

describe("teamReadingFrom", () => {
  const result = (over: Partial<ChoiceRoundResult> = {}): ChoiceRoundResult => ({
    kind: "choice",
    roundId: "r1",
    tool: "quick-vote",
    sheetId: SHEET.id,
    title: SHEET.title,
    mode: "dots",
    limit: 10,
    closedAt: "2026-12-03T15:00:00.000Z",
    minN: 5,
    ballots: 6,
    source: "live",
    options: SHEET.options.map((o) => ({
      id: o.id,
      text: o.text,
      total: o.id === "coach" ? 40 : o.id === "mentor" ? 20 : 0,
      backers: null,
    })),
    ...over,
  });
  const now = new Date("2026-12-03T16:00:00.000Z");

  it("keeps the dot totals and how many answered, dated by the round", () => {
    const made = teamReadingFrom(result(), "stance_x", now);
    expect(made).toEqual({
      ok: true,
      reading: {
        id: "stance_x",
        date: todayLocalISO(new Date("2026-12-03T15:00:00.000Z")),
        source: "team",
        points: { coach: 40, mentor: 20 },
        answers: 6,
        createdAt: now.toISOString(),
      },
    });
    if (made.ok) expect(readStanceReadings([made.reading])).toEqual([made.reading]);
  });

  it("refuses another round, too few answers and no dots", () => {
    expect(teamReadingFrom(result({ sheetId: "qv:poll" }), "s", now)).toMatchObject({ ok: false });
    expect(teamReadingFrom(result({ ballots: 4 }), "s", now)).toEqual({
      ok: false,
      why: "Fewer than 5 people answered, so the totals stay hidden and nothing was saved.",
    });
    const none = result({
      options: SHEET.options.map((o) => ({ id: o.id, text: o.text, total: 0, backers: null })),
    });
    expect(teamReadingFrom(none, "s", now)).toMatchObject({ ok: false });
  });
});
