"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { Pause, Play, Square, type LucideIcon } from "lucide-react";
import { MiniDial } from "@/components/ink/mini-dial";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { SESSION_TIMER_STEP_MS, formatTimerLeft } from "@/lib/whiteboard/session-timer";
import { BOARD_Z } from "../lib/layers";
import { SESSION_TIMER_ADD_NAME } from "../lib/pick-status";
import { BOARD_PANEL_ATTR } from "../hooks/use-tab-navigation";
import { useStageChromeInsets } from "../hooks/use-stage-chrome-insets";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { BOARD_PAPER, PILL_CORNERS } from "./bar-parts";
import { PRESENCE_CLUSTER_ATTR } from "./canvas-overlays";
import { SIDE_SHEET_SELECTOR } from "./canvas-sheet";
import {
  nudgeBoardTimer,
  pauseBoardTimer,
  resumeBoardTimer,
  stopBoardTimer,
  useBoardTimer,
  useTimerLeft,
} from "../hooks/use-session-timer";

/** The pill's gap under the stage's top chrome, and its top with none (the guest board's), px. */
const PILL_GAP = 8;
const PILL_TOP_MIN = 12;

/**
 * On the board while the pill is up: how far down it reaches, px. The
 * first-visit touch tips stand under it (canvas-touch-tips).
 */
export const SESSION_TIMER_END_VAR = "--session-timer-end";

/** A box in the board, px from its top left. */
export interface BoardBox {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The pill's top in the board, px: under top chrome reaching `chromeTop`
 * px in, and under the presence cluster (`cluster`, as placed) where the
 * pill (`pill`, as placed: its left, right and height hold whatever its
 * top) would cross it. That's the guest board's top row, with no toolbar
 * over it: there the cluster stands at the top right, and on a phone a
 * centred pill would cover the chips that follow the facilitator. So too
 * under the Find bar's field row (`findBar`, as placed), a layer over the
 * board: at about 1024 px, beside an open panel, it stands left of the
 * panel at the pill's row (find-bar's findBarPlace), over the room the
 * pill is centred in (sessionTimerPillAside). Under the lower of the two
 * where it would cross both.
 */
export function sessionTimerPillTop(
  chromeTop: number,
  pill: BoardBox | null = null,
  cluster: BoardBox | null = null,
  findBar: BoardBox | null = null
): number {
  let top = Math.max(PILL_TOP_MIN, Math.round(chromeTop) + PILL_GAP);
  if (!pill) return top;
  const height = pill.bottom - pill.top;
  const over = [cluster, findBar]
    .filter((b): b is BoardBox => b !== null)
    .sort((a, b) => a.top - b.top);
  for (const b of over) {
    const crosses =
      pill.left < b.right + PILL_GAP &&
      pill.right > b.left - PILL_GAP &&
      b.top < top + height &&
      b.bottom > top;
    if (crosses) top = Math.round(b.bottom) + PILL_GAP;
  }
  return top;
}

/** Which side of the pill a facilitator's controls hang. */
export type ControlsSide = "right" | "left";

/** The pill's box (`pill`) with its controls, `width` px wide, hung on `side`. */
function withControls(pill: BoardBox, width: number, side: ControlsSide): BoardBox {
  return side === "right"
    ? { ...pill, right: pill.right + width }
    : { ...pill, left: pill.left - width };
}

/**
 * The side of the pill (`pill`, as placed, at `top`) a facilitator's
 * controls hang, `width` px wide with their gap: its right, unless there
 * they'd meet something at the board's top that the left keeps clear of.
 * That's the Find bar, in the stage's top right corner over the board at
 * the pill's height (on a 1024 px board it reaches past the pill's right
 * edge), and the guest board's presence chips (`avoid`). The left keeps
 * right of the tool rail, reaching `leftEdge` px in.
 */
export function sessionTimerControlsSide(
  top: number,
  pill: BoardBox,
  width: number,
  avoid: readonly (BoardBox | null)[],
  leftEdge = 0
): ControlsSide {
  const height = pill.bottom - pill.top;
  const meets = (b: BoardBox) =>
    avoid.some(
      (a) =>
        !!a &&
        b.left < a.right + PILL_GAP &&
        b.right > a.left - PILL_GAP &&
        a.top < top + height &&
        a.bottom > top
    );
  const right = { left: pill.right, right: pill.right + width, top, bottom: top + height };
  if (!meets(right)) return "right";
  const left = { left: pill.left - width, right: pill.left, top, bottom: top + height };
  return left.left >= leftEdge + PILL_GAP && !meets(left) ? "left" : "right";
}

/** How far the room the pill is centred in keeps in from the board's left and right edges, px. */
export interface PillAside {
  left: number;
  right: number;
}

export const NO_ASIDE: PillAside = { left: 0, right: 0 };

/** The narrowest room beside a sheet worth centring in, px; less, and the board's centre it is. */
export const PILL_ASIDE_MIN_W = 160;

/**
 * The room the pill is centred in on a board `width` px wide, its row at
 * `top`, `height` tall: the board, less the side sheets (`sheets`, as
 * placed in the board) that stand over that row, each with a gap, on the
 * side of the board's middle it stands on. A panel on the right (the
 * session timer's, the dot vote's, private writing's, at about 1024 px
 * wide) would otherwise have the pill and its controls under it, as the
 * sheets are a layer over the whole board. Null boxes count for nothing;
 * a room narrower than PILL_ASIDE_MIN_W counts none of them.
 */
export function sessionTimerPillAside(
  width: number,
  top: number,
  height: number,
  sheets: readonly (BoardBox | null)[]
): PillAside {
  let left = 0;
  let right = 0;
  for (const s of sheets) {
    if (!s || s.right <= 0 || s.left >= width) continue;
    if (s.bottom <= top || s.top >= top + height) continue;
    if ((s.left + s.right) / 2 >= width / 2) right = Math.max(right, width - s.left + PILL_GAP);
    else left = Math.max(left, s.right + PILL_GAP);
  }
  if (left === 0 && right === 0) return NO_ASIDE;
  if (width - left - right < PILL_ASIDE_MIN_W) return NO_ASIDE;
  return { left: Math.round(left), right: Math.round(right) };
}

/** The pill's height before it's measured, px (its min-h-8). */
const PILL_MIN_H = 32;

/**
 * The Find bar's field row (find-bar), out in the stage beside the board:
 * the bar less the results list a query opens under it. That list, up to
 * 220 px, grows and shrinks with each keystroke; stepping under it, the
 * pill would drop into the board's middle, over the hit Find centres
 * there. It's a layer over the board while it's open, as any menu.
 */
const FIND_FIELD_SELECTOR = "[data-find-bar] [data-find-bar-field]";

/**
 * The pill's top while it's `shown` (sessionTimerPillTop), and the side
 * its controls (`controlsRef`: a facilitator's, laid out even while
 * hidden, so measured as they'll show) hang on (sessionTimerControlsSide),
 * the pill stepping under the presence cluster or the Find bar's field
 * row where it or its controls would still cross one. Kept current as the
 * chrome over the board changes (useStageChromeInsets), the pill, its
 * controls or the board changes size, the presence cluster comes, goes or
 * changes size (a teammate joining or leaving), and the Find bar opens,
 * closes or its field row changes size (its buttons wrapping under the
 * field beside a sheet), never as its results come and go.
 * Neither moves as the controls show, so the face stays where a pointer
 * found it. With it, the room it's centred in (sessionTimerPillAside),
 * kept current as the board's one sheet opens, closes, moves (a landscape
 * phone's side sheet goes to the side away from Amr) or changes size, as
 * the Find bar's place is (find-bar); measured again once the pill has
 * moved into it, for its controls' side.
 */
function usePillPlace(
  viewportRef: RefObject<HTMLElement | null>,
  pillRef: RefObject<HTMLElement | null>,
  controlsRef: RefObject<HTMLElement | null>,
  shown: boolean,
  facilitator: boolean
): { top: number; side: ControlsSide; aside: PillAside } {
  const chrome = useStageChromeInsets(viewportRef, shown);
  const sheet = useBoardChromeStore((s) => s.sheet);
  const dockColumn = useBoardChromeStore((s) => s.dockColumn);
  const [place, setPlace] = useState<{ top: number; side: ControlsSide; aside: PillAside }>(() => ({
    top: sessionTimerPillTop(0),
    side: "right",
    aside: NO_ASIDE,
  }));
  const { left: asideLeft, right: asideRight } = place.aside;
  // After layout, as the chrome's measure: a board mounting with a run on
  // has its ref only once its children's layout effects have run.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!shown || !viewport) return;
    const stage = viewport.parentElement;
    let cluster: HTMLElement | null = null;
    let findBar: HTMLElement | null = null;
    let end = "";
    // Out in the board's portal host, a layer over the whole page.
    const sheetEls = Array.from(document.querySelectorAll<HTMLElement>(SIDE_SHEET_SELECTOR));
    const measure = () => {
      const board = viewport.getBoundingClientRect();
      const inBoard = (el: HTMLElement | null): BoardBox | null => {
        const r = el?.getBoundingClientRect();
        // Hidden by CSS (a compact /canvas board's cluster): nothing there.
        if (!r || r.width <= 0 || r.height <= 0) return null;
        return {
          top: r.top - board.top,
          right: r.right - board.left,
          bottom: r.bottom - board.top,
          left: r.left - board.left,
        };
      };
      const pill = inBoard(pillRef.current);
      const clusterBox = inBoard(cluster);
      const findBox = inBoard(findBar);
      const sheets = sheetEls.map(inBoard);
      const rowTop = sessionTimerPillTop(chrome.top);
      const aside = sessionTimerPillAside(
        board.width,
        rowTop,
        pill ? pill.bottom - pill.top : PILL_MIN_H,
        sheets
      );
      // None on a compact board (its controls are in the sheet) or for a guest.
      const width = controlsRef.current?.getBoundingClientRect().width ?? 0;
      const side =
        pill && width > 0
          ? sessionTimerControlsSide(
              rowTop,
              pill,
              width,
              [findBox, clusterBox, ...sheets],
              chrome.left
            )
          : "right";
      const reach = pill && width > 0 ? withControls(pill, width, side) : pill;
      const top = sessionTimerPillTop(chrome.top, reach, clusterBox, findBox);
      const reaches = `${Math.round(top + (pill ? pill.bottom - pill.top : PILL_MIN_H))}px`;
      if (reaches !== end) viewport.style.setProperty(SESSION_TIMER_END_VAR, reaches);
      end = reaches;
      setPlace((prev) =>
        prev.top === top &&
        prev.side === side &&
        prev.aside.left === aside.left &&
        prev.aside.right === aside.right
          ? prev
          : { top, side, aside }
      );
    };
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    const follow = (prev: HTMLElement | null, found: HTMLElement | null) => {
      if (found === prev) return prev;
      if (prev) resize?.unobserve(prev);
      if (found) resize?.observe(found);
      return found;
    };
    const find = () => {
      cluster = follow(cluster, viewport.querySelector<HTMLElement>(`[${PRESENCE_CLUSTER_ATTR}]`));
      findBar = follow(findBar, stage?.querySelector<HTMLElement>(FIND_FIELD_SELECTOR) ?? null);
    };
    // The cluster is one of the board's own children, there while anyone
    // else is; the Find bar is one of the stage's, while it's open.
    const changes = new MutationObserver(() => {
      find();
      measure();
    });
    changes.observe(viewport, { childList: true });
    if (stage) changes.observe(stage, { childList: true });
    resize?.observe(viewport);
    if (pillRef.current) resize?.observe(pillRef.current);
    if (controlsRef.current) resize?.observe(controlsRef.current);
    sheetEls.forEach((el) => resize?.observe(el));
    // A side sheet slides in with a transform, which no ResizeObserver
    // sees: its end puts the pill beside the sheet at rest.
    const settle = (e: Event) => {
      if (e.target === e.currentTarget) measure();
    };
    for (const el of sheetEls) {
      el.addEventListener("animationend", settle);
      el.addEventListener("transitionend", settle);
    }
    find();
    measure();
    return () => {
      resize?.disconnect();
      changes.disconnect();
      viewport.style.removeProperty(SESSION_TIMER_END_VAR);
      for (const el of sheetEls) {
        el.removeEventListener("animationend", settle);
        el.removeEventListener("transitionend", settle);
      }
    };
    // `facilitator`: the controls come or go with the role. `sheet`
    // and `dockColumn`: a sheet opens, closes or changes side.
    // The aside: the pill has moved, and its controls' side is measured
    // where it now stands.
  }, [
    viewportRef,
    pillRef,
    controlsRef,
    shown,
    facilitator,
    chrome.top,
    chrome.left,
    sheet,
    dockColumn,
    asideLeft,
    asideRight,
  ]);
  return place;
}

/**
 * Centred under the board's top chrome, as wide as it says: up to the
 * board less a margin (SESSION_TIMER_PILL_MAX), a facilitator's less the
 * room its controls take beside it; on a compact board as below. Beside
 * an open side sheet, centred in the room the sheet leaves (its inline
 * left and right, sessionTimerPillAside), each cap less the room the
 * sheet takes (SESSION_TIMER_ASIDE_VAR), as a percentage is still the
 * whole board's.
 */
export const SESSION_TIMER_PILL_PLACE = "absolute inset-x-0 mx-auto w-max";

/** On the pill beside an open side sheet: the room it takes from the board, px. */
export const SESSION_TIMER_ASIDE_VAR = "--session-timer-aside";

/**
 * On a compact board held upright: the board under its top bar, less its
 * margins. Amr stands in his top band above the board there, or down in
 * a bottom corner, never beside the pill; its controls are in the sheet.
 * Important: the facilitator's touch cap below sets the same property.
 */
export const SESSION_TIMER_PILL_COMPACT =
  "compact-board:!max-w-[calc(100%-1rem-var(--session-timer-aside,0px))]";

/**
 * On a compact board held sideways (its dock a column: the chrome store's
 * dockColumn): no wider than the room between the bottom row's ends, kept
 * the same on both sides (the larger of the two), so it stays centred and
 * clear of the dock's column.
 */
export const SESSION_TIMER_PILL_BESIDE_AMR =
  "compact-board:!max-w-[calc(100%-2*max(var(--board-row-left,0.5rem),var(--board-row-right,0.5rem))-var(--session-timer-aside,0px))]";

/** Everyone else's pill: up to the board less a margin. */
export const SESSION_TIMER_PILL_MAX = "max-w-[calc(100%-1.5rem-var(--session-timer-aside,0px))]";

/**
 * A facilitator's: its controls hang off its right edge, or its left
 * (about 9rem with a mouse, 12.5rem at 44 px on touch), so a pill
 * centred on the board keeps that room on both sides, and they stay on
 * the board.
 */
export const SESSION_TIMER_PILL_MAX_WITH_CONTROLS =
  "max-w-[max(8rem,calc(100%-19.5rem-var(--session-timer-aside,0px)))] pointer-coarse:max-w-[max(8rem,calc(100%-26.5rem-var(--session-timer-aside,0px)))]";

/**
 * Marks the pill, for what else would stand at the board's top centre
 * (an open mic's Listening pill, voice-input-button) to stand under it.
 */
export const SESSION_TIMER_PILL_ATTR = "data-session-timer-pill";

/** -1m's name, said out in full after what it shows (WCAG 2.5.3), as +1m's is. */
export const SESSION_TIMER_TAKE_NAME = "−1m, take a minute off the session timer";

/** A facilitator's control on the pill: 28 px with a mouse, 44 px on touch. */
const CONTROL =
  "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-full px-1.5 font-mono text-xs transition-colors hover:bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-accent aria-disabled:opacity-40 aria-disabled:hover:bg-transparent motion-reduce:transition-none pointer-coarse:min-h-11 pointer-coarse:min-w-11";

function Control({
  name,
  icon: Icon,
  text,
  onClick,
  off,
}: {
  name: string;
  icon?: LucideIcon;
  text?: string;
  onClick: () => void;
  /**
   * Nothing to do now (Pause and -1m once its time is up): said so, and
   * dimmed, but never disabled or taken away, so focus on it stays.
   */
  off?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-disabled={off || undefined}
      // A mouse's press leaves focus on the board, as the toolbar's do: the
      // controls fold away as the pointer leaves.
      onMouseDown={keepBoardFocus}
      onClick={off ? undefined : onClick}
      className={CONTROL}
    >
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {text}
    </button>
  );
}

/**
 * The timer's own dial: the slice of it that's left, two bars on its face
 * while it's paused, and ringing once its time is up. The digits beside it
 * are the timer.
 */
function PillDial({ left, up, paused }: { left: number; up: boolean; paused: boolean }) {
  return (
    <span className="relative -my-0.5 -ml-1.5 shrink-0" aria-hidden="true">
      <MiniDial
        left={left}
        over={up}
        paused={paused}
        color={up ? "var(--danger)" : undefined}
        className="h-6 w-6 pointer-coarse:h-7 pointer-coarse:w-7"
      />
      {up && (
        <svg
          viewBox="0 0 40 42"
          className="absolute inset-0 h-full w-full overflow-visible fill-none stroke-current"
          strokeWidth={3}
          strokeLinecap="round"
          focusable="false"
        >
          <path d="M8.6 5.4Q4.6 7.6 2.6 11.4M4 0.6Q-0.8 3 -3.2 7.6M36.4 14.4Q35 10.6 33.8 9" />
        </svg>
      )}
    </span>
  );
}

/**
 * The board's session timer (Canvas round 2, PR 14), top centre of the
 * board for everyone on it, guests included: a dial, the time left and
 * what it times ("4:32 · Silent writing"), in tabular figures so the line
 * doesn't jiggle as it counts. Rendered in the board (WhiteboardCanvas),
 * under the stage's top chrome as measured (the top bars and its
 * tag row; a compact board's top bar, under Amr's band when he's docked
 * at the top; nothing on the guest board, where it steps under the
 * presence chips instead if it would cross them), well clear of the
 * status slot at the bottom.
 *
 * Its time up, it turns red ("Time's up · Silent writing") and stays red
 * until a facilitator stops it or gives it a minute more.
 *
 * A facilitator's pill is a button that opens the timer's sheet
 * (session-timer-sheet: a new run, and the controls at 44 px), with
 * Pause (or Resume), -1m, +1m and Stop beside it as the pointer rests on
 * it or focus comes into it (Tab, natively: BOARD_PANEL_ATTR), and always
 * while its time is up. They hang off its right edge (its left where the
 * Find bar or the presence chips are on its right), out of its width:
 * in it, they'd widen the centred pill both ways as they came and slide
 * Pause or -1m under a pointer on its way to the face. A compact board
 * keeps them to the sheet, a tap on the pill away. Everyone else's pill
 * is the time alone.
 *
 * Colours only from the theme; its one transition is the red coming and
 * going, off with reduced motion.
 */
export function SessionTimerPill({
  boardId,
  viewportRef,
  facilitator,
  onOpen,
}: {
  boardId: string;
  viewportRef: RefObject<HTMLElement | null>;
  /** This client runs the board: the controls. */
  facilitator: boolean;
  /** Opens the timer's sheet (a facilitator's pill is its button). */
  onOpen: () => void;
}) {
  const t = useBoardTimer(boardId);
  const leftMs = useTimerLeft(t?.anchor ?? null);
  const shown = t !== null;
  // The board decides, as the dock and the sheets do: wider than tall.
  const sideways = useBoardChromeStore((s) => s.dockColumn);
  const pillRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const { top, side, aside } = usePillPlace(viewportRef, pillRef, controlsRef, shown, facilitator);
  // Beside an open side sheet: centred in the room it leaves (inline
  // left and right outrank inset-x-0), its caps less what it takes.
  const beside: CSSProperties | null =
    aside.left > 0 || aside.right > 0
      ? ({
          left: aside.left,
          right: aside.right,
          [SESSION_TIMER_ASIDE_VAR]: `${aside.left + aside.right}px`,
        } as CSSProperties)
      : null;
  // Focus came into the pill (Tab, a screen reader) and hasn't gone on
  // elsewhere. If the pill goes with it there (Stop, here or by another
  // facilitator), focus goes to the board, as the status slot hands it,
  // not to <body>, where the board's keys don't work.
  const focusIn = useRef(false);
  useLayoutEffect(() => {
    if (shown || !focusIn.current) return;
    focusIn.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) viewportRef.current?.focus({ preventScroll: true });
  }, [shown, viewportRef]);
  if (!t) return null;
  const up = leftMs <= 0;
  const paused = !t.anchor.running && !up;
  const label = t.timer.label;
  const clock = up ? "Time's up" : formatTimerLeft(leftMs);
  const said = `${up ? "Time's up" : `${clock} left`}${label ? `, ${label}` : ""}${paused ? ", paused" : ""}`;
  // The button's name never holds the clock: a focused control's name
  // that changed each second would be read out each second. It changes
  // as the run does (paused, time's up). A button's content isn't read
  // apart from its name, so its time is a timer beside it, for a screen
  // reader to read when asked (a timer is never read out as it changes).
  const state = up ? ", time's up" : paused ? ", paused" : "";
  const name = `Session timer${label ? `, ${label}` : ""}${state}. Open its controls`;
  const face = (
    <>
      <PillDial left={leftMs / Math.max(1, t.timer.durationMs)} up={up} paused={paused} />
      <span
        role={facilitator ? undefined : "timer"}
        className="shrink-0 font-mono text-sm font-semibold tabular-nums"
      >
        {clock}
      </span>
      {label && (
        <>
          <span aria-hidden="true" className="shrink-0 text-sub">
            ·
          </span>
          <span className="min-w-0 truncate text-sm">{label}</span>
        </>
      )}
    </>
  );
  return (
    // Its focus handlers only note where focus is: its controls are its buttons.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={pillRef}
      role="group"
      aria-label="Session timer"
      data-testid="session-timer-pill"
      {...{ [SESSION_TIMER_PILL_ATTR]: "" }}
      data-state={up ? "up" : paused ? "paused" : "running"}
      data-canvas-export-ignore="true"
      // Tab goes control to control, not round the board's objects.
      {...{ [BOARD_PANEL_ATTR]: "" }}
      className={cn(
        SESSION_TIMER_PILL_PLACE,
        facilitator ? SESSION_TIMER_PILL_MAX_WITH_CONTROLS : SESSION_TIMER_PILL_MAX,
        sideways ? SESSION_TIMER_PILL_BESIDE_AMR : SESSION_TIMER_PILL_COMPACT,
        "group flex items-center transition-colors motion-reduce:transition-none",
        PILL_CORNERS,
        BOARD_PAPER,
        up ? "border-danger text-danger" : "text-text"
      )}
      style={{ top, zIndex: BOARD_Z.sessionTimer, ...beside }}
      onFocus={() => {
        focusIn.current = true;
      }}
      onBlur={(e) => {
        // On to something else. A control taken away with focus on it
        // says nowhere (null): that's the layout effect's to catch.
        const to = e.relatedTarget;
        if (to instanceof Node && !e.currentTarget.contains(to)) focusIn.current = false;
      }}
    >
      {/* The red: a tint over the card, so it reads over the board. */}
      {up && (
        <span
          aria-hidden="true"
          data-testid="session-timer-red"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-danger/15"
        />
      )}
      {facilitator ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={name}
          onClick={onOpen}
          className="relative flex min-h-8 min-w-0 items-center gap-1.5 rounded-[inherit] px-3 hover:bg-text/[0.04] focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11"
        >
          {face}
        </button>
      ) : (
        <div className="relative flex min-h-8 min-w-0 items-center gap-1.5 px-3" title={said}>
          {face}
        </div>
      )}
      {facilitator && (
        <span role="timer" className="sr-only">
          {up ? clock : `${clock} left`}
        </span>
      )}
      {facilitator && (
        // Beside the pill, never in it, so the face stays where the
        // pointer found it: on its right, or its left where the right has
        // the Find bar or the presence chips (usePillPlace). The 4 px
        // bridge (pl-1, pr-1) keeps a pointer crossing to them over the
        // pill's group, so they stay shown. Hidden, they're still laid
        // out (invisible: no pointer, no focus, nothing read), so the
        // side they take is measured before they show.
        <div
          ref={controlsRef}
          data-testid="session-timer-controls"
          data-side={side}
          className={cn(
            "absolute -inset-y-[1.5px] flex items-center",
            side === "left" ? "right-full pr-1" : "left-full pl-1",
            up ? "visible" : "invisible group-hover:visible group-focus-within:visible",
            "compact-board:!hidden"
          )}
        >
          <div
            className={cn(
              "flex h-full items-center gap-0.5 px-1",
              PILL_CORNERS,
              BOARD_PAPER,
              up && "border-danger"
            )}
          >
            {/* One button, Pause or Resume, so focus stays on it as it turns. */}
            {paused ? (
              <Control name="Resume the session timer" icon={Play} onClick={resumeBoardTimer} />
            ) : (
              <Control
                name="Pause the session timer"
                icon={Pause}
                off={up}
                onClick={pauseBoardTimer}
              />
            )}
            <Control
              name={SESSION_TIMER_TAKE_NAME}
              text="−1m"
              off={up}
              onClick={() => nudgeBoardTimer(-SESSION_TIMER_STEP_MS)}
            />
            <Control
              name={SESSION_TIMER_ADD_NAME}
              text="+1m"
              onClick={() => nudgeBoardTimer(SESSION_TIMER_STEP_MS)}
            />
            <Control name="Stop the session timer" icon={Square} onClick={stopBoardTimer} />
          </div>
        </div>
      )}
    </div>
  );
}
