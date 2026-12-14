/**
 * The timer widget's end (Canvas round 2, PR 5).
 *
 * - Time's up is read from what the timer saves (stopped at zero, or
 *   running past its end): it stays red, with +1m in Start's place, until
 *   Reset or +1m, so a peer who opens the board late sees it too.
 * - The alarm rings once per run, as the time runs out while the board is
 *   open: never for a timer already over when the board opens.
 * - +1m, from the widget or the status slot; −1m and +1m and a typed
 *   length on the bar (lib/timer-clock).
 * - A locked timer still starts, pauses and resets. Start and Pause add
 *   no undo step, and Cmd+Z never winds them back; a Reset, ±1m and a
 *   new length are steps, whose Cmd+Z puts the clock back, or takes back
 *   just that change once it has been started, paused or ended since.
 *
 * Wall time is moved with a Date subclass (not fake timers), as the
 * board's own intervals and React's scheduling run on real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { stickyFixture, timerFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/celebrate/chime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/chime")>()),
  timesUp: vi.fn(),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { planSections } from "@/app/(tools)/canvas/components/property-sections";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import {
  TIMER_FINISHED,
  formatClock,
  parseClock,
  sameClock,
  timerAdd,
  timerCarry,
  timerPause,
  timerRemaining,
  timerStart,
  timerTimesUp,
} from "@/app/(tools)/canvas/lib/timer-clock";
import { isClockPatch, patchForUse, withLiveClock } from "@/app/(tools)/canvas/lib/widget-use";
import { timesUp } from "@/lib/celebrate/chime";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardTimer } from "@/lib/stores/workspace-types";

const BOARD = "board-timer";
const RealDate = Date;
/** How far the board's clock runs ahead of the real one, ms. */
let shiftMs = 0;
class ShiftedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(RealDate.now() + shiftMs);
    else super(...(args as [number]));
  }
  static now(): number {
    return RealDate.now() + shiftMs;
  }
}

let restoreLayout: () => void;

function reset(objects: WhiteboardObject[]) {
  localStorage.clear();
  useBoardChromeStore.setState({ selectMore: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
}

beforeEach(() => {
  shiftMs = 0;
  globalThis.Date = ShiftedDate as unknown as DateConstructor;
  restoreLayout = stubBoardLayout();
  vi.mocked(timesUp).mockClear();
});

afterEach(() => {
  cleanup();
  globalThis.Date = RealDate;
  localStorage.clear();
  restoreLayout();
});

function UndoProbe() {
  const { canUndo } = useUndoAvailability(BOARD);
  return <span data-testid="can-undo">{String(canUndo)}</span>;
}

function renderBoard(objects: WhiteboardObject[]) {
  reset(objects);
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <UndoProbe />
    </BoardPortalHost>
  );
}

const timer = (extra: Partial<WhiteboardTimer> = {}) =>
  timerFixture({ id: "t1", boardId: BOARD, x: 100, y: 100, w: 140, h: 100, z: 1, ...extra });
const live = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
    (o) => o.id === "t1"
  ) as WhiteboardTimer;
const timerEl = () => document.querySelector('[data-canvas-object-id="t1"]') as HTMLElement;
const board = () => screen.getByRole("application");
const canUndo = () => screen.getByTestId("can-undo").textContent === "true";
const slot = () => screen.queryByTestId("board-status-slot");
const press = (name: string) => fireEvent.click(within(timerEl()).getByRole("button", { name }));

describe("lib/timer-clock", () => {
  const now = 1_000_000_000;
  const base = { durationSec: 300, running: false } as const;

  it("reads time's up from what's saved: stopped at zero, or running past its end", () => {
    expect(timerTimesUp({ ...base, remainingSec: 0 }, now)).toBe(true);
    expect(timerTimesUp({ ...base, remainingSec: 12 }, now)).toBe(false);
    expect(timerTimesUp(base, now)).toBe(false);
    const running = { ...base, running: true, startedAt: now - 300_000 };
    expect(timerTimesUp(running, now)).toBe(true);
    expect(timerTimesUp(running, now - 1)).toBe(false);
    expect(timerRemaining(running, now - 60_000)).toBe(60);
  });

  it("starts from where it paused, and again from its length once time's up", () => {
    expect(timerStart({ ...base, remainingSec: 120 }, now)).toEqual({
      running: true,
      startedAt: now - 180_000,
      remainingSec: 120,
    });
    expect(timerStart({ ...base, remainingSec: 0 }, now)).toMatchObject({ startedAt: now });
    expect(timerPause({ ...base, running: true, startedAt: now - 60_000 }, now)).toEqual({
      running: false,
      startedAt: undefined,
      remainingSec: 240,
    });
  });

  it("adds or takes a minute: its length before it starts, the time left after", () => {
    // Not started: the length (−1m never under a minute's worth).
    expect(timerAdd(base, 60, now)).toMatchObject({ durationSec: 360, remainingSec: 360 });
    expect(timerAdd(base, -60, now)).toMatchObject({ durationSec: 240 });
    expect(timerAdd({ ...base, durationSec: 60 }, -60, now)).toBeNull();
    // Paused: the time left.
    expect(timerAdd({ ...base, remainingSec: 90 }, 60, now)).toEqual({ remainingSec: 150 });
    expect(timerAdd({ ...base, remainingSec: 30 }, -60, now)).toEqual({ remainingSec: 0 });
    // Running: its start moves, so the end does.
    const running = { ...base, running: true, startedAt: now - 100_000 };
    const later = { ...running, ...timerAdd(running, 60, now) };
    expect(timerRemaining(later, now)).toBe(260);
    // Running, −1m in its last minute ends it: time's up.
    const last = { ...base, running: true, startedAt: now - 270_000 };
    expect(timerAdd(last, -60, now)).toEqual(TIMER_FINISHED);
    // Time's up: +1m runs it a minute more; −1m has nothing to take.
    const up = { ...base, remainingSec: 0 };
    const again = { ...up, ...timerAdd(up, 60, now) };
    expect(again.running).toBe(true);
    expect(timerRemaining(again, now)).toBe(60);
    expect(timerTimesUp(again, now)).toBe(false);
    expect(timerAdd(up, -60, now)).toBeNull();
  });

  it("carries a step's change onto a clock moved on since, running or stopped as it is", () => {
    // +1m at 3:00 left: its start a minute later.
    const at = now - 300_000;
    const before = { ...base, running: true, startedAt: at - 120_000 };
    const plus = { ...before, startedAt: at - 60_000 };
    // Nothing since: the same clock, which the step's undo puts back whole.
    expect(sameClock(plus, { ...plus, remainingSec: undefined })).toBe(true);
    expect(sameClock(plus, before)).toBe(false);
    // Paused since at 3:00: taken back, it's paused at 2:00.
    const paused = { ...base, remainingSec: 180 };
    expect(timerCarry(paused, plus, before, at, now)).toEqual({
      durationSec: 300,
      remainingSec: 120,
    });
    // Started again since, 1:30 left: it runs on with 0:30.
    const running = { ...base, running: true, startedAt: now - 210_000 };
    const carried = { ...running, ...timerCarry(running, plus, before, at, now) };
    expect(carried.running).toBe(true);
    expect(timerRemaining(carried, now)).toBe(30);
    // Taken under zero, a running one ends; time's up stays up.
    const last = { ...base, running: true, startedAt: now - 270_000 };
    expect(timerCarry(last, plus, before, at, now)).toEqual({
      durationSec: 300,
      ...TIMER_FINISHED,
    });
    expect(timerCarry({ ...base, remainingSec: 0 }, plus, before, at, now)).toEqual({
      durationSec: 300,
    });
    // A new length taken back: the old length, less what has run since.
    const ten = { ...base, durationSec: 600, remainingSec: 600 };
    const runningTen = { ...ten, running: true, startedAt: now - 30_000 };
    const back = { ...runningTen, ...timerCarry(runningTen, ten, base, at, now) };
    expect(back.durationSec).toBe(300);
    expect(timerRemaining(back, now)).toBe(270);
  });

  it("carries only the length where something since overtook the step's time, and never ends a later run", () => {
    const at = now - 300_000;
    const ten = { ...base, durationSec: 600, remainingSec: 600 };
    // A new length set at time's up, then started: taken back two minutes
    // on, the length goes back and what has run stays run (3:00 of 5:00).
    const finished = { ...base, remainingSec: 0 };
    const twoIn = { ...ten, running: true, startedAt: now - 120_000 };
    const undone = { ...twoIn, ...timerCarry(twoIn, ten, finished, at, now) };
    expect(undone).toMatchObject({ durationSec: 300, running: true });
    expect(timerRemaining(undone, now)).toBe(180);
    expect(timerTimesUp(undone, now)).toBe(false);
    // A Reset at time's up, then started: its undo leaves the run alone.
    const runningFive = { ...base, running: true, startedAt: now - 60_000, remainingSec: 300 };
    expect(timerCarry(runningFive, base, finished, at, now)).toEqual({
      durationSec: 300,
      startedAt: runningFive.startedAt,
    });
    // Run past the old length since: the undo never ends it, nor leaves
    // it less than a minute; paused, the same, and never time's up.
    const late = { ...ten, running: true, startedAt: now - 260_000 };
    const kept = { ...late, ...timerCarry(late, ten, finished, at, now) };
    expect(kept).toMatchObject({ durationSec: 300, running: true });
    expect(timerRemaining(kept, now)).toBe(60);
    expect(timerCarry({ ...ten, remainingSec: 200 }, ten, finished, at, now)).toEqual({
      durationSec: 300,
      remainingSec: 60,
    });
    // +1m at time's up ran out, then a Start filled it for the next round:
    // the minute is long gone, and the fresh run is left alone.
    const plusAtEnd = { ...base, running: true, startedAt: at - 240_000, remainingSec: 60 };
    const nextRound = { ...base, running: true, startedAt: now - 270_000, remainingSec: 300 };
    expect(timerCarry(nextRound, plusAtEnd, finished, at, now)).toEqual({
      durationSec: 300,
      startedAt: nextRound.startedAt,
    });
    // But taken back while that minute still runs (paused and on again
    // since), it ends as it was: time's up.
    const onAgain = { ...base, running: true, startedAt: now - 270_000, remainingSec: 40 };
    expect(timerCarry(onAgain, plusAtEnd, finished, at, now)).toEqual({
      durationSec: 300,
      ...TIMER_FINISHED,
    });
    // Someone set another length since: theirs stays, and so does its run.
    const theirs = { ...base, running: true, startedAt: now - 10_000, remainingSec: 300 };
    expect(timerCarry(theirs, ten, base, at, now)).toEqual({
      durationSec: 300,
      startedAt: theirs.startedAt,
    });
  });

  it("takes back a mistaken Reset or length on a part-run clock, and a redo puts back what the undo took", () => {
    const at = now - 300_000;
    const ten = { ...base, durationSec: 600, remainingSec: 600 };
    // 1:00 left, Reset by mistake, started again: Cmd+Z 10 s on gives
    // back the minute it had, less the 10 s, kept to a minute at least.
    const oneLeft = { ...base, running: true, startedAt: at - 240_000, remainingSec: 300 };
    const reset = { ...base, remainingSec: 300 };
    const restarted = { ...base, running: true, startedAt: now - 10_000, remainingSec: 300 };
    const back = { ...restarted, ...timerCarry(restarted, reset, oneLeft, at, now) };
    expect(back.running).toBe(true);
    expect(timerRemaining(back, now)).toBe(60);
    // Paused at 2:00, Reset, started, paused at 4:00: Cmd+Z gives 1:00.
    const pausedTwo = { ...base, remainingSec: 120 };
    expect(timerCarry({ ...base, remainingSec: 240 }, reset, pausedTwo, at, now)).toEqual({
      durationSec: 300,
      remainingSec: 60,
    });
    // A redo after the undo and a Pause: the undo's change, backwards.
    // The undo left 3:00 of 5:00 where it had 8:00 of 10:00; paused
    // since at 2:50, the redo gives 7:50 of 10:00.
    const undoAt = now - 20_000;
    const undoLeft = { ...base, running: true, startedAt: undoAt - 120_000, remainingSec: 300 };
    const beforeUndo = { ...ten, running: true, startedAt: undoAt - 120_000, remainingSec: 600 };
    const pausedSince = { ...base, remainingSec: 170 };
    expect(timerCarry(pausedSince, undoLeft, beforeUndo, undoAt, now)).toEqual({
      durationSec: 600,
      remainingSec: 470,
    });
  });

  it("reads a typed length as minutes, m:ss or h:mm:ss, and writes m:ss", () => {
    expect(parseClock("7")).toBe(420);
    expect(parseClock(" 7:30 ")).toBe(450);
    expect(parseClock("90:00")).toBe(5400);
    expect(parseClock("1:30:00")).toBe(5400);
    for (const bad of ["", "0", "0:00", "7:75", "abc", "25:00:00"]) {
      expect(parseClock(bad)).toBeNull();
    }
    expect(formatClock(450)).toBe("7:30");
    expect(formatClock(59.9)).toBe("0:59");
  });
});

describe("lib/widget-use", () => {
  it("lets a locked timer or vote take only its use", () => {
    const t = timer({ locked: true });
    expect(
      patchForUse(t, { running: true, x: 400, label: "x" } as Partial<WhiteboardObject>)
    ).toEqual({
      running: true,
    });
    expect(patchForUse(t, { x: 400 })).toBeNull();
    expect(isClockPatch(t, { running: true, startedAt: 1 } as Partial<WhiteboardObject>)).toBe(
      true
    );
    expect(isClockPatch(t, { running: true, label: "x" } as Partial<WhiteboardObject>)).toBe(false);
  });

  it("keeps a timer's clock live through an undo or redo step", () => {
    const before = timer({ label: "Old", running: false, remainingSec: 300 });
    const now = timer({ label: "New", running: true, startedAt: 123, remainingSec: 300 });
    expect(withLiveClock(before, now)).toMatchObject({
      label: "Old",
      running: true,
      startedAt: 123,
    });
    // A clock field the live timer doesn't have goes from the copy too.
    const paused = withLiveClock(timer({ running: true, startedAt: 5 }), timer({ running: false }));
    expect("startedAt" in paused).toBe(false);
  });
});

describe("a timer on the board", () => {
  it("stays red at time's up, as saved, for anyone who opens the board, and rings nothing", () => {
    renderBoard([timer({ label: "Retro", remainingSec: 0 })]);
    expect(timerEl()).toHaveAttribute("data-times-up");
    expect(timerEl()).toHaveTextContent("Time’s up");
    // +1m takes Start's place; Reset stays.
    expect(within(timerEl()).getByRole("button", { name: "Add a minute" })).toBeInTheDocument();
    expect(within(timerEl()).queryByRole("button", { name: "Start timer" })).toBeNull();
    expect(within(timerEl()).getByRole("button", { name: "Reset timer" })).toBeInTheDocument();
    expect(timesUp).not.toHaveBeenCalled();
    expect(slot()).toBeNull();
  });

  it("never rings for a run that ended before the board opened", async () => {
    const now = Date.now();
    renderBoard([timer({ running: true, startedAt: now - 400_000 })]);
    expect(timerEl()).toHaveAttribute("data-times-up");
    // The first board to see it over saves it so.
    await waitFor(() => expect(live()).toMatchObject({ running: false, remainingSec: 0 }));
    expect(timesUp).not.toHaveBeenCalled();
    expect(timerEl()).toHaveAttribute("data-times-up");
  });

  it("rings once as its time runs out, says so in the status, and stays red", async () => {
    const now = Date.now();
    // A minute and a half left.
    renderBoard([timer({ label: "Retro", running: true, startedAt: now - 210_000 })]);
    expect(timerEl()).not.toHaveAttribute("data-times-up");
    // The board's clock runs on past its end.
    shiftMs = 91_000;
    await waitFor(() => expect(timesUp).toHaveBeenCalledTimes(1));
    expect(timesUp).toHaveBeenCalledWith({ title: "Time's up · Retro" });
    await waitFor(() => expect(live()).toMatchObject({ running: false, remainingSec: 0 }));
    expect(timerEl()).toHaveAttribute("data-times-up");
    expect(slot()).toHaveTextContent("Time's up · Retro");
    expect(board().querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain(
      "Time's up: Retro"
    );
    // Saved finished, and seen again: still the one ring.
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject(stickyFixture({ id: "s1", boardId: BOARD, x: 600, y: 400, z: 2 }));
    });
    expect(timesUp).toHaveBeenCalledTimes(1);
  });

  it("rings as a peer saves it finished, if that comes first", () => {
    const now = Date.now();
    renderBoard([timer({ running: true, startedAt: now - 100_000 })]);
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 });
    });
    expect(timesUp).toHaveBeenCalledTimes(1);
    expect(timesUp).toHaveBeenCalledWith({ title: "Time's up" });
  });

  it("chimes only with the chime on: timesUp reads the shared setting", () => {
    // The board passes no sound of its own: off unless turned on.
    expect(useAlarmPrefs.getState().sound).toBe(false);
    renderBoard([timer({ running: true, startedAt: Date.now() - 100_000 })]);
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 });
    });
    expect(vi.mocked(timesUp).mock.calls[0][0]).not.toHaveProperty("sound");
  });

  it("+1m runs it a minute more, from the widget or the status slot", () => {
    renderBoard([timer({ label: "Retro", running: true, startedAt: Date.now() - 100_000 })]);
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 });
    });
    expect(slot()).toHaveTextContent("Time's up · Retro");
    fireEvent.click(within(slot()!).getByRole("button", { name: "+1m, add a minute" }));
    expect(live().running).toBe(true);
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(60);
    expect(timerEl()).not.toHaveAttribute("data-times-up");
    expect(slot()).toBeNull();
    cleanup();
    vi.mocked(timesUp).mockClear();

    renderBoard([timer({ remainingSec: 0 })]);
    press("Add a minute");
    expect(live().running).toBe(true);
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(60);
    expect(timesUp).not.toHaveBeenCalled();
  });

  it("takes the connector banner's place while it says time's up, and gives it back", () => {
    renderBoard([timer({ label: "Retro", running: true, startedAt: Date.now() - 100_000 })]);
    act(() => useCanvasStore.getState().setTool("connector"));
    expect(screen.getByTestId("connector-banner")).toBeInTheDocument();
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 });
    });
    // One pill at the bottom centre, not two over each other.
    expect(slot()).toHaveTextContent("Time's up · Retro");
    expect(screen.queryByTestId("connector-banner")).toBeNull();
    fireEvent.click(within(slot()!).getByRole("button", { name: "+1m, add a minute" }));
    expect(slot()).toBeNull();
    expect(screen.getByTestId("connector-banner")).toBeInTheDocument();
  });

  it("goes back to its length with Reset, and the red goes", () => {
    renderBoard([timer({ remainingSec: 0 })]);
    press("Reset timer");
    expect(live()).toMatchObject({ running: false, remainingSec: 300 });
    expect(timerEl()).not.toHaveAttribute("data-times-up");
    expect(timerEl()).toHaveTextContent("5:00");
  });

  it("still starts, pauses and resets when locked; nothing else of it changes", () => {
    renderBoard([timer({ locked: true })]);
    press("Start timer");
    expect(live().running).toBe(true);
    press("Pause timer");
    expect(live().running).toBe(false);
    press("Reset timer");
    expect(live().remainingSec).toBe(300);
    expect(live()).toMatchObject({ x: 100, y: 100, locked: true });
  });

  it("a locked running timer still takes +1m and a new length from its bar, and nothing else", () => {
    const startedAt = Date.now() - 60_000;
    renderBoard([timer({ locked: true, running: true, startedAt })]);
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    // Locked: the notice, and the clock's controls with it.
    expect(screen.getByRole("group", { name: "Locked" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+1m, add a minute" }));
    expect(live()).toMatchObject({ running: true, locked: true, x: 100, y: 100 });
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(300);
    const length = screen.getByRole("textbox", { name: /^Timer length/ });
    fireEvent.change(length, { target: { value: "10" } });
    fireEvent.keyDown(length, { key: "Enter" });
    expect(live()).toMatchObject({ durationSec: 600, running: false, locked: true });
    // Its undo puts the clock back, and leaves it locked.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ durationSec: 300, running: true, locked: true });
  });

  it("puts a locked timer's clock on the bar for an editor, not a viewer", () => {
    const locked = timer({ locked: true });
    expect(planSections([locked]).bar.map((d) => d.id)).toContain("timer");
    expect(planSections([locked], { mode: "readOnly" }).bar.map((d) => d.id)).not.toContain(
      "timer"
    );
    // With an unlocked sticky, the locked timer's clock still shows.
    const mixed = planSections([locked, stickyFixture()]);
    expect(mixed.bar.map((d) => d.id)).toContain("timer");
    expect(mixed.usableSel.timers).toEqual([locked]);
    expect(mixed.sel.timers).toEqual([]);
  });

  it("adds no undo step as it starts and pauses, and Cmd+Z never stops it", () => {
    renderBoard([timer()]);
    press("Start timer");
    expect(live().running).toBe(true);
    expect(canUndo()).toBe(false);
    press("Pause timer");
    expect(canUndo()).toBe(false);
    // A move is an edit: a step, recorded while the timer is stopped.
    fireEvent(timerEl(), pointerAt("pointerdown", "mouse", 120, 120));
    fireEvent(board(), pointerAt("pointermove", "mouse", 160, 120));
    fireEvent(board(), pointerAt("pointermove", "mouse", 220, 120));
    fireEvent(board(), pointerAt("pointerup", "mouse", 220, 120));
    expect(live().x).toBe(200);
    expect(canUndo()).toBe(true);
    press("Start timer");
    const startedAt = live().startedAt;
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    // The move goes back; the countdown, started after it, runs on.
    expect(live().x).toBe(100);
    expect(live()).toMatchObject({ running: true, startedAt });
    // And on through its redo.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true, shiftKey: true });
    expect(live().x).toBe(200);
    expect(live()).toMatchObject({ running: true, startedAt });
  });

  it("takes a Reset as an undo step: Cmd+Z brings the running countdown back", () => {
    const startedAt = Date.now() - 60_000;
    renderBoard([timer({ running: true, startedAt })]);
    press("Reset timer");
    expect(live()).toMatchObject({ running: false, remainingSec: 300 });
    expect(canUndo()).toBe(true);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ running: true, startedAt });
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true, shiftKey: true });
    expect(live()).toMatchObject({ running: false, remainingSec: 300 });
  });

  it("takes back only a step's own minute once it's been paused since: Cmd+Z never runs it", () => {
    // 5:00, started two minutes ago: 3:00 left, and +1m makes it 4:00.
    renderBoard([timer({ running: true, startedAt: Date.now() - 120_000 })]);
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    fireEvent.click(screen.getByRole("button", { name: "+1m, add a minute" }));
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(240);
    shiftMs = 60_000;
    press("Pause timer");
    expect(live().running).toBe(false);
    expect(Math.round(live().remainingSec!)).toBe(180);
    // Five minutes on, Cmd+Z takes the minute back: paused at 2:00.
    shiftMs = 360_000;
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ running: false, durationSec: 300 });
    expect(Math.round(live().remainingSec!)).toBe(120);
    expect(timerEl()).not.toHaveAttribute("data-times-up");
    // Its redo gives it again, still paused.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true, shiftKey: true });
    expect(live().running).toBe(false);
    expect(Math.round(live().remainingSec!)).toBe(180);
  });

  it("keeps a countdown started after a new length running through that length's Cmd+Z", () => {
    renderBoard([timer()]);
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    const length = screen.getByRole("textbox", { name: /^Timer length/ });
    fireEvent.change(length, { target: { value: "10" } });
    fireEvent.keyDown(length, { key: "Enter" });
    press("Start timer");
    shiftMs = 30_000;
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    // Its old length, less the 30 s it has run since; still running.
    expect(live()).toMatchObject({ durationSec: 300, running: true });
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(270);
  });

  it("keeps a run started after time's up and a new length going through that length's Cmd+Z", () => {
    renderBoard([timer({ remainingSec: 0 })]);
    expect(timerEl()).toHaveAttribute("data-times-up");
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    const length = screen.getByRole("textbox", { name: /^Timer length/ });
    fireEvent.change(length, { target: { value: "10" } });
    fireEvent.keyDown(length, { key: "Enter" });
    press("Start timer");
    shiftMs = 120_000;
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    // Back to 5:00, two minutes of it run: 3:00 left, and still going.
    expect(live()).toMatchObject({ durationSec: 300, running: true });
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(180);
    expect(timerEl()).not.toHaveAttribute("data-times-up");
  });

  it("keeps a run started after time's up and a Reset going through that Reset's Cmd+Z", () => {
    renderBoard([timer({ remainingSec: 0 })]);
    press("Reset timer");
    expect(live()).toMatchObject({ running: false, remainingSec: 300 });
    press("Start timer");
    const startedAt = live().startedAt;
    shiftMs = 60_000;
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ durationSec: 300, running: true, startedAt });
    expect(timerEl()).not.toHaveAttribute("data-times-up");
  });

  it("leaves time's up as it is when a step's Cmd+Z comes after the end", () => {
    // 0:30 left, +1m: 1:30; then it runs out, saved finished.
    renderBoard([timer({ running: true, startedAt: Date.now() - 270_000 })]);
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    fireEvent.click(screen.getByRole("button", { name: "+1m, add a minute" }));
    shiftMs = 100_000;
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 });
    });
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ running: false, remainingSec: 0, durationSec: 300 });
    expect(timerEl()).toHaveAttribute("data-times-up");
  });

  it("sets a typed length from the bar, and each length and ±1m there is an undo step", () => {
    renderBoard([timer()]);
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    const length = screen.getByRole("textbox", { name: /^Timer length/ });
    expect(length).toHaveValue("5:00");
    // A phone's keyboard with a ":" in it, not the number pad.
    expect(length).toHaveAttribute("inputmode", "text");
    // Each step's name starts with what it shows.
    expect(screen.getByRole("button", { name: /^\+1m\b/ })).toHaveTextContent("+1m");
    expect(screen.getByRole("button", { name: /^−1m\b/ })).toHaveTextContent("−1m");
    fireEvent.change(length, { target: { value: "7:30" } });
    fireEvent.keyDown(length, { key: "Enter" });
    expect(live()).toMatchObject({ durationSec: 450, remainingSec: 450, running: false });
    fireEvent.click(screen.getByRole("button", { name: "+1m, add a minute" }));
    expect(live().durationSec).toBe(510);
    fireEvent.click(screen.getByRole("button", { name: "−1m, take a minute off" }));
    expect(live().durationSec).toBe(450);
    // Something it can't read puts back what the timer has.
    fireEvent.change(length, { target: { value: "soon" } });
    fireEvent.blur(length);
    expect(length).toHaveValue("7:30");
    expect(live().durationSec).toBe(450);
    // Cmd+Z takes them back one by one, the clock with them.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live().durationSec).toBe(510);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live().durationSec).toBe(450);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(live()).toMatchObject({ durationSec: 300, running: false });
    expect(timerRemaining(live(), Date.now())).toBe(300);
    expect(canUndo()).toBe(false);
  });
});

describe("the timer's bar", () => {
  it("keeps the chime off until it's turned on, in this browser", () => {
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={[timer()]}
          selectionBbox={{ x: 100, y: 200, w: 140, h: 100 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={vi.fn()}
        />
      </BoardPortalHost>
    );
    const chime = screen.getByRole("button", { name: "Chime when time is up" });
    expect(chime).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chime);
    expect(useAlarmPrefs.getState().sound).toBe(true);
    expect(chime).toHaveAttribute("aria-pressed", "true");
    act(() => useAlarmPrefs.getState().setSound(false));
  });
});
