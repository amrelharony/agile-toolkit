/**
 * What the map is drawn with (DNA-SPEC §9, "Inside a tool"), the way a value
 * stream map is drawn on a wall: in front of each stage the work that waits
 * there, a pile as tall as the wait; and under the row the line of time, up
 * while work waits and down while somebody works on it. The same line, to scale,
 * stands small in the two time tiles and twice in the comparison. All of it is
 * decoration: the cards, the tiles and the tables say every number in words.
 */

import { memo, useMemo } from "react";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { fmt } from "@/lib/charts/chart-text";
import { draftBox, draftLine } from "@/lib/ink/draft";
import { IN_THEIR_HANDS } from "@/lib/ink/drawings/options/value-stream";
import { r1 } from "@/lib/ink/rng";
import type { ValueStreamStage } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { leadOf, processOf, waitOf } from "@/lib/value-stream/summary";

/** To a tenth: enough for a place on the drawing. */
const tenth = (n: number) => Math.round(n * 10) / 10;

/* ── The pile in front of a stage ─────────────────────────────────────── */

/** One folder of a pile: how thick it is drawn, in px. */
export const FOLDER = 18;
/** The longest wait of a map is at most this many folders tall. */
const MOST = 8;

/**
 * The days one folder stands for, so that the longest wait makes a pile of 3 to 8:
 * a day where that fits, else 1, 2 or 5 of the next power of ten.
 */
export function folderDays(longestWait: number): number {
  if (!(longestWait > 0) || !Number.isFinite(longestWait)) return 1;
  if (longestWait >= 3 && longestWait <= MOST) return 1;
  const least = longestWait / MOST;
  const ten = 10 ** Math.floor(Math.log10(least));
  // The slack is for binary noise: 0.8 / 8 is a tenth of a day.
  return ([1, 2, 5].find((n) => n * ten >= least * (1 - 1e-9)) ?? 10) * ten;
}

/** How tall the pile for a wait is, in px: exactly as many times taller as the wait is longer. */
export const pileHeight = (wait: number, perFolder: number): number =>
  wait > 0 && perFolder > 0 ? tenth((wait / perFolder) * FOLDER) : 0;

/** The folders of a pile, from the bottom up: the last one as thick as what is left of the wait. */
function folders(height: number, seed: number): { covers: string; labels: string } {
  let covers = "";
  let labels = "";
  for (let k = 0; k * FOLDER < height - 0.05; k++) {
    const thick = Math.min(FOLDER, height - k * FOLDER);
    const x = PILE_X + (((seed * 7 + k * 5) % 7) - 3) * 0.9;
    const y = height - k * FOLDER - thick;
    covers += draftBox(x, y, PILE_W, thick, {
      seed: seed * 31 + k,
      r: Math.min(3, thick / 2),
      bow: 0.5,
    });
    if (thick > 8) {
      labels += draftLine(x + 7, y + thick / 2, x + 18 + ((seed + k * 3) % 4) * 3, y + thick / 2, {
        seed: k + 1,
        bow: 0.4,
      });
    }
  }
  return { covers, labels };
}

/** The queue's own width, its pile and the step the pile stands on. */
const QUEUE_W = 76;
const PILE_W = 44;
const PILE_X = (QUEUE_W - PILE_W) / 2;

/* ── The line of time under the row ───────────────────────────────────── */

const LINE_H = 46;
/** Up while work waits, down while somebody works on it, and the ground under both. */
const [UP, DOWN, GROUND] = [3, 33, 42];
const STEP = { from: 1.5, to: QUEUE_W - 1.5 };

/** A ruled line that goes on from where the pen is. */
const on = (x1: number, y1: number, x2: number, y2: number, seed: number, bow = 0.7) => {
  const d = draftLine(x1, y1, x2, y2, { seed, bow });
  return d.slice(d.indexOf("C"));
};
const RAISED = [1, 2, 3].map(
  (s) =>
    `M0 ${DOWN}${on(0, DOWN, STEP.from, DOWN, s)}${on(STEP.from, DOWN, STEP.from + 0.6, UP, s + 3)}` +
    `${on(STEP.from + 0.6, UP, STEP.to - 0.4, UP + 0.4, s + 6)}` +
    `${on(STEP.to - 0.4, UP + 0.4, STEP.to, DOWN, s + 9)}${on(STEP.to, DOWN, QUEUE_W, DOWN, s + 12)}`
);
const FLAT = `M0 ${DOWN}${on(0, DOWN, QUEUE_W, DOWN, 5)}`;
const LOW = [1, 2, 3].map((s) => `M0 ${DOWN}${on(0, DOWN, 100, DOWN, s + 20, 1)}`);
const TOWER = `M${STEP.from} ${UP}H${STEP.to}V${GROUND}H${STEP.from}Z`;

const words = "whitespace-nowrap text-xs text-text";

/** The queue in front of a stage: the way there, the work waiting, and the step it waits on. */
export const Queue = memo(function Queue({
  wait,
  perFolder,
  index,
}: {
  wait: number;
  /** Days a folder stands for, the same for every pile that is compared. */
  perFolder: number;
  index: number;
}) {
  const height = pileHeight(wait, perFolder);
  const pile = height > 0 ? folders(height, index + 1) : null;
  const said = `waits ${fmt(wait)} d`;
  return (
    <div className="flex h-full w-[76px] flex-col" data-queue={fmt(wait)}>
      <svg viewBox={`0 0 ${QUEUE_W} 20`} className="mt-5 h-5 w-[76px] shrink-0" focusable="false">
        <InkArrow from={[index === 0 ? 16 : 5, 10]} to={[70, 10]} seed={index + 2} width={2.2} />
        {index === 0 && (
          <circle cx={11} cy={10} r={4.6} fill="var(--card)" stroke="var(--text)" strokeWidth={2} />
        )}
      </svg>
      <div className="min-h-3 flex-1" />
      {pile && (
        <svg
          width={QUEUE_W}
          height={height}
          viewBox={`0 0 ${QUEUE_W} ${height}`}
          className="shrink-0 overflow-visible"
          focusable="false"
          data-pile=""
        >
          <path className="ink-paint ink-fill-paper" d={pile.covers} />
          <path className="ink-paint ink-fill-warning" d={pile.covers} />
          <path className="ink-rule ink-tone-ink" d={pile.covers} strokeWidth={1.6} />
          <path className="ink-rule ink-tone-ink" d={pile.labels} strokeWidth={1.25} />
        </svg>
      )}
      <div className="relative shrink-0">
        <svg
          viewBox={`0 0 ${QUEUE_W} ${LINE_H}`}
          className="block h-[46px] w-[76px] overflow-visible"
          focusable="false"
        >
          {pile && (
            <path className="ink-tint ink-fill-warning" d={TOWER} style={{ opacity: 0.34 }} />
          )}
          <path
            className="ink-rule ink-tone-ink"
            d={pile ? RAISED[index % RAISED.length] : FLAT}
            strokeWidth={2}
          />
        </svg>
        <span className={cn("absolute inset-x-0 top-[10px] text-center", words)}>
          {/* The step is as wide as the pile: a long number stands there alone. */}
          {said.length > 11 ? said.slice(6) : said}
        </span>
      </div>
    </div>
  );
});

/** The line of time under a stage's own box: down, for the days somebody works there. */
export const WorkStep = memo(function WorkStep({ days, index }: { days: number; index: number }) {
  return (
    <div className="relative shrink-0" aria-hidden="true">
      <svg
        viewBox={`0 0 100 ${LINE_H}`}
        preserveAspectRatio="none"
        className="block h-[46px] w-full overflow-visible"
        focusable="false"
      >
        {days > 0 && (
          <path className="ink-paint ink-fill-accent2" d={`M0 ${DOWN}H100V${GROUND}H0Z`} />
        )}
        <path
          className="ink-rule ink-tone-ink"
          d={LOW[index % LOW.length]}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className={cn("absolute inset-x-0 top-[10px] text-center", words)}>
        {fmt(days)} d of work
      </span>
    </div>
  );
});

/** Past the last stage: whoever the work was for, and what the line of time adds up to. */
export const StreamEnd = memo(function StreamEnd({ lead, work }: { lead: number; work: number }) {
  return (
    <div className="flex h-full w-[8.5rem] flex-col">
      <div className="flex items-start gap-1 pt-1">
        <svg viewBox="0 0 48 20" className="mt-4 h-5 w-12 shrink-0" focusable="false">
          <InkArrow from={[5, 10]} to={[44, 10]} seed={9} width={2.2} />
        </svg>
        <InkArt drawing={IN_THEIR_HANDS} still rich className="h-16 w-16 shrink-0" />
      </div>
      <div className="min-h-3 flex-1" />
      <div className="relative h-[46px] shrink-0">
        <svg
          viewBox={`0 0 16 ${LINE_H}`}
          className="absolute left-0 top-0 h-[46px] w-4 overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={`M0 ${DOWN}${on(0, DOWN, 9, DOWN, 4)}M9 ${UP + 2}L9.4 ${GROUND}`}
            strokeWidth={2}
          />
        </svg>
        <span className={cn("absolute left-5 top-[3px]", words)}>{fmt(lead)} d in all</span>
        <span className={cn("absolute left-5 top-[23px]", words)}>{fmt(work)} d of work</span>
      </div>
    </div>
  );
});

/* ── The same line, to scale ──────────────────────────────────────────── */

/** The drawing's own width: a share of it is a share of the time. */
const WIDE = 1000;

export interface TimeLine {
  /** The pen's line, from the first stage's start to the last one's end. */
  line: string;
  /** The time that is waiting, and the time that is work, as shapes to paint. */
  waiting: string;
  work: string;
  /** The pen's line over the work alone, for a picture that has to say it without paint. */
  busy: string;
  /** Where the line ends, as a share of the width. */
  end: number;
  /** Where each stage starts and how much of the width it takes, as shares. */
  stages: { id: string; name: string; from: number; share: number }[];
}

/**
 * A map's line of time to scale: `span` days are the whole width, so two maps drawn
 * with one span can be laid over each other. Work first waits in a stage, then it
 * is worked on, the way the row above draws it.
 */
export function timeLine(
  stages: readonly ValueStreamStage[],
  span: number,
  { up, down, ground }: { up: number; down: number; ground: number }
): TimeLine {
  const at = (days: number) => (span > 0 ? tenth((days / span) * WIDE) : 0);
  let day = 0;
  let line = `M0 ${down}`;
  let waiting = "";
  let work = "";
  let worked = "";
  const parts: TimeLine["stages"] = [];
  stages.forEach((s, i) => {
    const wait = waitOf(s);
    // A process time over the lead time (a hand edit) can't be longer than the stage.
    const busy = Math.min(processOf(s), leadOf(s));
    const [x0, x1, x2] = [at(day), at(day + wait), at(day + wait + busy)];
    if (x1 > x0) {
      line += `L${x0} ${up}${on(x0, up, x1, up, i * 3 + 1, 0.8)}L${x1} ${down}`;
      waiting += `M${x0} ${up}H${x1}V${ground}H${x0}Z`;
    }
    if (x2 > x1) {
      const stretch = on(x1, down, x2, down, i * 3 + 2, 0.8);
      line += stretch;
      worked += `M${x1} ${down}${stretch}`;
      work += `M${x1} ${down}H${x2}V${ground}H${x1}Z`;
    }
    parts.push({ id: s.id, name: s.name.trim(), from: x0 / WIDE, share: (x2 - x0) / WIDE });
    day += wait + busy;
  });
  return { line, waiting, work, busy: worked, end: at(day) / WIDE, stages: parts };
}

/** `timeLine` as a picture that takes the width it is given. */
export function TimeLineArt({
  time,
  height,
  only,
  className,
}: {
  time: TimeLine;
  /** The drawing's own height, the `ground` its line was worked out with included. */
  height: number;
  /** Paint the work alone; the waiting stays an outline. */
  only?: "work";
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${WIDE} ${height}`}
      preserveAspectRatio="none"
      className={cn("pointer-events-none block overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-time-line={tenth(time.end * 100)}
    >
      {only !== "work" && <path className="ink-paint ink-fill-warning" d={time.waiting} />}
      <path className="ink-paint ink-fill-accent2" d={time.work} style={{ opacity: 0.85 }} />
      <path
        className={cn("ink-rule", only === "work" ? "ink-tone-sub" : "ink-tone-ink")}
        d={time.line}
        strokeWidth={only === "work" ? 1.25 : 1.75}
        vectorEffect="non-scaling-stroke"
      />
      {/* High contrast leaves the paint out: the heavy pen still says where the work is. */}
      {only === "work" && (
        <path
          className="ink-rule ink-tone-ink"
          d={time.busy}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

const SMALL = { up: 2, down: 21, ground: 28 };
const totalLead = (stages: readonly ValueStreamStage[]) =>
  stages.reduce((sum, s) => sum + leadOf(s), 0);

/** Lead time: the whole line, from the first stage's start to the last one's end. */
export function LeadPicture({ stages }: { stages: readonly ValueStreamStage[] }) {
  const time = useMemo(() => timeLine(stages, totalLead(stages), SMALL), [stages]);
  if (time.end <= 0) return null;
  return (
    <span className="block w-[7rem] max-w-full" aria-hidden="true">
      <TimeLineArt time={time} height={SMALL.ground} className="h-7 w-full" />
      <svg viewBox="0 0 112 10" className="mt-0.5 block h-2.5 w-full" focusable="false">
        <path
          className="ink-rule ink-tone-ink"
          d="M1.2 1V9M110.8 1V9M2 5C40 4.4 74 5.6 110 5M7 1.8L2 5L7 8.2M105 1.8L110 5L105 8.2"
          strokeWidth={1.5}
        />
      </svg>
    </span>
  );
}

/** Process time: only the stretches of that line where somebody works. */
export function WorkPicture({ stages }: { stages: readonly ValueStreamStage[] }) {
  const time = useMemo(() => timeLine(stages, totalLead(stages), SMALL), [stages]);
  if (time.end <= 0) return null;
  return (
    <span className="block w-[7rem] max-w-full pb-3" aria-hidden="true">
      <TimeLineArt time={time} height={SMALL.ground} only="work" className="h-7 w-full" />
    </span>
  );
}

/* ── What gets through a stage ────────────────────────────────────────── */

const SHEETS = 10;
const SHEET = { step: 19, w: 14, h: 17, cut: 4 };
const sheetAt = (i: number) => 1 + i * SHEET.step;
/** A sheet with its corner cut off, or its left part, `share` of the way across. */
function sheet(i: number, share = 1): string {
  const x = sheetAt(i);
  const [y, w] = [1.5, SHEET.w * share];
  const flat = Math.min(w, SHEET.w - SHEET.cut);
  return (
    `M${r1(x)} ${y}L${r1(x + flat)} ${y}` +
    (w > flat ? `L${r1(x + w)} ${r1(y + w - flat)}` : "") +
    `L${r1(x + w)} ${y + SHEET.h}L${r1(x)} ${y + SHEET.h}Z`
  );
}
const EVERY_SHEET = Array.from({ length: SHEETS }, (_, i) => sheet(i)).join("");
const CROSSES = Array.from({ length: SHEETS }, (_, i) => {
  const x = sheetAt(i);
  return `M${x + 3.4} 6.4L${x + 10.6} 14.8M${x + 10.8} 6.2L${x + 3.2} 14.6`;
});

/** The painted part of ten sheets for a share of 0 to 100. */
export function goodSheets(percent: number): { painted: string; crossed: number } {
  const good = (Math.min(100, Math.max(0, percent)) / 100) * SHEETS;
  const whole = Math.floor(good + 1e-9);
  const rest = good - whole;
  let painted = "";
  for (let i = 0; i < whole; i++) painted += sheet(i);
  if (rest > 1e-9) painted += sheet(whole, rest);
  return { painted, crossed: SHEETS - whole - (rest > 1e-9 ? 1 : 0) };
}

/** Of ten pieces of work, the ones the next stage can use as they are; the others come back. */
export const AccuracySheets = memo(function AccuracySheets({ percent }: { percent: number }) {
  const { painted, crossed } = goodSheets(percent);
  return (
    <svg
      viewBox="0 0 188 20"
      className="pointer-events-none block h-5 w-[188px] max-w-full"
      aria-hidden="true"
      focusable="false"
      data-crossed={crossed}
    >
      <path className="ink-paint ink-fill-paper" d={EVERY_SHEET} />
      <path className="ink-paint ink-fill-success" d={painted} />
      {/* The painted part has an edge of its own, so half a sheet is half without colour too. */}
      <path className="ink-rule ink-tone-ink" d={EVERY_SHEET + painted} strokeWidth={1.5} />
      <path
        className="ink-rule ink-tone-danger"
        d={CROSSES.slice(SHEETS - crossed).join("")}
        strokeWidth={1.75}
      />
    </svg>
  );
});
