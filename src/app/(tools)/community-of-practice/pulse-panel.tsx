"use client";

/**
 * The Pulse tab: five statements on how the community is going, asked now
 * and then. "Take the pulse" loads the vote kit (Run a live round on
 * everyone's phones, or Enter counts), and Save round keeps the totals.
 * Past pulses list each statement's mean (held back under 3 answers) and,
 * when both pulses had 3 answers or more, how it moved since the one
 * before. A pulse can be deleted, with Undo.
 *
 * The page keeps this panel mounted whatever tab shows, so an open room is
 * never taken away by a tab.
 */

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { HeartPulse, Trash2 } from "lucide-react";
import type { EndLiveRoomRef } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { dayLabel, plural, uniqueNames } from "@/lib/community/model";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import {
  COMMUNITY_PULSE_QUESTIONS,
  PULSE_DROP,
  PULSE_MIN_N,
  orderedPulses,
  pulseLines,
  pulseMoves,
  type PulseMove,
} from "@/lib/community/pulse";
import { COMMUNITY_PULSE_LINE } from "@/lib/site/community-disclosure";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  type CommunityPulse,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { removeWithUndo } from "@/lib/utils/undoable";
import type { CommunityHandle, PulseSave } from "./handle";
import { PulseTrack } from "./pulse-track";

const PulseRoom = dynamic(
  part(() => import("./pulse-room").then((m) => m.PulseRoom)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the pulse round…
      </p>
    ),
  }
);

const signed = (n: number) => (n > 0 ? `up ${n}` : n < 0 ? `down ${Math.abs(n)}` : "no change");

/** How a statement moved. One big enough to notice says when who answered can explain it. */
const moveText = (m: PulseMove) =>
  `${signed(m.change)} since the pulse before${
    Math.abs(m.change) >= PULSE_DROP && !m.clear ? ", which can be who answered" : ""
  }`;

/** A pulse's heading: its day, how many answered, and "counted" for count entry. */
const pulseLabel = (p: CommunityPulse) =>
  `${dayLabel(p.at)}, ${plural(p.responses, "answer")}${p.source === "count" ? ", counted" : ""}`;

function PastPulse({
  pulse,
  name,
  earlier,
  members,
  onDelete,
}: {
  pulse: CommunityPulse;
  /** The pulse in its delete's name, its own in the list (two may share a day). */
  name: string;
  earlier: CommunityPulse | undefined;
  /** How many members the community has. */
  members: number;
  onDelete: () => void;
}) {
  const lines = pulseLines(pulse);
  const moves = earlier ? pulseMoves(earlier, pulse, members) : null;
  return (
    <li className="space-y-2 p-3 @container">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="min-w-0 flex-1 text-sm font-semibold text-text">{pulseLabel(pulse)}</h4>
        <IconButton
          label={`Delete the pulse of ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          onClick={onDelete}
        />
      </div>
      <ul className="space-y-4 @lg:space-y-2">
        {lines.map((q) => {
          const move = moves?.find((m) => m.id === q.id);
          return (
            <li
              key={q.id}
              className="grid items-center gap-x-3 gap-y-0.5 text-sm @lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,11rem)]"
            >
              <span className="min-w-0 text-text">{q.text}</span>
              <PulseTrack
                mean={q.mean}
                before={move?.from}
                className="-mx-2 max-w-60 @lg:-top-1.5 @lg:relative @lg:mx-0 @lg:max-w-none"
              />
              <span className="text-sub">
                {q.mean === null
                  ? `Held back: fewer than ${PULSE_MIN_N} answers`
                  : `${q.mean} of 5${move ? `, ${moveText(move)}` : ""}`}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

export function PulsePanel({
  handle,
  savePulse,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
}: {
  handle: CommunityHandle;
  savePulse: (communityId: string, pulse: CommunityPulse) => PulseSave;
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** Whether the open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: EndLiveRoomRef;
}) {
  const { community: c, write, log } = handle;
  const [open, setOpen] = useState(false);
  const pulses = orderedPulses(c);
  const names = uniqueNames(pulses.map(pulseLabel));
  const roundHeading = useRef<HTMLHeadingElement>(null);
  const focusRound = useRef(false);
  // The button goes once pressed: focus lands on the round's heading.
  useEffect(() => {
    if (!open || !focusRound.current) return;
    focusRound.current = false;
    roundHeading.current?.focus();
  }, [open]);

  const pastHeading = useRef<HTMLHeadingElement>(null);
  const remove = (p: CommunityPulse) => {
    removeWithUndo<CommunityPulse>({
      label: `Deleted the pulse of ${dayLabel(p.at)}`,
      update: (fn) => {
        const w = write((cur: PracticeCommunity, now) => ({
          ...cur,
          pulses: fn(cur.pulses ?? []),
          updatedAt: now,
        }));
        if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
      },
      match: (x) => x.id === p.id,
    });
    // The pulse went: focus lands on the list's heading.
    pastHeading.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm text-sub">{COMMUNITY_PULSE_LINE}</p>
        <ol className="list-decimal space-y-0.5 pl-5 text-sm text-text">
          {COMMUNITY_PULSE_QUESTION_IDS.map((q) => (
            <li key={q}>{COMMUNITY_PULSE_QUESTIONS[q]}</li>
          ))}
        </ol>
      </div>
      {open ? (
        <section aria-labelledby={`${c.id}-round`} className="space-y-2">
          <h3
            id={`${c.id}-round`}
            ref={roundHeading}
            tabIndex={-1}
            className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Take the pulse
          </h3>
          <PulseRoom
            key={c.id}
            community={c}
            savePulse={savePulse}
            onLiveChange={onLiveChange}
            onRoomEndedChange={onRoomEndedChange}
            endRoomRef={endRoomRef}
          />
        </section>
      ) : (
        <Button
          type="button"
          variant="toolkit"
          className="gap-1.5"
          onClick={() => {
            focusRound.current = true;
            setOpen(true);
          }}
        >
          <HeartPulse className="h-4 w-4" aria-hidden="true" />
          Take the pulse
        </Button>
      )}
      <section aria-labelledby={`${c.id}-pulses`} className="space-y-2">
        <h3
          id={`${c.id}-pulses`}
          ref={pastHeading}
          tabIndex={-1}
          className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Past pulses
        </h3>
        {pulses.length === 0 ? (
          <p className="text-sm text-sub">No pulse saved yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {pulses.map((p, i) => (
              <PastPulse
                key={p.id}
                pulse={p}
                name={names[i]}
                earlier={pulses[i + 1]}
                members={c.members?.length ?? 0}
                onDelete={() => remove(p)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
