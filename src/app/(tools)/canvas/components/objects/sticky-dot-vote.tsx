"use client";

import React, { createContext, memo, useContext, useLayoutEffect, useMemo, useRef } from "react";
import { CANVAS_BOARD_ATTR } from "@/lib/whiteboard/keyboard";
import { noteText } from "@/lib/whiteboard/search";
import type { Rect } from "@/lib/geometry/bbox";
import { WORLD_FOOT_PAIR_FIRST_CLASS, WORLD_FOOT_TOUCH_HIT_CLASS } from "../../lib/touch-hit";
import { COUNT_FONT, StickDots } from "./drawn-parts";

/**
 * A sticky's dot vote (Canvas round 2, PR 15), at its bottom-right corner:
 * while this person places dots, a button with their dots on it (stick-on
 * dots and "2") that adds one (Shift-click takes one off) and, once there
 * is one, a "−" that takes one off; else the count it shows (this person's
 * own before the reveal, everyone's after it, the stamped count once the
 * vote ends). They stand on a slip of the note's own paper, in its ink.
 *
 * Kept off a Sent badge's half over the note's foot (9 px: canvas-world-
 * layer's SentBadge), and its presses are its own, never the note's. On a
 * coarse pointer each button takes a fingertip's 44 px (lib/touch-hit),
 * grown into its own note, never past its edge or its foot.
 * Its keys are its own too: Delete, Backspace and the arrows do nothing
 * there (they would act on the selection, which may be another note), and
 * Tab is the board's (hooks/use-tab-navigation), which steps from one
 * note's buttons to the next note's. The buttons are out of the page's own
 * Tab order: the browser's would walk the world layer in z order, and
 * focusing a button past the board's edge would scroll the board. Focus
 * on one never falls to the page as it goes: "−" gone at 0 hands it to the
 * add button, and the buttons gone (the reveal, the end, Done) to the board.
 * The sticky passes it numbers only; what changes for every note at once
 * (the dots left, for the buttons' names) comes from DotVoteContext, so a
 * dot placed draws again only the note it went on, and these buttons.
 */

/** What the dot buttons share: this person's dots left, the most a note takes, and the cast. */
export interface DotVoteKeys {
  left: number;
  /** The most of one person's dots a sticky takes (1 with stacking off). */
  per: number;
  /** One more of this person's dots on `id` (1), or one fewer (-1): keeps its identity. */
  cast: (id: string, delta: 1 | -1) => void;
}

export const DotVoteContext = createContext<DotVoteKeys | null>(null);

/** Its inset from the note's right edge and foot, px (world). */
export const DOT_VOTE_INSET = { right: 4, bottom: 12 } as const;
/** A button's height, px (world). */
const DOT_H = 22;

/** On the note's own colours (sticky-object sets both), so it reads on any of them. */
const TAG: React.CSSProperties = {
  position: "relative",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 2,
  height: DOT_H,
  minWidth: DOT_H,
  boxSizing: "border-box",
  padding: "0 4px 0 3px",
  border: "1.25px solid var(--note-ink, currentColor)",
  borderRadius: "7px 5px 8px 6px / 6px 8px 5px 7px",
  fontSize: 12,
  fontWeight: 700,
  lineHeight: 1,
  fontFamily: COUNT_FONT,
  background: "color-mix(in srgb, white 45%, var(--note, var(--card)))",
  color: "inherit",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const BADGE: React.CSSProperties = { ...TAG, cursor: "inherit", pointerEvents: "none" };
/** "−", in a pen ring: over the add button, whose hit area grows left under it (lib/touch-hit). */
const TAKE: React.CSSProperties = {
  ...TAG,
  padding: 0,
  borderRadius: "52% 48% 50% 50% / 49% 52% 48% 51%",
  zIndex: 1,
};
/** Ten or more of one person's take two figures, so fewer dots keep the pair in stickyDotBox. */
const buttonDots = (mine: number) => (mine > 9 ? 3 : 5);

const ROW: React.CSSProperties = {
  position: "absolute",
  right: DOT_VOTE_INSET.right,
  bottom: DOT_VOTE_INSET.bottom,
  display: "flex",
  gap: 4,
};

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * Where a sticky's dot buttons are, world px, for a finger's handles to
 * give way to (whiteboard-canvas's handlesAvoid, with lib/touch-hit's
 * footTouchHitBox): the note's foot corner, as wide as both buttons can be.
 */
export function stickyDotBox(o: Rect): Rect {
  const w = 2 * 34 + 4;
  return {
    x: o.x + o.w - DOT_VOTE_INSET.right - w,
    y: o.y + o.h - DOT_VOTE_INSET.bottom - DOT_H,
    w,
    h: DOT_H,
  };
}

/** A note's text as its dot buttons name it: one short line. */
function shortTitle(content: string): string {
  const flat = noteText(content).replace(/\s+/g, " ").trim();
  if (!flat) return "an empty sticky";
  return flat.length > 40 ? `${flat.slice(0, 39)}…` : flat;
}

/** Keys a dot button leaves alone: the board's would act on the selection. */
const INERT_KEYS: ReadonlySet<string> = new Set([
  "Delete",
  "Backspace",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const onRowKeyDown = (e: React.KeyboardEvent) => {
  if (INERT_KEYS.has(e.key)) e.stopPropagation();
};

/** This person's dot buttons on one note. */
const DotButtons = memo(function DotButtons({
  id,
  content,
  mine,
}: {
  id: string;
  content: string;
  mine: number;
}) {
  const keys = useContext(DotVoteContext);
  if (!keys) return null;
  return <DotRow id={id} content={content} mine={mine} keys={keys} />;
});

function DotRow({
  id,
  content,
  mine,
  keys,
}: {
  id: string;
  content: string;
  mine: number;
  keys: DotVoteKeys;
}) {
  const title = useMemo(() => shortTitle(content), [content]);
  const rowRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The buttons go with focus on one (the reveal, the vote's end, Done,
  // the note zoomed out of reach): to the board, not the page, so its
  // keys still work. Read as they go, while they are still on the page.
  useLayoutEffect(() => {
    const row = rowRef.current;
    return () => {
      if (!row || !row.contains(document.activeElement)) return;
      row.closest<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)?.focus({ preventScroll: true });
    };
  }, []);
  const { left, cast } = keys;
  const leftWords = left === 0 ? "none left" : `${left} left`;
  // Its name starts with what it shows, the dots on it (WCAG 2.5.3).
  const addName = `${mine} of your dots on ${title}, add one, ${leftWords}`;
  return (
    // Its presses are the buttons', never the note's (a drag, a select).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={rowRef}
      data-dot-vote={id}
      data-board-control
      data-canvas-export-ignore="true"
      style={ROW}
      onPointerDown={stop}
      onDoubleClick={stop}
      onKeyDown={onRowKeyDown}
    >
      {mine > 0 && (
        <button
          type="button"
          tabIndex={-1}
          data-board-control
          className={WORLD_FOOT_PAIR_FIRST_CLASS}
          aria-label={`Take a dot off ${title}, ${mine} on it`}
          title="Take a dot off"
          onClick={(e) => {
            // The last one: this button goes, so focus on it moves to
            // the add button first.
            if (mine === 1 && document.activeElement === e.currentTarget) {
              addRef.current?.focus({ preventScroll: true });
            }
            cast(id, -1);
          }}
          style={TAKE}
        >
          −
        </button>
      )}
      <button
        ref={addRef}
        type="button"
        tabIndex={-1}
        data-board-control
        data-dot-add
        className={WORLD_FOOT_TOUCH_HIT_CLASS}
        aria-label={addName}
        title="Add a dot (Shift-click takes one off)"
        onClick={(e) => cast(id, e.shiftKey ? -1 : 1)}
        style={TAG}
      >
        <StickDots n={mine} most={buttonDots(mine)} />
        {mine}
      </button>
    </div>
  );
}

/**
 * A note's dot vote: its buttons while this person places dots (`mine`
 * set), else its count (`count`; nothing for none).
 */
export function StickyDotVote({
  id,
  content,
  mine,
  count,
}: {
  id: string;
  content: string;
  mine?: number;
  count: number;
}) {
  if (mine !== undefined) return <DotButtons id={id} content={content} mine={mine} />;
  if (count <= 0) return null;
  return (
    <div data-dot-count={id} style={ROW}>
      <span role="img" aria-label={count === 1 ? "1 vote" : `${count} votes`} style={BADGE}>
        <StickDots n={count} />
        {count}
      </span>
    </div>
  );
}
