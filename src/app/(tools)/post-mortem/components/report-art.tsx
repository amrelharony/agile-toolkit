import type { ReactNode } from "react";
import { Nib } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { TrailStop, type StepState } from "@/components/ink/ink-circle";
import { PersonBadge } from "@/components/ink/person-badge";
import { PoleFlag } from "@/components/ink/ruler";
import { draftLine } from "@/lib/ink/draft";
import { DRAFT, PUBLISHED, REVIEW } from "@/lib/ink/drawings/options/post-mortem";
import type { InkDrawing } from "@/lib/ink/types";
import { dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import type { PMStatus, TimelineEntry } from "../types";

/* ---- How far it is ---- */

const STOPS: readonly { status: PMStatus; label: string; art: InkDrawing }[] = [
  { status: "draft", label: "Draft", art: DRAFT },
  { status: "review", label: "In review", art: REVIEW },
  { status: "published", label: "Published", art: PUBLISHED },
];

/** The three states on one trail, for the eye: the status box beside it says which one it is. */
export function StatusTrail({ status, className }: { status: PMStatus; className?: string }) {
  const now = STOPS.findIndex((s) => s.status === status);
  const at = (i: number): StepState => (i < now ? "done" : i === now ? "now" : "next");
  return (
    <div className={cn("flex", className)} aria-hidden="true" data-trail={status}>
      {STOPS.map((s, i) => (
        <span key={s.status} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <TrailStop
            index={i}
            count={STOPS.length}
            state={at(i)}
            nextState={at(i + 1)}
            markClassName="h-12 w-12"
          >
            <InkArt drawing={s.art} still prints className="h-7 w-7" />
          </TrailStop>
          <span className={cn("text-xs", i === now ? "font-semibold text-text" : "text-sub")}>
            {s.label}
          </span>
        </span>
      ))}
    </div>
  );
}

/* ---- Contributing factors ---- */

/** One factor is not the whole story: until there are two, a bone or two is still missing. */
const WANTED = 3;
const BONES_MAX = 8;
const H = 108;
const SPINE = H / 2;

export interface Bone {
  /** Its factor's number, "+4" for the ones there's no room for, or null where one is missing. */
  label: string | null;
  over: boolean;
  /** Where it meets the spine. */
  x: number;
}

/** The bones `n` factors make, from the tail to the head, and how wide the fish is then. */
export function bonesOf(n: number): { bones: Bone[]; width: number } {
  const places = n < 2 ? WANTED : Math.min(n, BONES_MAX);
  const step = places > 5 ? 20 : 30;
  const bones = Array.from({ length: places }, (_, i) => ({
    label: i >= n ? null : n > BONES_MAX && i === places - 1 ? `+${n - places + 1}` : String(i + 1),
    over: i % 2 === 0,
    x: 62 + i * step,
  }));
  return { bones, width: 62 + (places - 1) * step + 78 };
}

const HEAD = "M0 -23Q28 -25 47 -4Q50 0 47 4Q28 25 0 23Q-7 0 0 -23Z";
const TAIL = `M30 ${SPINE}L4 ${SPINE - 21}Q12 ${SPINE} 4.6 ${SPINE + 20}Z`;

/**
 * The factors as the bones of one fish: as many as the list has, with the list's
 * own numbers, all leading to the same head.
 */
export function FactorFish({ count, className }: { count: number; className?: string }) {
  const { bones, width } = bonesOf(count);
  const head = width - 54;
  return (
    <svg
      width={width}
      height={H}
      viewBox={`0 0 ${width} ${H}`}
      className={cn("pointer-events-none max-w-full", className)}
      aria-hidden="true"
      focusable="false"
      data-bones={bones.map((b) => b.label ?? "missing").join(" ")}
    >
      <path className="ink-paint ink-fill-danger" d={TAIL} style={{ opacity: 0.45 }} />
      <Nib d={TAIL} width={2.4} seed={3} />
      <Nib d={draftLine(24, SPINE, head, SPINE, { seed: 5, bow: 1 })} width={4} seed={2} />
      {bones.map((b, i) => {
        const tip = b.over ? 20 : H - 20;
        const d = draftLine(b.x - 17, tip, b.x, SPINE, { seed: i + 7, bow: 2.6 });
        return (
          <g key={i}>
            {b.label === null ? (
              <path
                className="ink-rule ink-tone-sub"
                d={d}
                strokeWidth={1.8}
                strokeDasharray="3 4"
              />
            ) : (
              <>
                <Nib d={d} width={2.8} seed={i + 3} />
                <text className="ink-word" x={b.x - 19} y={b.over ? 14 : H - 5} textAnchor="middle">
                  {b.label}
                </text>
              </>
            )}
          </g>
        );
      })}
      <g transform={`translate(${head} ${SPINE})`}>
        <path className="ink-paint ink-fill-paper" d={HEAD} style={{ opacity: 1 }} />
        <path className="ink-paint ink-fill-danger" d={HEAD} style={{ opacity: 0.45 }} />
        <Nib d={HEAD} width={2.8} seed={4} />
        <circle className="ink-paint ink-fill-paper" cx={27} cy={-6} r={5} style={{ opacity: 1 }} />
        <Nib d={ring(27, -6, 5, 5, -2, 0.3)} width={2} seed={5} />
        <Nib d={dot(28, -6)} width={4} seed={6} />
      </g>
    </svg>
  );
}

/* ---- The timeline ---- */

/** Longer than this between two events and the line is broken: it isn't drawn to scale. */
const LONG_GAP_MS = 60 * 60_000;

/** Whether the line breaks after event `i`. */
export function breaksAfter(timeline: readonly Pick<TimelineEntry, "ts">[], i: number): boolean {
  const next = timeline[i + 1];
  return !!next && Date.parse(next.ts) - Date.parse(timeline[i].ts) > LONG_GAP_MS;
}

/** The line down to the next event, with a gap in it for a long wait. */
function LineOn({ broken }: { broken: boolean }) {
  return (
    <span className="absolute bottom-0 left-[13px] top-7 flex w-0.5 flex-col" aria-hidden="true">
      <span className="flex-1 border-l-2 border-sub" />
      {broken && (
        <>
          <svg
            viewBox="0 0 20 12"
            className="-ml-[9px] h-3 w-5 shrink-0"
            focusable="false"
            data-break=""
          >
            <path
              className="ink-rule ink-tone-ink"
              d="M2.6 5L17 1.4M3 10.6L17.4 7"
              strokeWidth={2}
            />
          </svg>
          <span className="flex-1 border-l-2 border-sub" />
        </>
      )}
    </span>
  );
}

/**
 * One event on the incident's line: who wrote it is the knot, when it happened is
 * on a tag, and a flag stands where the line begins and where it ends.
 */
export function TimelineStop({
  timeline,
  index,
  time,
  children,
}: {
  timeline: readonly TimelineEntry[];
  index: number;
  /** When it happened, in the page's words. */
  time: string;
  /** What the row holds after its time. */
  children: ReactNode;
}) {
  const last = index === timeline.length - 1;
  const broken = breaksAfter(timeline, index);
  const end = timeline.length > 1 && (index === 0 || last);
  return (
    <div
      className={cn("relative min-w-0 flex-1 pl-8 @xl:pl-10", !last && (broken ? "pb-7" : "pb-3"))}
    >
      <span className="absolute left-0 top-0" aria-hidden="true">
        <PersonBadge name={timeline[index].author} className="h-7 w-7" />
      </span>
      {!last && <LineOn broken={broken} />}
      <div className="flex min-h-7 flex-col gap-x-3 pt-0.5 @xl:flex-row">
        <span className="relative flex items-center self-start @xl:min-w-[13.25rem] @xl:shrink-0 @xl:gap-1.5">
          <span className="rounded-sm border border-sub bg-card px-1 py-0.5 font-data text-text @xl:whitespace-nowrap @xl:px-1.5">
            {time}
          </span>
          {/* Where it is narrow it stands beside the tag without taking the tag's room. */}
          {end && <PoleFlag className="absolute left-full ml-1 @xl:static @xl:-my-1 @xl:ml-0" />}
        </span>
        {/* Read out, the time and the words stay two. */}
        <span className="sr-only"> </span>
        <div className="min-w-0 py-1 @xl:flex-1">{children}</div>
      </div>
    </div>
  );
}
