import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { BOOT, COMPASS, EYE, FORK } from "@/lib/ink/drawings/options/ooda-loop";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * The loop itself: four stages, four arrows, and round again. An arrow is
 * painted once the stage it leaves has words. All of it is for the eye: each
 * stage's box says what it holds.
 */

export type Stage = "observe" | "orient" | "decide" | "act";

export const STAGES: readonly {
  key: Stage;
  label: string;
  placeholder: string;
  tone: InkTone;
  art: InkDrawing;
}[] = [
  { key: "observe", label: "Observe", placeholder: "What's happening?", tone: "accent2", art: EYE },
  {
    key: "orient",
    label: "Orient",
    placeholder: "What does it mean? Context, biases, mental models.",
    tone: "success",
    art: COMPASS,
  },
  { key: "decide", label: "Decide", placeholder: "What's the call?", tone: "warning", art: FORK },
  {
    key: "act",
    label: "Act",
    placeholder: "What did we do? Outcome.",
    tone: "accent3",
    art: BOOT,
  },
];

const r1 = (n: number) => Math.round(n * 10) / 10;

/** One of the loop's arrows: a piece of a ring round (cx, cy), clockwise, that ends in a head. */
function arc(cx: number, cy: number, outer: number, inner: number, from: number, to: number) {
  const at = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
  };
  const wing = (outer - inner) * 0.42;
  const mid = (outer + inner) / 2;
  const head = to - ((outer - inner) * 57.3) / mid;
  const most = head - from > 180 ? 1 : 0;
  return (
    `M${at(outer, from)}A${outer} ${outer} 0 ${most} 1 ${at(outer, head)}L${at(outer + wing, head)}` +
    `L${at(mid, to)}L${at(inner - wing, head)}L${at(inner, head)}` +
    `A${inner} ${inner} 0 ${most} 0 ${at(inner, from)}Z`
  );
}

/** Top left first: where the first stage's pane lies. */
const RING = [184, 274, 4, 94].map((from) => arc(24, 24, 20, 13, from, from + 82));
/** The arrow between two panes: flatter, as it only has to say "on to the next". */
const ON = arc(24, 43, 33, 21, 228, 316);
/** Under the last pane of a phone's stack: round again. */
const BACK = arc(24, 24, 19, 10.5, -20, 268);

function ArrowShape({ d, tone, painted }: { d: string; tone: InkTone; painted: boolean }) {
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={d} style={{ opacity: 1 }} />
      {painted && <path className={`ink-paint ink-fill-${tone}`} d={d} />}
      <path
        className={cn("ink-rule", painted ? "ink-tone-ink" : "ink-tone-sub")}
        d={d}
        strokeWidth={painted ? 2.4 : 1.75}
        strokeDasharray={painted ? undefined : "3 3.4"}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </>
  );
}

/** A cycle at a glance: which of its four stages have words, and a tick once it's closed. */
export function LoopRing({
  written,
  completed = false,
  className,
}: {
  /** In the stages' own order. */
  written: readonly boolean[];
  completed?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-block shrink-0", className)} aria-hidden="true">
      <svg viewBox="0 0 48 48" className="h-full w-full overflow-visible" focusable="false">
        {RING.map((d, i) => (
          <g key={STAGES[i].key} data-arc={written[i] ? "painted" : "open"}>
            <ArrowShape d={d} tone={STAGES[i].tone} painted={written[i]} />
          </g>
        ))}
      </svg>
      {completed && <InkTick still className="absolute inset-[27%] h-auto w-auto" />}
    </span>
  );
}

/** Where each arrow lies once there is room for the loop, and which way it turns. */
const PLACES = [
  "@xl:col-start-2 @xl:row-start-1 @xl:rotate-0",
  "@xl:col-start-3 @xl:row-start-2 @xl:rotate-90",
  "@xl:col-start-2 @xl:row-start-3 @xl:rotate-180",
  "@xl:col-start-1 @xl:row-start-2 @xl:-rotate-90",
];

/** The arrow out of a stage: across to the next pane, or down to it on a phone. */
export function OnToTheNext({ index, painted }: { index: number; painted: boolean }) {
  const last = index === STAGES.length - 1;
  const shape = (d: string, className?: string) => (
    <svg
      viewBox="0 0 48 48"
      className={cn("h-full w-full overflow-visible", className)}
      focusable="false"
    >
      <ArrowShape d={d} tone={STAGES[index].tone} painted={painted} />
    </svg>
  );
  return (
    <span
      className={cn(
        "pointer-events-none h-9 w-9 self-center justify-self-center @xl:h-12 @xl:w-12",
        !last && "rotate-90",
        PLACES[index]
      )}
      aria-hidden="true"
      data-on={painted ? "painted" : "open"}
    >
      {last && shape(BACK, "@xl:hidden")}
      {shape(ON, last ? "hidden @xl:block" : undefined)}
    </span>
  );
}

const CORNERS = ["left-0 top-0", "right-0 top-0", "right-0 bottom-0", "left-0 bottom-0"];

/** The loop before there is a cycle: its four stages, in the order they are run. */
export function BlankLoop({ className }: { className?: string }) {
  return (
    <div className={cn("relative h-60 w-full max-w-[17rem]", className)} aria-hidden="true">
      <svg
        viewBox="0 0 48 48"
        className="absolute left-1/2 top-1/2 h-36 w-36 -translate-x-1/2 -translate-y-1/2"
        focusable="false"
      >
        {RING.map((d, i) => (
          <ArrowShape key={STAGES[i].key} d={d} tone={STAGES[i].tone} painted />
        ))}
      </svg>
      {STAGES.map((s, i) => (
        <span
          key={s.key}
          className={cn("absolute flex w-20 flex-col items-center gap-1", CORNERS[i])}
        >
          <InkArt drawing={s.art} still rich className="h-14 w-14" />
          <span className="text-sm font-bold text-text">{s.label}</span>
        </span>
      ))}
    </div>
  );
}
