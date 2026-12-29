import { useId } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { CardBack } from "@/components/ink/play-card";
import type { IceBreaker } from "@/lib/constants/icebreakers";
import { draftBox, nib } from "@/lib/ink/draft";
import { HEADS } from "@/lib/ink/drawings/options/icebreaker";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";
import { CATEGORY_ART, CATEGORY_INK, ENERGY_ART, deckLayers } from "../pictures";

/** The small drawn marks of an activity's facts. All decorative: the words beside them say it. */

const R = 7.4;
const FACE = disc(10, 10, 7.8);
const RIM = nib(ring(10, 10, 7.9, 7.9, -2.1, 0.25), 2, 3);

/** The slice of an hour's dial that `minutes` take, clockwise from twelve. */
export function hourSlice(minutes: number): string {
  const share = Math.max(0, minutes / 60);
  if (share >= 1) return disc(10, 10, R);
  const a = share * 2 * Math.PI;
  return `M10 10V${r1(10 - R)}A${R} ${R} 0 ${share > 0.5 ? 1 : 0} 1 ${r1(10 + Math.sin(a) * R)} ${r1(10 - Math.cos(a) * R)}Z`;
}

/** How long it takes, as its slice of a clock face. */
export function TimeMark({ minutes, className }: { minutes: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cn("pointer-events-none h-4 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={FACE} />
      <path d={hourSlice(minutes)} fill="var(--accent)" />
      <path className="ink-fill-ink" d={RIM} />
    </svg>
  );
}

/** How lively it is: a candle, a lantern or a bonfire. */
export function EnergyMark({
  level,
  className,
}: {
  level: IceBreaker["energyLevel"];
  className?: string;
}) {
  return <InkArt drawing={ENERGY_ART[level]} still className={cn("h-4 w-4 shrink-0", className)} />;
}

/** How many it is for. */
export function PeopleMark({ className }: { className?: string }) {
  return <InkArt drawing={HEADS} still className={cn("h-4 w-4 shrink-0", className)} />;
}

/** Which kind it is. */
export function CategoryMark({
  category,
  className,
}: {
  category: IceBreaker["category"];
  className?: string;
}) {
  return (
    <InkArt drawing={CATEGORY_ART[category]} still className={cn("h-5 w-5 shrink-0", className)} />
  );
}

const DAB = washPath({ cx: 50, cy: 52, rx: 44, ry: 40, seed: 12 }, 0.12);

/** The picked activity's kind, large, on a dab of its own paint. */
export function ActivityPicture({
  category,
  className,
}: {
  category: IceBreaker["category"];
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none relative inline-block h-24 w-24 shrink-0 print:hidden",
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" focusable="false">
        <path className={`ink-tint ink-fill-${CATEGORY_INK[category]}`} d={DAB} />
      </svg>
      <InkArt
        drawing={CATEGORY_ART[category]}
        still
        rich
        className="absolute inset-[12%] h-[76%] w-[76%]"
      />
    </span>
  );
}

const BAND = "M0 0H100V4.4Q74 6.2 48 4.8Q22 3.6 0 5.2Z";

/** A brush stroke of the category's paint along the top edge of a `relative` card. */
export function CategoryBand({ category }: { category: IceBreaker["category"] }) {
  return <PaintBand tone={CATEGORY_INK[category]} />;
}

/** The same in any paint. */
export function PaintBand({ tone }: { tone: InkTone }) {
  return (
    // Clips the paint to the card's corners, which the card itself can't do: its
    // button's focus ring runs outside it.
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className="block h-1.5 w-full"
        focusable="false"
      >
        <path className={`ink-paint ink-fill-${tone}`} d={BAND} />
      </svg>
    </span>
  );
}

const CARD_W = 52;
const CARD_H = 70;
/** How much higher each card lies than the one under it, and how far each strays sideways. */
const STEP_Y = 2.5;
const STRAY = [0, 0.7, -0.5, 0.4, -0.7, 0.6, -0.2, 0.5];
const CARD = draftBox(3, 27, CARD_W, CARD_H, { seed: 6, r: 6 });
const CARD_LINE = nib(CARD, 1.8, 5);
/**
 * The deck Random Pick draws from: as thick as there are matches, face down
 * until a pick flicks through it, when its top card shows each kind that passes.
 */
export function PickDeck({
  count,
  passing,
  className,
}: {
  count: number;
  /** The kind of the card passing by while a pick runs. */
  passing: IceBreaker["category"] | null;
  className?: string;
}) {
  const layers = deckLayers(count);
  const top = Math.max(0, layers - 1);
  return (
    <svg
      viewBox="0 0 60 102"
      className={cn("pointer-events-none h-24 w-14 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-deck={layers}
    >
      {layers === 0 ? (
        <path className="ink-rule ink-tone-sub" d={CARD} strokeWidth={1.6} strokeDasharray="4 4" />
      ) : (
        <path className="ink-shade" d={CARD} transform="translate(3 3)" />
      )}
      {Array.from({ length: layers }, (_, i) => (
        <g key={i} transform={`translate(${STRAY[i]} ${r1(-i * STEP_Y)})`}>
          <path className="ink-paint ink-fill-paper" d={CARD} />
          <path className="ink-fill-ink" d={CARD_LINE} />
        </g>
      ))}
      {layers > 0 && (
        <g transform={`translate(${STRAY[top]} ${r1(-top * STEP_Y)})`}>
          {passing ? (
            <svg x={10} y={43} width={38} height={38} viewBox="0 0 38 38" overflow="visible">
              <InkArt drawing={CATEGORY_ART[passing]} still />
            </svg>
          ) : (
            <svg x={5} y={29} width={CARD_W - 4} height={CARD_H - 4}>
              <CardBack />
            </svg>
          )}
        </g>
      )}
    </svg>
  );
}

/**
 * The next cards of the deck, their backs showing past the edges of the one
 * dealt on top of them. Goes in a `relative` box, before the card itself.
 */
export function CardsUnder() {
  const id = `back${useId().replace(/[^\w-]/g, "")}`;
  return (
    // Left off paper: at the foot of a sheet their edges spill onto the next one.
    <span className="pointer-events-none absolute inset-0 print:hidden" aria-hidden="true">
      {["translate-y-1 rotate-[0.8deg]", "-translate-y-0.5 -rotate-[0.5deg]"].map((turn, i) => (
        <span key={turn} className={cn("ink-box absolute inset-0 overflow-hidden", turn)}>
          <svg className="absolute inset-0 h-full w-full" focusable="false">
            <defs>
              <pattern id={`${id}${i}`} width="14" height="14" patternUnits="userSpaceOnUse">
                <path
                  className="ink-rule ink-tone-paper"
                  d="M-1 15L15 -1M-1 -1L15 15"
                  strokeWidth={1.6}
                />
              </pattern>
            </defs>
            <rect className="ink-paint ink-fill-accent2" width="100%" height="100%" />
            <rect width="100%" height="100%" fill={`url(#${id}${i})`} />
          </svg>
        </span>
      ))}
    </span>
  );
}
