"use client";

/**
 * Voting widget (Phase 27).
 *
 * Renders a question + one button per option, laid out for what the vote
 * is (lib/vote-kinds, from its options): a scale's chips, a yes and a no,
 * or a list's rows, which fill by their share once revealed. One just
 * placed here asks which it is first (KindChooser). Each click records the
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

import { memo, useMemo, useRef } from "react";
import { CheckCircle2, Eye, RotateCcw, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react";
import type { WhiteboardVoting } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { firstChars } from "@/lib/utils/first-chars";
import { MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import { useBoardPeopleStore } from "../../lib/board-people";
import { formatResult, newRoundPatch, voteResults } from "../../lib/vote-stats";
import {
  VOTE_KINDS,
  voteHeight,
  voteKindOf,
  voteKindPatch,
  type VoteKind,
} from "../../lib/vote-kinds";
import { useBoardChromeStore } from "../../hooks/use-board-chrome-store";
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

  // Just placed here: it asks what it's for, the question and the scale to
  // match, then opens the question to be typed over.
  const kind = voteKindOf(o.options);
  const choosing = useBoardChromeStore((s) => s.voteSetupId === o.id) && voters.length === 0;
  // Two lines of question beside the options (lib/vote-kinds), and one more
  // for each line the vote is taller: a longer one pushed them out of it.
  const questionLines = 2 + Math.max(0, Math.floor((o.h - voteHeight(o.options, o.w)) / 16));
  const pickKind = (to: VoteKind) => {
    useBoardChromeStore.getState().setVoteSetupId(null);
    const patch = voteKindPatch(live(), to);
    if (patch) onUse(patch);
    onDoubleClick?.();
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
        background: "var(--wb-ground, #0b0f17)",
        border: `2px solid ${selected ? "var(--accent)" : "var(--wb-line, #475569)"}`,
        borderRadius: 10,
        boxShadow: selected
          ? "0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)"
          : "0 1px 3px rgba(0,0,0,0.3)",
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: "none",
        WebkitUserSelect: "none",
        display: "flex",
        flexDirection: "column",
        padding: 10,
        boxSizing: "border-box",
        color: "var(--wb-ink, #e5e7eb)",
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
            minWidth: 0,
            overflowWrap: "anywhere",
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
              color="var(--wb-ink, #e5e7eb)"
              fontSize={13}
              fontWeight={600}
              padding={0}
            />
          ) : choosing ? (
            "What kind of vote?"
          ) : (
            <span
              className="line-clamp-2"
              title={o.question || undefined}
              style={{ WebkitLineClamp: questionLines, opacity: o.question ? undefined : 0.6 }}
            >
              {o.question || "Untitled vote"}
            </span>
          )}
        </div>
        {/* The round's button: Reveal, then New round. Its presses are its own. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          data-board-control
          style={{ display: choosing ? "none" : "flex", gap: 4 }}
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
      {choosing ? (
        <KindChooser onPick={pickKind} />
      ) : (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div
          style={
            kind === "choice"
              ? { ...optionsArea, flexDirection: "column", gap: 4 }
              : { ...optionsArea, flexWrap: "wrap", alignContent: "flex-start", gap: 4 }
          }
          data-vote-kind={kind}
          data-board-control
          onPointerDown={stop}
          onDoubleClick={stop}
        >
          {results.counts.map(({ option: opt, count }) => {
            const isMine = myVote === opt;
            const isTop = opt === top && count > 0;
            const share = o.revealed && results.total > 0 ? count / results.total : 0;
            const Icon = kind === "yesNo" ? YES_NO_ICONS[opt.trim().toLowerCase()] : undefined;
            const row = kind === "choice";
            return (
              <button
                key={opt}
                type="button"
                data-board-control
                // Its minimum in a class, so a coarse pointer's 44 px
                // (min-touch-coarse) can win over it, as an inline one can't.
                className="min-touch-coarse min-w-9"
                onClick={() => castVote(opt)}
                aria-label={`Vote ${opt}${o.revealed ? ` (${count} vote${count === 1 ? "" : "s"})` : ""}`}
                title={row ? opt : undefined}
                aria-pressed={isMine}
                style={{
                  ...(row
                    ? { width: "100%", minHeight: 36, justifyContent: "space-between" }
                    : kind === "yesNo"
                      ? { flex: "1 1 0", height: 48, justifyContent: "center", gap: 8 }
                      : { height: 36, justifyContent: "center" }),
                  padding: row ? "0 10px" : "0 8px",
                  borderRadius: 6,
                  border: isMine ? "2px solid var(--accent)" : "1px solid var(--wb-line, #475569)",
                  // A list's result is how far its row fills; the rest of
                  // the kinds tint the top one.
                  background:
                    row && share > 0
                      ? `linear-gradient(90deg, ${isTop ? TOP_TINT : "rgba(148, 163, 184, 0.28)"} ${share * 100}%, var(--wb-card, #1e293b) ${share * 100}%)`
                      : isTop
                        ? TOP_TINT
                        : isMine
                          ? "color-mix(in srgb, var(--accent) 12%, transparent)"
                          : "var(--wb-card, #1e293b)",
                  color: "var(--wb-ink, #e5e7eb)",
                  fontFamily:
                    kind === "estimate"
                      ? "ui-monospace, SFMono-Regular, monospace"
                      : "ui-sans-serif, system-ui, sans-serif",
                  fontSize: isPicture(opt) ? 20 : 14,
                  lineHeight: 1.2,
                  fontWeight: row ? 500 : 700,
                  textAlign: "start",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {Icon && <Icon style={{ width: 16, height: 16 }} aria-hidden="true" />}
                {/* A row holds two lines: more ran over the options around it. */}
                <span
                  className={
                    row ? "line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]" : undefined
                  }
                >
                  {opt}
                </span>
                {o.revealed && count > 0 && (
                  <span style={{ fontSize: 12, color: "var(--wb-soft, #cbd5e1)", fontWeight: 600 }}>
                    {row ? `${count} · ${Math.round(share * 100)}%` : `·${count}`}
                  </span>
                )}
                {isMine && (
                  <CheckCircle2
                    style={{ width: 12, height: 12, flexShrink: 0, color: "var(--accent)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
      <div
        data-vote-footer=""
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "2px 6px",
          fontSize: 12,
          lineHeight: "16px",
          color: "var(--wb-soft, #94a3b8)",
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
          {choosing ? null : o.revealed ? (
            <VoteResultsLine results={results} />
          ) : (
            <span>{voters.length} voted</span>
          )}
        </span>
        {!o.revealed && <Voters voters={voters} />}
      </div>
    </div>
  );
}

const TOP_TINT = "rgba(52, 211, 153, 0.28)";
const optionsArea: React.CSSProperties = { display: "flex", flex: 1, minHeight: 0 };
const YES_NO_ICONS: Record<string, LucideIcon | undefined> = { yes: ThumbsUp, no: ThumbsDown };
/** An option that's a picture ("☕"): drawn larger, or it's a grey speck. */
const PICTURE = new RegExp("^\\p{Extended_Pictographic}\\uFE0F?$", "u");
const isPicture = (opt: string) => PICTURE.test(opt.trim());

/** A vote just placed: what is it for? One press sets its question and options. */
function KindChooser({ onPick }: { onPick: (kind: VoteKind) => void }) {
  // The finger's tap that places a vote ends in a click on what is under it
  // by then, the middle choice here: only a press that began here picks (or
  // a key's click, which counts no presses).
  const pressedRef = useRef(false);
  return (
    <div
      role="group"
      aria-label="What kind of vote?"
      style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}
    >
      {VOTE_KINDS.map((k) => (
        <button
          key={k.id}
          type="button"
          data-board-control
          className="min-touch-coarse border border-slate-600 bg-slate-800 hover:border-accent"
          onPointerDown={(e) => {
            stop(e);
            pressedRef.current = true;
          }}
          onDoubleClick={stop}
          onClick={(e) => {
            if (pressedRef.current || e.detail === 0) onPick(k.id);
          }}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "0 10px",
            borderRadius: 6,
            color: "var(--wb-ink, #e5e7eb)",
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{k.label}</span>
          <span style={{ fontSize: 12, color: "var(--wb-soft, #94a3b8)", textAlign: "right" }}>
            {k.hint}
          </span>
        </button>
      ))}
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
        <span
          data-vote-consensus=""
          className="line-clamp-2 [overflow-wrap:anywhere]"
          title={r.top[0]}
          style={consensusBadge}
        >
          Consensus: {r.top[0]}
        </span>
      )}
      <span className="line-clamp-2 [overflow-wrap:anywhere]" title={parts.join(" · ")}>
        {parts.join(" · ")}
      </span>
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
          {firstChars(f.person?.name ?? "").toUpperCase() || "?"}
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
  color: "var(--wb-soft, #cbd5e1)",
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
  color: "var(--wb-green, #6ee7b7)",
  fontWeight: 700,
};

export const VotingObject = memo(VotingObjectImpl);
