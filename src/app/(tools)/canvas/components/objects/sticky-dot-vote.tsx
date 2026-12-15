"use client";

import React, { createContext, memo, useContext, useMemo } from "react";
import { stripRichHtmlTags } from "@/lib/whiteboard/search";
import type { Rect } from "@/lib/geometry/bbox";
import {
  WORLD_FOOT_TOUCH_HIT_CLASS,
  WORLD_TOUCH_HIT_PAIR_FIRST_CLASS,
  WORLD_TOUCH_HIT_PAIR_SECOND_CLASS,
} from "../../lib/touch-hit";

/**
 * A sticky's dot vote (Canvas round 2, PR 15), at its bottom-right corner:
 * while this person places dots, a button with their dots on it ("●2")
 * that adds one (Shift-click takes one off) and, once there is one, a "−"
 * that takes one off; else the count it shows (this person's own before
 * the reveal, everyone's after it, the stamped count once the vote ends).
 *
 * Kept off a Sent badge's half over the note's foot (9 px: canvas-world-
 * layer's SentBadge), and its presses are its own, never the note's. On a
 * coarse pointer each button takes a fingertip's 44 px (lib/touch-hit).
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

const PILL: React.CSSProperties = {
  position: "relative",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 2,
  height: DOT_H,
  minWidth: DOT_H,
  padding: "0 6px",
  borderRadius: 999,
  border: "none",
  fontSize: 12,
  fontWeight: 700,
  lineHeight: `${DOT_H}px`,
  fontFamily: "ui-monospace, SFMono-Regular, monospace",
  background: "rgba(0,0,0,0.62)",
  color: "#f8fafc",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const BADGE: React.CSSProperties = { ...PILL, cursor: "inherit", pointerEvents: "none" };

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
 * give way to (whiteboard-canvas's handlesAvoid): the note's foot corner,
 * as wide as both buttons can be.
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
  const flat = stripRichHtmlTags(content).replace(/\s+/g, " ").trim();
  if (!flat) return "an empty sticky";
  return flat.length > 40 ? `${flat.slice(0, 39)}…` : flat;
}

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
  const title = useMemo(() => shortTitle(content), [content]);
  if (!keys) return null;
  const { left, cast } = keys;
  const leftWords = left === 0 ? "none left" : `${left} left`;
  return (
    // Its presses are the buttons', never the note's (a drag, a select).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-dot-vote={id}
      data-board-control
      data-canvas-export-ignore="true"
      style={ROW}
      onPointerDown={stop}
      onDoubleClick={stop}
    >
      {mine > 0 && (
        <button
          type="button"
          data-board-control
          className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
          aria-label={`Take a dot off ${title}`}
          title="Take a dot off"
          onClick={() => cast(id, -1)}
          style={PILL}
        >
          −
        </button>
      )}
      <button
        type="button"
        data-board-control
        data-dot-add
        className={mine > 0 ? WORLD_TOUCH_HIT_PAIR_SECOND_CLASS : WORLD_FOOT_TOUCH_HIT_CLASS}
        aria-label={`Add a dot to ${title}, ${leftWords}`}
        title="Add a dot (Shift-click takes one off)"
        onClick={(e) => cast(id, e.shiftKey ? -1 : 1)}
        style={PILL}
      >
        <span aria-hidden="true">●</span>
        {mine}
      </button>
    </div>
  );
});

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
        <span aria-hidden="true">●</span>
        {count}
      </span>
    </div>
  );
}
