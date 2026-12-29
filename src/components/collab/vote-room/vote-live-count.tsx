"use client";

/**
 * How many people have answered, the only number a round shows before
 * Reveal. Never per question: that would show who skipped what. Drawn too:
 * a slip in a ballot box for each answer, a flag at the number that lets the
 * results show, and the box unlocked past it. The slips are all alike and
 * fill from the left, so they say how many and never who.
 *
 * Changes are announced politely through the app's live region, debounced
 * so a burst of answers is one announcement, not one per ballot.
 */

import { useEffect, useRef } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { BALLOT_BOX, BALLOT_BOX_OPEN } from "@/lib/ink/drawings/options/vote-room";
import type { RoundPhase } from "@/lib/realtime/vote-room/protocol";
import { cn } from "@/lib/utils";

/** Quiet time before a changed count is announced. */
export const LIVE_COUNT_ANNOUNCE_MS = 1_500;

export interface VoteLiveCountProps {
  ballots: number;
  /** People in the room now, the host included. */
  present: number;
  minN: number;
  phase: RoundPhase | null;
  className?: string;
}

function answersText(n: number): string {
  return `${n} ${n === 1 ? "person has" : "people have"} answered`;
}

/** The sentence the count shows (and announces). */
export function liveCountText({ ballots, present, minN, phase }: VoteLiveCountProps): string {
  if (phase === "revealed") return `Round closed: ${answersText(ballots)}.`;
  const room = `${present} ${present === 1 ? "person" : "people"} in the room.`;
  const more = Math.max(0, minN - ballots);
  const rule =
    more > 0
      ? ` Results can show once ${minN} have answered (${more} more).`
      : " Enough answers to reveal.";
  return `${answersText(ballots)}. ${room}${rule}`;
}

export function VoteLiveCount(props: VoteLiveCountProps) {
  const announce = useAnnounce();
  const text = liveCountText(props);
  // Only the answers are announced: the room chip already says who joins and leaves.
  const spoken =
    props.phase === "revealed"
      ? `Round closed: ${answersText(props.ballots)}.`
      : `${answersText(props.ballots)}.`;
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (last.current === null) {
      last.current = spoken;
      return;
    }
    if (last.current === spoken) return;
    const t = window.setTimeout(() => {
      last.current = spoken;
      announce(spoken);
    }, LIVE_COUNT_ANNOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [spoken, announce]);

  const enough = props.phase === "revealed" || props.ballots >= props.minN;
  return (
    <p className={cn("flex items-center gap-3 text-sm text-text", props.className)}>
      <InkArt
        drawing={enough ? BALLOT_BOX_OPEN : BALLOT_BOX}
        still
        rich
        className="h-12 w-12 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block">{text}</span>
        <AnswersIn {...props} />
      </span>
    </p>
  );
}

/** The most places drawn as slips, one line on a phone; a fuller room is a tube with the same flag. */
const SLIPS_MAX = 12;
const SLIP = "h-[1.125rem] w-[1.125rem]";

/** One place per person in the room, or up to the number the results need. */
function AnswersIn({ ballots, present, minN, phase }: VoteLiveCountProps) {
  const places = phase === "revealed" ? ballots : Math.max(ballots, present, minN);
  const gate = Math.min(minN, places);
  if (places < 1) return null;
  return (
    <span
      className="mt-1.5 flex min-h-6 max-w-xs flex-wrap items-end gap-0.5"
      aria-hidden="true"
      data-answers-in={`${Math.min(ballots, places)}/${places}`}
    >
      {places <= SLIPS_MAX ? (
        <>
          <Tally shape="slip" count={ballots} of={gate} itemClassName={SLIP} />
          <PoleFlag className="mx-0.5" />
          <Tally shape="slip" count={ballots - gate} of={places - gate} itemClassName={SLIP} />
        </>
      ) : (
        <span className="relative block w-full pt-2.5">
          <span className="meter">
            <span className="meter-fill" style={{ width: `${(ballots / places) * 100}%` }} />
          </span>
          <PoleFlag
            className="absolute bottom-0"
            style={{ left: `calc(${(gate / places) * 100}% - 2.5px)` }}
          />
        </span>
      )}
    </span>
  );
}
