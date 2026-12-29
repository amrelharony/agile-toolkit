import { InkArt } from "@/components/ink/ink-art";
import { TrailStop, type StepState } from "@/components/ink/ink-circle";
import { DECIDED, PROPOSED, TALKED_OVER, WITHDRAWN } from "@/lib/ink/drawings/options/rfc-tracker";
import type { InkDrawing } from "@/lib/ink/types";
import { outlined } from "@/lib/ink/unpainted";
import { cn } from "@/lib/utils";

export type RfcStatus = "draft" | "in_review" | "decided" | "withdrawn";

/** The stops not reached yet, in pencil. */
const AHEAD = { review: outlined(TALKED_OVER), decided: outlined(DECIDED) };

interface Stop {
  label: string;
  art: InkDrawing;
  state: StepState;
  /** What the page says about this stop: the day it was opened, or decided. */
  note?: string;
  /** Decided once, and open again since. */
  was?: boolean;
}

/**
 * The stops an RFC has passed and has ahead of it. A withdrawn one stops at its
 * own end: nobody noted how far it had come, so nothing between is claimed.
 */
export function stopsOf(rfc: { status: RfcStatus; openedAt: string; decidedAt?: string }): Stop[] {
  const { status, openedAt, decidedAt } = rfc;
  const draft: Stop = { label: "Draft", art: PROPOSED, state: "done", note: openedAt };
  if (status === "withdrawn") {
    return [draft, { label: "Withdrawn", art: WITHDRAWN, state: "now" }];
  }
  const now = ["draft", "in_review", "decided"].indexOf(status);
  const at = (i: number): StepState => (i < now ? "done" : i === now ? "now" : "next");
  return [
    { ...draft, state: at(0) },
    { label: "In review", art: now < 1 ? AHEAD.review : TALKED_OVER, state: at(1) },
    {
      label: "Decided",
      art: now < 2 ? AHEAD.decided : DECIDED,
      state: at(2),
      note: decidedAt,
      was: !!decidedAt && status !== "decided",
    },
  ];
}

/**
 * How far an RFC has come, for the eye: its state is in the box above, and its
 * days are in the line under its title. "day 12" stands on the stretch ahead.
 */
export function RfcTrail({
  status,
  openedAt,
  decidedAt,
  ageDays,
  className,
}: {
  status: RfcStatus;
  openedAt: string;
  decidedAt?: string;
  ageDays: number;
  className?: string;
}) {
  const stops = stopsOf({ status, openedAt, decidedAt });
  const ended = status === "decided" || status === "withdrawn";
  return (
    <div className={cn("@container", className)} aria-hidden="true" data-trail={status}>
      <div className="flex">
        {stops.map((s, i) => (
          <span
            key={s.label}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center text-xs"
          >
            <TrailStop
              index={i}
              count={stops.length}
              state={s.state}
              nextState={stops[i + 1]?.state}
              markClassName="h-12 w-12"
            >
              <InkArt drawing={s.art} still prints className="h-7 w-7" />
            </TrailStop>
            {!ended && s.state === "now" && (
              // Over the line; on a phone the stretch is short, and the number goes under it.
              <span className="absolute left-full top-0.5 flex -translate-x-1/2 flex-col items-center gap-3 font-data text-sub @md:flex-row @md:gap-[0.6ch]">
                <span>day</span> <span>{ageDays}</span>
              </span>
            )}
            {ended && s.state === "now" ? (
              <span
                className={cn("ink-stamp", status === "decided" ? "text-success" : "text-danger")}
              >
                {s.label}
              </span>
            ) : (
              <span className={s.state === "now" ? "font-semibold text-text" : "text-sub"}>
                {s.label}
              </span>
            )}
            {s.note && (
              <span className="font-data text-sub">
                {s.was && "was "}
                <span className="whitespace-nowrap">{s.note}</span>
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
