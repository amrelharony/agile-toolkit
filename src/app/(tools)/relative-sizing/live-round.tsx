"use client";

import { useMemo, useRef, useState } from "react";
import { VoteRoundPanel, type EndLiveRoomRef } from "@/components/collab/vote-room";
import type { SaveVoteRound } from "@/components/collab/vote-room/save-round";
import { AmrBeside } from "@/components/shared/amr-still";
import { SpanBracket, VoteStack, stackHeight } from "@/components/stories/vote-line";
import { PenRing } from "@/components/stories/pen-ring";
import { CONSENSUS_LABELS } from "@/lib/estimation/consensus";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import {
  LIVE_BATCH_MAX,
  liveBatch,
  liveCandidates,
  roundVerdicts,
  type StoryVerdict,
  sizingQuestionnaire,
} from "@/lib/relative-sizing/live";
import type { SizingBoard } from "@/lib/relative-sizing/state";
import { cn } from "@/lib/utils";

/**
 * "Ask the room": every phone places the picked stories privately, as a
 * vote room's scale round with the buckets as the scale. The room sees
 * totals only, from the round's minN; a story fewer people placed is
 * withheld. Save round applies the totals to the board (the page's
 * `onSave`, with Undo); "Enter counts" takes counted hands instead.
 */
export function LiveRound({
  board,
  onSave,
  onStart,
  onLiveChange,
  endRoomRef,
  crypto,
}: {
  board: SizingBoard;
  onSave: SaveVoteRound;
  /** A live room opened, asking about this many stories (for the history log). */
  onStart?: (stories: number) => void;
  /** The room opened (true), or ended or the panel went (false): the page holds the board meanwhile. */
  onLiveChange?: (live: boolean) => void;
  /** Set while the room is open: ends it for every phone, before the page takes it away. */
  endRoomRef?: EndLiveRoomRef;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const candidates = liveCandidates(board);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [optional, setOptional] = useState(true);
  // A room stays open until the host ends it, even once its save (or a
  // card dragged on the board) leaves no story to ask about: the panel
  // keeps the round the room opened with.
  const [hosting, setHosting] = useState(false);
  // One room brings several onLiveChange calls (opened, results shown,
  // saved): only the first after null is it opening, logged once.
  const wasOpen = useRef(false);
  const chosen = (picked ?? liveBatch(board)).filter((id) => candidates.some((c) => c.id === id));
  const questionnaire = useMemo(
    () => (chosen.length > 0 ? sizingQuestionnaire(board, chosen, optional) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by the stories asked and the buckets
    [board.id, board.title, board.anchorItemId, board.buckets, chosen.join(","), optional]
  );
  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const base = p ?? liveBatch(board);
      return on ? [...base.filter((x) => x !== id), id] : base.filter((x) => x !== id);
    });

  const allPlaced = (
    <p className="text-sm text-sub">
      Every story is placed. A live round asks about the ones not placed or still to talk about.
    </p>
  );
  // Over an open room the line is an aside, and the room has its own pictures.
  if (candidates.length === 0 && !hosting)
    return <AmrBeside picture={AMR_ALL_DONE}>{allPlaced}</AmrBeside>;

  return (
    <div className="space-y-3">
      {candidates.length === 0 ? (
        allPlaced
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-text">
            Stories to ask about ({chosen.length} of {LIVE_BATCH_MAX} at most)
          </legend>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {candidates.map((c) => {
              const on = chosen.includes(c.id);
              return (
                <li key={c.id}>
                  <label className="flex min-h-11 items-center gap-2 pointer-fine:md:min-h-9 text-sm text-text">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && chosen.length >= LIVE_BATCH_MAX}
                      onChange={(e) => toggle(c.id, e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0">{c.title}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <label className="flex min-h-11 items-center gap-2 pointer-fine:md:min-h-9 text-sm text-text">
            <input
              type="checkbox"
              checked={optional}
              onChange={(e) => setOptional(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            Let people skip stories they don&apos;t know
          </label>
        </fieldset>
      )}
      <VoteRoundPanel
        tool="relative-sizing"
        toolName="Relative Sizing"
        questionnaire={questionnaire}
        onSave={onSave}
        onLiveChange={(room) => {
          const opened = room !== null && !wasOpen.current;
          wasOpen.current = room !== null;
          setHosting(room !== null);
          onLiveChange?.(room !== null);
          if (opened) onStart?.(questionnaire?.questions.length ?? 0);
        }}
        renderResults={(result) => <SizingResults result={result} board={board} />}
        endRoomRef={endRoomRef}
        {...(crypto !== undefined ? { crypto } : {})}
      />
    </div>
  );
}

/**
 * One story on the line of buckets: a dot for each person who put it there, a pen
 * ring round the bucket it goes to, or a bracket from the lowest to the highest.
 */
function Placements({
  text,
  points,
  counts,
  verdict,
}: {
  text: string;
  points: VoteRoundResult["scale"]["points"];
  counts: readonly number[];
  verdict: StoryVerdict | undefined;
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const most = Math.max(0, ...counts);
  const at = (label: string) => points.findIndex((p) => p.label === label);
  const goes = verdict?.kind === "placed" ? at(verdict.label) : -1;
  const [low, high] =
    verdict?.kind === "outlier" ? [at(verdict.low ?? ""), at(verdict.high ?? "")] : [-1, -1];
  const grid = { gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` };
  return (
    <div className="max-w-xl">
      <ol className="grid" style={grid} aria-label={`Placements of “${text}”`}>
        {points.map((p, i) => {
          const n = counts[i] ?? 0;
          return (
            <li
              key={p.value}
              className={cn(
                "flex min-w-0 flex-col items-center text-center text-xs",
                n > 0 ? "text-text" : "text-sub"
              )}
              aria-label={`${p.label}: ${n} of ${total}`}
            >
              <span
                className="flex w-full items-end justify-center border-b-[1.5px] border-text/70 pb-0.5"
                style={{ height: stackHeight(most) + 4 }}
              >
                <VoteStack count={n} most={most} outlier={i === low || i === high} />
              </span>
              <span className="my-2 block max-w-full font-semibold [overflow-wrap:anywhere]">
                {i === goes ? <PenRing>{p.label}</PenRing> : p.label}
              </span>
              {n}
            </li>
          );
        })}
      </ol>
      {low >= 0 && high > low && (
        <div className="grid" style={grid}>
          <SpanBracket from={low} to={high} />
        </div>
      )}
    </div>
  );
}

/** Per story: how many people put it in each bucket, and what that says. */
export function SizingResults({ result, board }: { result: VoteRoundResult; board: SizingBoard }) {
  const verdicts = new Map(roundVerdicts(result, board).map((v) => [v.itemId, v]));
  return (
    <ul className="space-y-3" aria-label="Where the room placed each story">
      {result.questions.map((q) => {
        const v = verdicts.get(q.id);
        return (
          <li key={q.id} className="space-y-1">
            <p className="text-sm font-medium text-text">{q.text}</p>
            {!q.distribution || v?.kind === "withheld" ? (
              <p className="text-xs text-sub">Fewer than {result.minN} placed it.</p>
            ) : (
              <>
                <Placements
                  text={q.text}
                  points={result.scale.points}
                  counts={q.distribution}
                  verdict={v}
                />
                <p className="text-xs text-sub">
                  {v?.kind === "placed"
                    ? `${CONSENSUS_LABELS[v.level]}: it goes in ${v.label}.`
                    : v?.kind === "outlier"
                      ? `${CONSENSUS_LABELS.spread}: from ${v.low} to ${v.high}. It goes to Talk about it.`
                      : ""}
                </p>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
