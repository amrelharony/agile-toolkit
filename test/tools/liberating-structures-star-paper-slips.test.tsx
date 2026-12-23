import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GuestProfileProvider } from "@/lib/auth/guest-profile-provider";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import type { RunHandle } from "@/app/(tools)/liberating-structures/run-handle";
import { blankRun, readWorkshopRun } from "@/lib/liberating-structures/runs";
import { ballotAad } from "@/lib/realtime/vote-room/crypto";
import { VOTE_ROOM_EVENTS, type VoteStateMessage } from "@/lib/realtime/vote-room/protocol";
import { STAR_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import type { LsVoteRoom } from "@/lib/liberating-structures/capture";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { answerString, fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * STAR's rating room promises "Ratings show from 5 answers, so nobody's
 * rating stands out": the qualities are how the group's own people get on.
 * A show of hands lets the room see each rating, so every way to count
 * STAR's round asks for paper slips and never says "count hands" (with
 * live rounds off, for a squad guest, and on the One screen card and its
 * count entry when live rounds are available), and a live round is asked
 * once, as the sensitive checks are. Force Field's forces are an open vote
 * and still count hands.
 */

const h = vi.hoisted(() => ({ realtime: true }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { RunVoteRoom } from "@/app/(tools)/liberating-structures/run-rooms";

const HANDS = /count hands|show of hands/i;
const SLIPS = "Collect paper slips, so nobody's answer is seen, count them, then";

const ws = () => useWorkspaceStore.getState();
const row = (id: string) => readWorkshopRun((ws().workshopRuns ?? []).find((r) => r.id === id))!;

function handleFor(id: string): RunHandle {
  return {
    run: row(id),
    structureName: "Run",
    example: false,
    done: false,
    read: () => row(id),
    write: (fn) => {
      const next = fn(row(id), new Date().toISOString());
      if (!next) return { ok: false, message: null };
      ws().upsertWorkshopRun(next);
      return { ok: true, run: next };
    },
    log: () => {},
  };
}

const ROOMS: Record<"star" | "ff", { id: string; section: string; kind: LsVoteRoom }> = {
  star: { id: "wsrun_star", section: "ratings", kind: "rating" },
  ff: { id: "wsrun_ff", section: "hold", kind: "strength" },
};

function renderRoom(which: "star" | "ff", wrap: (n: ReactNode) => ReactNode = (n) => n) {
  const r = ROOMS[which];
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        {wrap(
          <RunVoteRoom
            handle={handleFor(r.id)}
            sectionId={r.section}
            kind={r.kind}
            onRoomChange={() => {}}
            endRoomRef={createRef() as never}
            crypto={fakeVoteCrypto()}
          />
        )}
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

const asGuest = (n: ReactNode) => (
  <GuestProfileProvider
    profile={{ id: "g1", displayName: "Gus", color: "#00f0ff", squadId: "s1", squadOwnerId: "o1" }}
  >
    {n}
  </GuestProfileProvider>
);

/** The count entry's opening line, above its boxes. */
function tallyIntro(): string {
  const form = screen.getByRole("button", { name: "Show totals" }).closest("form");
  return form?.querySelector("p")?.textContent ?? "";
}

// The live room loads once a room opens (next/dynamic): warm it.
beforeAll(() => import("@/components/collab/vote-room/host-vote-room"));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  h.realtime = true;
  fakeRealtime.reset();
  window.sessionStorage.clear();
  const star = blankRun(
    "ls-star",
    { title: "How we work together" },
    "2026-12-06T10:00:00Z",
    "wsrun_star"
  )!;
  const [, ff] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
  useWorkspaceStore.setState({ workshopRuns: [star, { ...ff, id: "wsrun_ff" }] });
});
afterEach(() => vi.unstubAllEnvs());

describe("STAR's ratings count from paper slips, never a show of hands", () => {
  it("with live rounds off, the reason and the count entry ask for paper slips", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderRoom("star");
    expect(screen.getByText(STAR_ROOM_NOTE)).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(tallyIntro()).toMatch(/^Enter how many people chose each answer\./);
    expect(tallyIntro()).toContain("Results show from 5 answers.");
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("a squad guest is asked for paper slips", async () => {
    renderRoom("star", asGuest);
    expect(
      await screen.findByText(
        "Guests can't host live rounds. Collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("with live rounds available, the One screen card and its count entry ask for paper slips", async () => {
    renderRoom("star");
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    const one = within(choice).getByRole("group", { name: "One screen" });
    expect(one).toHaveTextContent(`${SLIPS} enter the totals here.`);
    expect(document.body.textContent).not.toMatch(HANDS);

    fireEvent.click(within(one).getByRole("button", { name: "Enter counts" }));
    expect(tallyIntro().startsWith(`${SLIPS} enter how many people chose each answer.`)).toBe(true);
    expect(tallyIntro()).toContain("Results show from 5 answers.");
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("Force Field's open vote still counts hands", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderRoom("ff");
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so count hands or collect paper answers and enter the totals here."
      )
    ).toBeInTheDocument();
  });
});

/* ── A live STAR round is asked once ─────────────────────────────────── */

const PEOPLE: FakeMember[] = ["Alex Ng", "Bo Li", "Cy Ray", "Dee Fox", "Eve Kim"].map(
  (name, i) => ({
    id: `person${i}_00000000`,
    name,
    joinedAt: `2026-10-26T09:0${i + 1}:00Z`,
  })
);

async function openRoom(which: "star" | "ff"): Promise<FakeChannel> {
  renderRoom(which);
  fireEvent.click(await screen.findByRole("button", { name: "Run a live round" }));
  const dialog = screen.getByRole("dialog", { name: "Start a live Quick Vote room" });
  fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
  await waitFor(() => expect(fakeRealtime.client.channel).toHaveBeenCalledTimes(1));
  const ch = fakeRealtime.last();
  const code = ch.name.split(":")[2];
  const hostId = JSON.parse(
    window.sessionStorage.getItem(`agile-toolkit:visitor-room:${code}`) ?? "{}"
  ).id as string;
  act(() => {
    ch.connect();
    ch.setPresence([{ id: hostId, name: "Hana", joinedAt: "2026-10-26T09:00:00Z" }, ...PEOPLE]);
  });
  await waitFor(() => expect(ch.sent(VOTE_ROOM_EVENTS.state).length).toBeGreaterThan(0));
  return ch;
}

/** One person's sealed answers, the same point on every question. */
async function answer(ch: FakeChannel, m: FakeMember, bid: string) {
  const s = ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as VoteStateMessage;
  const sealed = await fakeVoteCrypto().seal(
    s.keys.ecdh,
    ballotAad(s.roundId, m.id, bid),
    answerString(Array.from({ length: s.questionnaire.questions.length }, () => 3))
  );
  await act(async () => {
    ch.deliver(VOTE_ROOM_EVENTS.ballot, { v: 1, by: m.id, roundId: s.roundId, bid, ...sealed });
    for (let i = 0; i < 30; i++) await Promise.resolve();
  });
}

/** The people from `from` on answer, then the host reveals (5 answers in all). */
async function revealFive(ch: FakeChannel, from = 0) {
  for (let i = from; i < PEOPLE.length; i++) await answer(ch, PEOPLE[i], `bid_0000000${i + 1}`);
  fireEvent.click(screen.getByRole("button", { name: "Reveal results" }));
  await screen.findByRole("heading", { name: "Results" });
}

describe("STAR asks a live round once", () => {
  it("offers no Start over or New round", async () => {
    const ch = await openRoom("star");
    await answer(ch, PEOPLE[0], "bid_00000001");
    expect(screen.getByText(/^1 person has answered\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start over with a new round" })).toBeNull();
    await revealFive(ch, 1);
    expect(screen.queryByRole("button", { name: "New round" })).toBeNull();
    expect(
      screen.getByText("This round can be asked once. End the room when you're done.")
    ).toBeInTheDocument();
  });

  it("Force Field's open vote still offers Start over and New round", async () => {
    const ch = await openRoom("ff");
    await answer(ch, PEOPLE[0], "bid_00000001");
    expect(screen.getByRole("button", { name: "Start over with a new round" })).toBeInTheDocument();
    await revealFive(ch, 1);
    expect(screen.getByRole("button", { name: "New round" })).toBeInTheDocument();
  });
});
