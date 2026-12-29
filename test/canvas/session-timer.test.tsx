/**
 * The board's session timer (Canvas round 2, PR 14): one clock for
 * everyone on the board, guests included, in the session record's timer
 * slot (lib/whiteboard/session-timer), run by the board's facilitators.
 *
 * - The record carries the time left; each client anchors the end on its
 *   own clock as the record arrives, so two clocks minutes apart show the
 *   same time, off only by the message's trip. Copies of one change never
 *   restart it; what goes on the wire is the time left as it is sent.
 * - Only the owner and the co-facilitators change it.
 * - The pill, top centre of the board, for everyone: a facilitator's has
 *   Pause, -1m, +1m and Stop (hover, focus, Tab); a guest's is the time.
 * - Time's up: the pill turns red until Stop or +1m, and the alarm rings
 *   once per change of a run (never on load, never on a join), said in
 *   the board's live region, never a toast.
 * - Started from the board toolbar's Timer, the Board menu, the board's
 *   own menu, and a timer object's Pin to header; a phone's sheet has the
 *   presets, an m:ss field and a label at 44 px.
 * - At 1440 x 900, 375 x 812 and 812 x 375 (classes: jsdom has no layout).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { boardActions, openMenu, pickRow } from "./board-bars-harness";
import { useRef } from "react";
import { stubBoardLayout } from "./touch-harness";
import { stickyFixture, timerFixture } from "./object-fixtures";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/realtime/use-room")>();
  type UseRoom = typeof actual.useRoom;
  const useRoom = ((...args: Parameters<UseRoom>) =>
    (wire.room as ReturnType<UseRoom> | null) ?? actual.useRoom(...args)) as UseRoom;
  return { ...actual, useRoom };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
// The real alarm (title, and chime and buzz where sound is on), watched.
vi.mock("@/lib/celebrate/chime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/celebrate/chime")>();
  return { ...actual, timesUp: vi.fn(actual.timesUp) };
});
vi.mock("@/app/(tools)/canvas/hooks/use-board-announcer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-board-announcer")>();
  return { ...actual, announceOnBoard: vi.fn(actual.announceOnBoard) };
});

import {
  SESSION_TIMER_LABEL_MAX,
  anchorTimer,
  cleanTimerLabel,
  formatTimerLeft,
  readSessionTimer,
  sessionForWire,
  startSessionTimer,
  timerLeftMs,
  type SessionTimer,
} from "@/lib/whiteboard/session-timer";
import {
  changeSession,
  defaultSession,
  restoreSession,
  savedSession,
  validateSession,
  type SessionMessage,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import {
  boardSessionForWire,
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { timesUp } from "@/lib/celebrate/chime";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import { toast } from "@/lib/utils/toast";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { SessionBar } from "@/app/(tools)/canvas/components/session-bar";
import { BoardContextMenu } from "@/app/(tools)/canvas/components/board-context-menu";
import { PresenceChips } from "@/app/(tools)/canvas/components/canvas-overlays";
import {
  NO_ASIDE,
  PILL_ASIDE_MIN_W,
  SESSION_TIMER_ASIDE_VAR,
  SESSION_TIMER_END_VAR,
  SESSION_TIMER_PILL_BESIDE_AMR,
  SESSION_TIMER_PILL_COMPACT,
  SESSION_TIMER_PILL_MAX,
  SESSION_TIMER_PILL_MAX_WITH_CONTROLS,
  SESSION_TIMER_PILL_PLACE,
  SESSION_TIMER_TAKE_NAME,
  SessionTimerPill,
  sessionTimerControlsSide,
  sessionTimerPillAside,
  sessionTimerPillTop,
} from "@/app/(tools)/canvas/components/session-timer-pill";
import { SessionTimerSheet } from "@/app/(tools)/canvas/components/session-timer-sheet";
import {
  SESSION_TIMER_LAST_MS,
  nudgeBoardTimer,
  pauseBoardTimer,
  pinTimerToHeader,
  resumeBoardTimer,
  startBoardTimer,
  stopBoardTimer,
  useBoardTimer,
  useSessionTimerAlarm,
  useSessionTimerStatus,
} from "@/app/(tools)/canvas/hooks/use-session-timer";
import { useBoardSessionHost } from "@/app/(tools)/canvas/hooks/use-board-session";
import { useTimerAlarm } from "@/app/(tools)/canvas/hooks/use-timer-alarm";
import { TIMER_FINISHED, timerPause } from "@/app/(tools)/canvas/lib/timer-clock";
import { announceOnBoard } from "@/app/(tools)/canvas/hooks/use-board-announcer";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import {
  objectMenuFacts,
  objectMenuGroups,
  useSelectionActions,
  NO_SELECTION_ACTIONS,
} from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { SESSION_TIMER_ADD_NAME } from "@/app/(tools)/canvas/lib/pick-status";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { BOARD_PANEL_ATTR } from "@/app/(tools)/canvas/hooks/use-tab-navigation";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { FakeChannel, SessionPeer, fakeRoom } from "./room-harness";

const BOARD = "board-session-timer";

/** A session timer: paused at five minutes unless said. */
const aTimer = (extra: Partial<SessionTimer> = {}): SessionTimer => ({
  id: "run-1",
  change: "c1",
  running: false,
  durationMs: 300_000,
  remainingMs: 300_000,
  ...extra,
});

/** The owner's record, with `cofa` a co-facilitator. */
const ownerRecord = (extra: Partial<WhiteboardSession> = {}): WhiteboardSession => ({
  ...defaultSession(BOARD, "owner"),
  epoch: 2,
  facilitators: ["cofa"],
  updatedAt: 1000,
  ...extra,
});

/** This client as the board's owner. */
const asOwner = () => openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
/** This client as a guest (`gus`), the owner's record in. */
function asGuest(record: WhiteboardSession = ownerRecord(), selfId = "gus") {
  openBoardSession({ boardId: BOARD, selfId, anchorOwnerId: "owner" });
  receiveBoardSession(record, "owner");
}

const timer = () => useBoardSessionStore.getState().session?.timer;
const anchor = () => useBoardSessionStore.getState().timerAnchor;

const peers: SessionPeer[] = [];

beforeEach(() => {
  localStorage.clear();
  dismissBoardNote();
  useAlarmPrefs.setState({ sound: false });
  useBoardChromeStore.setState({ sheet: null, dockColumn: false });
  vi.mocked(timesUp).mockClear();
  vi.mocked(announceOnBoard).mockClear();
});

afterEach(() => {
  cleanup();
  closeBoardSession(BOARD);
  peers.splice(0).forEach((p) => p.stop());
  wire.room = null;
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─── The record ──────────────────────────────────────────────────────────

describe("the record's timer", () => {
  it("reads one: its run, its change, running or paused, its length, the time left, a label", () => {
    const t = aTimer({ label: "Silent writing" });
    expect(readSessionTimer(t)).toEqual(t);
    expect(readSessionTimer({ ...t, extra: "dropped" })).toEqual(t);
    expect(readSessionTimer({ ...t, remainingMs: 1500.4 })?.remainingMs).toBe(1500);
  });

  it("drops what isn't one, and a bad label on its own: the clock still runs", () => {
    for (const raw of [
      null,
      3,
      "timer",
      [],
      {},
      { ...aTimer(), id: "" },
      { ...aTimer(), id: "x".repeat(65) },
      { ...aTimer(), change: 5 },
      { ...aTimer(), running: "yes" },
      { ...aTimer(), remainingMs: -1 },
      { ...aTimer(), remainingMs: Number.NaN },
      { ...aTimer(), durationMs: 86_400_001 },
    ]) {
      expect(readSessionTimer(raw)).toBeUndefined();
    }
    expect(readSessionTimer({ ...aTimer(), label: 7 })).toEqual(aTimer());
    expect(readSessionTimer({ ...aTimer(), label: "   " })).toEqual(aTimer());
  });

  it("cleans a label: hidden and reordering characters out, spaces collapsed, 60 at most", () => {
    expect(cleanTimerLabel("Dot‮  voting\u0000 ")).toBe("Dot voting");
    expect(cleanTimerLabel("x".repeat(80))).toHaveLength(SESSION_TIMER_LABEL_MAX);
    expect(cleanTimerLabel(undefined)).toBeUndefined();
  });

  it("is the record's timer slot: an older client's loose one is dropped, and none is ever saved", () => {
    expect(validateSession({ ...ownerRecord(), timer: aTimer() }, BOARD)?.timer).toEqual(aTimer());
    expect(validateSession({ ...ownerRecord(), timer: { endsAt: 9 } }, BOARD)).not.toHaveProperty(
      "timer"
    );
    const live = ownerRecord({ timer: aTimer({ running: true }) });
    expect(savedSession(live)).not.toHaveProperty("timer");
    // A reload opens with no timer at all, and asks the room: a running
    // clock never comes back as if it had run on, or stopped where it was.
    expect(restoreSession(live, BOARD)).not.toHaveProperty("timer");
  });

  it("shows m:ss, its seconds rounded up: 0:00 is only ever time's up", () => {
    expect(formatTimerLeft(272_000)).toBe("4:32");
    expect(formatTimerLeft(41_001)).toBe("0:42");
    expect(formatTimerLeft(1)).toBe("0:01");
    expect(formatTimerLeft(0)).toBe("0:00");
    expect(formatTimerLeft(5_400_000)).toBe("90:00");
  });
});

// ─── Anchoring ───────────────────────────────────────────────────────────

describe("anchored as it arrives, never by the sender's clock", () => {
  it("shows the same time on two clocks minutes apart, off only by the message's trip", () => {
    for (const skew of [-7 * 60_000, 0, 5 * 60_000]) {
      // The facilitator's clock is `skew` ahead of mine.
      const theirs = (mine: number) => mine + skew;
      const run = startSessionTimer(300_000, "Silent writing", "run", "c1");
      const there = anchorTimer(run, null, theirs(1_000_000))!;
      // 30 s in, their heartbeat; it lands here 200 ms later.
      const sent = sessionForWire({ timer: run }, there, theirs(1_030_000)).timer!;
      expect(sent.remainingMs).toBe(270_000);
      const here = anchorTimer(sent, null, 1_030_200)!;
      // A minute in, by each clock: the same, but for the trip.
      expect(timerLeftMs(there, theirs(1_060_000))).toBe(240_000);
      expect(timerLeftMs(here, 1_060_000)).toBe(240_200);
      // Their end on my clock would be `skew` out.
      expect(Math.abs(there.endsAt! - here.endsAt!)).toBe(Math.abs(skew - 200));
    }
  });

  it("a copy of the same change never restarts it: it only brings the end nearer", () => {
    const run = aTimer({ running: true });
    const first = anchorTimer(run, null, 10_000)!;
    expect(first.endsAt).toBe(310_000);
    // The same change handed on late (it says more is left than is): kept.
    expect(anchorTimer(run, first, 50_000)).toBe(first);
    // A fresher copy: the nearer end.
    expect(anchorTimer({ ...run, remainingMs: 250_000 }, first, 50_000)?.endsAt).toBe(300_000);
    // A new change (+1m) anchors afresh.
    expect(anchorTimer({ ...run, change: "c2", remainingMs: 120_000 }, first, 200_000)).toEqual({
      id: "run-1",
      change: "c2",
      running: true,
      endsAt: 320_000,
      leftMs: 120_000,
    });
    // Paused: the time left, and no end.
    expect(anchorTimer(aTimer(), null, 5)).toMatchObject({ endsAt: null, leftMs: 300_000 });
    expect(timerLeftMs(anchorTimer(aTimer(), null, 5)!, 9_999_999)).toBe(300_000);
  });

  it("goes on the wire with the time left now; a paused one as it is", () => {
    const run = aTimer({ running: true });
    const here = anchorTimer(run, null, 0);
    const record = ownerRecord({ timer: run });
    expect(sessionForWire(record, here, 45_000).timer?.remainingMs).toBe(255_000);
    // Never under zero, and nothing else of the record changes.
    expect(sessionForWire(record, here, 999_000)).toEqual({
      ...record,
      timer: { ...run, remainingMs: 0 },
    });
    const paused = ownerRecord({ timer: aTimer() });
    expect(sessionForWire(paused, anchorTimer(aTimer(), null, 0), 45_000)).toBe(paused);
    // Another change's anchor says nothing of this one.
    expect(sessionForWire(record, { ...here!, change: "other" }, 45_000)).toBe(record);
  });

  it("in the open board's store: anchored by this client's clock, copies only bringing it nearer", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(5_000_000);
    const record = (remainingMs: number) =>
      ownerRecord({ timer: aTimer({ running: true, remainingMs }) });
    asGuest(record(120_000));
    expect(anchor()).toMatchObject({ endsAt: 5_120_000 });
    // The owner's heartbeat 10 s on, as it left their screen 150 ms ago.
    now.mockReturnValue(5_010_150);
    receiveBoardSession(record(110_000), "owner");
    expect(anchor()?.endsAt).toBe(5_120_000);
    receiveBoardSession(record(109_000), "owner");
    expect(anchor()?.endsAt).toBe(5_119_150);
    // What this client hands on (a join's answer): the time left as it is now.
    now.mockReturnValue(5_060_000);
    expect(boardSessionForWire()?.timer?.remainingMs).toBe(59_150);
  });
});

// ─── Who changes it ──────────────────────────────────────────────────────

describe("only its facilitators change it", () => {
  it("a guest can't start, pause, nudge or stop it, and a guest's forged change never lands", () => {
    asGuest(ownerRecord({ timer: aTimer({ running: true }) }));
    const before = useBoardSessionStore.getState().session;
    expect(startBoardTimer(60_000)).toBe(false);
    expect(pauseBoardTimer()).toBe(false);
    expect(nudgeBoardTimer(60_000)).toBe(false);
    expect(stopBoardTimer()).toBe(false);
    expect(useBoardSessionStore.getState().session).toBe(before);
    expect(useBoardSessionStore.getState().localSeq).toBe(0);
    const forged = changeSession(before!, { timer: undefined }, "sam", 5000);
    expect(receiveBoardSession(forged, "sam")).toBe("rejected");
    expect(timer()).toEqual(aTimer({ running: true }));
  });

  it("a co-facilitator starts, pauses, resumes, nudges and stops it", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    asGuest(ownerRecord(), "cofa");
    const changes: string[] = [];
    const made = (ok: boolean) => {
      expect(ok).toBe(true);
      if (timer()) changes.push(timer()!.change);
    };
    made(startBoardTimer(180_000, "  Silent   writing "));
    expect(timer()).toMatchObject({
      running: true,
      durationMs: 180_000,
      remainingMs: 180_000,
      label: "Silent writing",
    });
    const run = timer()!.id;
    made(pauseBoardTimer());
    expect(timer()).toMatchObject({ id: run, running: false, remainingMs: 180_000 });
    made(resumeBoardTimer());
    made(nudgeBoardTimer(60_000));
    expect(timer()).toMatchObject({ id: run, running: true, remainingMs: 240_000 });
    made(nudgeBoardTimer(-60_000));
    expect(timer()?.remainingMs).toBe(180_000);
    // One run, each change its own: a copy of one never restarts another.
    expect(timer()?.id).toBe(run);
    expect(new Set(changes).size).toBe(5);
    expect(stopBoardTimer()).toBe(true);
    expect(timer()).toBeUndefined();
    expect(useBoardSessionStore.getState().localSeq).toBe(6);
  });

  it("-1m never goes under zero, and has nothing to take once its time is up", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    asOwner();
    startBoardTimer(30_000);
    expect(nudgeBoardTimer(-60_000)).toBe(true);
    expect(timer()?.remainingMs).toBe(0);
    expect(nudgeBoardTimer(-60_000)).toBe(false);
    expect(pauseBoardTimer()).toBe(false);
  });

  it("Pin to header: a timer object's label and time, running as it runs, else paused there", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    asOwner();
    const object = (extra: Parameters<typeof timerFixture>[0]) =>
      timerFixture({ label: "Retro", durationSec: 300, ...extra });
    expect(pinTimerToHeader(object({ running: true, startedAt: 1_000_000 - 60_000 }))).toBe(true);
    expect(timer()).toMatchObject({ running: true, remainingMs: 240_000, label: "Retro" });
    pinTimerToHeader(object({ running: false }));
    expect(timer()).toMatchObject({ running: false, remainingMs: 300_000 });
    pinTimerToHeader(object({ running: false, remainingSec: 90 }));
    expect(timer()).toMatchObject({ running: false, remainingMs: 90_000 });
    // Its time up: its whole length, ready to start.
    pinTimerToHeader(object({ running: false, remainingSec: 0 }));
    expect(timer()).toMatchObject({ running: false, remainingMs: 300_000 });
    closeBoardSession(BOARD);
    asGuest();
    expect(pinTimerToHeader(object({ running: false }))).toBe(false);
  });
});

// ─── The room ────────────────────────────────────────────────────────────

/** Lets the room's timers run, `ms` in 10 ms steps, delivering what's sent at each. */
async function run(channel: FakeChannel, ms = 400) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => new Promise((r) => setTimeout(r, 10)));
    channel.deliver();
  }
  await act(async () => {});
}

/** The real canvas room on a fake wire, as `me` (a guest joins). */
function mountRoom(me: string, anchorOwner: string | null, join = false) {
  vi.stubGlobal("requestAnimationFrame", undefined);
  const channel = new FakeChannel();
  wire.room = fakeRoom(channel, me);
  useWorkspaceStore.setState({
    whiteboardObjects: [],
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
  const hook = renderHook(() => {
    useCanvasRoom({ roomId: BOARD, boardId: BOARD, join });
    useBoardSessionHost({ boardId: BOARD, selfId: me, anchorOwnerId: anchorOwner });
  });
  return { channel, hook };
}

function sessionPeer(id: string, channel: FakeChannel, session: WhiteboardSession | null = null) {
  const p = new SessionPeer(id, channel, { boardId: BOARD, anchor: "owner", session });
  peers.push(p);
  return p;
}

describe("in a live room", () => {
  it("each send carries the time left as it is sent: a late joiner anchors where the room is", async () => {
    let clock = 2_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { channel } = mountRoom("owner", "owner");
    const sam = sessionPeer("sam", channel);
    await run(channel, 30);
    act(() => void startBoardTimer(300_000, "Silent writing"));
    await run(channel, 30);
    // Sent as made: the whole run left.
    expect(sam.session?.timer).toMatchObject({ running: true, remainingMs: 300_000 });
    // The heartbeat 10 s on (the owner runs the board): 290 s left.
    clock += 10_000;
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await run(channel, 30);
    expect(sam.received.at(-1)?.session.timer?.remainingMs).toBe(290_000);
    // A guest joining 40 s in gets the record with 260 s left.
    clock += 30_000;
    const gus = sessionPeer("gus", channel);
    gus.join();
    await run(channel);
    const answer = gus.received.find((m: SessionMessage) => m.for === "gus");
    expect(answer?.by).toBe("owner");
    expect(answer?.session.timer).toMatchObject({ remainingMs: 260_000, label: "Silent writing" });
  });

  it("a guest anchors the owner's run on its own clock, minutes out from the owner's", async () => {
    // My clock is seven minutes behind; the record says only what's left.
    let clock = 9_000_000 - 7 * 60_000;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    const { channel } = mountRoom("gus", "owner", true);
    sessionPeer(
      "owner",
      channel,
      ownerRecord({ timer: aTimer({ running: true, remainingMs: 272_000 }) })
    );
    await run(channel);
    expect(anchor()?.endsAt).toBe(clock + 272_000);
    clock += 60_000;
    expect(timerLeftMs(anchor()!, clock)).toBe(212_000);
  });
});

// ─── Time's up ───────────────────────────────────────────────────────────

describe("time's up", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  const alarm = () => renderHook(() => useSessionTimerAlarm(BOARD));

  it("rings once at its end, said in the board's live region, never as a toast", () => {
    asOwner();
    const hook = alarm();
    act(() => void startBoardTimer(2_000, "Silent writing"));
    act(() => void vi.advanceTimersByTime(1_900));
    expect(timesUp).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(200));
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(timesUp).toHaveBeenCalledWith({ title: "Time's up · Silent writing" });
    expect(announceOnBoard).toHaveBeenCalledWith("Time's up: Silent writing");
    // More time, a copy of the record, another render: never again.
    act(() => void vi.advanceTimersByTime(30_000));
    act(() => {
      const s = useBoardSessionStore.getState().session!;
      receiveBoardSession({ ...s }, "owner");
    });
    hook.rerender();
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
    expect(vi.mocked(toast.info)).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
  });

  it("never rings on load or on a join for a run already over", () => {
    alarm();
    act(() => asGuest(ownerRecord({ timer: aTimer({ running: true, remainingMs: 0 }) })));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(timesUp).not.toHaveBeenCalled();
    expect(announceOnBoard).not.toHaveBeenCalled();
    // Mounted after a run ended here, the same.
    cleanup();
    alarm();
    act(() => void vi.advanceTimersByTime(1_000));
    expect(timesUp).not.toHaveBeenCalled();
  });

  it("a guest that saw it run rings at its end, as the owner does", () => {
    alarm();
    act(() => asGuest(ownerRecord({ timer: aTimer({ running: true, remainingMs: 5_000 }) })));
    act(() => void vi.advanceTimersByTime(5_100));
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(timesUp).toHaveBeenCalledWith({ title: "Time's up" });
    expect(announceOnBoard).toHaveBeenCalledWith("Time's up");
  });

  it("+1m runs it again, its red gone; its new end rings; -1m to zero rings at once", () => {
    asOwner();
    alarm();
    act(() => void startBoardTimer(1_000));
    act(() => void vi.advanceTimersByTime(1_100));
    expect(timesUp).toHaveBeenCalledTimes(1);
    act(() => void nudgeBoardTimer(60_000));
    expect(timerLeftMs(anchor()!, Date.now())).toBe(60_000);
    act(() => void vi.advanceTimersByTime(60_100));
    expect(timesUp).toHaveBeenCalledTimes(2);
    act(() => void startBoardTimer(30_000));
    act(() => void nudgeBoardTimer(-60_000));
    expect(timesUp).toHaveBeenCalledTimes(3);
  });

  it("stays quiet when a timer object ends at the same moment: its own alarm rings then", () => {
    asOwner();
    const now = Date.now();
    // A running "Retro" object with 2 s left, its end the session timer's.
    const retro = timerFixture({
      label: "Retro",
      durationSec: 300,
      running: true,
      startedAt: now - 298_000,
    });
    const { rerender } = renderHook(({ objects }) => useSessionTimerAlarm(BOARD, objects), {
      initialProps: { objects: [retro] as WhiteboardObject[] },
    });
    act(() => void startBoardTimer(2_000, "Retro"));
    act(() => void vi.advanceTimersByTime(2_100));
    expect(timesUp).not.toHaveBeenCalled();
    expect(announceOnBoard).not.toHaveBeenCalled();
    // An object ending at another moment is no reason: it rings.
    rerender({ objects: [{ ...retro, startedAt: Date.now() - 290_000 }] });
    act(() => void startBoardTimer(2_000, "Silent writing"));
    act(() => void vi.advanceTimersByTime(2_100));
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(announceOnBoard).toHaveBeenCalledWith("Time's up: Silent writing");
  });

  it("rings once for a viewer's pin, the object saved finished just before its end here", () => {
    // A viewer co-facilitator pinned a running "Retro" object (they can't
    // stop its clock). Here, its record came 150 ms on: the session ends
    // 150 ms after the object, and an editor's board has saved the object
    // finished 100 ms before that.
    const now = Date.now();
    const retro = timerFixture({
      label: "Retro",
      durationSec: 300,
      running: true,
      startedAt: now - 295_000,
    });
    asGuest(
      ownerRecord({ timer: aTimer({ running: true, remainingMs: 5_150, label: "Retro" }) }),
      "cofa"
    );
    const { rerender } = renderHook(
      ({ objects }) => {
        useTimerAlarm(objects);
        useSessionTimerAlarm(BOARD, objects);
      },
      { initialProps: { objects: [retro] as WhiteboardObject[] } }
    );
    act(() => void vi.advanceTimersByTime(5_050));
    // The object's own alarm: the moment's one ring.
    expect(timesUp).toHaveBeenCalledTimes(1);
    rerender({ objects: [{ ...retro, ...TIMER_FINISHED }] as WhiteboardObject[] });
    act(() => void vi.advanceTimersByTime(200));
    expect(timerLeftMs(anchor()!, Date.now())).toBe(0);
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(announceOnBoard).not.toHaveBeenCalled();
  });

  it("still rings at its end when the pinned object was ended early by its own -1m", () => {
    // A viewer co-facilitator pinned a running "Retro" object with 0:45
    // left (they can't stop its clock). With 0:30 left an editor's -1m
    // saves the object finished: its own alarm rings then, and the
    // session's end, 30 s on, is another moment that rings too.
    const now = Date.now();
    const retro = timerFixture({
      label: "Retro",
      durationSec: 300,
      running: true,
      startedAt: now - 255_000,
    });
    asGuest(
      ownerRecord({ timer: aTimer({ running: true, remainingMs: 45_000, label: "Retro" }) }),
      "cofa"
    );
    const { rerender } = renderHook(
      ({ objects }) => {
        useTimerAlarm(objects);
        useSessionTimerAlarm(BOARD, objects);
      },
      { initialProps: { objects: [retro] as WhiteboardObject[] } }
    );
    act(() => void vi.advanceTimersByTime(15_000));
    rerender({ objects: [{ ...retro, ...TIMER_FINISHED }] as WhiteboardObject[] });
    act(() => void vi.advanceTimersByTime(100));
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(announceOnBoard).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(30_000));
    expect(timerLeftMs(anchor()!, Date.now())).toBe(0);
    expect(timesUp).toHaveBeenCalledTimes(2);
    expect(announceOnBoard).toHaveBeenCalledWith("Time's up: Retro");
  });

  it("rings where a timer object ending then was paused: its own alarm never rang", () => {
    const now = Date.now();
    const retro = timerFixture({
      label: "Retro",
      durationSec: 300,
      running: true,
      startedAt: now - 295_000,
    });
    asGuest(ownerRecord({ timer: aTimer({ running: true, remainingMs: 5_000, label: "Retro" }) }));
    const { rerender } = renderHook(
      ({ objects }) => {
        useTimerAlarm(objects);
        useSessionTimerAlarm(BOARD, objects);
      },
      { initialProps: { objects: [retro] as WhiteboardObject[] } }
    );
    // An editor's pin stops the object's clock where it was.
    act(() => void vi.advanceTimersByTime(1_000));
    rerender({ objects: [{ ...retro, ...timerPause(retro, Date.now()) }] as WhiteboardObject[] });
    act(() => void vi.advanceTimersByTime(4_100));
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(announceOnBoard).toHaveBeenCalledWith("Time's up: Retro");
  });

  it("chimes and buzzes only where the alarm's sound is on", () => {
    const buzz = vi.fn();
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: buzz });
    try {
      asOwner();
      alarm();
      act(() => void startBoardTimer(1_000));
      act(() => void vi.advanceTimersByTime(1_100));
      expect(timesUp).toHaveBeenCalledTimes(1);
      expect(buzz).not.toHaveBeenCalled();
      useAlarmPrefs.setState({ sound: true });
      act(() => void startBoardTimer(1_000));
      act(() => void vi.advanceTimersByTime(1_100));
      expect(timesUp).toHaveBeenCalledTimes(2);
      expect(buzz).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, "vibrate");
    }
  });
});

// ─── The status slot's ───────────────────────────────────────────────────

describe("its last minute, for a facilitator's compact status slot", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  it("comes under a minute left, says time's up for ten seconds, and goes", () => {
    asOwner();
    const { result } = renderHook(() => useSessionTimerStatus(BOARD, true));
    act(() => void startBoardTimer(90_000));
    expect(result.current).toBeNull();
    act(() => void vi.advanceTimersByTime(90_000 - SESSION_TIMER_LAST_MS + 10));
    expect(result.current?.leftMs).toBeLessThan(SESSION_TIMER_LAST_MS);
    expect(result.current?.endsAt).toBe(anchor()!.endsAt);
    act(() => void vi.advanceTimersByTime(SESSION_TIMER_LAST_MS));
    expect(result.current).toEqual({ leftMs: 0, endsAt: anchor()!.endsAt });
    act(() => void vi.advanceTimersByTime(10_000));
    expect(result.current).toBeNull();
  });

  it("stays out of the slot while paused: a paused minute isn't running out", () => {
    asOwner();
    const { result } = renderHook(() => useSessionTimerStatus(BOARD, true));
    act(() => void startBoardTimer(50_000));
    expect(result.current).toEqual({ leftMs: 50_000, endsAt: anchor()!.endsAt });
    // Paused at 0:42 for a talk: the selection and the tool keep the slot.
    act(() => void vi.advanceTimersByTime(8_000));
    act(() => void pauseBoardTimer());
    expect(result.current).toBeNull();
    act(() => void vi.advanceTimersByTime(600_000));
    expect(result.current).toBeNull();
    // Running again, it's back, counting from where it was.
    act(() => void resumeBoardTimer());
    expect(result.current).toEqual({ leftMs: 42_000, endsAt: anchor()!.endsAt });
  });

  it("is nothing for anyone else", () => {
    asOwner();
    const { result } = renderHook(() => useSessionTimerStatus(BOARD, false));
    act(() => void startBoardTimer(30_000));
    expect(result.current).toBeNull();
  });
});

// ─── The pill ────────────────────────────────────────────────────────────

function Pill({ facilitator, onOpen = () => {} }: { facilitator: boolean; onOpen?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    // The board takes focus, as the real one does.
    <div ref={ref} data-testid="board" tabIndex={-1}>
      <SessionTimerPill
        boardId={BOARD}
        viewportRef={ref}
        facilitator={facilitator}
        onOpen={onOpen}
      />
    </div>
  );
}

const pill = () => screen.getByTestId("session-timer-pill");

describe("the pill", () => {
  it("isn't there without a timer", () => {
    asOwner();
    render(<Pill facilitator />);
    expect(screen.queryByTestId("session-timer-pill")).toBeNull();
  });

  it("a guest's: a clock, the time left and what it times, in tabular figures, and no controls", () => {
    asGuest(ownerRecord({ timer: aTimer({ remainingMs: 272_000, label: "Silent writing" }) }));
    render(<Pill facilitator={false} />);
    expect(pill()).toHaveAttribute("role", "group");
    expect(pill()).toHaveAccessibleName("Session timer");
    expect(pill()).toHaveTextContent("4:32·Silent writing");
    expect(within(pill()).getByRole("timer")).toHaveClass("font-mono", "tabular-nums");
    expect(pill().querySelector("svg")).not.toBeNull();
    expect(within(pill()).queryAllByRole("button")).toEqual([]);
    expect(pill()).toHaveAttribute("data-state", "paused");
    // With no controls beside it, up to the board less a margin.
    expect(pill()).toHaveClass(SESSION_TIMER_PILL_MAX);
    expect(pill()).not.toHaveClass(...SESSION_TIMER_PILL_MAX_WITH_CONTROLS.split(" "));
  });

  it("counts down each second it runs", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    asOwner();
    render(<Pill facilitator={false} />);
    act(() => void startBoardTimer(300_000));
    expect(within(pill()).getByRole("timer")).toHaveTextContent("5:00");
    // Each tick lands just past the second's turn (a ms, so it's never early).
    act(() => void vi.advanceTimersByTime(1_001));
    expect(within(pill()).getByRole("timer")).toHaveTextContent("4:59");
    act(() => void vi.advanceTimersByTime(59_000));
    expect(within(pill()).getByRole("timer")).toHaveTextContent("4:00");
  });

  it("a facilitator's: Pause, -1m, +1m and Stop, named, on hover or focus, Tab going through them", () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    const onOpen = vi.fn();
    render(<Pill facilitator onOpen={onOpen} />);
    const main = within(pill()).getByRole("button", {
      name: "Session timer, Silent writing. Open its controls",
    });
    expect(main).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(main);
    expect(onOpen).toHaveBeenCalledTimes(1);
    const controls = screen.getByTestId("session-timer-controls");
    // Laid out while hidden (invisible: no pointer, no focus, nothing read),
    // so the side they hang on is measured before they show.
    expect(controls).toHaveClass("invisible", "group-hover:visible", "group-focus-within:visible");
    for (const name of [
      "Pause the session timer",
      SESSION_TIMER_TAKE_NAME,
      SESSION_TIMER_ADD_NAME,
      "Stop the session timer",
    ]) {
      const b = within(controls).getByRole("button", { name });
      expect(b).not.toHaveAttribute("tabindex");
      expect(b.getAttribute("aria-label")?.startsWith(b.textContent || "")).toBe(true);
    }
    // Tab is the browser's in it: control to control, not round the board.
    expect(pill()).toHaveAttribute(BOARD_PANEL_ATTR);
    fireEvent.click(within(controls).getByRole("button", { name: "Pause the session timer" }));
    expect(timer()?.running).toBe(false);
    expect(pill()).toHaveAttribute("data-state", "paused");
    fireEvent.click(within(controls).getByRole("button", { name: "Resume the session timer" }));
    expect(timer()?.running).toBe(true);
    fireEvent.click(within(controls).getByRole("button", { name: "Stop the session timer" }));
    expect(screen.queryByTestId("session-timer-pill")).toBeNull();
  });

  it("turns red at time's up, controls showing, and stays red until +1m", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    asOwner();
    render(<Pill facilitator />);
    act(() => void startBoardTimer(2_000, "Silent writing"));
    expect(pill()).toHaveAttribute("data-state", "running");
    expect(screen.queryByTestId("session-timer-red")).toBeNull();
    act(() => void vi.advanceTimersByTime(2_100));
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(pill()).toHaveClass("border-danger", "text-danger");
    expect(screen.getByTestId("session-timer-red")).toHaveClass("bg-danger/15");
    expect(pill()).toHaveTextContent("Time's up·Silent writing");
    expect(screen.getByTestId("session-timer-controls")).toHaveClass("visible");
    expect(screen.getByTestId("session-timer-controls")).not.toHaveClass("invisible");
    // Pause and -1m have nothing to do: said so and dimmed, but kept, so
    // focus on one stays where it was.
    const pause = within(pill()).getByRole("button", { name: "Pause the session timer" });
    const take = within(pill()).getByRole("button", { name: SESSION_TIMER_TAKE_NAME });
    for (const b of [pause, take]) {
      expect(b).toHaveAttribute("aria-disabled", "true");
      expect(b).not.toBeDisabled();
      expect(b).toHaveClass("aria-disabled:opacity-40");
    }
    fireEvent.click(take);
    fireEvent.click(pause);
    expect(pill()).toHaveAttribute("data-state", "up");
    // It stays red.
    act(() => void vi.advanceTimersByTime(120_000));
    expect(pill()).toHaveAttribute("data-state", "up");
    fireEvent.click(within(pill()).getByRole("button", { name: SESSION_TIMER_ADD_NAME }));
    expect(pill()).toHaveAttribute("data-state", "running");
    expect(within(pill()).getByRole("timer")).toHaveTextContent("1:00");
    expect(screen.queryByTestId("session-timer-red")).toBeNull();
  });

  it("uses the theme's colours, and turns red with no motion where motion is reduced", () => {
    asOwner();
    act(() => void startBoardTimer(60_000));
    render(<Pill facilitator />);
    const classes = pill().className;
    expect(classes).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(classes).toContain("transition-colors");
    expect(classes).toContain("motion-reduce:transition-none");
    expect(classes).not.toMatch(/animate-/);
    expect(pill().style.zIndex).toBe(String(BOARD_Z.sessionTimer));
  });

  it("names a facilitator's pill without its clock, so a focused pill isn't read out each second", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    asOwner();
    act(() => void startBoardTimer(3_000, "Silent writing"));
    render(<Pill facilitator />);
    const main = within(pill()).getByRole("button", { name: /^Session timer/ });
    const name = main.getAttribute("aria-label");
    expect(name).toBe("Session timer, Silent writing. Open its controls");
    act(() => void vi.advanceTimersByTime(1_001));
    // The time is a timer beside the button, not in it: a button's content
    // isn't read apart from its name, so in it no screen reader could get it.
    const clock = within(pill()).getByRole("timer");
    expect(clock).toHaveTextContent("0:02 left");
    expect(main).not.toContainElement(clock);
    expect(clock).not.toHaveAttribute("aria-live");
    // The face counts; the name doesn't.
    expect(main.getAttribute("aria-label")).toBe(name);
    // It changes as the run does: paused, time's up.
    act(() => void pauseBoardTimer());
    expect(main).toHaveAccessibleName("Session timer, Silent writing, paused. Open its controls");
    act(() => void resumeBoardTimer());
    act(() => void vi.advanceTimersByTime(3_000));
    expect(main).toHaveAccessibleName(
      "Session timer, Silent writing, time's up. Open its controls"
    );
  });

  it("a control that goes with focus on it hands focus to the board; one with nothing to do keeps it", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    asOwner();
    act(() => void startBoardTimer(40_000));
    render(<Pill facilitator />);
    const button = (name: string) => within(pill()).getByRole("button", { name });
    // -1m from the keyboard with 40 s left: time's up, and focus stays on it.
    const take = button(SESSION_TIMER_TAKE_NAME);
    act(() => take.focus());
    fireEvent.click(take);
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(take).toHaveFocus();
    // On Pause as the time runs out: it stays, and so does focus.
    act(() => void nudgeBoardTimer(60_000));
    const pause = button("Pause the session timer");
    act(() => pause.focus());
    act(() => void vi.advanceTimersByTime(60_100));
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(pause).toHaveFocus();
    // Stop from the keyboard: the pill goes, focus to the board.
    const stop = button("Stop the session timer");
    act(() => stop.focus());
    fireEvent.click(stop);
    expect(screen.queryByTestId("session-timer-pill")).toBeNull();
    expect(screen.getByTestId("board")).toHaveFocus();
  });

  it("stopped by another facilitator while focus is in it: focus to the board; elsewhere, it stays there", () => {
    asOwner();
    act(() => void startBoardTimer(300_000));
    render(
      <>
        <Pill facilitator />
        <button type="button">Elsewhere</button>
      </>
    );
    act(() => within(pill()).getByRole("button", { name: SESSION_TIMER_ADD_NAME }).focus());
    act(() => void stopBoardTimer());
    expect(screen.getByTestId("board")).toHaveFocus();
    // Focus moved on before the stop: left there.
    act(() => void startBoardTimer(300_000));
    const plus = within(pill()).getByRole("button", { name: SESSION_TIMER_ADD_NAME });
    act(() => plus.focus());
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    act(() => void stopBoardTimer());
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
  });
});

// ─── Layouts ─────────────────────────────────────────────────────────────

function stubMedia(match: (query: string) => boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: match(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList
  );
}

function setScreen(w: number, h: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
}

/** A rect at x, y, w × h. */
const box = (x: number, y: number, w: number, h: number) =>
  ({
    x,
    y,
    left: x,
    top: y,
    right: x + w,
    bottom: y + h,
    width: w,
    height: h,
    toJSON: () => ({}),
  }) as DOMRect;

/** The pill in a board `w` × `h`, under a top bar `barH` tall from 8 px down (0: none). */
function PillUnderChrome({ barH }: { barH: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div>
      {barH > 0 && <div data-board-chrome="top" data-testid="top-chrome" />}
      <div ref={ref} data-testid="board">
        <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={() => {}} />
      </div>
    </div>
  );
}

function measureAs(board: DOMRect, chrome: DOMRect) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    if (this.dataset.testid === "board") return board;
    if (this.dataset.testid === "top-chrome") return chrome;
    return box(0, 0, 0, 0);
  });
}

function sheetOpen() {
  act(() => useBoardChromeStore.getState().openSheet("sessionTimer"));
  return screen.getByTestId("session-timer-sheet");
}

describe("at 1440 x 900, with a mouse", () => {
  beforeEach(() => {
    setScreen(1440, 900);
    stubMedia((q) => q === "(pointer: fine)" || q === "(orientation: landscape)");
  });

  it("sits top centre under the board toolbar, its controls on hover or focus", () => {
    asOwner();
    act(() => void startBoardTimer(300_000));
    // The toolbar: 12 px down, 40 tall.
    measureAs(box(0, 0, 1200, 800), box(400, 12, 400, 40));
    render(<PillUnderChrome barH={40} />);
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_PLACE.split(" "));
    expect(pill()).toHaveClass("inset-x-0", "mx-auto", "w-max");
    expect(pill().style.top).toBe("60px");
    const controls = screen.getByTestId("session-timer-controls");
    expect(controls).toHaveClass("invisible", "group-hover:visible");
    // Out of the pill's width, off its right edge: shown, they never widen
    // the centred pill, so the face doesn't slide and Pause or -1m never
    // comes in under a pointer on its way to it. The pill keeps their room
    // on both sides, so they stay on the board.
    expect(controls).toHaveClass("absolute", "left-full", "pl-1");
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_MAX_WITH_CONTROLS.split(" "));
    expect(pill()).not.toHaveClass(SESSION_TIMER_PILL_MAX);
    // 28 px for a mouse, 44 on touch.
    const plus = within(pill()).getByRole("button", { name: SESSION_TIMER_ADD_NAME });
    expect(plus).toHaveClass(
      "h-7",
      "min-w-7",
      "pointer-coarse:min-h-11",
      "pointer-coarse:min-w-11"
    );
  });

  it("at the board's top with no chrome over it (the guest board), 12 px down, clear of the presence chips", () => {
    expect(sessionTimerPillTop(0)).toBe(12);
    expect(sessionTimerPillTop(52)).toBe(60);
    // The guest board's presence chips, at its top right (12 px down, 26
    // tall), far from a centred pill on a wide board: it stays up there.
    const pill = { top: 12, right: 640, bottom: 46, left: 560 };
    expect(sessionTimerPillTop(0, pill, { top: 12, right: 1188, bottom: 38, left: 980 })).toBe(12);
    // Under the toolbar on /canvas, the chips' row is above it: no change.
    expect(sessionTimerPillTop(48, pill, { top: 12, right: 640, bottom: 38, left: 400 })).toBe(56);
    // Crossing it: under it.
    expect(sessionTimerPillTop(0, pill, { top: 12, right: 700, bottom: 38, left: 600 })).toBe(46);
  });

  it("hangs a facilitator's controls on the side where they meet nothing, the right first", () => {
    // "4:32 · Silent writing" centred on a 1024 px board, under the toolbar.
    const pill = { top: 60, right: 605, bottom: 92, left: 419 };
    const find = { top: 60, right: 1012, bottom: 104, left: 692 };
    expect(sessionTimerControlsSide(60, pill, 148, [null, null])).toBe("right");
    // The Find bar open: with a mouse (x 605-753) or on touch (605-805)
    // they'd go under it. On the left, x 271-419 or 219-419, clear.
    expect(sessionTimerControlsSide(60, pill, 148, [find])).toBe("left");
    expect(sessionTimerControlsSide(60, pill, 200, [find])).toBe("left");
    // At 1440 px the Find bar is well off to the right.
    const wide = { ...pill, left: 627, right: 813 };
    expect(sessionTimerControlsSide(60, wide, 148, [{ ...find, left: 1108, right: 1428 }])).toBe(
      "right"
    );
    // A left that would go under the tool rail is no better: the right.
    expect(sessionTimerControlsSide(60, pill, 148, [find], 300)).toBe("right");
    // The guest board's presence chips on a 768 px tablet, x 554-756: the
    // left (x 91-291) keeps the pill up top.
    const tablet = { top: 12, right: 477, bottom: 58, left: 291 };
    const chips = { top: 12, right: 756, bottom: 38, left: 554 };
    expect(sessionTimerControlsSide(12, tablet, 200, [chips])).toBe("left");
    expect(sessionTimerPillTop(0, { ...tablet, left: 91 }, chips)).toBe(12);
    // Neither side clear: the pill and its controls step under the chips.
    expect(sessionTimerControlsSide(12, tablet, 200, [chips], 120)).toBe("right");
    expect(sessionTimerPillTop(0, { ...tablet, right: 677 }, chips)).toBe(46);
  });

  it("the sheet is the board's panel, starting a run from a preset, a length and a label", () => {
    asOwner();
    render(
      <BoardPortalHost>
        <SessionTimerSheet boardId={BOARD} />
      </BoardPortalHost>
    );
    const sheet = sheetOpen();
    expect(sheet).toHaveAttribute("data-sheet-placement", "panel");
    const presets = within(sheet).getByRole("group", { name: "Length" });
    expect(
      within(presets)
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual(["1m", "3m", "5m", "10m", "15m"]);
    // Each named from what it shows first, then in full (WCAG 2.5.3).
    for (const b of within(presets).getAllByRole("button")) {
      expect(b.getAttribute("aria-label")?.startsWith(`${b.textContent}, `)).toBe(true);
    }
    // Five minutes to start with.
    expect(within(presets).getByRole("button", { name: "5m, 5 minutes" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(presets).getByRole("button", { name: "1m, 1 minute" })).toBeInTheDocument();
    fireEvent.click(within(presets).getByRole("button", { name: "10m, 10 minutes" }));
    expect(within(sheet).getByLabelText("Length (m:ss)")).toHaveValue("10:00");
    fireEvent.change(within(sheet).getByLabelText("What it times (optional)"), {
      target: { value: "Dot voting" },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Start for everyone" }));
    expect(timer()).toMatchObject({ running: true, durationMs: 600_000, label: "Dot voting" });
    expect(useBoardChromeStore.getState().sheet).toBeNull();
  });

  it("the Session menu opens it, for a facilitator only", async () => {
    asOwner();
    render(<SessionBar mode="editor" share={boardActions().share} />);
    openMenu("Session");
    await pickRow("Session timer…");
    expect(useBoardChromeStore.getState().sheet).toBe("sessionTimer");
    cleanup();
    closeBoardSession(BOARD);
    asGuest();
    render(<SessionBar mode="editor" share={boardActions().share} />);
    expect(screen.queryByRole("button", { name: "Session" })).toBeNull();
  });

  it("the Session menu's Session timer… leaves focus in its panel, not on the menu's button", async () => {
    asOwner();
    render(
      <BoardPortalHost>
        <SessionBar mode="editor" share={boardActions().share} />
        <SessionTimerSheet boardId={BOARD} />
      </BoardPortalHost>
    );
    const menuButton = screen.getByRole("button", { name: "Session" });
    act(() => menuButton.focus());
    fireEvent.keyDown(menuButton, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: "Session timer…" });
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Enter" });
    // The menu's close hands focus back after it has gone (a timeout).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const sheet = screen.getByTestId("session-timer-sheet");
    expect(sheet).toHaveAttribute("data-sheet-placement", "panel");
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    // Closed, it gives focus back to the menu's button.
    act(() => useBoardChromeStore.getState().closeSheet());
    expect(menuButton).toHaveFocus();
  });

  it("the board's own menu has it for a facilitator (a guest co-facilitator's way in)", () => {
    const onSessionTimer = vi.fn();
    const ref = { current: document.createElement("div") };
    const actions = {
      paste: vi.fn(),
      addSticky: vi.fn(),
      addText: vi.fn(),
      comment: vi.fn(),
      say: vi.fn(),
      react: vi.fn(),
      selectAll: vi.fn(),
      fit: vi.fn(),
    };
    const { rerender } = render(
      <BoardContextMenu
        at={{ x: 100, y: 100, side: "top", by: "pointer" }}
        onClose={() => {}}
        role="viewer"
        actions={actions}
        selectMore={false}
        onSelectMoreChange={() => {}}
        viewportRef={ref}
        onSessionTimer={onSessionTimer}
      />
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Session timer…" }));
    expect(onSessionTimer).toHaveBeenCalledTimes(1);
    rerender(
      <BoardContextMenu
        at={{ x: 100, y: 100, side: "top", by: "pointer" }}
        onClose={() => {}}
        role="viewer"
        actions={actions}
        selectMore={false}
        onSelectMoreChange={() => {}}
        viewportRef={ref}
      />
    );
    expect(screen.queryByRole("menuitem", { name: "Session timer…" })).toBeNull();
  });

  it("a timer object's Pin to header is a menu row (the bar's ⋯, a right-click), its facilitators' only", () => {
    const facts = objectMenuFacts([timerFixture()], false);
    expect(facts.timer).toBe(true);
    expect(objectMenuGroups(facts).find((g) => g.id === "timer")?.ids).toEqual(["pinTimer"]);
    // A viewer co-facilitator's menu too; never for two objects or a sticky.
    expect(objectMenuGroups(objectMenuFacts([timerFixture()], true)).at(-1)?.ids).toEqual([
      "pinTimer",
    ]);
    expect(objectMenuFacts([timerFixture(), timerFixture()], false).timer).toBe(false);
    expect(objectMenuFacts([stickyFixture()], false).timer).toBe(false);
    const pinTimer = vi.fn();
    const withPin = renderHook(() =>
      useSelectionActions({ ...NO_SELECTION_ACTIONS, pinTimer }, { allLocked: true })
    ).result.current.pinTimer;
    expect(withPin).toMatchObject({ label: "Pin to header", available: true });
    withPin.run();
    expect(pinTimer).toHaveBeenCalledTimes(1);
    expect(
      renderHook(() => useSelectionActions(NO_SELECTION_ACTIONS, { allLocked: false })).result
        .current.pinTimer.available
    ).toBe(false);
  });
});

describe("at 1024 x 768, with a mouse and the Find bar open", () => {
  beforeEach(() => {
    setScreen(1024, 768);
    stubMedia((q) => q === "(pointer: fine)" || q === "(orientation: landscape)");
  });

  /** /canvas's stage: the board toolbar, the board, and the Find bar while it's open. */
  function Stage({ find }: { find: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <div>
        <div data-board-chrome="top" data-testid="top-chrome" />
        <div ref={ref} data-testid="board">
          <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={() => {}} />
        </div>
        {find && (
          <div data-find-bar="" data-testid="find-bar">
            <div data-find-bar-field="" data-testid="find-bar-field" />
          </div>
        )}
      </div>
    );
  }

  it("hangs its controls on the pill's left, clear of the Find bar, and back on its right as Find closes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    asOwner();
    act(() => void startBoardTimer(1_000, "Silent writing"));
    // "4:32 · Silent writing", 186 px, centred under the toolbar: x 419-605.
    // Its controls, 148 px with their gap. The Find bar: x 692-1012, from
    // 60 px down, over the board.
    const boxes: Record<string, DOMRect> = {
      board: box(0, 0, 1024, 700),
      "top-chrome": box(300, 12, 424, 40),
      "session-timer-pill": box(419, 60, 186, 32),
      "session-timer-controls": box(605, 59, 148, 34),
      "find-bar": box(692, 60, 320, 44),
      "find-bar-field": box(692, 60, 320, 44),
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      return boxes[this.dataset.testid ?? ""] ?? box(0, 0, 0, 0);
    });
    const { rerender } = render(<Stage find={false} />);
    const controls = () => screen.getByTestId("session-timer-controls");
    expect(pill().style.top).toBe("60px");
    expect(controls()).toHaveAttribute("data-side", "right");
    rerender(<Stage find />);
    await act(async () => {});
    // Time's up, they show (Stop and +1m to hand), and on the left (x
    // 271-419), not under the Find bar. The pill stays where it was.
    act(() => void vi.advanceTimersByTime(1_100));
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(controls()).toHaveClass("visible", "right-full", "pr-1");
    expect(controls()).not.toHaveClass("left-full");
    expect(controls()).toHaveAttribute("data-side", "left");
    expect(pill().style.top).toBe("60px");
    rerender(<Stage find={false} />);
    await act(async () => {});
    expect(controls()).toHaveAttribute("data-side", "right");
    expect(controls()).toHaveClass("left-full", "pl-1");
  });
});

describe("at 1024 x 768, with a mouse and a panel open on the right", () => {
  beforeEach(() => {
    setScreen(1024, 768);
    stubMedia((q) => q === "(pointer: fine)" || q === "(orientation: landscape)");
  });

  it("is centred in the room a side sheet leaves over its row, or the board's whole width", () => {
    // The Session timer, Dot vote or Private writing panel: right-3 top-20,
    // 20rem wide, x 692-1012 on a 1024 px board, from 80 px down.
    const panel = { top: 80, right: 1012, bottom: 756, left: 692 };
    expect(sessionTimerPillAside(1024, 60, 32, [])).toEqual(NO_ASIDE);
    expect(sessionTimerPillAside(1024, 60, 32, [null])).toEqual(NO_ASIDE);
    // Left of it, with a gap: x 0-684, its middle at 342.
    expect(sessionTimerPillAside(1024, 60, 32, [panel])).toEqual({ left: 0, right: 340 });
    // A sheet that stands below the pill's row leaves it be.
    expect(sessionTimerPillAside(1024, 60, 32, [{ ...panel, top: 120 }])).toEqual(NO_ASIDE);
    // A landscape phone's side sheet on the left, away from Amr: right of it.
    expect(
      sessionTimerPillAside(812, 60, 44, [{ top: 0, right: 380, bottom: 375, left: 60 }])
    ).toEqual({ left: 388, right: 0 });
    // Too little room beside it to be worth it: the board's centre.
    expect(sessionTimerPillAside(400, 60, 32, [{ ...panel, left: 100, right: 390 }])).toEqual(
      NO_ASIDE
    );
    expect(PILL_ASIDE_MIN_W).toBe(160);
  });

  /** /canvas's stage, and the board's one sheet as a panel while it's open. */
  function Stage() {
    const ref = useRef<HTMLDivElement>(null);
    const open = useBoardChromeStore((s) => s.sheet !== null);
    return (
      <div>
        <div>
          <div data-board-chrome="top" data-testid="top-chrome" />
          <div ref={ref} data-testid="board">
            <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={() => {}} />
          </div>
        </div>
        {open && <div data-sheet-placement="panel" data-testid="panel" />}
      </div>
    );
  }

  it("stands left of an open panel with its controls, not under it, and back in the middle as it closes", async () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    // "4:32 · Silent writing", 186 px: centred on the board, x 419-605,
    // its controls (148 px with their gap) x 605-753, under the panel
    // (x 692-1012). Centred left of it (x 0-684): x 249-435, and 435-583.
    const pillBox = () =>
      pill().style.right === "340px" ? box(249, 60, 186, 32) : box(419, 60, 186, 32);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      switch (this.dataset.testid) {
        case "board":
          return box(0, 0, 1024, 700);
        case "top-chrome":
          return box(300, 12, 424, 40);
        case "session-timer-pill":
          return pillBox();
        case "session-timer-controls":
          return box(pillBox().right, 59, 148, 34);
        case "panel":
          return box(692, 80, 320, 676);
        default:
          return box(0, 0, 0, 0);
      }
    });
    render(<Stage />);
    expect(pill().style.top).toBe("60px");
    expect(pill().style.right).toBe("");
    expect(pill().style.getPropertyValue(SESSION_TIMER_ASIDE_VAR)).toBe("");
    act(() => useBoardChromeStore.getState().openSheet("sessionTimer"));
    await act(async () => {});
    // Centred in the room the panel leaves: inline left and right over
    // inset-x-0, and its cap less the room the panel takes.
    expect(pill().style.left).toBe("0px");
    expect(pill().style.right).toBe("340px");
    expect(pill().style.getPropertyValue(SESSION_TIMER_ASIDE_VAR)).toBe("340px");
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_MAX_WITH_CONTROLS.split(" "));
    expect(SESSION_TIMER_PILL_MAX_WITH_CONTROLS).toContain(
      `calc(100%-19.5rem-var(${SESSION_TIMER_ASIDE_VAR},0px))`
    );
    for (const cap of [SESSION_TIMER_PILL_MAX, SESSION_TIMER_PILL_COMPACT]) {
      expect(cap).toContain(`var(${SESSION_TIMER_ASIDE_VAR},0px)`);
    }
    // Its controls still hang on its right, now clear of the panel.
    const controls = screen.getByTestId("session-timer-controls");
    expect(controls).toHaveAttribute("data-side", "right");
    expect(pillBox().right + 148).toBeLessThan(692);
    expect(pill().style.top).toBe("60px");
    // Closed: back in the board's middle.
    act(() => useBoardChromeStore.getState().closeSheet());
    await act(async () => {});
    expect(pill().style.right).toBe("");
    expect(pill().style.left).toBe("");
    expect(pill().style.getPropertyValue(SESSION_TIMER_ASIDE_VAR)).toBe("");
  });

  /**
   * A facilitator's run, with the panel open and the Find bar left of it:
   * its field row 44 tall, and the bar `results` px taller with a query's
   * results list open under the field.
   */
  async function besidePanelWithFind(results: number) {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    // The panel at x 692-1012 puts the Find bar left of it (find-bar's
    // findBarPlace), x 364-684, its field row 44 tall at the pill's row.
    // Centred left of the panel, the pill is x 249-435: its right 71 px,
    // its label, under the Find bar, as are its controls on the right (x
    // 435-583). On its left (x 101-249) they are clear.
    const pillBox = () =>
      pill().style.right === "340px" ? box(249, 60, 186, 32) : box(419, 60, 186, 32);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      switch (this.dataset.testid) {
        case "board":
          return box(0, 0, 1024, 700);
        case "top-chrome":
          return box(300, 12, 424, 40);
        case "session-timer-pill":
          return pillBox();
        case "session-timer-controls":
          return box(pillBox().right, 59, 148, 34);
        case "panel":
          return box(692, 80, 320, 676);
        case "find-bar":
          return box(364, 60, 320, 44 + results);
        case "find-bar-field":
          return box(364, 60, 320, 44);
        default:
          return box(0, 0, 0, 0);
      }
    });
    function WithFind() {
      const ref = useRef<HTMLDivElement>(null);
      const open = useBoardChromeStore((s) => s.sheet !== null);
      return (
        <div>
          <div>
            <div data-board-chrome="top" data-testid="top-chrome" />
            <div ref={ref} data-testid="board">
              <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={() => {}} />
            </div>
            {open && (
              <div data-find-bar="" data-testid="find-bar">
                <div data-find-bar-field="" data-testid="find-bar-field" />
              </div>
            )}
          </div>
          {open && <div data-sheet-placement="panel" data-testid="panel" />}
        </div>
      );
    }
    render(<WithFind />);
    act(() => useBoardChromeStore.getState().openSheet("sessionTimer"));
    await act(async () => {});
  }

  it("steps under the Find bar where, beside the open panel, it stands at the pill's row", async () => {
    await besidePanelWithFind(0);
    expect(pill().style.right).toBe("340px");
    expect(screen.getByTestId("session-timer-controls")).toHaveAttribute("data-side", "left");
    // Under the Find bar (its bottom at 104), with the pill's gap.
    expect(pill().style.top).toBe("112px");
    // Without the panel the Find bar is back in its corner (x 692-1012),
    // clear of the centred pill and its controls on the left: up again.
    expect(
      sessionTimerPillTop(52, { top: 60, right: 605, bottom: 92, left: 271 }, null, {
        top: 60,
        right: 1012,
        bottom: 104,
        left: 692,
      })
    ).toBe(60);
    // Under the lower of the chips and the Find bar where it crosses both.
    expect(
      sessionTimerPillTop(
        0,
        { top: 12, right: 500, bottom: 46, left: 300 },
        { top: 12, right: 520, bottom: 38, left: 480 },
        { top: 44, right: 700, bottom: 88, left: 380 }
      )
    ).toBe(96);
  });

  it("steps under the Find bar's field row only, not down the board with a query's results under it", async () => {
    // "idea" finds 8 stickies: the results list (up to 220 px) opens under
    // the field, to x 364-684 y 60-324. Under it the pill would stand in
    // the board's middle, over the hit Find centres there, and move again
    // with each keystroke that changes the count. The list, a layer over
    // the board, comes and goes with the query; the pill keeps its place.
    await besidePanelWithFind(220);
    expect(pill().style.right).toBe("340px");
    expect(screen.getByTestId("session-timer-controls")).toHaveAttribute("data-side", "left");
    expect(pill().style.top).toBe("112px");
  });
});

describe("on a phone, 375 x 812", () => {
  beforeEach(() => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    setScreen(375, 812);
    stubMedia((q) => q === "(pointer: coarse)");
  });

  it("sits under the compact top bar; its controls are in its sheet", () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    // The top bar: 8 px down, 44 tall (Amr's top band is above the board).
    measureAs(box(0, 0, 375, 600), box(8, 8, 359, 44));
    const onOpen = vi.fn();
    function Phone() {
      const ref = useRef<HTMLDivElement>(null);
      return (
        <div>
          <div data-board-chrome="top" data-testid="top-chrome" />
          <div ref={ref} data-testid="board">
            <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={onOpen} />
          </div>
        </div>
      );
    }
    render(<Phone />);
    expect(pill().style.top).toBe("60px");
    // As wide as the board under the top bar, less its margins: Amr is in
    // his top band above the board, or down in a bottom corner, never
    // beside it. Not the bottom row's room, which keeps his corner's
    // 120 px on both sides and cut "Retro check" to "Retr…" (PR 17).
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_COMPACT.split(" "));
    expect(pill()).not.toHaveClass(...SESSION_TIMER_PILL_BESIDE_AMR.split(" "));
    expect(pill().className).not.toContain("--board-row-");
    // Over the facilitator's touch cap, which keeps room for controls
    // that a compact board keeps in the sheet.
    expect(SESSION_TIMER_PILL_COMPACT).toMatch(/^compact-board:!max-w-\[calc\(100%-1rem/);
    expect(screen.getByTestId("session-timer-controls")).toHaveClass("compact-board:!hidden");
    const main = within(pill()).getByRole("button", {
      name: "Session timer, Silent writing. Open its controls",
    });
    expect(main).toHaveClass("pointer-coarse:min-h-11");
    fireEvent.click(main);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("tells the board how far down it reaches, for the touch tips to stand under it, while it is up", () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    measureAs(box(0, 0, 375, 600), box(8, 8, 359, 44));
    function Phone() {
      const ref = useRef<HTMLDivElement>(null);
      return (
        <div>
          <div data-board-chrome="top" data-testid="top-chrome" />
          <div ref={ref} data-testid="board">
            <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={vi.fn()} />
          </div>
        </div>
      );
    }
    render(<Phone />);
    const end = () => screen.getByTestId("board").style.getPropertyValue(SESSION_TIMER_END_VAR);
    expect(end()).toMatch(/^\d+px$/);
    expect(parseInt(end(), 10)).toBeGreaterThan(parseInt(pill().style.top, 10));
    act(() => void stopBoardTimer());
    expect(end()).toBe("");
  });

  it("the sheet comes from the bottom: presets, an m:ss field and a label, all 44 px", () => {
    asOwner();
    render(
      <BoardPortalHost>
        <SessionTimerSheet boardId={BOARD} />
      </BoardPortalHost>
    );
    const sheet = sheetOpen();
    expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
    for (const b of within(within(sheet).getByRole("group", { name: "Length" })).getAllByRole(
      "button"
    )) {
      expect(b).toHaveClass("min-h-11", "min-w-11");
    }
    const length = within(sheet).getByLabelText("Length (m:ss)");
    expect(length).toHaveClass("min-h-11");
    expect(length).toHaveAttribute("inputmode", "text");
    expect(within(sheet).getByLabelText("What it times (optional)")).toHaveClass("min-h-11");
    expect(within(sheet).getByRole("button", { name: "Start for everyone" })).toHaveClass(
      "min-h-11"
    );
    // A length it can't read says so, and starts nothing.
    fireEvent.change(length, { target: { value: "soon" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Start for everyone" }));
    expect(within(sheet).getByRole("alert")).toHaveTextContent("like 5 or 4:30");
    expect(length).toHaveAttribute("aria-invalid", "true");
    expect(timer()).toBeUndefined();
    fireEvent.change(length, { target: { value: "4:30" } });
    fireEvent.submit(length.closest("form")!);
    expect(timer()).toMatchObject({ running: true, durationMs: 270_000 });
  });

  it("with a run on, the sheet has its controls at 44 px: Pause, -1m, +1m, Stop", () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    render(
      <BoardPortalHost>
        <SessionTimerSheet boardId={BOARD} />
      </BoardPortalHost>
    );
    const sheet = sheetOpen();
    const run = within(sheet).getByRole("region", { name: "This timer" });
    expect(run).toHaveTextContent("5:00Silent writing");
    for (const name of ["Pause", SESSION_TIMER_TAKE_NAME, SESSION_TIMER_ADD_NAME, "Stop"]) {
      expect(within(run).getByRole("button", { name })).toHaveClass("min-h-11", "min-w-11");
    }
    fireEvent.click(within(run).getByRole("button", { name: SESSION_TIMER_ADD_NAME }));
    expect(timer()?.remainingMs).toBeGreaterThan(300_000);
    fireEvent.click(within(run).getByRole("button", { name: "Pause" }));
    expect(within(run).getByRole("button", { name: "Resume" })).toBeInTheDocument();
    fireEvent.click(within(run).getByRole("button", { name: "Stop" }));
    expect(timer()).toBeUndefined();
    expect(useBoardChromeStore.getState().sheet).toBeNull();
  });
});

describe("on the guest board, on a 375 x 812 phone", () => {
  beforeEach(() => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    setScreen(375, 812);
    stubMedia((q) => q === "(pointer: coarse)");
  });

  /** The guest board's top: no chrome, the presence chips (the real ones) when the host is in. */
  function GuestTop({ chips }: { chips: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <div className="board-stage">
        <div ref={ref} data-testid="board">
          <SessionTimerPill
            boardId={BOARD}
            viewportRef={ref}
            facilitator={false}
            onOpen={() => {}}
          />
          <PresenceChips
            members={chips ? [{ id: "owner", name: "Host", color: "var(--accent)" }] : []}
            selfId="gus"
            followUserId={null}
            setFollowUserId={() => {}}
            camera={{ x: 0, y: 0, zoom: 1 }}
            size={{ w: 375, h: 620 }}
            broadcastFocus={() => {}}
            selectionBbox={null}
            selection={[]}
            logActivity={() => {}}
          />
        </div>
      </div>
    );
  }

  it("steps under the presence chips it would cover, and back up as they go", async () => {
    asGuest(ownerRecord({ timer: aTimer({ running: true, remainingMs: 272_000 }) }));
    // The host's chip, Bring all and Spotlight: x 155-363, 12-38 px down.
    // The pill, about 80 px wide, centred: x 147-228.
    const chips = box(155, 12, 208, 26);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.dataset.testid === "board") return box(0, 0, 375, 620);
      if (this.hasAttribute("data-presence-cluster")) return chips;
      if (this.dataset.testid === "session-timer-pill") return box(147, 12, 81, 34);
      return box(0, 0, 0, 0);
    });
    const { rerender } = render(<GuestTop chips={false} />);
    expect(pill().style.top).toBe("12px");
    // A teammate comes in: the chips show, and it steps under them.
    rerender(<GuestTop chips />);
    await act(async () => {});
    expect(pill().style.top).toBe("46px");
    const pillBox = { top: 46, bottom: 80, left: 147, right: 228 };
    const chipsBox = { top: chips.top, bottom: chips.bottom, left: chips.left, right: chips.right };
    expect(pillBox.top >= chipsBox.bottom || pillBox.bottom <= chipsBox.top).toBe(true);
    // Over the chips' layer, it would have taken their taps.
    expect(BOARD_Z.sessionTimer).toBeGreaterThan(3);
    // Everyone else gone: back up.
    rerender(<GuestTop chips={false} />);
    await act(async () => {});
    expect(pill().style.top).toBe("12px");
  });
});

describe("on the guest board, on a 768 x 1024 tablet", () => {
  beforeEach(() => {
    setScreen(768, 1024);
    stubMedia((q) => q === "(pointer: coarse)");
  });

  it("a co-facilitator's controls hang clear of the presence chips at time's up, the pill staying up top", async () => {
    asGuest(
      ownerRecord({ timer: aTimer({ running: true, remainingMs: 0, label: "Silent writing" }) }),
      "cofa"
    );
    // The host's chip and Bring all: x 554-756, 12-38 px down. The pill,
    // 186 px centred: x 291-477. Its controls at 44 px, 200 with their gap.
    const chips = box(554, 12, 202, 26);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.dataset.testid === "board") return box(0, 0, 768, 960);
      if (this.hasAttribute("data-presence-cluster")) return chips;
      if (this.dataset.testid === "session-timer-pill") return box(291, 12, 186, 46);
      if (this.dataset.testid === "session-timer-controls") return box(477, 11, 200, 48);
      return box(0, 0, 0, 0);
    });
    function Tablet() {
      const ref = useRef<HTMLDivElement>(null);
      return (
        <div className="board-stage">
          <div ref={ref} data-testid="board">
            <SessionTimerPill boardId={BOARD} viewportRef={ref} facilitator onOpen={() => {}} />
            <PresenceChips
              members={[{ id: "owner", name: "Host", color: "var(--accent)" }]}
              selfId="cofa"
              followUserId={null}
              setFollowUserId={() => {}}
              camera={{ x: 0, y: 0, zoom: 1 }}
              size={{ w: 768, h: 960 }}
              broadcastFocus={() => {}}
              selectionBbox={null}
              selection={[]}
              logActivity={() => {}}
            />
          </div>
        </div>
      );
    }
    render(<Tablet />);
    await act(async () => {});
    expect(pill()).toHaveAttribute("data-state", "up");
    const controls = screen.getByTestId("session-timer-controls");
    expect(controls).toHaveClass("visible");
    // On the right they'd stand over the host's chip and Bring all: on
    // the left (x 91-291), clear of them, the pill up top.
    expect(controls).toHaveAttribute("data-side", "left");
    expect(controls).toHaveClass("right-full", "pr-1");
    expect(pill().style.top).toBe("12px");
    const reach = { left: 291 - 200, right: 477 };
    expect(reach.right <= chips.left || reach.left >= chips.right).toBe(true);
  });
});

describe("on a phone held sideways, 812 x 375", () => {
  beforeEach(() => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    setScreen(812, 375);
    stubMedia((q) => q === "(pointer: coarse)" || q === "(orientation: landscape)");
  });

  it("the pill keeps the same room both sides (clear of the dock's column); the sheet opens beside the board", () => {
    asOwner();
    act(() => void startBoardTimer(300_000, "Silent writing"));
    // The board is wider than tall: its dock is a column (use-board-bottom-row).
    useBoardChromeStore.setState({ dockColumn: true });
    render(
      <BoardPortalHost>
        <Pill facilitator />
        <SessionTimerSheet boardId={BOARD} />
      </BoardPortalHost>
    );
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_PLACE.split(" "));
    // Amr comes down beside the top bar here (no top band on a landscape
    // phone), and the dock's column stands down one side: no wider than
    // the bottom row's room, the larger end on both sides.
    expect(pill()).toHaveClass(...SESSION_TIMER_PILL_BESIDE_AMR.split(" "));
    expect(pill()).not.toHaveClass(...SESSION_TIMER_PILL_COMPACT.split(" "));
    expect(SESSION_TIMER_PILL_BESIDE_AMR).toContain(
      "2*max(var(--board-row-left,0.5rem),var(--board-row-right,0.5rem))"
    );
    expect(screen.getByTestId("session-timer-controls")).toHaveClass("compact-board:!hidden");
    const sheet = sheetOpen();
    expect(["left", "right"]).toContain(sheet.getAttribute("data-sheet-placement"));
    expect(within(sheet).getByRole("button", { name: "Pause" })).toHaveClass("min-h-11");
  });
});

// ─── On the board ────────────────────────────────────────────────────────

describe("on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      presentationFrameIndex: null,
      followUserId: null,
    });
    useWorkspaceStore.setState({
      whiteboardObjects: [],
      whiteboards: [
        { id: BOARD, name: "Shared board", createdAt: "2026-12-01", updatedAt: "2026-12-01" },
      ],
    });
  });
  afterEach(() => restoreLayout());

  function guestBoard() {
    return render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} isGuest ownerId="owner" readOnly canComment={false} />
      </BoardPortalHost>
    );
  }

  /** The guest board on a live room, the owner's record holding `t`. */
  async function guestInRoom(t: SessionTimer) {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "gus");
    sessionPeer("owner", channel, ownerRecord({ timer: t }));
    guestBoard();
    await run(channel);
    return channel;
  }

  it("a guest sees the owner's running timer, top centre, and no controls", async () => {
    await guestInRoom(aTimer({ running: true, remainingMs: 272_500, label: "Silent writing" }));
    expect(pill()).toHaveTextContent(/^4:3\d·Silent writing$/);
    expect(within(pill()).queryAllByRole("button")).toEqual([]);
    expect(pill()).toHaveClass("absolute", "inset-x-0", "mx-auto");
    // Inside the board, so it shows wherever the board does.
    expect(screen.getByRole("application")).toContainElement(pill());
  });

  it("a guest that saw it run hears its end in the board's live region, once; the pill goes red", async () => {
    const channel = await guestInRoom(aTimer({ running: true, remainingMs: 1_000 }));
    expect(timesUp).not.toHaveBeenCalled();
    await run(channel, 1_200);
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(pill()).toHaveAttribute("data-state", "up");
    const region = screen.getByRole("application").querySelector('[role="status"]');
    expect(region).toHaveTextContent("Time's up");
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
    expect(vi.mocked(toast.info)).not.toHaveBeenCalled();
  });

  it("a guest joining after its time is up sees it red, and nothing rings", async () => {
    await guestInRoom(aTimer({ running: true, remainingMs: 0, label: "Retro" }));
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(pill()).toHaveTextContent("Time's up·Retro");
    expect(timesUp).not.toHaveBeenCalled();
    expect(announceOnBoard).not.toHaveBeenCalledWith("Time's up: Retro");
  });

  it("a guest who doesn't run the board has no timer sheet, and no Timer in the board's menu", async () => {
    await guestInRoom(aTimer());
    act(() => useBoardChromeStore.getState().openSheet("sessionTimer"));
    expect(screen.queryByTestId("session-timer-sheet")).toBeNull();
    // The board's own menu (Shift+F10 on bare board).
    fireEvent.keyDown(screen.getByRole("application"), { key: "F10", shiftKey: true });
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").length).toBeGreaterThan(0);
    expect(within(menu).queryByRole("menuitem", { name: "Session timer…" })).toBeNull();
  });

  it("a guest's compact board never shows its last minute in the slot: it isn't theirs to run", async () => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    await guestInRoom(aTimer({ running: true, remainingMs: 42_000, label: "Silent writing" }));
    expect(within(pill()).getByRole("timer")).toHaveTextContent(/^0:4\d$/);
    // Its +1m would do nothing for them (nudgeBoardTimer: not theirs).
    expect(screen.queryByTestId("board-status-slot")?.getAttribute("data-status")).not.toBe(
      "sessionTimer"
    );
    expect(within(pill()).queryAllByRole("button")).toEqual([]);
  });

  it("a guest co-facilitator starts one from the board's menu, the room gets it, and their pill has its controls", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "gus");
    // The owner names the guest a co-facilitator; the guest is a viewer.
    const owner = sessionPeer("owner", channel, ownerRecord({ facilitators: ["gus"] }));
    guestBoard();
    await run(channel);
    expect(screen.queryByTestId("session-timer-pill")).toBeNull();
    // A guest has no board toolbar or Board menu: the board's own menu.
    fireEvent.keyDown(screen.getByRole("application"), { key: "F10", shiftKey: true });
    fireEvent.click(
      within(screen.getByRole("menu")).getByRole("menuitem", { name: "Session timer…" })
    );
    const sheet = screen.getByTestId("session-timer-sheet");
    fireEvent.click(within(sheet).getByRole("button", { name: "3m, 3 minutes" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Start for everyone" }));
    expect(timer()).toMatchObject({ running: true, durationMs: 180_000 });
    await run(channel);
    expect(owner.session?.timer).toMatchObject({ running: true, durationMs: 180_000 });
    expect(
      within(pill()).getByRole("button", { name: "Session timer. Open its controls" })
    ).toBeTruthy();
    for (const name of [
      "Pause the session timer",
      SESSION_TIMER_TAKE_NAME,
      SESSION_TIMER_ADD_NAME,
      "Stop the session timer",
    ]) {
      expect(within(pill()).getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("the owner's board menu opens its sheet; the pill on the board is the owner's, with its controls", () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    fireEvent.keyDown(screen.getByRole("application"), { key: "F10", shiftKey: true });
    fireEvent.click(screen.getByRole("menuitem", { name: "Session timer…" }));
    expect(useBoardChromeStore.getState().sheet).toBe("sessionTimer");
    const sheet = screen.getByTestId("session-timer-sheet");
    fireEvent.click(within(sheet).getByRole("button", { name: "3m, 3 minutes" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Start for everyone" }));
    expect(within(pill()).getByRole("timer")).toHaveTextContent("3:00");
    expect(
      within(pill()).getByRole("button", { name: SESSION_TIMER_ADD_NAME })
    ).toBeInTheDocument();
    fireEvent.click(
      within(pill()).getByRole("button", { name: "Session timer. Open its controls" })
    );
    expect(screen.getByTestId("session-timer-sheet")).toBeInTheDocument();
  });

  it("the owner previewing a role (?view=, read-only) sees that role's board: no Session timer…, a pill with no controls", () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} readOnly canComment />
      </BoardPortalHost>
    );
    // Started where they edit (the store's own call): still theirs.
    act(() => void startBoardTimer(180_000, "Retro"));
    fireEvent.keyDown(screen.getByRole("application"), { key: "F10", shiftKey: true });
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").length).toBeGreaterThan(0);
    expect(within(menu).queryByRole("menuitem", { name: "Session timer…" })).toBeNull();
    expect(pill()).toHaveTextContent("Retro");
    expect(within(pill()).queryAllByRole("button")).toEqual([]);
    act(() => useBoardChromeStore.getState().openSheet("sessionTimer"));
    expect(screen.queryByTestId("session-timer-sheet")).toBeNull();
  });

  it("a phone's facilitator gets its last minute in the status slot, +1m there adding one", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    const slot = () => screen.queryByTestId("board-status-slot");
    act(() => void startBoardTimer(90_000, "Silent writing"));
    expect(slot()).toBeNull();
    act(() => void vi.advanceTimersByTime(48_000));
    expect(slot()).toHaveAttribute("data-status", "sessionTimer");
    expect(slot()).toHaveTextContent("0:42");
    // The slot counts down itself.
    act(() => void vi.advanceTimersByTime(2_000));
    expect(slot()).toHaveTextContent("0:40");
    fireEvent.click(within(slot()!).getByRole("button", { name: SESSION_TIMER_ADD_NAME }));
    expect(timerLeftMs(anchor()!, Date.now())).toBe(100_000);
    expect(slot()).toBeNull();
  });

  it("pinning a running timer object hands its run to the header: its clock stops, and its end rings once", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    const now = Date.now();
    useWorkspaceStore.setState({
      whiteboardObjects: [
        timerFixture({
          id: "t1",
          boardId: BOARD,
          label: "Retro",
          durationSec: 300,
          running: true,
          startedAt: now - 298_000,
          // Locked: its clock is still the widget's to use.
          locked: true,
        }),
      ] as WhiteboardObject[],
    });
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    act(() => useBoardChromeStore.getState().openSheet("more"));
    fireEvent.click(
      within(screen.getByTestId("more-sheet")).getByRole("button", { name: "Pin to header" })
    );
    expect(timer()).toMatchObject({ running: true, remainingMs: 2_000, label: "Retro" });
    // The object's clock stopped where it was: the header has the run.
    const object = () =>
      useWorkspaceStore.getState().whiteboardObjects?.find((o) => o.id === "t1") as
        | Extract<WhiteboardObject, { type: "timer" }>
        | undefined;
    expect(object()).toMatchObject({ running: false, remainingSec: 2 });
    act(() => void vi.advanceTimersByTime(2_100));
    expect(pill()).toHaveAttribute("data-state", "up");
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(timesUp).toHaveBeenCalledWith({ title: "Time's up · Retro" });
    expect(vi.mocked(announceOnBoard).mock.calls.filter(([t]) => /Time's up/.test(t))).toEqual([
      ["Time's up: Retro"],
    ]);
  });

  it("on a phone, the owner's More sheet pins a timer object to the header", () => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    useWorkspaceStore.setState({
      whiteboardObjects: [
        timerFixture({ id: "t1", boardId: BOARD, label: "Retro", durationSec: 180 }),
      ] as WhiteboardObject[],
    });
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    act(() => useBoardChromeStore.getState().openSheet("more"));
    const more = screen.getByTestId("more-sheet");
    fireEvent.click(within(more).getByRole("button", { name: "Pin to header" }));
    expect(timer()).toMatchObject({ running: false, remainingMs: 180_000, label: "Retro" });
    expect(pill()).toHaveTextContent("3:00·Retro");
    expect(useBoardChromeStore.getState().sheet).toBeNull();
  });
});

// ─── The board's own changes stay its facilitators' ──────────────────────

describe("the record's timer slot and the owner's lasting part", () => {
  it("a co-facilitator's timer never changes who runs the board or its settings", () => {
    asGuest(ownerRecord(), "cofa");
    expect(changeBoardSession({ timer: aTimer(), facilitators: ["cofa", "gus"] })).toBe(false);
    expect(changeBoardSession({ timer: aTimer() })).toBe(true);
    expect(useBoardSessionStore.getState().session?.facilitators).toEqual(["cofa"]);
  });

  it("the board's useBoardTimer shows nothing for another board's record", () => {
    asOwner();
    act(() => void startBoardTimer(60_000));
    expect(renderHook(() => useBoardTimer(BOARD)).result.current?.timer.durationMs).toBe(60_000);
    expect(renderHook(() => useBoardTimer("another")).result.current).toBeNull();
  });
});
