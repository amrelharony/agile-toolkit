"use client";

import { memo, type CSSProperties, type SyntheticEvent } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { STAMPS, stampCounts, type StampCount, type StampEmoji } from "@/lib/whiteboard/stamps";
import { personName } from "../lib/board-people";
import { drawnTurn } from "../lib/turn";

/**
 * The stamps on an object (lib/whiteboard/stamps), a pill for each emoji
 * with how many people's it is: along its foot from the left, hanging
 * mostly below the edge so they cover none of what it says, in a box laid
 * over it as it is (its place, size and turn). For an editor each is a
 * button that adds their own or takes it off; its tip says whose they
 * are. They are part of the board, so an export has them.
 *
 * Out of the page's Tab order, as a sticky's dot buttons are: the
 * object's menu has the same stamps for the keyboard.
 */

/** A pill's height, and how much of it lies over the object's foot, px (world). */
const PILL_H = 22;
const OVERLAP = 7;

const PILL: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 3,
  height: PILL_H,
  padding: "0 7px",
  borderRadius: 999,
  border: "1.5px solid rgba(248,250,252,0.35)",
  background: "#1e293b",
  color: "#f8fafc",
  fontSize: 13,
  fontWeight: 600,
  lineHeight: 1,
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  whiteSpace: "nowrap",
  pointerEvents: "auto",
};
const MINE: CSSProperties = { ...PILL, border: "1.5px solid var(--accent)", cursor: "pointer" };
const THEIRS: CSSProperties = { ...PILL, cursor: "pointer" };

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
          gap: 4,
        }}
      >
        {counts.map(({ emoji, name, people }) => {
          const mine = people.some((p) => p.id === selfId);
          const n = people.length;
          const label = `${name}, ${n} ${n === 1 ? "stamp" : "stamps"}`;
          const by = stampedBy(people, selfId);
          const face = (
            <>
              <span aria-hidden="true">{emoji}</span>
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
