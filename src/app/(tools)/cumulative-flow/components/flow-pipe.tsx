/**
 * Little's Law as a pipe, under the tiles: the cards in it are the work in
 * progress on average (the last one cut to its share), the cards out of it the
 * ones finished, and the line under it how long one takes to pass through.
 * Decorative: the lead-time tile and its footnote say each number.
 */

import { InkArrow } from "@/components/ink/diagram";
import { Tally } from "@/components/ink/tally";
import { fmt } from "@/lib/charts/chart-text";
import type { LittlesLaw } from "@/lib/flow";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { daysText } from "../view";

/** More than this and the cards say "a lot": the number over them has it exactly. */
export const PIPE_CARDS = 24;
export const OUT_CARDS = 10;

/** The cards in the pipe, and how much of the last one: 4.6 is four and 0.6 of a fifth. */
export function pipeCards(avgWip: number): { whole: number; part: number } {
  const n = Math.max(0, avgWip);
  if (n >= PIPE_CARDS) return { whole: PIPE_CARDS, part: 0 };
  const whole = Math.floor(n);
  const part = Math.round((n - whole) * 100) / 100;
  return part >= 1 ? { whole: whole + 1, part: 0 } : { whole, part };
}

const MOUTH = disc(10, 30, 7.4, 26);
const MOUTH_LINE = nib(ring(10, 30, 7.4, 26, -2, 0.25), 2.2, 5);
const DIAL = disc(12, 12, 9.4);
const DIAL_LINE = nib(`${ring(12, 12, 9.4, 9.4, -2.2, 0.3)}M12 6.6L12 12.2L15.8 14.4`, 2, 4);
const PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** An end of the pipe: its round mouth, seen a little from the side. */
function Mouth({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 20 60"
      className={`absolute inset-y-0 h-full w-5 ${className}`}
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={MOUTH} />
      <path className="ink-paint" d={MOUTH} style={PAINT} />
      <path className="ink-fill-ink" d={MOUTH_LINE} />
    </svg>
  );
}

const CARD = "block h-9 w-9 shrink-0";

/** How many more there are than cards drawn, so a cut row can't be counted as the whole. */
function More({ n, className }: { n: number; className?: string }) {
  return n > 0 ? (
    <span className={cn("shrink-0 font-data text-sm font-semibold text-text", className)}>
      +{fmt(n, 2)}
    </span>
  ) : null;
}

/** Half of the line that measures the pipe, from its end tick in to the time. */
function Reach({ end }: { end: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 100 12"
      preserveAspectRatio="none"
      className="h-3 min-w-3 flex-1 overflow-visible"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-ink"
        d={end === "left" ? "M0.5 0V12M0.5 6Q50 5 100 6.2" : "M99.5 0V12M0 6.2Q50 7 99.5 6"}
        strokeWidth={1.7}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function FlowPipe({ law }: { law: LittlesLaw }) {
  const { whole, part } = pipeCards(law.avgWip);
  const finished = Math.round(law.throughputPerDay * law.days);
  return (
    // By its own width: beside the site's open menu a tablet has room for one below the other.
    <div
      className="@container text-xs text-sub"
      aria-hidden="true"
      data-flow-pipe={`${whole}+${part}`}
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 @xl:grid-cols-[minmax(0,1fr)_15.5rem]">
        <div className="min-w-0">
          <p>
            <Figure>{fmt(law.avgWip, 2)}</Figure> in progress on average
          </p>
          <div className="relative mt-1 h-[3.75rem]">
            <svg
              viewBox="0 0 100 60"
              preserveAspectRatio="none"
              className="absolute inset-y-0 left-2.5 h-full w-[calc(100%-1.25rem)]"
              focusable="false"
            >
              <path className="ink-tint" d="M0 4Q50 3 100 4V56Q50 57 0 56Z" style={PAINT} />
              <path
                className="ink-rule ink-tone-ink"
                d="M0 4Q50 3 100 4M0 56Q50 57 100 56"
                strokeWidth={2.2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <Mouth className="left-0" />
            <Mouth className="right-0" />
            <div className="absolute inset-y-0 left-6 right-7 flex items-center justify-evenly">
              {Array.from({ length: whole }, (_, i) => (
                <span key={i} className="min-w-0 max-w-9 flex-1">
                  <Tally
                    shape="card"
                    count={1}
                    tone="info"
                    className={CARD}
                    itemClassName="h-9 w-9"
                  />
                </span>
              ))}
              {part > 0 && (
                <span className="relative h-9 min-w-9">
                  <Tally shape="card" count={0} of={1} className={CARD} itemClassName="h-9 w-9" />
                  {/* The card stands 7 to 29 of its box's 36 px: the share is of the card. */}
                  <span
                    className="absolute inset-y-0 left-0 overflow-hidden"
                    style={{ width: `${(4 + 12 * part) * 5}%` }}
                  >
                    <Tally
                      shape="card"
                      count={1}
                      tone="info"
                      className={CARD}
                      itemClassName="h-9 w-9"
                    />
                  </span>
                </span>
              )}
              {/* Clear of the last card, which is wider than its place in a full pipe. */}
              <More n={law.avgWip - PIPE_CARDS} className="ml-7" />
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-2 px-2.5">
            <Reach end="left" />
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" focusable="false">
              <path className="ink-paint ink-fill-paper" d={DIAL} />
              <path className="ink-paint ink-fill-warning" d={DIAL} />
              <path className="ink-fill-ink" d={DIAL_LINE} />
            </svg>
            <Figure>≈ {daysText(law.leadTimeDays)}</Figure>
            <Reach end="right" />
          </div>
        </div>
        <div className="min-w-0">
          <p>
            <Figure>{finished}</Figure> finished in {daysText(law.days)}
          </p>
          {/* As tall as the pipe, so the cards come out of the middle of it. */}
          <div className="mt-1 flex items-center gap-2 @xl:h-[3.75rem]">
            <svg
              viewBox="0 0 32 20"
              className="hidden h-5 w-8 shrink-0 @xl:block"
              focusable="false"
            >
              <InkArrow from={[2, 10]} to={[29, 10]} width={2.2} head={9} seed={4} />
            </svg>
            <Tally
              shape="slip"
              count={finished}
              limit={OUT_CARDS}
              more={false}
              tone="success"
              itemClassName="h-7 w-7"
            />
            <More n={finished - OUT_CARDS} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Figure({ children }: { children: React.ReactNode }) {
  return <span className="font-data text-base font-semibold text-text">{children}</span>;
}
