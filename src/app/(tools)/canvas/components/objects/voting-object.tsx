"use client";

/**
 * Voting widget (Phase 27).
 *
 * Renders a question + one button per option. Each click records the
 * voter's choice keyed by their user id; identical clicks toggle off.
 * Tallies stay hidden until "Reveal" is pressed (Planning Poker
 * convention). A round runs Reveal, then "New round", which starts the
 * next with no ballots on every screen (lib/vote-stats): there's no Hide,
 * as a revealed round stays revealed for everyone.
 *
 * Before the reveal it says who has voted ("3 voted"), with the voters'
 * initials (lib/board-people); after it, each option's count, any tie,
 * the average and median for a numeric scale, and a Consensus badge when
 * every vote agrees. Its round is the room's sync of New round, never
 * shown: an undo starts another one to bring the last one back.
 *
 * By touch, one tap casts a vote, selected or not: the buttons and their
 * rows are the board's controls (data-board-control), whose presses are
 * never the object's, and 44 px on a coarse pointer (min-touch-coarse).
 *
 * Its buttons go through onUse (the board's onObjectUse), so a locked
 * vote still takes ballots, its reveal and a new round. A double-click on
 * it edits its question (onDoubleClick, then `editing`).
 *
 * Bidirectional sync with Story.points: when `storyId` is set and the
 * vote is revealed, the canvas-level handler can push the most common
 * vote back into `Story.points`. That logic lives in the canvas (so
 * it can call upsertStory); this component just emits the mutations.
 */

import { memo, useMemo } from "react";
import { Eye, RotateCcw, CheckCircle2 } from "lucide-react";
import type { WhiteboardVoting } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import { useBoardPeopleStore } from "../../lib/board-people";
import { formatResult, newRoundPatch, voteResults } from "../../lib/vote-stats";
import { useNewRoundTooSoon } from "../../hooks/use-new-round-guard";
import { InlineEditor } from "./object-render-primitives";

interface VotingObjectProps {
  object: WhiteboardVoting;
  selected: boolean;
  /**
   * Whose ballot is this client's: its room id, the id its patches carry,
   * which a peer's merge holds each sender's writes to (diff-sync).
   */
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
  // A ballot cast before the vote keyed this client by its room id sat
  // under its presence id (on /canvas, the device's id from before the
  // sign-in), which peers never took: still read as this client's, and
  // moved to the room id with its next press.
  const legacyId = useBoardPeopleStore((s) => {
    const id = s.byRoomId.get(selfId)?.id;
    return id !== undefined && id !== selfId ? id : null;
  });
  const myVote = o.votes[selfId] ?? (legacyId !== null ? o.votes[legacyId] : undefined);
  const results = useMemo(() => voteResults(o), [o]);
  const voters = Object.keys(o.votes);
  // A tie is listed, not settled: no option is singled out then.
  const top = o.revealed && results.top.length === 1 ? results.top[0] : null;
  // Reveal becomes New round where it was: a second press as it does
  // (a double-click) is Reveal's, and clears nobody's votes.
  const newRoundTooSoon = useNewRoundTooSoon(o.revealed);

  // The live copy, read in the handler: two presses in one render (or a
  // peer's patch between renders) must not write over each other.
  const live = (): WhiteboardVoting => {
    const now = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((x) => x.id === o.id);
    return now?.type === "voting" ? now : o;
  };

  const castVote = (opt: string) => {
    // R5: read the LIVE votes from the workspace store inside the
    // handler (not from the captured `o` prop). Two peers voting
    // simultaneously previously each captured the prop's `o.votes`,
    // both wrote `{prev, mine}` at v+1, and the LWW-loser's vote was
    // dropped. Reading from getState() narrows the race window from
    // "between renders" to "between read and the next patch broadcast"
    // — only a sub-RTT collision can still race, and that's bounded by
    // the 100ms patch throttle.
    const next: Record<string, string> = { ...live().votes };
    const mine = next[selfId] ?? (legacyId !== null ? next[legacyId] : undefined);
    if (legacyId !== null) delete next[legacyId];
    if (mine === opt) {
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
        {/* The round's button: Reveal, then New round. Its presses are its own. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          data-board-control
          style={{ display: "flex", gap: 4 }}
          onPointerDown={stop}
          onDoubleClick={stop}
        >
          {o.revealed ? (
            <button
              type="button"
              data-board-control
              className="min-touch-coarse"
              onClick={() => {
                if (!newRoundTooSoon()) onUse(newRoundPatch(live()));
              }}
              aria-label="New round"
              title="New round: clears the votes for everyone"
              style={roundBtn}
            >
              <RotateCcw style={{ width: 12, height: 12 }} aria-hidden="true" />
              New round
            </button>
          ) : (
            <button
              type="button"
              data-board-control
              className="min-touch-coarse"
              onClick={() => onUse({ revealed: true })}
              aria-label="Reveal votes"
              title="Reveal everyone's votes"
              style={roundBtn}
            >
              <Eye style={{ width: 12, height: 12 }} aria-hidden="true" />
              Reveal
            </button>
          )}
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
        {results.counts.map(({ option: opt, count }) => {
          const isMine = myVote === opt;
          const isTop = opt === top && count > 0;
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
        data-vote-footer=""
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "2px 6px",
          fontSize: 11,
          lineHeight: "16px",
          color: "#94a3b8",
          marginTop: 4,
        }}
      >
        <span
          // aria-live="polite" so screen readers announce vote tally
          // changes (e.g. "3 voted" → "4 voted") as peers cast votes, and
          // the results as they're revealed. Polite (not assertive) so it
          // doesn't interrupt ongoing speech / cursor-chat announcements.
          // The faces stay out of it: a rename would read it all again.
          aria-live="polite"
          aria-atomic="true"
          style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px" }}
        >
          {o.revealed ? <VoteResultsLine results={results} /> : <span>{voters.length} voted</span>}
        </span>
        {!o.revealed && <Voters voters={voters} />}
      </div>
    </div>
  );
}

/** After the reveal: a consensus, a tie, or the top choice, then the numbers. */
function VoteResultsLine({ results: r }: { results: ReturnType<typeof voteResults> }) {
  const parts: string[] = [];
  if (r.total === 0) parts.push("No votes");
  else if (!r.consensus) {
    parts.push(`${r.total} vote${r.total === 1 ? "" : "s"}`);
    if (r.top.length > 1) parts.push(`Tie: ${r.top.join(", ")}`);
  }
  if (r.average !== null) parts.push(`avg ${formatResult(r.average)}`);
  if (r.median !== null) parts.push(`median ${formatResult(r.median)}`);
  return (
    <>
      {r.consensus && (
        <span data-vote-consensus="" style={consensusBadge}>
          Consensus: {r.top[0]}
        </span>
      )}
      <span>{parts.join(" · ")}</span>
    </>
  );
}

/** At most this many faces in the voters' row; the rest as "+N". */
const MAX_FACES = 6;

/**
 * Who has voted (their initials, in their presence colour): never what
 * anyone chose before the reveal. Someone who has left shows as "?".
 * Read out as names. Not who hasn't: the room can't tell a viewer, who
 * can't vote, from an editor who hasn't yet.
 */
function Voters({ voters }: { voters: readonly string[] }) {
  const people = useBoardPeopleStore((s) => s.people);
  if (voters.length === 0) return null;
  const faces = voters.map((id) => ({ id, person: people.get(id) ?? null }));
  const shown = faces.slice(0, MAX_FACES);
  const label = `Voted: ${faces.map((f) => f.person?.name.trim() || "Someone").join(", ")}`;
  return (
    <span role="img" aria-label={label} title={label} style={{ display: "flex", gap: 2 }}>
      {shown.map((f) => (
        <span
          key={f.id}
          data-voter="voted"
          style={{
            width: 16,
            height: 16,
            borderRadius: 999,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 9,
            fontWeight: 700,
            boxSizing: "border-box",
            background: f.person?.color ?? "#94a3b8",
            color: "#0b0f17",
          }}
        >
          {f.person?.name.trim().charAt(0).toUpperCase() || "?"}
        </span>
      ))}
      {faces.length > MAX_FACES && <span>+{faces.length - MAX_FACES}</span>}
    </span>
  );
}

const roundBtn: React.CSSProperties = {
  height: 22,
  padding: "0 6px",
  borderRadius: 4,
  border: "none",
  background: "rgba(148,163,184,0.15)",
  color: "#cbd5e1",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 4,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: "nowrap",
};

const consensusBadge: React.CSSProperties = {
  padding: "0 6px",
  borderRadius: 999,
  background: "rgba(52, 211, 153, 0.18)",
  color: "#6ee7b7",
  fontWeight: 700,
};

export const VotingObject = memo(VotingObjectImpl);
