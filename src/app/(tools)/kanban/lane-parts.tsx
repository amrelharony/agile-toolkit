import type { ReactNode } from "react";
import { User } from "lucide-react";
import { LaneHeadArt } from "@/components/boards/board-art";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import { CLASS_ART } from "@/lib/ink/drawings/options/kanban";
import type { InkTone } from "@/lib/ink/types";
import type { KanbanClassOfService } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * What both Kanban boards are drawn with: the lanes, the places a WIP limit
 * leaves in one, a card's paper and picture, and who has it.
 */

/**
 * A lane: it runs down the whole board, however few cards are in it. A plain block on
 * paper: a stretched column doesn't grow by the cards that move to the next sheet.
 */
export const LANE =
  "relative isolate flex min-w-0 flex-col print:block rounded-[10px_7px_12px_8px] border border-border bg-surface p-2 w-[80vw] xs:w-[70vw] sm:w-auto";

/** A lane's head: a coat of paint, in the state's colour once it is over its limit. */
export function LaneHead({
  tone,
  seed,
  children,
}: {
  tone?: InkTone;
  seed: number;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate -mx-2 -mt-2 mb-2.5 px-2 pb-2.5 pt-2" data-lane-tone={tone}>
      <LaneHeadArt tone={tone ?? "accent"} seed={seed} />
      {children}
    </div>
  );
}

/** The count in a lane's head, on its slip of paper. */
export const LANE_COUNT =
  "shrink-0 rounded-[4px_6px_5px_3px] border border-border bg-card px-1.5 font-data text-xs leading-5 text-sub";

/** The bar's paint past the limit: the state's own, or the board's while it is no fault. */
const OVER_FILL: Partial<Record<InkTone, string>> = { danger: "bg-danger", warning: "bg-warning" };

/** More places than this are a bar: nobody counts them one by one. */
const PLACES_MAX = 12;

/**
 * A WIP limit as places for cards: a card in each one taken, a dashed one for each
 * still free, and what is over the limit past the gate. Decorative: the head says
 * "4 / 3" too.
 */
export function WipPlaces({
  count,
  limit,
  over = "danger",
  className,
}: {
  count: number;
  /** 0: no limit, so nothing to draw. */
  limit: number;
  /** The paint of the cards past the gate. */
  over?: InkTone;
  className?: string;
}) {
  if (limit <= 0) return null;
  const extra = Math.max(0, count - limit);
  if (Math.max(count, limit) > PLACES_MAX) {
    return (
      <Meter
        small
        value={count}
        max={limit}
        fill={extra ? OVER_FILL[over] : undefined}
        className={className}
      />
    );
  }
  return (
    <div
      className={cn("flex flex-wrap items-center gap-y-0.5", className)}
      aria-hidden="true"
      data-wip-places={`${count}/${limit}`}
    >
      <Tally shape="card" count={count} of={limit} tone="accent" />
      {extra > 0 && (
        <>
          <span className="mx-1 h-5 shrink-0 rounded-full border-l-[3px] border-text" />
          <Tally shape="card" count={extra} tone={over} />
        </>
      )}
    </div>
  );
}

/** A Flow card's paper, by its class of service: plain, but for the ones treated differently. */
export const CLASS_PAPER: Record<KanbanClassOfService, InkTone | undefined> = {
  standard: undefined,
  expedite: "danger",
  fixed_date: "warning",
  intangible: "plum",
};

/** What a card's class of service is like, on its corner. A standard card has nothing special. */
export function ClassMark({ cls }: { cls: KanbanClassOfService }) {
  if (cls === "standard" || !CLASS_ART[cls]) return null;
  return <InkArt drawing={CLASS_ART[cls]} still className="-mr-0.5 -mt-0.5 h-8 w-8 shrink-0" />;
}

/** Whoever has the card, or the ring that waits for them. */
export function HolderBadge({ name }: { name: string | undefined }) {
  if (name) return <PersonBadge name={name} className="h-7 w-7" />;
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-sub"
      aria-hidden="true"
    >
      <User className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );
}
