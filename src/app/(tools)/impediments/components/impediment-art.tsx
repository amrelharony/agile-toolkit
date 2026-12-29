import { Barrier } from "@/components/ink/barrier";
import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { INSIDE, OUTSIDE } from "@/lib/ink/drawings/options/impediments";
import { GATE_UP } from "@/lib/ink/drawings/options/signs";
import { ring } from "@/lib/ink/pen";
import type { ImpedimentStatus } from "@/lib/impediments/model";
import type { ImpedimentSeverity } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isSeverity } from "../helpers";

/* The tracker's drawn parts. All decorative: the words stand beside each. */

/** How many of the barrier's four fields are painted. */
const LEVEL: Record<ImpedimentSeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };

export const levelOf = (severity: string | undefined) =>
  isSeverity(severity) ? LEVEL[severity] : 0;

const DISC = nib(ring(12, 12, 9.4, 9.4, -2.2, 0.24), 2, 3);
const UP = nib("M12 17.2L12 7.4M7.8 11.2L12 7L16.2 11.2", 2.4, 5);

/**
 * What is in the way: a barrier, the more of it painted the worse it is. An
 * escalated one is on its way up; past a resolved one the road is open.
 */
export function ImpedimentPicture({
  severity,
  status,
  className,
}: {
  severity: string | undefined;
  status: ImpedimentStatus;
  className?: string;
}) {
  if (status === "resolved") {
    return <InkArt drawing={GATE_UP} still rich className={cn("shrink-0", className)} />;
  }
  return (
    <span className={cn("ink-slot relative block shrink-0", className)} aria-hidden="true">
      <Barrier level={levelOf(severity)} className="h-full w-full" />
      {status === "escalated" && (
        <svg
          viewBox="0 0 24 24"
          className="absolute -right-1.5 -top-1.5 h-6 w-6"
          focusable="false"
          data-escalated=""
        >
          <circle cx={12} cy={12} r={9.2} fill="var(--card)" />
          <circle className="ink-tint ink-fill-warning" cx={12} cy={12} r={9.2} />
          <path className="ink-fill-ink" d={DISC} />
          <path className="ink-fill-ink" d={UP} />
        </svg>
      )}
    </span>
  );
}

/** Inside the team against outside it, as shares of one tube between a house and a fence. */
export function SideTube({ inside, outside }: { inside: number; outside: number }) {
  const total = inside + outside;
  if (total <= 0) return null;
  return (
    <div className="flex max-w-xl items-center gap-2" aria-hidden="true" data-sides="">
      <InkArt drawing={INSIDE} still rich className="h-9 w-9 shrink-0" />
      <div className="meter min-w-0 flex-1">
        <div className="meter-fill bg-accent" style={{ width: `${(inside / total) * 100}%` }} />
        <div
          className="meter-fill"
          style={{ width: `${(outside / total) * 100}%`, backgroundColor: "var(--pigment-wood)" }}
        />
      </div>
      <InkArt drawing={OUTSIDE} still rich className="h-9 w-9 shrink-0" />
    </div>
  );
}
