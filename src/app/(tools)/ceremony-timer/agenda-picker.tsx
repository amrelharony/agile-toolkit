"use client";

import { ListOrdered } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/section-card";
import {
  CLOCK_TO_SET,
  CURTAIN,
  HAND_MIRROR,
  ONE_TWO_FOUR,
  OWN_AGENDA,
  PLAN_ON_TABLE,
  ROUND_THE_TEAM,
  SIEVE,
} from "@/lib/ink/drawings/options/ceremony-timer";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { agendaSeconds, durationText, type Agenda, type AgendaId, type AgendaKey } from "./agenda";
import { AgendaCut } from "./agenda-strip";

/** What people do in each; one the team saved is a sheet of its own. */
const PICTURE: Record<AgendaId, InkDrawing> = {
  daily: ROUND_THE_TEAM,
  planning: PLAN_ON_TABLE,
  refinement: SIEVE,
  review: CURTAIN,
  retro: HAND_MIRROR,
  "one-two-four-all": ONE_TWO_FOUR,
  custom: CLOCK_TO_SET,
};

/**
 * The agendas to run, each with its length (from the team's cadence until
 * they change it): the built-in ones, then the team's own, saved by name.
 * Nothing is picked until someone picks.
 */
export function AgendaPicker({
  agendas,
  selected,
  onPick,
}: {
  agendas: readonly Agenda[];
  selected: AgendaKey | null;
  onPick: (id: AgendaKey) => void;
}) {
  const builtIn = agendas.filter((a) => !a.saved);
  const named = agendas.filter((a) => a.saved);
  const row = (a: Agenda) => {
    const total = agendaSeconds(a);
    const active = a.id === selected;
    // The length and the segment count take the row's own colour, undimmed:
    // at 70% opacity text-sub on the card was 3.7:1 and a picked row 3.5:1,
    // under the 4.5:1 small text needs. The smaller size sets them apart.
    return (
      <li key={a.id}>
        <Button
          variant="ghost"
          onClick={() => onPick(a.id)}
          aria-pressed={active}
          className={cn(
            "h-auto md-fine:h-auto min-h-11 w-full justify-between gap-3 px-3 py-1.5 text-left text-sm [&_[data-chosen]]:size-5 [&_svg]:size-full",
            active
              ? "border border-accent/30 bg-accent/10 text-accent"
              : "text-sub hover:bg-surface-hover hover:text-text"
          )}
        >
          <ChoicePicture
            drawing={PICTURE[a.id as AgendaId] ?? OWN_AGENDA}
            chosen={active}
            className="h-10 w-10"
          />
          <span className="min-w-0 flex-1 whitespace-normal break-words">
            {a.label}
            {a.segments.length > 1 && (
              <span className="flex flex-wrap items-center gap-x-2 text-xs">
                {a.segments.length} segments
                <AgendaCut seconds={a.segments.map((s) => s.seconds)} />
              </span>
            )}
          </span>
          <span className="shrink-0 font-data text-xs tabular-nums">
            {total > 0 ? durationText(total) : "set a length"}
          </span>
        </Button>
      </li>
    );
  };

  return (
    <SectionCard title="Agenda" icon={ListOrdered} titleSize="sm">
      <ul className="flex flex-col gap-1" aria-label="Agendas">
        {builtIn.map(row)}
      </ul>
      {named.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sub">Your agendas</h3>
          <ul className="flex flex-col gap-1" aria-label="Your agendas">
            {named.map(row)}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
