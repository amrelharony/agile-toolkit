import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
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
import type { OpenSpaceEvent } from "@/lib/stores/workspace-types";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { NOW, fakeVoteCrypto, type FakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * Open Space's live board: the Audience Wall's room (its kind and channel,
 * never one of Open Space's own), with the board prompt prefilled. Posts
 * reach the marketplace only when the host says: "Add N new posts to the
 * marketplace" makes sessions with Going = upvotes + 1 (the proposer is
 * going), "Update Going from the board" refreshes them, and Save round
 * adds the round's new posts and matches the ones collected this round by
 * text (never bringing back a session the host merged or deleted, never
 * touching a session typed by hand); each has Undo. While live it reports
 * counts only to Amr's live-wall registry, and its openRound refuses while
 * sessions came from this round's posts. The page hears the session, with
 * whether its posts are unsaved, and ends it with the signed end.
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

import { LiveBoard } from "@/app/(tools)/open-space/live-board";
import type { OpenSpaceHandle } from "@/app/(tools)/open-space/event-handle";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { boardPrompt } from "@/lib/open-space/board";
import { readOpenSpaceEvent } from "@/lib/open-space/model";
import {
  OPEN_SPACE_BOARD_KEEPS,
  OPEN_SPACE_BOARD_NOTE,
  OPEN_SPACE_GOING_NOTE,
} from "@/lib/site/workshop-disclosure";

const A: FakeMember = { id: "alice_0000000000", name: "Alex", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bea", joinedAt: "2026-10-26T09:02:00Z" };
const C: FakeMember = { id: "carol_0000000000", name: "Cy", joinedAt: "2026-10-26T09:03:00Z" };
const AT = "2026-11-20T09:00:00.000Z";

const ws = () => useWorkspaceStore.getState();
const row = () =>
  readOpenSpaceEvent((ws().openSpaceEvents ?? []).find((e) => e.id === "ospace_1"))!;

const handle = (): OpenSpaceHandle => ({
  event: row(),
  example: false,
  read: () => row(),
  write: (fn) => {
    const next = fn(row());
    if (!next) return { ok: false, message: null };
    ws().upsertOpenSpaceEvent(next);
    return { ok: true, event: next };
  },
  log: history.log,
});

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

/** Start the board as Pat, with Alex, Bea and Cy in it. */
async function openBoard() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Start the live board" }));
  });
  const dialog = screen.getByRole("dialog");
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
  act(() =>
    ch.setPresence([{ id: hostId, name: "Pat", joinedAt: "2026-10-26T09:00:00Z" }, A, B, C])
  );
  await flush();
  await tick(600);
  return ch;
}

async function openRound(ch: FakeChannel) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
  });
  await tick(600);
  return states(ch).at(-1)!.round!.id;
}

const post = (r: string, pid: string, text: string, key: string): WallIntent => ({
  t: "post",
  r,
  pid,
  text,
  lock: lockOf(`${key}_0123456789abcdef`),
});
const vote = (r: string, pid: string, key: string): WallIntent => ({
  t: "vote",
  r,
  pid,
  lock: lockOf(`${key}_0123456789abcdef`),
});

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  spaces: [{ id: "big", name: "Big room" }],
  slots: [{ id: "s1", label: "10:00" }],
  sessions: [{ id: "typed", text: "Docs", col: null, row: null, order: 0, interest: 2 }],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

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
  useWorkspaceStore.setState({ openSpaceEvents: [event()] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the live board", () => {
  it("runs on the Audience Wall's channel, with the board prompt and its notes", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    expect(screen.getByText(OPEN_SPACE_BOARD_NOTE)).toBeInTheDocument();
    const ch = await openBoard();
    expect(ch.name).toMatch(/^visitor:audience-wall:/);
    expect(screen.getByLabelText(/^Prompt/)).toHaveValue(
      boardPrompt("What slows our releases down?")
    );
    await openRound(ch);
    expect(
      screen.getByText(`${OPEN_SPACE_GOING_NOTE} ${OPEN_SPACE_BOARD_KEEPS}`)
    ).toBeInTheDocument();
  });

  it("adds new posts as sessions, Going their upvotes + 1, with Undo; and updates Going", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000001", "Flaky tests", "keyA"));
    await send(ch, crypto, B.id, post(r, "pid_os000002", "docs", "keyB"));
    await send(ch, crypto, B.id, vote(r, "pid_os000001", "keyB2"));
    // "docs" is already in the marketplace (typed): one new post.
    const add = screen.getByRole("button", { name: "Add 1 new post to the marketplace" });
    await act(async () => {
      fireEvent.click(add);
    });
    const added = row().sessions.find((s) => s.text === "Flaky tests")!;
    expect(added).toMatchObject({ interest: 2, col: null });
    expect(JSON.stringify(row())).not.toContain("Alex");
    expect(JSON.stringify(row())).not.toContain(A.id);
    expect(history.log).toHaveBeenCalledWith(OPEN_SPACE_ACTIONS.SESSIONS_COLLECTED, {
      eventId: "ospace_1",
      count: 1,
    });
    const collected = [...toastSpy.mock.calls]
      .reverse()
      .find((c) => /from the board$/.test(String(c[0])));
    expect(collected?.[1]).toMatchObject({ id: "os-collect-ospace_1" });
    expect(screen.getByText("Every post on the board is in the marketplace.")).toBeInTheDocument();
    // Another upvote on the board, then Update Going.
    await send(ch, crypto, A.id, vote(r, "pid_os000002", "keyA2"));
    await send(ch, crypto, C.id, vote(r, "pid_os000001", "keyC1"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Update Going from the board" }));
    });
    // "Flaky tests" now has two upvotes; the typed "Docs" isn't tied to a post, so it keeps its 2.
    expect(row().sessions.find((s) => s.text === "Flaky tests")?.interest).toBe(3);
    expect(row().sessions.find((s) => s.id === "typed")?.interest).toBe(2);
    // Undo the add: the session goes, and the button is back.
    act(() => (collected![1] as { action: { onClick: () => void } }).action.onClick());
    expect(row().sessions.map((s) => s.id)).toEqual(["typed"]);
    expect(
      screen.getByRole("button", { name: "Add 1 new post to the marketplace" })
    ).toBeInTheDocument();
  });

  it("keeps a Going typed since when Update Going is undone", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000001", "Flaky tests", "keyA"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 1 new post to the marketplace" }));
    });
    await send(ch, crypto, B.id, vote(r, "pid_os000001", "keyB2"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Update Going from the board" }));
    });
    const flaky = () => row().sessions.find((s) => s.text === "Flaky tests");
    expect(flaky()?.interest).toBe(2);
    const undo = toastSpy.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
    act(() =>
      ws().upsertOpenSpaceEvent({
        ...row(),
        sessions: row().sessions.map((s) => (s.text === "Flaky tests" ? { ...s, interest: 9 } : s)),
      })
    );
    act(() => undo.action.onClick());
    expect(flaky()?.interest).toBe(9);
  });

  it("tells Amr counts only, and refuses a new round while sessions came from this one", async () => {
    const crypto = fakeVoteCrypto();
    const view = wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    expect(liveWall()).toBeNull();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000003", "Testing in production", "keyA"));
    const status = liveWall()!.status();
    expect(status).toMatchObject({ kind: "open-space", posts: 1, people: 4, unsaved: true });
    expect(JSON.stringify(status)).not.toContain("Testing");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 1 new post to the marketplace" }));
    });
    let opened = true;
    act(() => {
      opened = liveWall()!.openRound("Something else?", "live");
    });
    expect(opened).toBe(false);
    expect(states(ch).at(-1)!.round!.id).toBe(r);
    view.unmount();
    expect(liveWall()).toBeNull();
  });

  it("tells the page it is live and unsaved, ends with the signed end, and reports null", async () => {
    const crypto = fakeVoteCrypto();
    const onBoardChange = vi.fn();
    const view = wrap(
      <LiveBoard handle={handle()} onBoardChange={onBoardChange} crypto={crypto} />
    );
    await flush();
    expect(onBoardChange).not.toHaveBeenCalledWith(expect.objectContaining({ live: true }));
    const ch = await openBoard();
    expect(onBoardChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: false,
      end: expect.any(Function),
    });
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000004", "Pairing", "keyA"));
    expect(onBoardChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
    const end = (onBoardChange.mock.lastCall?.[0] as { end: () => Promise<void> }).end;
    let ended = false;
    act(() => {
      void end().then(() => {
        ended = true;
      });
    });
    await tick(600);
    await flush();
    expect(ch.sent(WALL_ROOM_EVENTS.end)).toHaveLength(1);
    expect(ended).toBe(true);
    // Ended, with the round's posts not saved yet: the page still hears it's unsaved.
    expect(onBoardChange).toHaveBeenLastCalledWith({
      live: false,
      unsaved: true,
      end: expect.any(Function),
    });
    view.unmount();
    expect(onBoardChange).toHaveBeenLastCalledWith(null);
  });

  it("saves a round: new posts added, a session typed by hand with a post's title left alone", async () => {
    useWorkspaceStore.setState({
      openSpaceEvents: [
        event({
          sessions: [{ id: "typed", text: "Docs", col: null, row: null, order: 0, interest: 25 }],
        }),
      ],
    });
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000005", "DOCS", "keyA"));
    await send(ch, crypto, B.id, post(r, "pid_os000006", "Ops", "keyB"));
    await send(ch, crypto, B.id, vote(r, "pid_os000005", "keyB2"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    // "DOCS" matches the typed "Docs" by text only: it isn't added again, and
    // the hand-counted Going stays.
    expect(row().sessions.filter((s) => s.text.toLowerCase() === "docs")).toHaveLength(1);
    expect(row().sessions.find((s) => s.id === "typed")?.interest).toBe(25);
    expect(screen.getByText("Added 1 session to the marketplace.")).toBeInTheDocument();
    expect(row().sessions.find((s) => s.text === "Ops")).toMatchObject({ interest: 1 });
    expect(history.log).toHaveBeenCalledWith(OPEN_SPACE_ACTIONS.SESSIONS_COLLECTED, {
      eventId: "ospace_1",
      count: 1,
    });
    const saved = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => (saved![1] as { action: { onClick: () => void } }).action.onClick());
    expect(row().sessions.map((s) => [s.id, s.interest])).toEqual([["typed", 25]]);
  });

  it("saves a round again once it changed, adding each new post once", async () => {
    const crypto = fakeVoteCrypto();
    const onBoardChange = vi.fn();
    wrap(<LiveBoard handle={handle()} onBoardChange={onBoardChange} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, B.id, post(r, "pid_os000021", "Ops", "keyB"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs", "Ops"]);
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: false }));

    // A new post since the save: unsaved again, and saving adds only that one.
    await send(ch, crypto, A.id, post(r, "pid_os000022", "Flaky tests", "keyA"));
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs", "Ops", "Flaky tests"]);
    expect(screen.getByText("Added 1 session to the marketplace.")).toBeInTheDocument();

    // An upvote since: nothing to add, and saving counts it in Going.
    await send(ch, crypto, A.id, vote(r, "pid_os000021", "keyA2"));
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(row().sessions.map((s) => [s.text, s.interest])).toEqual([
      ["Docs", 2],
      ["Ops", 2],
      ["Flaky tests", 1],
    ]);
    expect(screen.getByText("Updated Going for 1 session.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: false }));
  });

  it("saves a round again without bringing back a session deleted or renamed since the last save", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000041", "CI speed", "keyA"));
    await send(ch, crypto, B.id, post(r, "pid_os000042", "Junk", "keyB"));
    await send(ch, crypto, C.id, post(r, "pid_os000043", "On call", "keyC"));
    const save = async () => {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save round" }));
      });
    };
    await save();
    const saved = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs", "CI speed", "Junk", "On call"]);

    act(() => {
      ws().upsertOpenSpaceEvent({
        ...row(),
        sessions: row()
          .sessions.filter((s) => s.text !== "Junk")
          .map((s) => (s.text === "On call" ? { ...s, text: "On-call rota" } : s)),
      });
    });
    await send(ch, crypto, B.id, vote(r, "pid_os000041", "keyB2"));
    await send(ch, crypto, C.id, vote(r, "pid_os000041", "keyC2"));
    // Neither counts as a new post, so the button doesn't offer them again.
    expect(screen.getByText("Every post on the board is in the marketplace.")).toBeInTheDocument();
    await save();
    expect(row().sessions.map((s) => [s.text, s.interest])).toEqual([
      ["Docs", 2],
      ["CI speed", 3],
      ["On-call rota", 1],
    ]);
    expect(screen.getByText("Updated Going for 1 session.")).toBeInTheDocument();

    // The first save undone: its posts can be added again.
    act(() => (saved![1] as { action: { onClick: () => void } }).action.onClick());
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs"]);
    expect(
      screen.getByRole("button", { name: "Add 3 new posts to the marketplace" })
    ).toBeInTheDocument();
    // A saved round holds no session back from a new one.
    let opened = false;
    act(() => {
      opened = liveWall()!.openRound("Something else?", "live");
    });
    expect(opened).toBe(true);
  });

  it("refuses a save again when the marketplace is full, so a post after the save isn't lost", async () => {
    // 47 sessions: room for one more.
    const topics = Array.from({ length: 46 }, (_, i) => ({
      id: `t${i}`,
      text: `Topic ${i + 1}`,
      col: null,
      row: null,
      order: i + 1,
    }));
    useWorkspaceStore.setState({
      openSpaceEvents: [event({ sessions: [...event().sessions, ...topics] })],
    });
    const crypto = fakeVoteCrypto();
    const onBoardChange = vi.fn();
    wrap(<LiveBoard handle={handle()} onBoardChange={onBoardChange} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, B.id, post(r, "pid_os000031", "Ops", "keyB"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(row().sessions).toHaveLength(48);
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: false }));

    // A post after the save, with no room for it: refused, and the round stays unsaved.
    await send(ch, crypto, A.id, post(r, "pid_os000032", "Flaky tests", "keyA"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: true }));
    expect(liveWall()?.status()).toMatchObject({ unsaved: true });
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(
      screen.getByText("The marketplace is full: an open space holds 48 sessions.")
    ).toBeInTheDocument();
    expect(row().sessions).toHaveLength(48);
    expect(row().sessions.some((s) => s.text === "Flaky tests")).toBe(false);

    // With a session deleted, saving again adds it.
    act(() =>
      ws().upsertOpenSpaceEvent({
        ...row(),
        sessions: row().sessions.filter((s) => s.id !== "t0"),
      })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(row().sessions.some((s) => s.text === "Flaky tests")).toBe(true);
    expect(screen.getByText("Added 1 session to the marketplace.")).toBeInTheDocument();
    expect(onBoardChange).toHaveBeenLastCalledWith(expect.objectContaining({ unsaved: false }));
  });

  it("saves a round without bringing back sessions the host merged or deleted while live", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000007", "CI speed", "keyA"));
    await send(ch, crypto, B.id, post(r, "pid_os000008", "Build times", "keyB"));
    await send(ch, crypto, C.id, post(r, "pid_os000009", "Junk", "keyC"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 3 new posts to the marketplace" }));
    });
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs", "CI speed", "Build times", "Junk"]);
    // The host merges "CI speed" into "Build times" and deletes "Junk".
    const builds = row().sessions.find((s) => s.text === "Build times")!;
    act(() => {
      ws().upsertOpenSpaceEvent({
        ...row(),
        sessions: row()
          .sessions.filter((s) => s.text !== "CI speed" && s.text !== "Junk")
          .map((s) => (s.id === builds.id ? { ...s, note: "Also proposed: CI speed" } : s)),
      });
    });
    await send(ch, crypto, A.id, vote(r, "pid_os000008", "keyA2"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    // Neither comes back; "Build times" (from this round's post) gets its Going.
    expect(row().sessions.map((s) => s.text)).toEqual(["Docs", "Build times"]);
    expect(row().sessions.find((s) => s.id === builds.id)?.interest).toBe(2);
    expect(row().sessions.find((s) => s.id === "typed")?.interest).toBe(2);
    expect(screen.getByText("Updated Going for 1 session.")).toBeInTheDocument();
    const saved = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => (saved![1] as { action: { onClick: () => void } }).action.onClick());
    expect(row().sessions.find((s) => s.id === builds.id)?.interest).toBe(1);
  });
});

describe("an event that has gone", () => {
  it("says so rather than saving or adding nothing in silence", async () => {
    const crypto = fakeVoteCrypto();
    wrap(<LiveBoard handle={handle()} onBoardChange={() => {}} crypto={crypto} />);
    await flush();
    const ch = await openBoard();
    const r = await openRound(ch);
    await send(ch, crypto, A.id, post(r, "pid_os000010", "Pairing", "keyA"));
    act(() => ws().removeOpenSpaceEvent("ospace_1"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 1 new post to the marketplace" }));
    });
    expect(screen.getByText("This open space isn't here any more.")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(screen.getByText("This open space isn't here any more.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(history.log).not.toHaveBeenCalled();
  });
});

describe("no AI on the board", () => {
  const AI_IMPORT =
    /(?:from\s+|import\s*\(\s*)["'](?:@\/lib\/ai|@\/components\/ai)(?:\/[^"']*)?["']/;

  it.each(["src/app/(tools)/open-space/live-board.tsx", "src/lib/open-space/board.ts"])(
    "%s imports no AI module, so nothing a phone posts reaches an AI service from it",
    (file) => {
      const src = readFileSync(path.resolve(__dirname, "../..", file), "utf8");
      expect(src).not.toMatch(AI_IMPORT);
    }
  );
});
