/**
 * The Wardley map: the value chain from the user down to what nobody sees, over
 * four bands of evolution. Every component stands at its own numbers, and a
 * dashed ring shows where the numbers in the form would put the next one.
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { draftLine } from "@/lib/ink/draft";
import { PIPES, USER } from "@/lib/ink/drawings/options/wardley-map";
import type { InkDrawing } from "@/lib/ink/types";
import { covered, labelSpots, wordBeside, type Box, type LabelDot, type LabelSpot } from "./labels";
import { STAGE_ART, STAGES, evolutionStage } from "./stages";

interface PlotComponent extends Place {
  id: string;
  name: string;
}

interface PlotLink {
  id: string;
  fromId: string;
  toId: string;
}

interface Place {
  evolution: number;
  visibility: number;
}

interface Size {
  w: number;
  h: number;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Before the page has a layout to measure. */
const UNMEASURED: Size = { w: 360, h: 260 };
const DOT = 6.5;

/**
 * The plot in its own pixels, so its names stay 12 px on a phone and on a wide
 * screen: the drawing grows with the page, its words don't.
 */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(UNMEASURED);
  useIsomorphicLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const read = () => {
      const [w, h] = [box.clientWidth, box.clientHeight];
      if (w > 0 && h > 0) setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Where a stored coordinate is drawn: inside the plot. Only for drawing;
 * what is stored is never clamped (a value from before the 0–1 rule, or an
 * import, still shows at the edge).
 */
function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(1, Math.max(0, n));
}

/** 0–1 on both axes to the plot's pixels; 1, visible to the user, is at the top. */
const toX = (evolution: number, { w }: Size) => clamp01(evolution) * w;
const toY = (visibility: number, { h }: Size) => (1 - clamp01(visibility)) * h;

/** A word on a line keeps a rim of card round it. */
const HALO = {
  stroke: "var(--card)",
  strokeWidth: 3,
  strokeLinejoin: "round",
  paintOrder: "stroke",
} as const;

/** The more evolved, the more paint. */
const BAND_PAINT = [0.05, 0.11, 0.18, 0.26];

const Land = memo(function Land({ size }: { size: Size }) {
  const { w, h } = size;
  return (
    <>
      {BAND_PAINT.map((opacity, i) => (
        <rect
          key={opacity}
          className="ink-tint"
          x={(i * w) / 4}
          y={0}
          width={w / 4}
          height={h}
          style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity }}
        />
      ))}
      {[1, 2, 3].map((i) => (
        <path
          key={i}
          className="ink-rule ink-tone-sub"
          d={draftLine((i * w) / 4, 0, (i * w) / 4, h, { seed: i + 2, bow: 1.6 })}
          strokeWidth={1.4}
          strokeDasharray="4 6"
        />
      ))}
      <InkArrow from={[0, h]} to={[0, -6]} seed={8} width={2.4} head={10} />
      <InkArrow from={[0, h]} to={[w + 5, h]} seed={3} width={2.4} head={10} />
    </>
  );
});

const Chain = memo(function Chain({
  dots,
  labels,
  links,
}: {
  dots: readonly LabelDot[];
  labels: ReadonlyMap<string, LabelSpot>;
  links: readonly PlotLink[];
}) {
  const at = new Map(dots.map((d) => [d.id, d]));
  return (
    <>
      {links.map((l, i) => {
        const [from, to] = [at.get(l.fromId), at.get(l.toId)];
        if (!from || !to) return null;
        return (
          <path
            key={l.id}
            className="ink-rule ink-tone-sub"
            d={draftLine(from.cx, from.cy, to.cx, to.cy, { seed: i + 1, bow: 2 })}
            strokeWidth={1.7}
          />
        );
      })}
      {dots.map((c) => {
        const label = labels.get(c.id)!;
        return (
          <g key={c.id}>
            <circle
              cx={c.cx}
              cy={c.cy}
              r={DOT}
              fill="var(--accent)"
              stroke="var(--text)"
              strokeWidth={1.8}
            />
            <text
              x={label.x}
              y={label.y}
              textAnchor={label.anchor}
              fontSize={12}
              fontWeight={500}
              fill="var(--text)"
              {...HALO}
            >
              {label.text ?? c.name}
            </text>
          </g>
        );
      })}
    </>
  );
});

/** Where the typed numbers would land, and the stage they would be in. */
function NextDot({
  evolution,
  visibility,
  size,
  taken,
}: Place & { size: Size; taken: readonly Box[] }) {
  const [x, y] = [toX(evolution, size), toY(visibility, size)];
  const stage = evolutionStage(evolution);
  const word = wordBeside(x, y, stage, taken, size);
  return (
    <g data-next-dot="">
      <circle
        className="ink-tone-ink"
        cx={x}
        cy={y}
        r={10.5}
        fill="var(--card)"
        strokeWidth={1.8}
        strokeDasharray="3.6 3"
      />
      <path
        className="ink-rule ink-tone-ink"
        d={`M${x - 4} ${y}H${x + 4}M${x} ${y - 4}V${y + 4}`}
        strokeWidth={1.8}
      />
      {word && (
        <text {...word} fontSize={12} fontWeight={500} fill="var(--sub)" {...HALO}>
          {stage}
        </text>
      )}
    </g>
  );
}

function ChainEnd({ drawing, word }: { drawing: InkDrawing; word: string }) {
  return (
    <span className="flex flex-col items-center">
      <InkArt drawing={drawing} still rich className="h-9 w-9 sm:h-12 sm:w-12" />
      {word}
    </span>
  );
}

export function WardleyPlot({
  components,
  links,
  next,
}: {
  components: readonly PlotComponent[];
  links: readonly PlotLink[];
  /** The form's two numbers, once both can be stored. */
  next: Place | null;
}) {
  const [ref, size] = useSize();
  // Components at the same spot get their names stacked a line apart instead of
  // printed over each other (T075), and a name with no room before the right
  // edge goes left of its dot. The dots and stored coordinates don't move.
  const { dots, labels, taken } = useMemo(() => {
    const dots = components.map((c) => ({
      id: c.id,
      name: c.name,
      cx: toX(c.evolution, size),
      cy: toY(c.visibility, size),
    }));
    const labels = labelSpots(dots, size.h, size.w);
    return { dots, labels, taken: covered(dots, labels) };
  }, [components, size]);
  return (
    <div
      role="img"
      aria-label="Wardley map canvas"
      className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 pr-2 text-xs text-sub sm:grid-cols-[3.25rem_minmax(0,1fr)] sm:pr-3"
    >
      <span className="col-span-2 mb-2.5 font-semibold text-text">Visibility ↑</span>
      <div className="flex flex-col items-center justify-between">
        <ChainEnd drawing={USER} word="user" />
        <ChainEnd drawing={PIPES} word="infra" />
      </div>
      {/* A sheet of paper is narrower than what was measured: the height follows, so the
          bands stay over their stages' names. */}
      <div ref={ref} className="h-72 sm:h-96 xl:h-[27rem] print:h-auto">
        <svg
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="block h-full w-full overflow-visible print:h-auto"
        >
          <Land size={size} />
          {next && <NextDot {...next} size={size} taken={taken} />}
          <Chain dots={dots} labels={labels} links={links} />
        </svg>
      </div>
      <div className="col-start-2 mt-2 grid grid-cols-4">
        {STAGES.map((stage) => (
          <span key={stage} className="flex min-w-0 flex-col items-center">
            <InkArt
              drawing={STAGE_ART[stage]}
              still
              rich
              className="h-10 w-10 shrink-0 sm:h-14 sm:w-14"
            />
            <span className="whitespace-nowrap">{stage}</span>
          </span>
        ))}
      </div>
      <span className="col-start-2 mt-1.5 text-right font-semibold text-text">Evolution →</span>
    </div>
  );
}
