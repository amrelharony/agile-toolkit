"use client";

/**
 * Voting widget (Phase 27).
 *
 * Renders a question + one button per option, laid out for what the vote
 * is (lib/vote-kinds, from its options): a scale's playing cards, a yes and
 * a no, or a list's rows, which fill by their share once revealed. One just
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
import { Eye, RotateCcw } from "lucide-react";
import { ThumbSign, type Thumb } from "@/components/ink/hand-sign";
import { InkArt } from "@/components/ink/ink-art";
import { CardArt, cardPicture, drawnOnly } from "@/components/ink/play-card";
import { cn } from "@/lib/utils";
import { VOTE_CARDS, VOTE_LIST } from "@/lib/ink/drawings/options/canvas";
import { ring } from "@/lib/ink/pen";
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
import {
  SHEET_CORNERS,
  SLIP_CORNERS,
  VALUE_CORNERS,
  cardColumns,
  cssCorners,
  inkMix,
} from "../../lib/object-ink";
import { COUNT_FONT, HARD_SHADE, PAPER_TAG, PEN, PEN_PX, sheetShadow } from "./drawn-parts";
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
        background: "var(--card)",
        border: `2px solid ${PEN}`,
        borderRadius: cssCorners(SHEET_CORNERS),
        boxShadow: sheetShadow(selected),
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: "none",
        WebkitUserSelect: "none",
        display: "flex",
        flexDirection: "column",
        padding: 10,
        boxSizing: "border-box",
        color: "var(--text)",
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
              color="var(--text)"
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
          className={kind === "estimate" ? CARD_GRID_CLASS : undefined}
          style={
            kind === "choice"
              ? { ...optionsArea, flexDirection: "column", gap: 4 }
              : kind === "yesNo"
                ? { ...optionsArea, flexWrap: "wrap", alignContent: "flex-start", gap: 4 }
                : { ...optionsArea, ...cardGrid }
          }
          data-vote-kind={kind}
          data-board-control
          onPointerDown={stop}
          onDoubleClick={stop}
        >
          {results.counts.map(({ option: opt, count }) => {
            const mine = myVote === opt;
            const isTop = opt === top && count > 0;
            const share = o.revealed && results.total > 0 ? count / results.total : 0;
            const press = {
              type: "button",
              "data-board-control": true,
              "data-vote-top": isTop ? "" : undefined,
              onClick: () => castVote(opt),
              "aria-label": `Vote ${opt}${o.revealed ? ` (${count} vote${count === 1 ? "" : "s"})` : ""}`,
              "aria-pressed": mine,
            } as const;
            if (kind === "estimate") {
              return (
                <button
                  key={opt}
                  {...press}
                  // Its minimum in a class, so a coarse pointer's 44 px
                  // (min-touch-coarse) can win over it, as an inline one can't.
                  className="min-touch-coarse flex min-h-9 min-w-9 justify-center"
                  style={{ gridColumn: `span ${cardColumns(opt, o.w)}` }}
                >
                  <EstimateCard
                    value={opt}
                    count={o.revealed ? count : 0}
                    mine={mine}
                    top={isTop}
                  />
                </button>
              );
            }
            const row = kind === "choice";
            const thumb = row ? undefined : THUMBS[opt.trim().toLowerCase()];
            // Three answers are too narrow for the hand and the word side by side.
            const stacked = !row && (o.w - 24) / o.options.length < 96;
            return (
              <button
                key={opt}
                {...press}
                className="min-touch-coarse min-w-9"
                title={row ? opt : undefined}
                style={{
                  ...answer,
                  ...(row
                    ? { width: "100%", minHeight: 36, justifyContent: "space-between" }
                    : { flex: "1 1 0", height: 48, justifyContent: "center", gap: 8 }),
                  ...(stacked ? { flexDirection: "column", gap: 0, fontSize: 12 } : undefined),
                  padding: row ? "0 10px" : "0 4px",
                  fontWeight: row ? 500 : 700,
                  borderColor: mine ? "var(--accent)" : isTop ? "var(--text)" : PEN,
                  boxShadow: mine
                    ? "inset 0 0 0 1px var(--accent)"
                    : isTop
                      ? "inset 0 0 0 1px var(--text)"
                      : undefined,
                  background: !row && isTop ? TOP_PAINT : "var(--card)",
                }}
              >
                {row && share > 0 && <RowShare share={share} top={isTop} />}
                {thumb && <ThumbSign thumb={thumb} className={stacked ? "h-6 w-6" : "h-7 w-7"} />}
                {/* A row holds two lines: more ran over the options around it. */}
                <span
                  className={
                    row
                      ? "relative line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]"
                      : undefined
                  }
                >
                  {opt}
                </span>
                {row && share > 0 && (
                  <span
                    style={{
                      position: "relative",
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {`${count} · ${Math.round(share * 100)}%`}
                  </span>
                )}
                {row ? (
                  mine && <Tick />
                ) : (
                  <CornerMarks count={o.revealed ? count : 0} mine={mine} />
                )}
              </button>
            );
          })}
        </div>
      )}
      <div
        data-vote-footer=""
        // A finger's 44 px cards reach further down: it stands clear of them.
        className="pointer-coarse:-mb-1.5"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "2px 6px",
          fontSize: 12,
          lineHeight: "16px",
          color: "var(--sub)",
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

/** The paint of the option most people picked, and of the others' shares. */
const TOP_PAINT = inkMix("var(--pigment-success)", "var(--card)", 0.36);
const SHARE_PAINT = inkMix("var(--pigment-accent2)", "var(--card)", 0.3);
const optionsArea: React.CSSProperties = { display: "flex", flex: 1, minHeight: 0 };
/** An answer's hand: anything between yes and no is neither up nor down. */
const THUMBS: Record<string, Thumb | undefined> = {
  yes: "up",
  no: "down",
  abstain: "side",
  "not sure": "side",
  maybe: "side",
};
/** An option that's a picture ("☕"): drawn larger, or it's a grey speck. */
const PICTURE = new RegExp("^\\p{Extended_Pictographic}\\uFE0F?$", "u");
const isPicture = (opt: string) => PICTURE.test(opt.trim());

/** A yes, a no, or a line of a list: a slip with a pen line round it. */
const answer: React.CSSProperties = {
  position: "relative",
  borderWidth: PEN_PX,
  borderStyle: "solid",
  borderRadius: cssCorners(SLIP_CORNERS),
  color: "var(--text)",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: 14,
  lineHeight: 1.2,
  textAlign: "start",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 4,
};
const countTag: React.CSSProperties = {
  ...PAPER_TAG,
  minWidth: 15,
  padding: "0 2px",
  fontFamily: COUNT_FONT,
  fontWeight: 700,
  lineHeight: "13px",
  textAlign: "center",
};

/** How far a list's line fills once revealed: its share of the votes. */
function RowShare({ share, top }: { share: number; top: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-vote-share={share}
      style={{
        position: "absolute",
        left: 2,
        top: 2,
        bottom: 2,
        width: `calc((100% - 4px) * ${share})`,
        borderRadius: "4px 2px 2px 3px",
        background: top ? TOP_PAINT : SHARE_PAINT,
      }}
    />
  );
}

/** Beside your own choice, as written by hand. */
function Tick() {
  return (
    <svg
      viewBox="0 0 16 16"
      width={13}
      height={13}
      style={{ position: "relative", flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.4 8.4Q4.6 10.2 6 12.8Q8.6 6.8 13.4 3"
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** On the corners of a card or an answer: a tick if it's yours, and its votes once they show. */
function CornerMarks({ count, mine }: { count: number; mine: boolean }) {
  return (
    <>
      {mine && (
        <span style={{ position: "absolute", right: -6, top: -6 }}>
          <Tick />
        </span>
      )}
      {count > 0 && (
        <span style={{ ...countTag, position: "absolute", right: -6, bottom: -4, fontSize: 12 }}>
          {count}
        </span>
      )}
    </>
  );
}

// ── An estimate's cards ─────────────────────────────────────────────────

/** Columns of one card, wider to a finger; a long value takes more than one (cardColumns). */
const CARD_GRID_CLASS =
  "grid-cols-[repeat(auto-fill,minmax(36px,1fr))] pointer-coarse:grid-cols-[repeat(auto-fill,minmax(44px,1fr))]";
/** Rows as tall as the vote has room for, up to a card's own shape: 36 px at the least (lib/vote-kinds). */
const cardGrid: React.CSSProperties = {
  display: "grid",
  gridAutoRows: "minmax(auto, 52px)",
  alignContent: "start",
  gap: 4,
};

/** The size of a card's value; a shirt's letters fit on the shirt. */
function valueSize(value: string): number {
  if (isPicture(value)) return 20;
  const length = Array.from(value).length;
  if (cardPicture(value) === "shirt") return length > 1 ? 12 : 14;
  return length > 2 ? 14 : 17;
}

const TOP_RING = ring(20, 20, 16.6, 16, -2.1, 0.5);

/** One value of the scale on a small playing card: raised once it's yours, ringed if most people chose it. */
function EstimateCard({
  value,
  count,
  mine,
  top,
}: {
  value: string;
  /** Its votes, once revealed. */
  count: number;
  mine: boolean;
  top: boolean;
}) {
  const wide = Array.from(value).length > 3;
  const numbered = cardPicture(value) === "level";
  return (
    <span
      className="relative flex h-full max-w-full items-center justify-center px-1"
      style={{
        // A longer value's card lies on its side, as wide as its columns.
        ...(wide ? { width: "100%" } : { aspectRatio: "3 / 4" }),
        minWidth: 30,
        boxSizing: "border-box",
        border: `${PEN_PX}px solid ${mine ? "var(--accent)" : PEN}`,
        borderRadius: cssCorners(VALUE_CORNERS),
        background: "var(--card)",
        boxShadow: mine
          ? `inset 0 0 0 1px var(--accent), 2px 4px 0 ${HARD_SHADE}`
          : `1.5px 1.5px 0 ${HARD_SHADE}`,
        transform: mine ? "translateY(-3px)" : undefined,
        color: "var(--text)",
        fontFamily: COUNT_FONT,
        fontSize: valueSize(value),
        fontWeight: 700,
        lineHeight: 1.15,
      }}
    >
      <CardArt value={value} selected={mine} />
      {top && (
        <svg
          viewBox="0 0 40 40"
          className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d={TOP_RING}
            fill="none"
            stroke="var(--success)"
            strokeWidth={3}
            strokeLinecap="round"
          />
        </svg>
      )}
      <span
        className={
          drawnOnly(value)
            ? "sr-only"
            : cn(
                "relative line-clamp-2 text-center [overflow-wrap:anywhere]",
                numbered && "[.hc_&]:bg-card"
              )
        }
      >
        {value}
      </span>
      <CornerMarks count={count} mine={mine} />
    </span>
  );
}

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
          className="min-touch-coarse border-[1.5px] border-border bg-card hover:border-accent"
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
            gap: 10,
            padding: "0 10px 0 8px",
            borderRadius: answer.borderRadius,
            color: "var(--text)",
            fontSize: 13,
            lineHeight: 1.2,
            textAlign: "start",
            cursor: "pointer",
          }}
        >
          <KindPicture kind={k.id} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{k.label}</span>
            <span className="block truncate text-xs leading-tight text-sub">{k.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** What a kind of vote looks like: a hand of cards, a thumb up beside one down, a list with a tick. */
function KindPicture({ kind }: { kind: VoteKind }) {
  if (kind === "yesNo") {
    return (
      <span className="flex w-9 shrink-0 justify-center" aria-hidden="true">
        <ThumbSign thumb="up" className="h-6 w-6" />
        <ThumbSign thumb="down" className="-ms-1.5 mt-1 h-6 w-6" />
      </span>
    );
  }
  return (
    <span className="flex w-9 shrink-0 justify-center">
      <InkArt drawing={kind === "estimate" ? VOTE_CARDS : VOTE_LIST} still className="h-8 w-8" />
    </span>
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
            width: 19,
            height: 19,
            borderRadius: "52% 48% 50% 50% / 49% 52% 48% 51%",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            lineHeight: 1,
            fontWeight: 700,
            boxSizing: "border-box",
            // Their presence colour, as a dab of paint in a pen ring.
            background: inkMix(f.person?.color ?? "var(--border)", "var(--card)", 0.5),
            border: `1.25px solid ${PEN}`,
            color: "var(--text)",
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
  borderRadius: "6px 5px 7px 5px / 5px 7px 5px 6px",
  border: `1.25px solid ${PEN}`,
  background: "var(--card)",
  color: "var(--text)",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 4,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: "nowrap",
};

/** A rubber stamp, small enough for the footer's line (globals.css, `.ink-stamp`). */
const consensusBadge: React.CSSProperties = {
  margin: "2px 5px 2px 3px",
  padding: "0 6px",
  border: "1.5px solid currentColor",
  borderRadius: "6px 4px 7px 4px / 4px 7px 4px 6px",
  outline: "1px solid currentColor",
  outlineOffset: 1.5,
  background: "var(--card)",
  color: "var(--success)",
  fontWeight: 700,
  rotate: "-2deg",
};

export const VotingObject = memo(VotingObjectImpl);
