"use client";

/**
 * The Stances tab: where your time goes across the Scrum Master stances.
 * - Your reading: spread 20 points over the eight stances and the four
 *   easy to slip into, then Log reading (a self reading).
 * - Ask the team: an anonymous dot round on Quick Vote's room, or counted
 *   from paper slips (`team-round.tsx`, loaded on first use). Only totals
 *   are kept, from 5 answers.
 * - Below both, where the results go: Where the time goes (your latest
 *   reading beside the team's latest round, Since last time, and a nudge
 *   when the stances easy to slip into took more than a quarter of your
 *   points), then the readings, each with Delete and Undo.
 *
 * The page loads this tab with next/dynamic and keeps it mounted while the
 * team round's room is open (`onLiveChange`), so switching tabs never ends
 * the room. The round asks the fixed stance list, so Load example, Clear
 * example and new or deleted readings never change what it asks. Changes
 * to example readings aren't logged.
 */

import { useCallback, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChartPie, Users } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { dayLabel, fitsRow, newReadingId } from "@/lib/coaching/model";
import { readStanceReadings } from "@/lib/coaching/rows";
import { STANCES_CREDIT } from "@/lib/coaching/stances";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { STANCE_ROUND_LINE } from "@/lib/site/coaching-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import type { CoachingLog } from "./coaching-handle";
import { StanceCompare } from "./stance-compare";
import { StanceForm, type StanceFormValues } from "./stance-form";
import { StanceReadings, readingName } from "./stance-readings";

/** The team round (the vote kit and Quick Vote's slip count) loads on Ask the team. */
const TeamRoundLazy = dynamic(() => import("./team-round").then((m) => m.TeamRound), {
  ssr: false,
  loading: () => (
    <p role="status" className="text-sm text-sub">
      Loading the team round…
    </p>
  ),
});

export interface StancesTabProps {
  /** The page's history log (the tab leaves examples out). */
  log: CoachingLog;
  /**
   * The team round opened (true) or closed (false): while it is live the
   * page keeps this tab mounted when another tab shows, so the room never
   * ends with a tab switch.
   */
  onLiveChange: (live: boolean) => void;
  /** Tests inject a fake for the team round's room (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

const NONE: readonly unknown[] = [];
const ws = () => useWorkspaceStore.getState();

/** Newest day first, then newest made. */
const newestFirst = (a: StanceReading, b: StanceReading) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function StancesTab({ log, onLiveChange, crypto }: StancesTabProps) {
  const raw = useWorkspaceStore((s) => s.stanceReadings) ?? NONE;
  const readings = useMemo(() => readStanceReadings(raw).sort(newestFirst), [raw]);
  const announce = useAnnounce();
  const [asking, setAsking] = useState(false);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());
  const liveReasonId = useId();

  const logFor = useCallback(
    (id: string): CoachingLog =>
      (action, payload) => {
        if (!isExampleId(id)) log(action, payload);
      },
    [log]
  );

  const logReading = (values: StanceFormValues) => {
    const now = new Date();
    const reading: StanceReading = {
      id: newReadingId(),
      date: todayLocalISO(now),
      source: "self",
      points: values.points,
      ...(values.note ? { note: values.note } : {}),
      createdAt: now.toISOString(),
    };
    if (!fitsRow(reading)) {
      setNote("This reading is too big to save. Shorten the note. Nothing was saved.");
      return;
    }
    setNote("");
    ws().upsertStanceReading(reading);
    logFor(reading.id)(COACHING_STUDIO_ACTIONS.STANCES_LOGGED, {
      readingId: reading.id,
      source: "self",
    });
    announce("Logged your reading.");
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const removeReading = (r: StanceReading) => {
    const at = readings.findIndex((x) => x.id === r.id);
    const neighbour = readings[at + 1] ?? readings[at - 1];
    const saved = (ws().stanceReadings ?? []).find((x) => x.id === r.id) ?? r;
    undoable({
      id: `stance-reading-removed-${r.id}`,
      label: `Deleted ${readingName(r)}`,
      apply: () => {
        ws().removeStanceReading(r.id);
        logFor(r.id)(COACHING_STUDIO_ACTIONS.READING_REMOVED, { readingId: r.id });
      },
      revert: () => {
        if (!(ws().stanceReadings ?? []).some((x) => x.id === r.id))
          ws().upsertStanceReading(saved);
      },
    });
    requestAnimationFrame(() => {
      const next = neighbour ? deleteButtons.current.get(neighbour.id) : null;
      (next ?? headingRef.current)?.focus();
    });
  };

  const roomChange = (room: LiveVoteRoom | null) => {
    const on = room !== null;
    setLive(on);
    onLiveChange(on);
  };

  const teamSaved = (reading: StanceReading) =>
    announce(`Saved the team's round of ${dayLabel(reading.date)}.`);

  return (
    <div className="space-y-5">
      <SectionCard title="Your reading" icon={ChartPie} contentClassName="space-y-3">
        <p className="text-sm text-sub">
          Spread 20 points over where your time went as a Scrum Master lately, then press Log
          reading.
        </p>
        <StanceForm onLog={logReading} />
        <p role="status" className={note ? "text-sm text-warning" : "sr-only"}>
          {note}
        </p>
        <SectionCreditLine credit={STANCES_CREDIT} />
      </SectionCard>

      <SectionCard title="Ask the team" icon={Users} contentClassName="space-y-3">
        <p className="text-sm text-sub">{STANCE_ROUND_LINE}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant={asking ? "outline" : "toolkit"}
            aria-expanded={asking}
            aria-describedby={asking && live ? liveReasonId : undefined}
            disabled={asking && live}
            onClick={() => setAsking((a) => !a)}
          >
            {asking ? "Hide the team round" : "Ask the team"}
          </Button>
          {asking && live && (
            <p id={liveReasonId} className="min-w-0 text-xs text-sub">
              End the live round to hide it.
            </p>
          )}
        </div>
        {asking && (
          <TeamRoundLazy log={log} onLiveChange={roomChange} onSaved={teamSaved} crypto={crypto} />
        )}
      </SectionCard>

      <StanceCompare readings={readings} />
      <StanceReadings
        ref={headingRef}
        readings={readings}
        onDelete={removeReading}
        buttonRef={(id, el) => {
          if (el) deleteButtons.current.set(id, el);
          else deleteButtons.current.delete(id);
        }}
      />
    </div>
  );
}
