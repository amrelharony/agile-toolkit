"use client";

/**
 * Pass the phone: each person in turn picks up to 4 words that fit the
 * subject on a sheet that starts empty (the form is keyed by sheet), then
 * taps "Done, hide my picks". The sheet joins the totals in the Johari tab's
 * memory and leaves the screen at once; focus moves to the status line,
 * which says only how many people have picked. Running totals never show.
 *
 * "Show the window" turns on once KNOW_JOHARI_MIN people have picked, and
 * closes the round: the form goes, no more sheets can join, and the totals
 * are saved with Undo. "Start a new round" (after asking) is the only way
 * on, and its window replaces these totals when it is saved.
 *
 * While the round is open the Johari tab keeps the earlier window and the
 * person's own-words controls off the screen; "Stop the round" (asking
 * first once anyone has picked) leaves it and brings them back.
 */

import { useEffect, useId, useRef, type RefObject } from "react";
import { Eye, RotateCcw, Square } from "lucide-react";
import { ChoiceAnswerForm } from "@/components/collab/vote-room/choice-answer-form";
import { Tally } from "@/components/ink/tally";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { AMR_PASS_IT_ON } from "@/lib/mascot/pictures/pass-it-on";
import type { ChoiceDraft } from "@/lib/realtime/vote-room/choice";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { KNOW_JOHARI_PASS_NOTE } from "@/lib/site/know-disclosure";
import { KNOW_JOHARI_MIN, KNOW_MAX } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { unitAfter } from "@/lib/utils/unit-after";
import type { KnowWord } from "@/lib/know-each-other/words";

/** A name in a sheet's title, cut to 40. */
const titleName = (name: string) => cutText(name, 40);

/** What the status line says after `people` sheets. */
export function passStatus(people: number): string {
  if (people === 0) return "Hand the phone to the first person.";
  if (people >= KNOW_MAX.people) {
    return `${people} people have picked, the most one round takes. Show the window.`;
  }
  return `${people} ${unitAfter(people, "people")} ${people === 1 ? "has" : "have"} picked. Hand it on.`;
}

/** The ids a sheet picked. */
export const pickedIds = (draft: ChoiceDraft) =>
  Object.entries(draft)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([id]) => id);

export function JohariPass({
  name,
  words,
  sheet,
  people,
  closed,
  replaceLine,
  problem,
  onSheet,
  onShow,
  onNewRound,
  onStop,
  statusRef,
}: {
  name: string;
  /** The set's words, in the person's seeded order. */
  words: readonly KnowWord[];
  /** The sheet number, so each person starts on an empty form. */
  sheet: number;
  /** How many have picked in this round (never which words). */
  people: number;
  /** The round's window is saved: no more sheets. */
  closed: boolean;
  replaceLine: string | null;
  /** Why the last Show the window saved nothing. */
  problem: string | null;
  onSheet: (picks: string[]) => VoteSubmitResult;
  onShow: () => void;
  /** Ask, then start again with an empty round. */
  onNewRound: () => void;
  /** Ask once anyone has picked, then drop the picks so far and leave the round. */
  onStop: () => void;
  /**
   * The status line, which takes focus after each sheet; the tab focuses it
   * too when a new round starts.
   */
  statusRef: RefObject<HTMLParagraphElement>;
}) {
  const noteId = useId();
  const lastPeople = useRef(people);

  // After each sheet, focus the status line (read once, as focus lands).
  useEffect(() => {
    if (people > lastPeople.current) statusRef.current?.focus();
    lastPeople.current = people;
  }, [people, statusRef]);

  const full = people >= KNOW_MAX.people;
  const ready = people >= KNOW_JOHARI_MIN;

  if (closed) {
    return (
      <div className="min-w-0 space-y-2">
        <p className="text-sm text-sub">
          This round is closed: its totals are in the window below. A new round replaces them once
          its window is saved.
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-touch-coarse gap-1.5"
          onClick={onNewRound}
        >
          <RotateCcw aria-hidden="true" />
          Start a new round
        </Button>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      <p id={noteId} className="text-sm text-sub">
        {KNOW_JOHARI_PASS_NOTE.replace(/\{name\}/g, name).replace(
          /\{min\}/g,
          String(KNOW_JOHARI_MIN)
        )}
      </p>
      <AmrBeside picture={AMR_PASS_IT_ON}>
        <p ref={statusRef} tabIndex={-1} className="text-sm font-medium text-text outline-none">
          {passStatus(people)}
        </p>
        <Tally
          shape="sheet"
          count={people}
          of={Math.max(people, KNOW_JOHARI_MIN)}
          className="mt-2"
          itemClassName="h-7 w-7"
        />
      </AmrBeside>
      {!full && (
        <div className="min-w-0 space-y-2 rounded-lg border border-border bg-surface p-3">
          <h4 className="break-words text-sm font-semibold text-text">Words that fit {name}</h4>
          <p className="text-sm text-sub">{name}, skip this one.</p>
          <ChoiceAnswerForm
            key={sheet}
            sheet={{
              id: `peer:${sheet}`,
              title: `Pick up to ${KNOW_MAX.picks} words that fit ${titleName(name)}. ${titleName(name)}, skip this one.`,
              mode: "multi",
              limit: KNOW_MAX.picks,
              options: words.map((w) => ({ id: w.id, text: w.label })),
            }}
            submitLabel="Done, hide my picks"
            onSubmit={async (draft) => onSheet(pickedIds(draft))}
          />
        </div>
      )}
      {replaceLine && <p className="text-sm text-sub">{replaceLine}</p>}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          type="button"
          variant="toolkit"
          className="gap-1.5"
          disabled={!ready}
          aria-describedby={ready ? undefined : noteId}
          onClick={onShow}
        >
          <Eye aria-hidden="true" />
          Show the window
        </Button>
        <Button type="button" variant="ghost" className="min-touch-coarse gap-1.5" onClick={onStop}>
          <Square aria-hidden="true" />
          Stop the round
        </Button>
      </div>
    </div>
  );
}
