import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import {
  WALL_ROOM_EVENTS,
  intentAad,
  lockOf,
  padIntent,
  type WallIntent,
  type WallStateBody,
} from "@/lib/realtime/wall-room/protocol";
import { liveWall } from "@/lib/audience-wall/live";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ProductGame } from "@/lib/stores/workspace-types";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { NOW, fakeVoteCrypto, type FakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * Buy-a-Feature's "Collect from the room" in a real (faked) Audience Wall
 * room: the Audience Wall's channel, not one of Buy-a-Feature's own; a
 * round starts hidden; while the room is open it tells the page (live, and
 * whether its round holds posts not saved yet) and Amr's room verbs reach
 * it through the live-wall registry (counts only); Save round puts each
 * post in Not placed yet with its upvotes, and never who wrote it.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
const history = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));

import {
  CollectRoom,
  PRODUCT_GAME_ROOM_KIND,
} from "@/app/(tools)/buy-a-feature/games/collect-room";
import type { GameHandle } from "@/app/(tools)/buy-a-feature/games/handle";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { addLeaves, newProductGame, readProductGame } from "@/lib/buy-a-feature/product-games";

const A: FakeMember = { id: "alice_0000000000", name: "Alex", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bea", joinedAt: "2026-10-26T09:02:00Z" };
const AT = "2026-11-20T09:00:00.000Z";

const ws = () => useWorkspaceStore.getState();
const row = (id: string) => readProductGame((ws().productGames ?? []).find((g) => g.id === id))!;

function handleFor(id: string): GameHandle {
  return {
    game: row(id),
    example: false,
    readOnly: false,
    read: () => row(id),
    write: (change) => {
      const next = change(row(id));
      if (typeof next === "string") return next;
      ws().upsertProductGame(next);
      return null;
    },
    log: history.log,
  };
}

const wrap = (ui: ReactNode) =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
    </TooltipProvider>
  );

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
}

async function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
  await flush();
}

/** The open room loads only once it opens (next/dynamic): wait for it in real time. */
async function settle(done: () => boolean) {
  await vi.waitFor(
    async () => {
      await act(async () => {
        vi.advanceTimersByTime(20);
      });
      expect(done()).toBe(true);
    },
    { timeout: 10_000, interval: 20 }
  );
}

beforeAll(() => import("@/components/collab/wall-room/host-wall-room"));

/** The host merges the post `from` into the post `into`, on the wall's own controls. */
async function mergeInto(from: string, into: string) {
  const merge = screen.getByRole("button", { name: `Merge: ${from}` });
  const pick = merge.parentElement!.querySelector("select")!;
  const target = Array.from(pick.options).find((o) => o.text === into)!;
  fireEvent.change(pick, { target: { value: target.value } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: `Merge: ${from}` }));
  });
  await tick(600);
}

type State = WallStateBody & { sig: string };
const states = (ch: FakeChannel) => ch.sent(WALL_ROOM_EVENTS.state) as State[];

async function send(ch: FakeChannel, crypto: FakeVoteCrypto, by: string, intent: WallIntent) {
  const s = states(ch).at(-1)!;
  const iid = `iidr_${Math.random().toString(36).slice(2, 9).padEnd(7, "0")}`;
  const sealed = await crypto.seal(s.keys.ecdh, intentAad(by, iid), padIntent(intent)!);
  act(() => ch.deliver(WALL_ROOM_EVENTS.intent, { v: 1, by, iid, ...sealed }));
  await flush();
  await tick(600);
}

/** Start the room as Pat, with Alex and Bea in it. */
async function openRoom() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Collect from the room" }));
  });
  const dialog = screen.getByRole("dialog");
  // A borrowed room: the consent names the lender.
  expect(dialog).toHaveTextContent("Audience Wall");
  const name = dialog.querySelector("input:not([type=checkbox])") as HTMLInputElement;
  await act(async () => {
    fireEvent.change(name, { target: { value: "Pat" } });
    fireEvent.click(dialog.querySelector("input[type=checkbox]")!);
    fireEvent.click(screen.getByRole("button", { name: "Start room" }));
  });
  await settle(() => fakeRealtime.channels.length > 0);
  const ch = fakeRealtime.last();
  act(() => ch.connect());
  await flush();
  const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
  act(() => ch.setPresence([{ id: hostId, name: "Pat", joinedAt: "2026-10-26T09:00:00Z" }, A, B]));
  await flush();
  await tick(600);
  return ch;
}

describe("collecting a tree's ideas from the room", () => {
  beforeEach(() => {
    toastSpy.mockReset();
    history.log.mockReset();
    sessionStorage.clear();
    vi.useFakeTimers({
      now: NOW,
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    fakeRealtime.reset();
    const tree: ProductGame = addLeaves(
      newProductGame("tree", { id: "pgame_t", title: "Checkout app", now: AT }),
      ["Saved cards"],
      { makeId: () => "leaf0" }
    ).game;
    useWorkspaceStore.setState({ productGames: [tree] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("opens the Audience Wall's room hidden, tells the page and Amr in counts, and saves posts with their upvotes", async () => {
    const crypto = fakeVoteCrypto();
    const sessions: ({ live: boolean; unsaved: boolean } | null)[] = [];
    wrap(
      <CollectRoom
        handle={handleFor("pgame_t")}
        crypto={crypto}
        onSessionChange={(s) => sessions.push(s ? { live: s.live, unsaved: s.unsaved } : null)}
      />
    );
    await flush();
    expect(liveWall()).toBeNull();
    const ch = await openRoom();
    expect(ch.name).toMatch(/^visitor:audience-wall:/);
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: false });
    expect(liveWall()?.status()).toMatchObject({
      kind: PRODUCT_GAME_ROOM_KIND,
      posts: 0,
      people: 3,
      unsaved: false,
    });
    expect(screen.getByRole("radio", { name: /Hidden until I reveal them/ })).toBeChecked();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_pg000001",
      text: "Pay by voice",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_pg000002",
      text: "saved  cards",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    // Hidden posts not saved yet: the page hears so, and Amr counts them.
    expect(liveWall()?.status()).toMatchObject({ posts: 2, shown: false, unsaved: true });
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const leaves = row("pgame_t").leaves ?? [];
    // The repeat of an idea the tree holds is left out; the new one waits in Not placed yet.
    expect(leaves.map((l) => [l.text, l.col])).toEqual([
      ["Saved cards", null],
      ["Pay by voice", null],
    ]);
    expect(JSON.stringify(row("pgame_t"))).not.toMatch(/Alex|Bea|alice_|bobby_/);
    expect(history.log).toHaveBeenCalledWith(BUY_FEATURE_ACTIONS.PRODUCT_ITEMS_COLLECTED, {
      kind: "tree",
      count: 1,
    });
    const undo = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => undo![1].action.onClick());
    expect((row("pgame_t").leaves ?? []).map((l) => l.text)).toEqual(["Saved cards"]);
  });

  it("saves a round again as one leaf per post: a merge changes its leaf, Undo puts both back, a repeat adds nothing", async () => {
    const crypto = fakeVoteCrypto();
    const sessions: ({ live: boolean; unsaved: boolean } | null)[] = [];
    wrap(
      <CollectRoom
        handle={handleFor("pgame_t")}
        crypto={crypto}
        onSessionChange={(s) => sessions.push(s ? { live: s.live, unsaved: s.unsaved } : null)}
      />
    );
    await flush();
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_pg000011",
      text: "Pay by voice",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_pg000012",
      text: "Voice payments",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const texts = () => (row("pgame_t").leaves ?? []).map((l) => l.text);
    expect([...texts()].sort()).toEqual(["Pay by voice", "Saved cards", "Voice payments"]);
    const voice = (row("pgame_t").leaves ?? []).find((l) => l.text === "Pay by voice")!.id;

    // Merged after the save: unsaved again, and saving keeps one leaf for the one post.
    await mergeInto("Voice payments", "Pay by voice");
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(texts()).toEqual(["Saved cards", "Pay by voice (also: Voice payments)"]);
    expect((row("pgame_t").leaves ?? [])[1].id).toBe(voice);
    expect(
      screen.getByText("Updated this round's posts: 1 changed, 1 taken out.")
    ).toBeInTheDocument();
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: false });

    // Undo of that save: both leaves as the first save left them, in Not placed yet.
    const undo = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => undo![1].action.onClick());
    await flush();
    expect([...texts()].sort()).toEqual(["Pay by voice", "Saved cards", "Voice payments"]);
    expect((row("pgame_t").leaves ?? []).every((l) => l.col === null)).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(texts()).toEqual(["Saved cards", "Pay by voice (also: Voice payments)"]);

    // A post the tree held before the round: nothing to add, so the round is saved as it is.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take posts again" }));
    });
    await tick(5_000);
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_pg000013",
      text: "saved  cards",
      lock: lockOf("keyB3_0123456789abcd"),
    });
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(texts()).toEqual(["Saved cards", "Pay by voice (also: Voice payments)"]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByText("Every post from this round is on the tree already.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: false });
  });

  /** The tree holding "Saved cards" and `more` other leaves, all in Not placed yet. */
  const treeOf = (more: number) => {
    let n = 0;
    const ideas = Array.from({ length: more }, (_, i) => `Idea ${i + 1}`);
    useWorkspaceStore.setState({
      productGames: [
        addLeaves(
          newProductGame("tree", { id: "pgame_t", title: "Checkout app", now: AT }),
          ["Saved cards", ...ideas],
          { makeId: () => `leaf${n++}` }
        ).game,
      ],
    });
  };

  /**
   * "Pay by voice" saved from the room, then, after Take posts again, Bea
   * posts "Gift cards" and upvotes "Pay by voice": the round is unsaved again.
   */
  async function saveThenPostAgain(handle: GameHandle) {
    const crypto = fakeVoteCrypto();
    const sessions: ({ live: boolean; unsaved: boolean } | null)[] = [];
    wrap(
      <CollectRoom
        handle={handle}
        crypto={crypto}
        onSessionChange={(s) => sessions.push(s ? { live: s.live, unsaved: s.unsaved } : null)}
      />
    );
    await flush();
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_pg000021",
      text: "Pay by voice",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: false });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take posts again" }));
    });
    await tick(5_000);
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_pg000022",
      text: "Gift cards",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "vote",
      r: round,
      pid: "pid_pg000021",
      lock: lockOf("keyB2_0123456789abcd"),
    });
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
    return sessions;
  }

  const leaf = (text: string) => (row("pgame_t").leaves ?? []).find((l) => l.text === text);

  it("refuses a save again into a full tree when no new post fits, though an upvote changed since", async () => {
    treeOf(118);
    const sessions = await saveThenPostAgain(handleFor("pgame_t"));
    expect(row("pgame_t").leaves).toHaveLength(120);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    // Refused: nothing is written, not even the upvote, and the round stays unsaved.
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A tree holds 120 leaves. Remove some first."
    );
    expect(row("pgame_t").leaves).toHaveLength(120);
    expect(leaf("Gift cards")).toBeUndefined();
    expect(leaf("Pay by voice")?.votes).toBeUndefined();
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
    expect(liveWall()?.status()).toMatchObject({ unsaved: true });

    // With a leaf removed, saving again adds the new post and its upvote goes in.
    const t = row("pgame_t");
    act(() =>
      ws().upsertProductGame({
        ...t,
        leaves: (t.leaves ?? []).filter((l) => l.text !== "Idea 1"),
      })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(row("pgame_t").leaves).toHaveLength(120);
    expect(leaf("Gift cards")).toBeDefined();
    expect(leaf("Pay by voice")?.votes).toBe(1);
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: false });
  });

  it("writes nothing when the tree turns the new post away at the write, so the round stays unsaved", async () => {
    treeOf(117);
    // A leaf that lands just before the save writes (a sync, say) fills the tree.
    let late = false;
    const base = handleFor("pgame_t");
    const handle: GameHandle = {
      ...base,
      write: (change) => {
        if (late) {
          late = false;
          ws().upsertProductGame(
            addLeaves(row("pgame_t"), ["Late idea"], { makeId: () => "leaf_late" }).game
          );
        }
        return base.write(change);
      },
    };
    const sessions = await saveThenPostAgain(handle);
    expect(row("pgame_t").leaves).toHaveLength(119);
    late = true;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A tree holds 120 leaves. Remove some first."
    );
    expect(row("pgame_t").leaves).toHaveLength(120);
    expect(leaf("Gift cards")).toBeUndefined();
    expect(leaf("Pay by voice")?.votes).toBeUndefined();
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(sessions.at(-1)).toEqual({ live: true, unsaved: true });
  });
});

describe("no AI in the collect room", () => {
  // The owner keeps AI while hosting, so "nothing from the room goes to an AI"
  // rests on what the room's files import. The look-back's grouping reads saved
  // answers, from its own module.
  const AI_IMPORT =
    /(?:from\s+|import\s*\(\s*)["'](?:@\/lib\/ai|@\/components\/ai)(?:\/[^"']*)?["']/;
  it.each([
    "src/app/(tools)/buy-a-feature/games/collect-room.tsx",
    "src/app/(tools)/buy-a-feature/games/handle.ts",
    "src/lib/buy-a-feature/product-games.ts",
  ])("%s imports no AI module", (file) => {
    expect(readFileSync(join(process.cwd(), file), "utf8")).not.toMatch(AI_IMPORT);
  });
});
