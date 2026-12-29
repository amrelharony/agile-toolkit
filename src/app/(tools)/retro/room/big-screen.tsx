"use client";

/**
 * What the Retro host's big screen shows (`RoomBigScreen`): the phase, how
 * many cards each column holds, and from Discuss on the top-voted cards,
 * everyone's (cards hide only in Write, where the screen shows no card text,
 * only the counts, as on everyone's phone). A Lean Coffee thumbs vote shows above them: how many voted while
 * it's open, the totals once it's closed (if at least 3 voted). Card text
 * renders as React text only.
 */

import { useMemo, useRef } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { Tally } from "@/components/ink/tally";
import { columnPaper, columnTone } from "@/components/retro/column-paper";
import { VoteDots } from "@/components/retro/vote-dots";
import type { RoomTimer } from "@/lib/realtime/room-timer";
import type { TimedBoard } from "@/lib/retro/board-timer";
import { votesWithGroup } from "@/lib/retro/cards";
import { isLeanCoffee, topicsByVotes } from "@/lib/retro/lean-coffee";
import { ThumbRows } from "../components/thumb-rows";
import { PhaseStop, columnPictures } from "../components/retro-art";
import { PHASES, type BoardState, type RetroCard } from "../types";
import type { RoomPoll } from "./protocol";
import { shownTotals, thumbsHiddenLine, thumbsVerdict } from "./thumbs-vote-card";

/** Top cards the big screen lists from Discuss on. */
const TOP_CARDS = 6;

/**
 * The Board's own timer as a room timer, for the big screen: shown while it
 * runs and once it has run out (counting the overtime from that moment),
 * not while it sits paused.
 */
export function useBoardTimer(board: TimedBoard) {
  const { timerSeconds: seconds, timerRunning: running, timerEndsAt } = board;
  const endsAtRef = useRef<number | null>(null);
  const zeroAtRef = useRef<number | null>(null);
  const wasRunningRef = useRef(running);
  return useMemo<RoomTimer | null>(() => {
    const wasRunning = wasRunningRef.current;
    wasRunningRef.current = running;
    const base = { totalSeconds: Math.max(1, seconds), label: "", autoReveal: false };
    if (running) {
      zeroAtRef.current = null;
      endsAtRef.current = timerEndsAt ?? Date.now() + seconds * 1000;
      return { ...base, endsAt: endsAtRef.current, pausedSeconds: seconds };
    }
    if (seconds === 0) {
      // From its end, which may be before this page heard of it (a tab behind another).
      if (wasRunning && zeroAtRef.current === null) {
        zeroAtRef.current = Math.min(Date.now(), endsAtRef.current ?? Date.now());
      }
      return zeroAtRef.current === null
        ? null
        : { ...base, endsAt: zeroAtRef.current, pausedSeconds: 0 };
    }
    zeroAtRef.current = null;
    return null;
  }, [running, seconds, timerEndsAt]);
}

/**
 * The thumbs vote on the big screen: the question, then a count or the
 * totals, or, closed with fewer than THUMBS_MIN_VOTERS voters, a line that
 * the totals stay hidden.
 */
function BigScreenPoll({ poll }: { poll: RoomPoll }) {
  const totals = shownTotals(poll);
  return (
    <section
      aria-label="Keep going or move on?"
      className="space-y-1 rounded-lg border border-accent/40 bg-card px-5 py-4"
    >
      <p className="text-2xl font-bold">Keep going or move on?</p>
      <p className="break-words text-xl text-sub">{poll.topic}</p>
      {poll.open ? (
        <p className="font-data text-3xl">
          {`${poll.voters} ${poll.voters === 1 ? "person has" : "people have"} voted`}
        </p>
      ) : totals ? (
        <>
          <ThumbRows keep={totals.keep} move={totals.move} large className="py-1" />
          <p className="font-data text-3xl">{`Keep going ${totals.keep} · Move on ${totals.move}`}</p>
          <p className="text-xl text-sub">{thumbsVerdict(totals)}</p>
        </>
      ) : (
        <p className="text-2xl">{thumbsHiddenLine(poll.voters, false)}</p>
      )}
    </section>
  );
}

export function RetroBigScreenRound({
  board,
  poll = null,
}: {
  board: BoardState;
  /** The Lean Coffee thumbs vote running, as the room shares it. */
  poll?: RoomPoll | null;
}) {
  const phase = PHASES.find((p) => p.key === board.phase);
  const counts = board.format.columns.map((col) => ({
    key: col.key,
    label: col.label,
    color: col.color,
    n: board.cards.filter((c) => c.columnKey === col.key && c.groupedWith === null).length,
  }));
  const pictures = columnPictures(board.format.columns);
  const paper = new Map(board.format.columns.map((c) => [c.key, columnPaper(c.color)]));
  const later = board.phase === "discuss" || board.phase === "actions";
  // Each card with its group's votes, as the board ranks them; a Lean Coffee's
  // topics, as its runner orders them.
  const votesOf = votesWithGroup(board.cards);
  const ranked: Pick<RetroCard, "id" | "text" | "votes" | "columnKey">[] = isLeanCoffee(board)
    ? topicsByVotes(board.cards)
    : board.cards
        .filter((c) => c.groupedWith === null)
        .map((c) => ({ id: c.id, text: c.text, votes: votesOf(c), columnKey: c.columnKey }))
        .sort((a, b) => b.votes - a.votes);
  const top = later ? ranked.slice(0, TOP_CARDS) : [];
  return (
    <div className="space-y-5">
      {phase && (
        // The four pictures without words: the heading under them says the phase.
        <div className="flex max-w-3xl" aria-hidden="true">
          {PHASES.map((p) => (
            <div key={p.key} className="min-w-0 flex-1">
              <PhaseStop phase={p.key} current={phase.key} large />
            </div>
          ))}
        </div>
      )}
      <h2 className="text-3xl font-bold">{phase ? `${phase.label} phase` : "Retro"}</h2>
      {phase && <p className="text-2xl text-sub">{phase.description}</p>}
      {poll && <BigScreenPoll poll={poll} />}
      {later && top.length > 0 ? (
        <ol aria-label="Top cards" className="space-y-5">
          {top.map((c, i) => (
            <li
              key={c.id}
              className="ink-note relative flex items-start justify-between gap-4 px-4 pb-4 pt-3"
              style={paper.get(c.columnKey)}
            >
              {/* Its place, written by CSS: the list already counts them out loud. */}
              <InkCircle
                decorative
                seed={i + 1}
                paint={i < 3 ? "tool" : undefined}
                className="h-10 w-10 font-data text-xl"
              >
                <span data-place={i + 1} className="before:content-[attr(data-place)]" />
              </InkCircle>
              <span className="min-w-0 flex-1 break-words text-2xl">{c.text}</span>
              <span className="shrink-0 font-data text-2xl text-sub">
                {c.votes} {c.votes === 1 ? "vote" : "votes"}
              </span>
              <VoteDots votes={c.votes} large />
            </li>
          ))}
        </ol>
      ) : (
        <ul aria-label="Cards per column" className="flex flex-wrap gap-4">
          {counts.map((c) => (
            <li key={c.key} className="ink-box flex min-w-44 flex-col gap-2 px-5 py-4">
              <span className="flex items-center gap-3">
                {pictures && (
                  <InkArt
                    drawing={pictures[c.key]}
                    still
                    rich
                    className="h-[4.5rem] w-[4.5rem] shrink-0"
                  />
                )}
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-xl text-sub">{c.label}</span>
                  <span className="font-data text-5xl font-bold">{c.n}</span>
                </span>
              </span>
              {/* A blank card for each, up to twenty: nobody's words show while people write. */}
              <Tally
                shape="card"
                count={c.n}
                tone={columnTone(c.color)}
                className="min-h-6 max-w-[15rem]"
                itemClassName="h-6 w-6"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
