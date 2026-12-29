import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { StepLink } from "@/components/ink/ink-circle";
import { personPaint } from "@/components/ink/person-badge";
import { draftBox, draftCurve, nib, type Point } from "@/lib/ink/draft";
import {
  ACTIVE,
  COMMANDER,
  MITIGATED,
  RESOLVED,
  SCRIBE,
  SEV1,
  SEV2,
  SEV3,
  SEV4,
} from "@/lib/ink/drawings/options/incident-commander";
import { ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { PIGMENT_VAR, type InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import type { Incident, IncidentStatus, Severity } from "../types";

/** The tool's pictures. All decorative: the words beside each say the same. */

export const SEVERITY_ART: Readonly<Record<Severity, InkDrawing>> = {
  sev1: SEV1,
  sev2: SEV2,
  sev3: SEV3,
  sev4: SEV4,
};

export const STATUS_ART: Readonly<Record<IncidentStatus, InkDrawing>> = {
  active: ACTIVE,
  mitigated: MITIGATED,
  resolved: RESOLVED,
};

/** Only the lines: for what hasn't come yet, or a place nobody has taken. */
const UNPAINTED =
  "opacity-60 [&_.ink-fill:not(.ink-fill-paper)]:hidden [&_.ink-glaze]:hidden [&_.ink-shade]:hidden";

const RAIL_LEFT = draftBox(3, 0, 7, 100, { seed: 3, r: 1.5, bow: 0.4 });
const RAIL_RIGHT = draftBox(70, 0, 7, 100, { seed: 8, r: 1.5, bow: 0.4 });

/**
 * The two rails of the severity ladder, down the whole list. Stretched to its
 * height, so their lines keep their own width.
 */
export function LadderRails() {
  return (
    <svg
      viewBox="0 0 80 100"
      preserveAspectRatio="none"
      className="ink-slot pointer-events-none absolute inset-y-0 left-0 -z-10 h-full w-20"
      aria-hidden="true"
      focusable="false"
    >
      {[RAIL_LEFT, RAIL_RIGHT].map((d) => (
        <g key={d}>
          <path className="ink-paint ink-fill-wood" d={d} />
          <path
            className="ink-rule ink-tone-ink"
            d={d}
            strokeWidth={1.75}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </svg>
  );
}

const RUNGS = [2, 5, 9, 12].map((seed) => {
  const d = draftBox(9, 1.5, 62, 6, { seed, r: 1.5, bow: 0.5 });
  return { d, line: nib(d, 1.75, seed) };
});

/** Who a level hits, standing on its rung of the ladder. */
export function LadderStep({ severity, index }: { severity: Severity; index: number }) {
  const rung = RUNGS[index % RUNGS.length];
  return (
    <span
      className="ink-slot flex w-20 shrink-0 flex-col items-center justify-end self-stretch"
      aria-hidden="true"
    >
      <InkArt drawing={SEVERITY_ART[severity]} still rich className="h-[3.25rem] w-[3.25rem]" />
      <svg viewBox="0 0 80 9" className="h-[9px] w-20" focusable="false">
        <path className="ink-fill-paper" d={rung.d} />
        <path className="ink-paint ink-fill-wood" d={rung.d} />
        <path className="ink-fill-ink" d={rung.line} />
      </svg>
    </span>
  );
}

const STOPS: readonly {
  status: IncidentStatus;
  word: string;
  at: "openedAt" | "mitigatedAt" | "resolvedAt";
}[] = [
  { status: "active", word: "Active", at: "openedAt" },
  { status: "mitigated", word: "Mitigated", at: "mitigatedAt" },
  { status: "resolved", word: "Resolved", at: "resolvedAt" },
];

/** The time a stop was reached: the clock's alone for today, with its day before that. */
function stopTime(iso: string | undefined, now: number): string {
  const at = new Date(iso ?? "");
  if (!Number.isFinite(at.getTime())) return "";
  const clock = { hour: "2-digit", minute: "2-digit" } as const;
  return at.toDateString() === new Date(now).toDateString()
    ? at.toLocaleTimeString(undefined, clock)
    : at.toLocaleString(undefined, { day: "numeric", month: "short", ...clock });
}

/**
 * The fire an incident is: burning, held, out, each stop with the time it was
 * reached. Decorative: the badge says the status, and the start and the timeline
 * the times.
 */
export function StatusTrail({
  incident,
  now,
  className,
}: {
  incident: Incident;
  now: number;
  className?: string;
}) {
  const here = STOPS.findIndex((s) => s.status === incident.status);
  return (
    <span className={cn("flex", className)} aria-hidden="true" data-status-trail={incident.status}>
      {STOPS.map((stop, i) => (
        <span key={stop.status} className="flex min-w-0 flex-1 flex-col items-center text-center">
          <span className="flex w-full items-center gap-1.5">
            {i > 0 ? <StepLink done={i <= here} /> : <span className="h-1.5 min-w-3 flex-1" />}
            <span className="flex h-14 w-14 shrink-0 items-center justify-center print:h-4 print:w-4">
              <InkArt
                drawing={STATUS_ART[stop.status]}
                still
                rich
                className={cn(i === here ? "h-14 w-14" : "h-11 w-11", i > here && UNPAINTED)}
              />
              <PaperStop />
            </span>
            {i < STOPS.length - 1 ? (
              <StepLink done={i < here} />
            ) : (
              <span className="h-1.5 min-w-3 flex-1" />
            )}
          </span>
          <span className={cn("text-xs", i === here ? "font-semibold text-text" : "text-sub")}>
            {stop.word}
          </span>
          {/* The line is kept while it is empty, so a stop reached moves nothing. */}
          <span className="min-h-4 font-data text-xs text-sub">
            {i <= here ? stopTime(incident[stop.at], now) : ""}
          </span>
        </span>
      ))}
    </span>
  );
}

/** On paper the drawings stay off: a ring keeps the place of one on a line. */
export function PaperStop() {
  return <span className="hidden h-3 w-3 rounded-full border-2 border-text print:block" />;
}

/** Somebody at the desk of a role: in their own colour once named, an outline until then. */
export function RoleHead({ role, name }: { role: "commander" | "scribe"; name?: string }) {
  const paint = name ? personPaint(name) : "accent";
  // The drawings are painted in the accent, so the person's colour takes its place.
  const style =
    paint === "accent" ? undefined : ({ "--pigment-accent": PIGMENT_VAR[paint] } as CSSProperties);
  return (
    <span className="ink-slot inline-flex shrink-0" style={style} aria-hidden="true">
      <InkArt
        drawing={role === "commander" ? COMMANDER : SCRIBE}
        still
        className={cn("h-9 w-9", !name && UNPAINTED)}
      />
    </span>
  );
}

/** The front of an envelope along a letter's lower edge: the letter is half in it. */
export function EnvelopeFront() {
  return (
    <svg
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-7 w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d="M0 1L50 19L100 1V28H0Z" />
      <path className="ink-tint ink-fill-accent2" d="M0 1L50 19L100 1V28H0Z" />
      <path
        className="ink-rule ink-tone-ink"
        d="M0 1Q26 11 50 19Q75 10 100 1M0 28L38 15M100 28L62 15"
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const DAY = 86_400_000;
const MONTH = { width: 90, floor: 19, tall: 15, short: 8 };
// Its two ends are marked, so a month with nothing in it is still a measure.
const MONTH_LINE = `M1 ${MONTH.floor + 0.4}Q${MONTH.width / 2} ${MONTH.floor - 0.4} ${MONTH.width - 1} ${MONTH.floor}M1.2 ${MONTH.floor - 3.6}V${MONTH.floor + 2.4}M${MONTH.width - 1.2} ${MONTH.floor - 3.6}V${MONTH.floor + 2.4}`;

/** The last 30 days as a line with a tick for each SEV-1 (tall) and SEV-2 (short) on its day. */
export function UrgentMonth({
  incidents,
  now,
}: {
  incidents: readonly Pick<Incident, "openedAt" | "severity">[];
  now: number;
}) {
  const from = now - 30 * DAY;
  const ticks = incidents.flatMap((i) => {
    const share = (Date.parse(i.openedAt) - from) / (30 * DAY);
    if ((i.severity !== "sev1" && i.severity !== "sev2") || !(share >= 0 && share <= 1.05)) {
      return [];
    }
    const x = r1(2 + Math.min(1, share) * (MONTH.width - 4));
    return [{ x, top: MONTH.floor - (i.severity === "sev1" ? MONTH.tall : MONTH.short) }];
  });
  return (
    <svg
      viewBox={`0 0 ${MONTH.width} 22`}
      className="h-[22px] w-[90px] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-urgent-ticks={ticks.length}
    >
      <path className="ink-rule ink-tone-sub" d={MONTH_LINE} strokeWidth={1.5} />
      {ticks.length > 0 && (
        <path
          className="ink-rule"
          stroke="var(--danger)"
          d={ticks.map((t) => `M${t.x} ${MONTH.floor - 0.4}V${t.top}`).join("")}
          strokeWidth={3}
        />
      )}
    </svg>
  );
}

const SPARK = { width: 76, height: 20 };

/** The weeks' incidents as a small line, ending in a ringed dot at the last full week. */
export function WeekLine({ weeks }: { weeks: readonly number[] }) {
  if (weeks.length < 2) return null;
  const most = Math.max(1, ...weeks);
  const at = (n: number, i: number): Point => [
    2 + (i / (weeks.length - 1)) * (SPARK.width - 8),
    SPARK.height - 4 - (n / most) * (SPARK.height - 8),
  ];
  const points = weeks.map(at);
  const [x, y] = points[points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
      className="h-5 w-[76px] shrink-0 overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-weeks={weeks.length}
    >
      <path
        className="ink-rule"
        stroke="currentColor"
        d={draftCurve(points, 0.4)}
        strokeWidth={1.8}
      />
      <circle cx={r1(x)} cy={r1(y)} r={3.4} fill="var(--card)" />
      <path fill="currentColor" d={nib(ring(x, y, 3.4, 3.4, -2, 0.2), 1.8, 3)} />
    </svg>
  );
}
