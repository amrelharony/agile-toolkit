import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { ballotAad, type VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { VOTE_ROOM_EVENTS, type VoteStateMessage } from "@/lib/realtime/vote-room/protocol";
import { DELEGATION_ROUND_TITLE } from "@/lib/management-kit/live";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DelegationBoard } from "@/lib/stores/workspace-types";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { answerString, fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * The Management Kit's delegation round on its own vote room: a scale
 * round named for the kit, the areas asked as questions on the seven
 * levels (skips allowed), every phone answering privately, Reveal showing
 * the totals per area (withheld under the round's minN), and Save round
 * writing each area's last round, totals only. The page hears the room
 * open with its subject held, and its start is logged once.
 */

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => a.apply(),
}));

import {
  LiveSlot,
  type MkLiveRoom,
  type MkLiveRoomRef,
} from "@/app/(tools)/management-kit/live-slot";

const A: FakeMember = { id: "alice_0000000000", name: "Alex Ng", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bo Li", joinedAt: "2026-10-26T09:02:00Z" };
const C: FakeMember = { id: "carol_0000000000", name: "Cy Ray", joinedAt: "2026-10-26T09:03:00Z" };
const AT = "2026-11-20T09:00:00.000Z";

const BOARD: DelegationBoard = {
  id: "dlg_abcdefgh",
  title: "Checkout squad",
  leader: "Manager",
  team: "Checkout squad",
  areas: [
    { id: "area_aaaaaaaa", text: "The release date", situation: "Marketing wants a date" },
    { id: "area_bbbbbbbb", text: "Who joins the team" },
    { id: "area_cccccccc", text: "Our desks", level: 7, agreedAt: AT },
  ],
  createdAt: AT,
  updatedAt: AT,
};

beforeAll(() => import("@/components/collab/vote-room/host-vote-room"));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  fakeRealtime.reset();
  window.sessionStorage.clear();
  useWorkspaceStore.setState({ delegationBoards: [BOARD] });
});
afterEach(() => vi.unstubAllEnvs());

async function startRound() {
  const crypto = fakeVoteCrypto();
  const rooms: (MkLiveRoom | null)[] = [];
  const logs: { action: string; payload?: Record<string, unknown> }[] = [];
  const endRoomRef: MkLiveRoomRef = { current: null };
  const slot = (board: DelegationBoard | null) => (
    <LiveAnnouncerProvider>
      <LiveSlot
        board={board}
        onLiveChange={(room) => rooms.push(room)}
        endRoomRef={endRoomRef}
        onLog={(action, payload) => logs.push({ action, payload })}
        crypto={crypto}
      />
    </LiveAnnouncerProvider>
  );
  const view = render(slot(BOARD));
  /** The page passes the board as the store has it: null once it has gone. */
  const showBoard = (board: DelegationBoard | null) => view.rerender(slot(board));
  fireEvent.click(await screen.findByRole("button", { name: "Run a live round" }));
  const dialog = screen.getByRole("dialog", { name: "Start a live Management Kit room" });
  fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
  await waitFor(() => expect(fakeRealtime.client.channel).toHaveBeenCalledTimes(1));
  const ch = fakeRealtime.last();
  expect(ch.name).toMatch(/^visitor:management-kit:[23456789A-HJKMNP-Z]{12}$/);
  const code = ch.name.split(":")[2];
  const hostId = JSON.parse(
    window.sessionStorage.getItem(`agile-toolkit:visitor-room:${code}`) ?? "{}"
  ).id as string;
  act(() => {
    ch.connect();
    ch.setPresence([{ id: hostId, name: "Hana", joinedAt: "2026-10-26T09:00:00Z" }, A, B, C]);
  });
  await waitFor(() => expect(ch.sent(VOTE_ROOM_EVENTS.state).length).toBeGreaterThan(0));
  return { ch, crypto, rooms, logs, showBoard };
}

async function answer(
  ch: FakeChannel,
  crypto: VoteCrypto,
  m: FakeMember,
  bid: string,
  picks: number[]
) {
  const s = ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as VoteStateMessage;
  const sealed = await crypto.seal(
    s.keys.ecdh,
    ballotAad(s.roundId, m.id, bid),
    answerString(picks)
  );
  await act(async () => {
    ch.deliver(VOTE_ROOM_EVENTS.ballot, { v: 1, by: m.id, roundId: s.roundId, bid, ...sealed });
    for (let i = 0; i < 30; i++) await Promise.resolve();
  });
}

describe("the Management Kit's delegation round", () => {
  it("asks the unagreed areas first on the seven levels, skippable, and holds its subject", async () => {
    const { ch, rooms, logs } = await startRound();
    const s = ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as VoteStateMessage;
    expect(s.tool).toBe("management-kit");
    expect(s.questionnaire.title).toBe(DELEGATION_ROUND_TITLE);
    expect(s.questionnaire.questions.map((q) => q.text)).toEqual([
      "The release date",
      "Who joins the team",
      "Our desks",
    ]);
    expect(s.questionnaire.questions[0]).toMatchObject({
      hint: "Marketing wants a date",
      optional: true,
    });
    expect(s.questionnaire.scale.points.map((p) => p.label)[4]).toBe(
      "5 Advise: team decides after advice"
    );
    // Nothing the board's title or roles say goes to the phones.
    expect(JSON.stringify(s)).not.toContain("Checkout squad");
    expect(rooms[0]).toEqual({
      practice: "delegation",
      boardId: BOARD.id,
      areaIds: ["area_aaaaaaaa", "area_bbbbbbbb", "area_cccccccc"],
      minN: 3,
      unsaved: false,
    });
    expect(logs).toEqual([
      { action: "round_started", payload: { practice: "delegation", items: 3 } },
    ]);
    // The batch can't change while the room is open.
    expect(screen.getByRole("group", { name: /Areas to ask about/ })).toBeDisabled();
  });

  it("reveals totals per area, withholds what too few answered, and saves totals only", async () => {
    const { ch, crypto, logs } = await startRound();
    // Levels by index: 1 is level 2, 5 is level 6, 3 is level 4.
    await answer(ch, crypto, A, "bid_00000001", [1, 3, -1]);
    await answer(ch, crypto, B, "bid_00000002", [5, 3, 6]);
    await answer(ch, crypto, C, "bid_00000003", [5, 3, -1]);
    const reveal = await screen.findByRole("button", { name: "Reveal results" });
    await waitFor(() => expect(reveal).toBeEnabled());
    fireEvent.click(reveal);
    const results = await screen.findByRole("list", { name: "How the room picked each area" });
    expect(results).toHaveTextContent("Picks from 2 to 6. Talk about this first.");
    expect(results).toHaveTextContent("Everyone picked 4.");
    expect(results).toHaveTextContent("Fewer than 3 people answered this one.");
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const stored = useWorkspaceStore.getState().delegationBoards![0];
    expect(stored.areas[0].lastRound).toMatchObject({
      source: "room",
      responses: 3,
      counts: [0, 1, 0, 0, 0, 2, 0],
    });
    expect(stored.areas[1].lastRound?.counts).toEqual([0, 0, 0, 3, 0, 0, 0]);
    expect(stored.areas[2].lastRound).toBeUndefined();
    const json = JSON.stringify(stored);
    for (const m of [A, B, C]) {
      expect(json).not.toContain(m.id);
      expect(json).not.toContain(m.name);
    }
    expect(logs.at(-1)).toEqual({
      action: "round_saved",
      payload: { practice: "delegation", ballots: 3, source: "room" },
    });
    expect(logs.filter((l) => l.action === "round_started")).toHaveLength(1);
  });

  it("says which asked areas left the board before Save round, saving the rest", async () => {
    const { ch, crypto, showBoard } = await startRound();
    await answer(ch, crypto, A, "bid_00000001", [1, 3, -1]);
    await answer(ch, crypto, B, "bid_00000002", [5, 3, 6]);
    await answer(ch, crypto, C, "bid_00000003", [5, 3, -1]);
    // Amr's verb (or a sync) deletes "The release date" while the room is open.
    const without = { ...BOARD, areas: BOARD.areas.slice(1) };
    act(() => useWorkspaceStore.setState({ delegationBoards: [without] }));
    showBoard(without);
    const reveal = await screen.findByRole("button", { name: "Reveal results" });
    await waitFor(() => expect(reveal).toBeEnabled());
    fireEvent.click(reveal);
    await screen.findByRole("list", { name: "How the room picked each area" });
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(
      await screen.findByText(
        "Saved the round. 1 area fewer than 3 people answered kept their last round. 1 area the round asked isn't on the board any more, so its totals weren't saved."
      )
    ).toBeInTheDocument();
    const stored = useWorkspaceStore.getState().delegationBoards![0];
    expect(stored.areas.map((a) => a.id)).toEqual(["area_bbbbbbbb", "area_cccccccc"]);
    expect(stored.areas[0].lastRound?.counts).toEqual([0, 0, 0, 3, 0, 0, 0]);
  });

  it("keeps the room when its board is deleted from outside the page, and saves nothing", async () => {
    const { ch, crypto, rooms, logs, showBoard } = await startRound();
    await answer(ch, crypto, A, "bid_00000001", [1, 3, -1]);
    await answer(ch, crypto, B, "bid_00000002", [5, 3, 6]);
    await answer(ch, crypto, C, "bid_00000003", [5, 3, -1]);
    // Amr's delete, or another tab's syncing in: the page then has no board to pass.
    act(() => useWorkspaceStore.setState({ delegationBoards: [] }));
    showBoard(null);
    // The room goes on: no end was sent, and the host can still reveal.
    expect(ch.sent(VOTE_ROOM_EVENTS.end)).toHaveLength(0);
    expect(rooms.at(-1)).not.toBeNull();
    // The host is told why nothing can be saved, naming the room's own button.
    expect(
      screen.getByText(
        "This round's board isn't here any more, so its results can't be saved. Use End room when you're done."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "End room" })).toBeInTheDocument();
    const reveal = await screen.findByRole("button", { name: "Reveal results" });
    await waitFor(() => expect(reveal).toBeEnabled());
    fireEvent.click(reveal);
    expect(
      await screen.findByRole("list", { name: "How the room picked each area" })
    ).toHaveTextContent("Everyone picked 4.");
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(
      await screen.findByText("That board isn't here any more. Nothing was saved.")
    ).toBeInTheDocument();
    expect(useWorkspaceStore.getState().delegationBoards).toEqual([]);
    expect(logs.filter((l) => l.action === "round_saved")).toEqual([]);
    expect(ch.sent(VOTE_ROOM_EVENTS.end)).toHaveLength(0);
  });
});
