import { memo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import {
  BELL,
  BUG,
  CHANGE,
  HELP,
  INCIDENT,
  INFORM,
  OTHER,
  REPLAN,
  REQUEST,
  RETRO,
  STOP,
  SUPPORT,
} from "@/lib/ink/drawings/options/interrupt-buffer";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import type { InkDrawing } from "@/lib/ink/types";
import type { BufferDraft, InterruptBufferStatus } from "@/lib/sprints/interrupts";
import type { InterruptKind } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const KIND_ART: Record<InterruptKind, InkDrawing> = {
  bug: BUG,
  support: SUPPORT,
  request: REQUEST,
  incident: INCIDENT,
  other: OTHER,
};

/** The Emergency Procedure's steps, by their ids. */
export const STEP_ART: Record<string, InkDrawing | undefined> = {
  stop: STOP,
  inform: INFORM,
  change: CHANGE,
  help: HELP,
  replan: REPLAN,
  retro: RETRO,
};

const UNPAINTED =
  "opacity-60 [&_.ink-fill:not(.ink-fill-paper)]:hidden [&_.ink-glaze]:hidden [&_.ink-shade]:hidden";

/** What kind of interrupt it is. A stored kind nobody knows any more is an "other". */
export function KindMark({
  kind,
  faded = false,
  className,
}: {
  kind: InterruptKind;
  /** Pen only: it has been dealt with. */
  faded?: boolean;
  className?: string;
}) {
  return (
    <InkArt
      drawing={KIND_ART[kind] ?? OTHER}
      still
      className={cn("shrink-0", faded && UNPAINTED, className)}
    />
  );
}

/** It couldn't wait. `off` is the bell nobody has rung yet. */
export function AlarmBell({ off = false, className }: { off?: boolean; className?: string }) {
  return <InkArt drawing={BELL} still className={cn("shrink-0", off && UNPAINTED, className)} />;
}

/** The most drops drawn for one interrupt; a plus sign says there are more. */
const DROPS = 10;
const PLACE = 12;

/** A drop standing on y = 16, `size` of a whole one. */
function drop(x: number, size = 1): string {
  const at = (dx: number, up: number) => `${r1(x + 6 + dx * size)} ${r1(16 - up * size)}`;
  return `M${at(0, 13.6)}Q${at(5.4, 6.6)} ${at(4.6, 3.6)}Q${at(3.6, 0)} ${at(0, 0)}Q${at(-3.6, 0)} ${at(-4.6, 3.6)}Q${at(-5.4, 6.6)} ${at(0, 13.6)}Z`;
}

/**
 * An interrupt's points as drops, one each and a small one for a part of a point:
 * what lands in the bucket. Nothing for 0 points, and an empty outline when nobody
 * has said how big it is.
 */
export const Drops = memo(function Drops({
  size,
  className,
}: {
  size: number | undefined;
  className?: string;
}) {
  const known = typeof size === "number" && Number.isFinite(size) && size >= 0;
  if (known && size === 0) return null;
  const whole = known ? Math.min(DROPS, Math.floor(size)) : 1;
  const more = known && size > DROPS;
  // Sizes have one decimal. The part's area is what it is worth.
  const part = known && !more ? Math.round((size - whole) * 10) / 10 : 0;
  const shape =
    Array.from({ length: whole }, (_, i) => drop(i * PLACE)).join("") +
    (part > 0 ? drop(whole * PLACE, Math.sqrt(part)) : "");
  const width = (whole + (part > 0 || more ? 1 : 0)) * PLACE;
  return (
    <svg
      viewBox={`0 0 ${width} 18`}
      width={width}
      height={18}
      className={cn("pointer-events-none shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-drops={known ? size : "unknown"}
    >
      {known && <path className="ink-paint ink-fill-accent" d={shape} />}
      <path
        className={cn("ink-rule", known ? "ink-tone-ink" : "ink-tone-sub")}
        d={shape}
        strokeWidth={1.5}
        strokeDasharray={known ? undefined : "2 2.2"}
      />
      {more && (
        <path
          className="ink-rule ink-tone-ink"
          d={`M${whole * PLACE + 2} 10.4h7M${whole * PLACE + 5.5} 6.9v7`}
          strokeWidth={1.8}
        />
      )}
    </svg>
  );
});

/** The pail: its rim, its foot, and how far its sides stand from the middle. */
const MID = 48;
const RIM_Y = 38;
const FOOT_Y = 90;
const half = (y: number) => 33 - (10 * (y - RIM_Y)) / (FOOT_Y - RIM_Y);
const FOOT = `L${MID + half(FOOT_Y)} ${FOOT_Y}Q${MID} 99 ${MID - half(FOOT_Y)} ${FOOT_Y}Z`;

/** What is under `y` in the pail, the surface seen a little from above. */
const under = (y: number) =>
  `M${r1(MID - half(y))} ${r1(y)}A${r1(half(y))} ${r1(half(y) * 0.2)} 0 0 1 ${r1(MID + half(y))} ${r1(y)}${FOOT}`;

const BODY = under(RIM_Y);
const SIDES = `M${MID - 33} ${RIM_Y}L${MID - 23} ${FOOT_Y}Q${MID} 99 ${MID + 23} ${FOOT_Y}L${MID + 33} ${RIM_Y}`;
const PAIL_LINES = nib(SIDES, 3, 3);
const RIM = nib(ring(MID, RIM_Y, 33, 6.6, -2.2, 0.2), 3, 5);
const HANDLE = "M15 41Q17 6 48 5.6Q79 6 81 41";
const HANDLE_LINE = nib(HANDLE, 2.4, 7);
const GRIP = "M39.6 2.8L56.4 2.6Q58.4 5.6 56.4 8.6L39.8 8.8Q37.6 5.8 39.6 2.8Z";
const GRIP_LINE = nib(GRIP, 2, 2);
const FALLING = "M48 12.4Q53.8 20.6 52.8 24Q51.8 27.8 48 27.8Q44.2 27.8 43.2 24Q42.2 20.6 48 12.4Z";
const FALLING_LINE = nib(FALLING, 2, 6);
const OVER_RIM =
  "M66 41.6Q74 43 81.6 39.6Q87.6 43 86.4 54L84.4 71.6Q83.4 77.6 80.6 76.4Q78.2 74.6 79.4 67.4L80.4 55Q79 49.4 75.6 52.6L74.4 60.4Q73 64.4 70.8 62.6Q69 59.4 70 52Q69.8 46.6 66 41.6Z";
const OVER_RIM_LINE = nib(OVER_RIM, 2, 4);
/** Ripples, so that water still shows where there is no paint. */
const RIPPLES: readonly [number, string][] = [
  [57, "M27 57Q30 54 33 57Q36 60 39 57M57 60Q60 57 63 60Q66 63 69 60"],
  [71, "M41 72Q44 69 47 72Q50 75 53 72"],
  [82, "M31 83Q34 80 37 83Q40 86 43 83M55 85Q58 82 61 85Q64 88 67 85"],
];
const PUDDLE = disc(54, 97.4, 37, 4.8);
const PUDDLE_LINE = nib(ring(54, 97.4, 37, 4.8, -2.4, 0.2), 2, 8);

/** How full the pail is, 0 to 1; null when there is no buffer to put under the drip. */
export function levelOf(
  status: Pick<InterruptBufferStatus, "bufferPoints" | "usedShare" | "over">
): number | null {
  if (status.bufferPoints === null) return null;
  return status.over ? 1 : Math.min(1, status.usedShare ?? 0);
}

/**
 * The buffer as a pail under a drip: it fills as interrupts land and runs over
 * once more came than it holds. With no buffer there is only its dashed outline,
 * and what came in lies on the floor. Decorative: the gauge says the numbers.
 */
export function Bucket({
  status,
  className,
}: {
  status: Pick<InterruptBufferStatus, "bufferPoints" | "usedShare" | "over" | "total">;
  className?: string;
}) {
  const level = levelOf(status);
  const y = FOOT_Y - (level ?? 0) * (FOOT_Y - RIM_Y);
  // Only those that lie well under the surface.
  const ripples = RIPPLES.map(([at, d]) => (at > y + 12 ? d : "")).join("");
  const falling = status.total > 0;
  return (
    <svg
      viewBox="11 0 82 104"
      className={cn("pointer-events-none shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-level={level === null ? "none" : Math.round(level * 1000) / 1000}
    >
      {(status.over || (level === null && falling)) && (
        <>
          <path className="ink-paint ink-fill-paper" d={PUDDLE} />
          <path className="ink-paint ink-fill-accent" d={PUDDLE} />
          <path className="ink-fill-ink" d={PUDDLE_LINE} />
        </>
      )}
      {level === null ? (
        <path
          className="ink-rule ink-tone-sub"
          d={`${SIDES}${ring(MID, RIM_Y, 33, 6.6, 0, 0)}${HANDLE}`}
          strokeWidth={2}
          strokeDasharray="4 5"
        />
      ) : (
        <>
          <path className="ink-paint ink-fill-paper" d={BODY} />
          <path className="ink-tint ink-fill-sub" d={BODY} />
          {level > 0 && (
            <>
              <path className="ink-paint ink-fill-paper" d={under(y)} />
              <path className="ink-paint ink-fill-accent" d={under(y)} />
              <path
                className="ink-rule ink-tone-ink"
                d={ring(MID, y, half(y), half(y) * 0.2, 0, 0)}
                strokeWidth={1.6}
              />
              {ripples && (
                <path className="ink-rule ink-tone-ink opacity-60" d={ripples} strokeWidth={1.5} />
              )}
            </>
          )}
          <path className="ink-fill-ink" d={HANDLE_LINE} />
          <path className="ink-paint ink-fill-paper" d={GRIP} />
          <path className="ink-paint ink-fill-wood" d={GRIP} />
          <path className="ink-fill-ink" d={GRIP_LINE} />
          <path className="ink-fill-ink" d={PAIL_LINES} />
          <path className="ink-fill-ink" d={RIM} />
        </>
      )}
      {status.over && (
        <>
          <path className="ink-paint ink-fill-paper" d={OVER_RIM} />
          <path className="ink-paint ink-fill-accent" d={OVER_RIM} />
          <path className="ink-fill-ink" d={OVER_RIM_LINE} />
        </>
      )}
      {falling && (
        <>
          <path className="ink-paint ink-fill-paper" d={FALLING} />
          <path className="ink-paint ink-fill-accent" d={FALLING} />
          <path className="ink-fill-ink" d={FALLING_LINE} />
        </>
      )}
    </svg>
  );
}

/**
 * Where a line crosses the tube, as shares of it: one for every point it holds, or
 * for every 2, 5, 10 and so on once those would stand too close to count.
 */
export function notches(points: number): number[] {
  if (!(points > 0) || !Number.isFinite(points)) return [];
  const close = points / 30;
  const ten = 10 ** Math.floor(Math.log10(close));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= close) ?? 1);
  const out: number[] = [];
  for (let at = step; at < points - 1e-9; at += step) out.push(at / points);
  return out;
}

export interface PlanView {
  /** Shares of the strip's width: the stories planned, and the buffer beside them. */
  stories: number;
  kept: number;
  /** Where the buffer would end if it were what earlier sprints needed. */
  need: number | null;
  /** The sprint has no planned points yet, so the stories' part has no size of its own. */
  unplanned: boolean;
}

/**
 * The buffer being typed beside the points planned: a share is of the planned points
 * and comes on top of them, as Sprint Planning counts it. Null when nothing can be
 * put to scale.
 */
export function planView(
  planned: number,
  draft: BufferDraft,
  need: number | null
): PlanView | null {
  const n = Number(draft.value.trim() || 0);
  const typed = Number.isFinite(n) && n > 0 ? n : 0;
  const share = draft.mode === "pct";
  const unplanned = !(Number.isFinite(planned) && planned > 0);
  // A share means the same whatever the sprint turns out to hold; points don't.
  if (unplanned && (!share || typed === 0)) return null;
  const base = unplanned ? 100 : planned;
  const kept = share ? (base * Math.min(typed, 100)) / 100 : typed;
  const wanted = unplanned ? null : need;
  const all = base + Math.max(kept, wanted ?? 0);
  return {
    stories: base / all,
    kept: kept / all,
    need: wanted === null ? null : (base + wanted) / all,
    unplanned,
  };
}

const CARD = "M2.4 3.4L17.4 2.8L17.8 16.4L2.8 17Z";
const CARD_LINE = nib(`${CARD}M6 7.6L13.8 7.4M6.2 11.8L11 11.6`, 1.7, 5);
const PAIL = "M3.4 8L16.6 8L14.6 18L5.4 18Z";
const PAIL_LINE = nib(`${PAIL}M3.6 8.4Q4 1.8 10 1.8Q16 1.8 16.4 8.4`, 1.7, 3);

/** Its icon and number drop out of sight, not over the edge, where the part is too narrow. */
const PART =
  "absolute inset-y-0 flex flex-wrap items-center gap-x-1.5 overflow-hidden border-[1.5px] pr-1 text-xs font-medium leading-9 text-text";

/**
 * How big the buffer is beside the sprint it is kept in: the stories planned, and
 * after them the pail. The border moves as the number is typed. Decorative: the form
 * says what is typed and what it is a share of.
 */
export function PlanStrip({
  planned,
  draft,
  need,
}: {
  planned: number;
  draft: BufferDraft;
  /** What earlier sprints needed on average, in points. */
  need: number | null;
}) {
  const view = planView(planned, draft, need);
  const pct = (share: number) => `${share * 100}%`;
  return (
    <div className="pointer-events-none max-w-md" aria-hidden="true" data-plan="">
      <div className="relative h-9">
        {view === null ? (
          <span className="block h-full rounded-md border-[1.5px] border-dashed border-border" />
        ) : (
          <>
            <span
              className={cn(
                PART,
                "left-0",
                view.kept > 0 ? "rounded-l-md" : "rounded-md",
                view.unplanned ? "border-dashed border-border" : "border-text bg-surface"
              )}
              style={{ width: pct(view.stories) }}
              data-part="stories"
            >
              <span className="h-9 w-0" />
              <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" focusable="false">
                <path className="ink-paint ink-fill-paper" d={CARD} />
                <path className="ink-fill-ink" d={CARD_LINE} />
              </svg>
              {draft.mode === "pct" && !view.unplanned && planned}
            </span>
            {view.kept > 0 && (
              <span
                className={cn(PART, "rounded-r-md border-l-2 border-text bg-accent/15")}
                style={{ left: pct(view.stories), width: pct(view.kept) }}
                data-part="kept"
              >
                <span className="h-9 w-0" />
                <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" focusable="false">
                  <path className="ink-paint ink-fill-paper" d={PAIL} />
                  <path className="ink-paint ink-fill-accent" d={PAIL} />
                  <path className="ink-fill-ink" d={PAIL_LINE} />
                </svg>
                {draft.value.trim()}
                {draft.mode === "pct" && "%"}
              </span>
            )}
          </>
        )}
      </div>
      <p className="relative h-5 text-xs leading-5 text-sub">
        {view && view.need !== null && (
          <span
            className={cn(
              "absolute top-0 whitespace-nowrap border-text",
              // Its words go to the side that has room for them.
              view.need > 0.5 ? "border-r-2 pr-1.5" : "border-l-2 pl-1.5"
            )}
            style={view.need > 0.5 ? { right: pct(1 - view.need) } : { left: pct(view.need) }}
            data-need={need}
          >
            needed {need}
          </span>
        )}
      </p>
    </div>
  );
}

/** What runs past the end of a tube: as tall as the tube, its lower edge dripping. */
const RUN =
  "M0 4Q30 3.2 60 4.2Q90 3.6 98 7.6Q101.4 12.4 93 13.4Q86 13.4 82 16Q77.4 19 72 15.6Q66 12.8 50 13.6Q24 14.6 0 13.8Z";

/**
 * One sprint in the history, on the scale all of them share: the tube is the
 * buffer it kept, the paint what it used, and what runs past the end is over.
 * A sprint that kept none has no tube, only what came in. Decorative: its row
 * says the numbers.
 */
export function SprintTube({
  buffer,
  used,
  max,
  className,
}: {
  buffer: number | null;
  used: number;
  /** The most any sprint in the list kept or used. */
  max: number;
  className?: string;
}) {
  if (!(max > 0)) return null;
  const pct = (points: number) => `${(points / max) * 100}%`;
  const over = buffer === null ? 0 : Math.max(0, used - buffer);
  return (
    <span
      className={cn("pointer-events-none flex h-5 items-center", className)}
      aria-hidden="true"
      data-tube={buffer ?? "none"}
    >
      {buffer === null
        ? used > 0 && (
            <span className="meter meter-sm shrink-0 border-dashed" style={{ width: pct(used) }}>
              <span className="meter-fill w-full bg-sub" />
            </span>
          )
        : (buffer > 0 || used === 0) && (
            <span className="meter meter-sm min-w-2 shrink-0" style={{ width: pct(buffer) }}>
              <span
                className="meter-fill bg-accent"
                style={{ width: buffer > 0 ? `${Math.min(1, used / buffer) * 100}%` : 0 }}
              />
            </span>
          )}
      {over > 0 && (
        <svg
          viewBox="0 0 100 20"
          preserveAspectRatio="none"
          className="h-5 min-w-1.5 shrink-0 overflow-visible"
          style={{ width: pct(over) }}
          focusable="false"
          data-spill={Math.round(over * 10) / 10}
        >
          <path d={RUN} fill="var(--danger)" />
          <path
            className="ink-rule ink-tone-ink"
            d={RUN}
            strokeWidth={1.25}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </span>
  );
}
