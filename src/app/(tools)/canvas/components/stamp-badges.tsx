"use client";

import { memo, type CSSProperties, type SyntheticEvent } from "react";
import { Sticker } from "@/components/ink/sticker";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { STAMPS, stampCounts, type StampCount, type StampEmoji } from "@/lib/whiteboard/stamps";
import { personName } from "../lib/board-people";
import { drawnTurn } from "../lib/turn";
import { HARD_SHADE, PEN } from "./objects/drawn-parts";

/**
 * The stamps on an object (lib/whiteboard/stamps), each a sticker stuck on
 * the end of a slip of paper with how many people's it is: along its foot from the left, hanging
 * mostly below the edge so they cover none of what it says, in a box laid
 * over it as it is (its place, size and turn). For an editor each is a
 * button that adds their own or takes it off; its tip says whose they
 * are. They are part of the board, so an export has them.
 *
 * Out of the page's Tab order, as a sticky's dot buttons are: the
 * object's menu has the same stamps for the keyboard.
 */

/** A slip's height, and how much of it lies over the object's foot, px (world). */
const PILL_H = 22;
const OVERLAP = 7;
/** Two slips side by side. A row goes on under itself at the object's width: it ran under the
    sticky beside it, and its last stamps with it. */
const PAIR_W = 136;

const PILL: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 3,
  height: PILL_H,
  padding: "0 8px 0 0",
  borderRadius: "12px 9px 11px 10px / 10px 12px 9px 11px",
  border: `1.5px solid ${PEN}`,
  background: "var(--card)",
  color: "var(--text)",
  boxShadow: `1.5px 1.5px 0 ${HARD_SHADE}`,
  fontSize: 13,
  fontWeight: 700,
  lineHeight: 1,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  pointerEvents: "auto",
};
/** Yours among them: the slip in the accent, a line round it as heavy as a selection's. */
const MINE: CSSProperties = {
  ...PILL,
  borderColor: "var(--accent)",
  background: "color-mix(in srgb, var(--accent) 18%, var(--card))",
  boxShadow: "0 0 0 1px var(--accent)",
  cursor: "pointer",
};
const THEIRS: CSSProperties = { ...PILL, cursor: "pointer" };

/** Stuck on by hand: a little askew, past the slip's end and its lower edge. */
const TURNS = ["-rotate-6", "rotate-3", "-rotate-3", "rotate-6"];

const stop = (e: SyntheticEvent) => e.stopPropagation();

const KNOWN: ReadonlySet<string> = new Set(STAMPS.map((s) => s.emoji));
const isKnown = (emoji: string): emoji is StampEmoji => KNOWN.has(emoji);

/** "You, Ana and 2 more": whose a stamp is, this person first. */
export function stampedBy(people: StampCount["people"], me: string): string {
  const names = [
    ...people.filter((p) => p.id === me).map(() => "You"),
    ...people
      .filter((p) => p.id !== me)
      .map((p) => p.name ?? personName(p.id) ?? "Someone")
      .sort((a, b) => Number(a === "Someone") - Number(b === "Someone")),
  ];
  const shown = names.length > 4 ? names.slice(0, 3) : names;
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length > 1
    ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
    : (shown[0] ?? "");
}

export const StampBadges = memo(function StampBadges({
  object: o,
  selfId,
  onStamp,
}: {
  object: WhiteboardObject;
  /** This person's room id: which are theirs. */
  selfId: string;
  /** Adds this person's, or takes it off; left out where they can only look. */
  onStamp?: (id: string, emoji: StampEmoji) => void;
}) {
  const counts = stampCounts(o);
  if (counts.length === 0) return null;
  return (
    <div
      data-stamps={o.id}
      className="pointer-events-none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: Math.abs(o.w),
        height: Math.abs(o.h),
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${drawnTurn(o) ? ` rotate(${drawnTurn(o)}deg)` : ""}`,
        zIndex: o.z,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 6,
          top: `calc(100% - ${OVERLAP}px)`,
          display: "flex",
          flexWrap: "wrap",
          gap: "5px 8px",
          width: "max-content",
          maxWidth: Math.max(PAIR_W, Math.abs(o.w) - 6),
        }}
      >
        {counts.map(({ emoji, name, people }, i) => {
          const mine = people.some((p) => p.id === selfId);
          const n = people.length;
          const label = `${name}, ${n} ${n === 1 ? "stamp" : "stamps"}`;
          const by = stampedBy(people, selfId);
          const face = (
            <>
              <Sticker
                emoji={emoji}
                className={`-mb-1 -ml-1.5 -mt-px h-[25px] w-[25px] text-lg print:hidden ${TURNS[i % TURNS.length]}`}
              />
              {/* Drawings stay off paper, and a number alone says nothing there. */}
              <span aria-hidden="true" className="hidden pl-1 print:inline">
                {emoji}
              </span>
              <span aria-hidden="true">{n}</span>
            </>
          );
          if (!onStamp || !isKnown(emoji)) {
            return (
              <span key={emoji} role="img" aria-label={`${label}: ${by}`} title={by} style={PILL}>
                {face}
              </span>
            );
          }
          return (
            <button
              key={emoji}
              type="button"
              tabIndex={-1}
              data-board-control
              aria-pressed={mine}
              aria-label={`${label}: ${by}`}
              title={`${by}. Click to ${mine ? "take yours off" : "add yours"}`}
              style={mine ? MINE : THEIRS}
              // Its presses are its own, never the object's (a drag, an editor).
              onPointerDown={stop}
              onDoubleClick={stop}
              onClick={() => onStamp(o.id, emoji)}
            >
              {face}
            </button>
          );
        })}
      </div>
    </div>
  );
});
