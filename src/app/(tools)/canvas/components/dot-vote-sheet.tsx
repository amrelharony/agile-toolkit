"use client";

import { useId, useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  Eye,
  ListChecks,
  Minus,
  Plus,
  Send,
  Square,
  Vote,
} from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { nib } from "@/lib/ink/draft";
import { VOTE_SCOPE_ART } from "@/lib/ink/drawings/options/canvas-people";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  DOT_VOTE_BUDGET_DEFAULT,
  DOT_VOTE_BUDGET_MAX,
  DOT_VOTE_BUDGET_MIN,
  type DotVoteScope,
  type DotVoteScopeKind,
} from "@/lib/whiteboard/dot-vote";
import { setDotVoting, useDotVoteStore } from "@/lib/whiteboard/dot-vote-store";
import { useBoardSessionStore } from "@/lib/whiteboard/session-store";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import {
  DOT_VOTE_TOP,
  dotVoteKeepsCounts,
  endBoardDotVote,
  revealBoardDotVote,
  startBoardDotVote,
} from "../hooks/use-dot-vote";
import { useBoardPeopleStore } from "../lib/board-people";
import { dotVoteScopeChoices, type DotVoteScopeChoices } from "../lib/dot-vote-scope";
import type { DotVoteStatusInput } from "../lib/pick-status";
import { SWIPE } from "./bar-parts";
import { CanvasSheet } from "./canvas-sheet";

/**
 * A 44 px button in the sheet. One at its end (Fewer dots at 1) is
 * aria-disabled, never disabled: focus on it stays, and the board's keys
 * with it.
 */
const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-sm text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-transparent aria-disabled:opacity-40 aria-disabled:hover:bg-transparent";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-accent";

const DOT = disc(10, 10, 7.4);
const DOT_RIM = nib(ring(10, 10, 7.4, 7.2, -2.2, 0.3), 2, 4);
const DOT_TICK = nib("M6.2 10.6Q8.2 12 9.4 14Q11.2 9.6 14.6 6.8", 2.4, 5);

/**
 * The dots a person has, as many as they are, one on the next where they have
 * many: whole while in hand, a ticked ring once stuck on. Decorative: the
 * number is beside them.
 */
function Dots({
  budget,
  left = budget,
  className,
}: {
  budget: number;
  left?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("pointer-events-none inline-flex shrink-0", className)}
      data-budget-dots={`${left}/${budget}`}
    >
      {Array.from({ length: budget }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 20 20"
          className={cn("h-5 w-5 shrink-0", i > 0 && (budget > 5 ? "-ml-1" : "ml-0.5"))}
          focusable="false"
        >
          <path d={DOT} fill={i < left ? "var(--pigment-accent3)" : "var(--card)"} />
          <path className="ink-fill-ink" d={DOT_RIM} />
          {i >= left && <path className="ink-fill-ink" d={DOT_TICK} />}
        </svg>
      ))}
    </span>
  );
}

/** The most voters drawn. A row cut short would leave out the ones still to vote: the words do for more. */
const MOST_HEADS = 20;

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

/** What each scope choice covers, as its row says it. */
function scopeRows(choices: DotVoteScopeChoices) {
  const rows: { kind: DotVoteScopeKind; label: string; count: number; ids: string[] }[] = [];
  if (choices.selection) {
    rows.push({
      kind: "selection",
      label: "Selection",
      count: choices.selection.count,
      ids: choices.selection.ids,
    });
  }
  if (choices.frames) {
    const names = choices.frames.names;
    rows.push({
      kind: "frames",
      label: names.length === 1 ? names[0] : `${names.length} frames`,
      count: choices.frames.count,
      ids: choices.frames.ids,
    });
  }
  rows.push({ kind: "board", label: "Whole board", count: choices.board.count, ids: [] });
  return rows;
}

/**
 * The board's dot vote, for its facilitators (the owner and the
 * co-facilitators): a new one (what it covers: the selected stickies,
 * their frames or the selected frames, or the whole board; the dots each
 * person has, 1 to 10; whether one sticky may take several), and while
 * one runs, its controls: who has voted, this person's own dots (Done,
 * Vote), Reveal and End; once revealed, its results: Sort by votes, Select
 * top 3, Top 3 → Retro actions (the owner's own board only) and End. A
 * sheet from the bottom on a phone, the panel on wider screens, every
 * button 44 px. Opened from the selection's menus and More, the Board
 * menu, the board's own menu and the status slot's Results.
 */
export function DotVoteSheet({
  boardId,
  canVote,
  canEdit,
  status,
  onSortByVotes,
  onSelectTop,
  onSendTop,
}: {
  boardId: string;
  /** This person places dots (an editor or a commenter). */
  canVote: boolean;
  /** This person can edit the board (the reveal's stamp, Sort by votes). */
  canEdit: boolean;
  /** The vote as the status slot has it (hooks/use-dot-vote). */
  status: DotVoteStatusInput | null;
  onSortByVotes: () => void;
  onSelectTop: () => void;
  /** Top 3 → Retro actions: the owner's own board only. */
  onSendTop?: () => void;
}) {
  const open = useBoardChromeStore((s) => s.sheet === "dotVote");
  const close = () => useBoardChromeStore.getState().closeSheet("dotVote");
  const vote = useBoardSessionStore((s) =>
    s.boardId === boardId ? (s.session?.vote ?? null) : null
  );
  const voting = useDotVoteStore((s) => s.voteId !== null && s.voting);
  const selfId = useBoardSessionStore((s) => s.selfId);
  const people = useBoardPeopleStore((s) => s.people);
  const keepsCounts = useMemo(() => {
    if (!vote) return false;
    const present = new Set<string>();
    people.forEach((p) => present.add(p.roomId ?? p.id));
    return dotVoteKeepsCounts(vote, selfId, present);
  }, [vote, selfId, people]);
  const scopeName = useId();

  // What a new vote can cover, from the selection as the sheet opens.
  const choices = useMemo(() => {
    if (!open) return null;
    const me = useBoardSessionStore.getState().selfId ?? "";
    const objects = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.boardId === boardId
    );
    return scopeRows(dotVoteScopeChoices(useCanvasStore.getState().selection, objects, me));
  }, [open, boardId]);
  // A choice picked, for this opening's choices only: each opening starts
  // on the first (the selection, or its frames), as the menus' row says.
  const [kind, setKind] = useState<{ of: typeof choices; kind: DotVoteScopeKind } | null>(null);
  const [budget, setBudget] = useState(DOT_VOTE_BUDGET_DEFAULT);
  const [stacking, setStacking] = useState(true);
  // The first choice unless one was picked (and is still there).
  const picked =
    (kind?.of === choices ? choices?.find((c) => c.kind === kind.kind) : null) ??
    choices?.[0] ??
    null;
  const voters = status?.voters ?? 1;
  const fewest = budget <= DOT_VOTE_BUDGET_MIN;
  const most = budget >= DOT_VOTE_BUDGET_MAX;

  const start = () => {
    if (!picked || picked.count === 0) return;
    const scope: DotVoteScope = { kind: picked.kind, ids: picked.ids };
    if (startBoardDotVote({ scope, budget, stacking })) close();
  };

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="half"
      title={
        <>
          <Vote className="h-4 w-4 text-accent" aria-hidden="true" />
          Dot vote
        </>
      }
      label="Dot vote"
      description="A vote on the board's stickies, for everyone on the board."
      closeLabel="Close dot vote"
      data-testid="dot-vote-sheet"
      bodyClassName="space-y-4 px-3 pb-4 pt-3"
    >
      {vote ? (
        <section aria-label="This vote" className="space-y-3">
          <p className="text-sm text-text">
            {vote.revealed ? "Votes revealed" : `${status?.voted ?? 0} of ${voters} voted`}
            <span className="text-sub">
              {` · ${plural(vote.budget, "dot")} each${vote.stacking ? "" : ", one per sticky"}`}
            </span>
          </p>
          {!vote.revealed && voters <= MOST_HEADS && (
            <Tally
              shape="head"
              count={status?.voted ?? 0}
              of={voters}
              limit={MOST_HEADS}
              tone="success"
              itemClassName="h-6 w-6"
            />
          )}
          {!vote.revealed && canVote && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-sub">
                {voting ? `Your dots: ${status?.left ?? 0} left` : "You are not voting now"}
              </span>
              <button type="button" className={BUTTON} onClick={() => setDotVoting(!voting)}>
                {voting ? "Done voting" : "Vote"}
              </button>
              {/* A row of its own that keeps its place, so neither button moves when one is pressed. */}
              <Dots
                budget={vote.budget}
                left={status?.left ?? 0}
                className={cn("w-full", !voting && "invisible")}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {vote.revealed ? (
              <>
                {canEdit && (
                  <button
                    type="button"
                    className={BUTTON}
                    onClick={() => {
                      close();
                      onSortByVotes();
                    }}
                  >
                    <ArrowDownWideNarrow className="h-4 w-4" aria-hidden="true" />
                    Sort by votes
                  </button>
                )}
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    close();
                    onSelectTop();
                  }}
                >
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  Select top {DOT_VOTE_TOP}
                </button>
                {onSendTop && (
                  <button type="button" className={BUTTON} onClick={onSendTop}>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Top {DOT_VOTE_TOP} → Retro actions
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className={PRIMARY}
                onClick={() => {
                  if (revealBoardDotVote(canEdit)) close();
                }}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                Reveal
              </button>
            )}
            <button
              type="button"
              className={cn(BUTTON, "text-danger hover:bg-danger/10")}
              onClick={() => {
                if (endBoardDotVote()) close();
              }}
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              End
            </button>
          </div>
          <p className="text-xs text-sub">
            {vote.revealed
              ? keepsCounts
                ? "A tie for third place picks every sticky in it. End keeps each sticky's count on it."
                : "A tie for third place picks every sticky in it. End clears the counts: nobody here can save them on the stickies."
              : "Ending now keeps no counts. Reveal shows everyone's dots and keeps each sticky's count."}
          </p>
        </section>
      ) : (
        <form
          aria-label="Start a dot vote"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wider text-sub">
              What it covers
            </legend>
            <div className="flex flex-col gap-1">
              {(choices ?? []).map((c) => (
                <label
                  key={c.kind}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-sm text-text hover:bg-surface-deep",
                    picked?.kind === c.kind && SWIPE
                  )}
                >
                  <input
                    type="radio"
                    name={scopeName}
                    value={c.kind}
                    checked={picked?.kind === c.kind}
                    onChange={() => setKind({ of: choices, kind: c.kind })}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <InkArt
                    drawing={VOTE_SCOPE_ART[c.kind]}
                    still
                    rich
                    className={cn("h-11 w-11 shrink-0", c.count === 0 && "opacity-50")}
                  />
                  <span className="min-w-0 truncate">{c.label}</span>
                  <span className="ml-auto shrink-0 text-xs text-sub">
                    {c.count === 1 ? "1 sticky" : `${c.count} stickies`}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Dots each" className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-sm text-sub">Dots each</span>
              <button
                type="button"
                className={BUTTON}
                aria-label="Fewer dots"
                aria-disabled={fewest || undefined}
                onClick={
                  fewest ? undefined : () => setBudget((b) => Math.max(DOT_VOTE_BUDGET_MIN, b - 1))
                }
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <output
                aria-live="polite"
                className="min-w-8 text-center font-mono text-base font-semibold tabular-nums text-text"
              >
                {budget}
              </output>
              <button
                type="button"
                className={BUTTON}
                aria-label="More dots"
                aria-disabled={most || undefined}
                onClick={
                  most ? undefined : () => setBudget((b) => Math.min(DOT_VOTE_BUDGET_MAX, b + 1))
                }
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              {/* A row of its own: nothing beside it moves as it fills. */}
              <Dots budget={budget} className="mt-1 w-full" />
            </div>
            <button
              type="button"
              aria-pressed={stacking}
              onClick={() => setStacking((on) => !on)}
              className={cn(
                BUTTON,
                stacking && "border-accent/50 bg-accent/20 text-accent hover:bg-accent/20"
              )}
            >
              Several dots on one sticky
            </button>
          </div>
          <p className="text-xs text-sub">
            Everyone sees only their own dots until you reveal them.
          </p>
          <button type="submit" className={PRIMARY} disabled={!picked || picked.count === 0}>
            <Vote className="h-4 w-4" aria-hidden="true" />
            Start for everyone
          </button>
        </form>
      )}
    </CanvasSheet>
  );
}
