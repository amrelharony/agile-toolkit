"use client";

/**
 * Voting widget (Phase 27).
 *
 * Renders a question + one button per option. Each click records the
 * voter's choice keyed by their user id; identical clicks toggle off.
 * Tallies stay hidden until the "Reveal" button is pressed (Planning
 * Poker convention).
 *
 * By touch, one tap casts a vote, selected or not: the buttons and their
 * rows are the board's controls (data-board-control), whose presses are
 * never the object's, and 44 px on a coarse pointer (min-touch-coarse).
 *
 * Its buttons go through onUse (the board's onObjectUse), so a locked
 * vote still takes ballots and its reveal. A double-click on it edits its
 * question (onDoubleClick, then `editing`).
 *
 * Bidirectional sync with Story.points: when `storyId` is set and the
 * vote is revealed, the canvas-level handler can push the most common
 * vote back into `Story.points`. That logic lives in the canvas (so
 * it can call upsertStory); this component just emits the mutations.
 */

import { memo, useMemo } from "react";
import { Eye, EyeOff, RotateCcw, CheckCircle2 } from "lucide-react";
import type { WhiteboardVoting } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import { InlineEditor } from "./object-render-primitives";

interface VotingObjectProps {
  object: WhiteboardVoting;
  selected: boolean;
  selfId: string;
  /** Its question's editor is open. */
  editing?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  /** A double-click: the board decides whether it edits the question. */
  onDoubleClick?: () => void;
  /** The question's new text (Enter, Esc or leaving it). */
  onCommitEdit?: (text: string) => void;
  /** A ballot or the reveal (the board's onObjectUse). */
  onUse: (patch: Partial<WhiteboardVoting>) => void;
}

/** A press on its buttons is theirs: no drag, and no question edit from a quick second press. */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function VotingObjectImpl({
  object: o,
  selected,
  selfId,
  editing = false,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onUse,
}: VotingObjectProps) {
  const myVote = o.votes[selfId];

  // Tally aggregated by option for the revealed state.
  const tally = useMemo(() => {
    const t: Record<string, number> = {};
    for (const opt of o.options) t[opt] = 0;
    for (const v of Object.values(o.votes)) {
      if (v in t) t[v]++;
    }
    return t;
  }, [o.votes, o.options]);

  const totalVotes = Object.keys(o.votes).length;
  // For revealed state: which option got the most votes (for highlight).
  const topOption = useMemo(() => {
    let top: string | null = null;
    let topCount = 0;
    for (const [opt, count] of Object.entries(tally)) {
      if (count > topCount) {
        topCount = count;
        top = opt;
      }
    }
    return top;
  }, [tally]);

  const castVote = (opt: string) => {
    // R5: read the LIVE votes from the workspace store inside the
    // handler (not from the captured `o` prop). Two peers voting
    // simultaneously previously each captured the prop's `o.votes`,
    // both wrote `{prev, mine}` at v+1, and the LWW-loser's vote was
    // dropped. Reading from getState() narrows the race window from
    // "between renders" to "between read and the next patch broadcast"
    // — only a sub-RTT collision can still race, and that's bounded by
    // the 100ms patch throttle.
    //
    // R11-fix: switched from `require()` to a static import at file
    // top. The dynamic require worked today via webpack's runtime
    // shim but would throw under native ESM (Next.js 15+ with ESM
    // packages). voting-object → workspace-store is NOT actually a
    // circular dep (workspace-store doesn't import voting-object),
    // so the static import is safe.
    let liveVotes: Record<string, string> = o.votes;
    const live = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((x) => x.id === o.id);
    if (live && live.type === "voting") liveVotes = live.votes;
    const next: Record<string, string> = { ...liveVotes };
    if (next[selfId] === opt) {
      delete next[selfId]; // toggle off
    } else {
      next[selfId] = opt;
    }
    onUse({ votes: next });
  };

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), as a frame's.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={onDoubleClick}
      data-canvas-object-kind="voting"
      data-canvas-object-id={o.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)`,
        width: o.w,
        height: o.h,
        background: "#0b0f17",
        border: `2px solid ${selected ? "var(--accent)" : "#475569"}`,
        borderRadius: 10,
        boxShadow: selected
          ? "0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)"
          : "0 1px 3px rgba(0,0,0,0.3)",
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: "none",
        display: "flex",
        flexDirection: "column",
        padding: 10,
        boxSizing: "border-box",
        color: "#e5e7eb",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 6,
          marginBottom: 6,
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            flex: 1,
            lineHeight: 1.2,
            ...(editing ? { position: "relative", minHeight: 32 } : null),
          }}
        >
          {editing ? (
            <InlineEditor
              initialText={o.question ?? ""}
              onCommit={(text) => onCommitEdit?.(text)}
              label="Vote question"
              maxLength={MAX_TITLE_LEN}
              background="transparent"
              color="#e5e7eb"
              fontSize={13}
              fontWeight={600}
              padding={0}
            />
          ) : (
            o.question || <span style={{ opacity: 0.6 }}>Untitled vote</span>
          )}
        </div>
        {/* The buttons' row: its presses are theirs (they're the controls). */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          data-board-control
          style={{ display: "flex", gap: 4 }}
          onPointerDown={stop}
          onDoubleClick={stop}
        >
          <button
            type="button"
            data-board-control
            className="min-touch-coarse"
            onClick={() => onUse({ revealed: !o.revealed })}
            aria-label={o.revealed ? "Hide votes" : "Reveal votes"}
            title={o.revealed ? "Hide votes" : "Reveal votes"}
            style={iconBtn}
          >
            {o.revealed ? (
              <EyeOff style={{ width: 12, height: 12 }} />
            ) : (
              <Eye style={{ width: 12, height: 12 }} />
            )}
          </button>
          <button
            type="button"
            data-board-control
            className="min-touch-coarse"
            onClick={() => onUse({ votes: {}, revealed: false })}
            aria-label="Reset votes"
            title="Reset"
            style={iconBtn}
          >
            <RotateCcw style={{ width: 12, height: 12 }} />
          </button>
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 4,
          flex: 1,
          alignContent: "flex-start",
        }}
        data-board-control
        onPointerDown={stop}
        onDoubleClick={stop}
      >
        {o.options.map((opt) => {
          const isMine = myVote === opt;
          const count = tally[opt];
          const isTop = o.revealed && opt === topOption && count > 0;
          return (
            <button
              key={opt}
              type="button"
              data-board-control
              // Its 32 px minimum in a class, so a coarse pointer's 44 px
              // (min-touch-coarse) can win over it, as an inline one can't.
              className="min-touch-coarse min-w-8"
              onClick={() => castVote(opt)}
              aria-label={`Vote ${opt}${o.revealed ? ` (${count} votes)` : ""}`}
              aria-pressed={isMine}
              style={{
                height: 32,
                padding: "0 8px",
                borderRadius: 6,
                border: isMine ? "2px solid var(--accent)" : "1px solid #475569",
                background: isTop
                  ? "rgba(52, 211, 153, 0.18)"
                  : isMine
                    ? "color-mix(in srgb, var(--accent) 12%, transparent)"
                    : "#1e293b",
                color: "#e5e7eb",
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span>{opt}</span>
              {o.revealed && count > 0 && (
                <span style={{ fontSize: 10, color: "#94a3b8" }}>·{count}</span>
              )}
              {isMine && <CheckCircle2 style={{ width: 10, height: 10, color: "var(--accent)" }} />}
            </button>
          );
        })}
      </div>
      <div
        // aria-live="polite" so screen readers announce vote tally
        // changes (e.g. "3 votes" → "4 votes") as peers cast votes.
        // Polite (not assertive) so it doesn't interrupt ongoing
        // speech / cursor-chat announcements.
        aria-live="polite"
        aria-atomic="true"
        style={{ fontSize: 10, color: "#94a3b8", marginTop: 4 }}
      >
        {totalVotes} vote{totalVotes === 1 ? "" : "s"}
        {!o.revealed && totalVotes > 0 && " (hidden)"}
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  width: 22,
  height: 22,
  borderRadius: 4,
  border: "none",
  background: "rgba(148,163,184,0.15)",
  color: "#cbd5e1",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

export const VotingObject = memo(VotingObjectImpl);
