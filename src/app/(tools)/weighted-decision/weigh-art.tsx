import { useMemo } from "react";
import { useBoxWidth } from "@/hooks/use-box-width";
import { cutToWidth, textWidth } from "@/lib/charts/chart-text";
import { draftBox, draftLine, nib } from "@/lib/ink/draft";

import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import {
  SCORE_MAX,
  formatTotal,
  sharePercents,
  type Cell,
  type CriterionShare,
} from "@/lib/weighted/model";
import {
  SCALES,
  TIE_SHARE,
  housingWidth,
  paintAt,
  scalesLayout,
  scoreBar,
  traySlots,
  weightSide,
  type Slab,
  type Weighing,
} from "./weigh";

const at = (x: number, y: number) => `${r1(x)} ${r1(y)}`;

interface Weight {
  shape: string;
  /** The groove turned into the block, for one with room for it. */
  groove?: string;
}

/**
 * A brass weight standing on `base`: a block `w` wide and `h` high, and on it the
 * flat knob, `knob` to a side, that it is lifted by.
 */
function brassWeight(cx: number, base: number, w: number, h: number, knob: number): Weight {
  const [l, r, top] = [cx - w / 2, cx + w / 2, base - h];
  const bevel = Math.min(4, w * 0.13);
  const neck = knob * 0.5;
  const [under, over] = [top - knob * 0.42, top - knob * 1.5];
  const shape =
    `M${at(l, base)}L${at(l + 0.2, top + bevel)}L${at(l + bevel, top)}L${at(cx - neck, top)}` +
    `L${at(cx - neck, under)}Q${at(cx - knob, under + 0.2)} ${at(cx - knob, (under + over) / 2)}` +
    `Q${at(cx - knob, over)} ${at(cx, over)}Q${at(cx + knob, over + 0.2)} ${at(cx + knob, (under + over) / 2)}` +
    `Q${at(cx + knob, under)} ${at(cx + neck, under)}L${at(cx + neck, top)}` +
    `L${at(r - bevel, top + 0.2)}L${at(r - 0.1, top + bevel)}L${at(r, base)}Z`;
  return w >= 16
    ? { shape, groove: draftLine(l + 1, top + bevel + 2.4, r - 1, top + bevel + 2.2, { seed: 3 }) }
    : { shape };
}

const marks = new Map<number, Weight & { line: string }>();

/** A weight's picture at a side of `side` px, worked out once a size. */
function markAt(side: number) {
  const s = Math.round(side * 2) / 2;
  const had = marks.get(s);
  if (had) return had;
  const weight = brassWeight(16, 30.6, s * 0.94, s * 0.6, s * 0.23);
  const mark = { ...weight, line: nib(weight.shape, s < 14 ? 1.5 : 2, Math.round(s) + 2) };
  marks.set(s, mark);
  return mark;
}

const LEFT_OUT = brassWeight(16, 30.6, 15.4, 10, 3.9).shape;

/**
 * How much a criterion weighs beside the heaviest one; in dashes when it isn't
 * counted. Its paint is the criterion's on every drawing here.
 */
export function WeightMark({
  weight,
  max,
  index,
  className,
}: {
  weight: number;
  max: number;
  index: number;
  className?: string;
}) {
  const side = weightSide(weight, max);
  const mark = side > 0 ? markAt(side) : null;
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("pointer-events-none h-8 w-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-weight-side={r1(side)}
    >
      {mark ? (
        <>
          <path className="ink-paint ink-fill-paper" d={mark.shape} />
          <path className={cn("ink-paint", `ink-fill-${paintAt(index)}`)} d={mark.shape} />
          {mark.groove && (
            <path className="ink-rule ink-tone-ink" d={mark.groove} strokeWidth={1.1} />
          )}
          <path className="ink-fill-ink" d={mark.line} />
        </>
      ) : (
        <path
          className="ink-rule ink-tone-sub"
          d={LEFT_OUT}
          strokeWidth={1.4}
          strokeDasharray="2.6 2.6"
        />
      )}
    </svg>
  );
}

/** The blocks' top and foot, and the edge of the box they stand in. */
const BLOCK = { top: 17, foot: 64 };
const RIM = 52;

/**
 * The criteria's weights in their box, each as wide as its share of the whole, so
 * what the decision hangs on is seen before a score is given.
 */
export function WeightBox({ criteria }: { criteria: readonly CriterionShare[] }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const drawn = useMemo(() => {
    if (width < 60) return null;
    const slots = traySlots(criteria, sharePercents(criteria), width - 22).map((s, i) => {
      const w = Math.max(1, s.width - 3);
      const weight = brassWeight(
        11 + s.x + s.width / 2,
        BLOCK.foot,
        w,
        BLOCK.foot - BLOCK.top,
        Math.min(9.5, w * 0.27)
      );
      return { ...s, ...weight, line: nib(weight.shape, w < 8 ? 1 : 2, i + 3) };
    });
    const rows = Math.max(1, ...slots.map((s) => s.name.row + s.lines.length));
    const height = RIM + 12 + rows * 15;
    const front = draftBox(2, RIM, width - 6, height - RIM - 3, { seed: 6, r: 5 });
    return { slots, height, front, rim: nib(front, 2.2, 5) };
  }, [criteria, width]);
  if (!criteria.some((c) => c.active)) return null;
  return (
    <div ref={box} className="min-h-20" aria-hidden="true" data-weight-box="">
      {drawn && (
        // A sheet of paper is narrower than the screen the box was measured on.
        <svg
          width={width}
          height={drawn.height}
          viewBox={`0 0 ${width} ${drawn.height}`}
          className="block h-auto max-w-full"
          focusable="false"
        >
          {drawn.slots.map((s) => (
            <g key={s.id}>
              <path className="ink-paint ink-fill-paper" d={s.shape} />
              <path className={cn("ink-paint", `ink-fill-${paintAt(s.index)}`)} d={s.shape} />
              {s.groove && (
                <path className="ink-rule ink-tone-ink" d={s.groove} strokeWidth={1.1} />
              )}
              <path className="ink-fill-ink" d={s.line} />
              {s.percent && (
                <text
                  className="ink-word"
                  x={11 + s.x + s.width / 2}
                  y={BLOCK.top + 25}
                  textAnchor="middle"
                >
                  {s.percent}
                </text>
              )}
            </g>
          ))}
          <path className="ink-shade" d={drawn.front} transform="translate(2.5 2.5)" />
          <path className="ink-paint ink-fill-paper" d={drawn.front} />
          <path className="ink-tint ink-fill-wood" d={drawn.front} />
          <path className="ink-fill-ink" d={drawn.rim} />
          {drawn.slots.flatMap((s) =>
            s.lines.map((line, i) => (
              <text
                key={`${s.id}-${i}`}
                className="ink-word ink-word-sub"
                x={11 + s.name.x}
                y={RIM + 16 + (s.name.row + i) * 15}
                textAnchor="middle"
              >
                {line}
              </text>
            ))
          )}
          {drawn.slots.map(
            (s) =>
              s.name.stem && (
                <path
                  key={`${s.id}-stem`}
                  className="ink-rule ink-tone-sub"
                  d={`M${at(11 + s.x + s.width / 2, RIM + 4)}V${r1(RIM + 4 + s.name.row * 15)}`}
                  strokeWidth={1.3}
                />
              )
          )}
        </svg>
      )}
    </div>
  );
}

/**
 * Under a score: a bar as long as the score on its line of ten, and as thick as
 * the criterion's weight, so a wide dark bar is a lot of points. The slot keeps
 * its height whatever the cell holds.
 */
export function ScoreBar({
  cell,
  weight,
  maxWeight,
}: {
  cell: Cell;
  weight: number;
  maxWeight: number;
}) {
  const bar = scoreBar(cell.kind === "scored" ? cell.value : 0, weight, maxWeight, SCORE_MAX);
  return (
    <span
      className={cn(
        "relative block h-3 w-14 @[40rem]:w-16 border-b-[1.5px]",
        bar.thick === 0
          ? "border-transparent"
          : cell.kind === "scored"
            ? "border-border"
            : cell.kind === "off"
              ? "border-dashed border-warning"
              : "border-dashed border-border"
      )}
      aria-hidden="true"
      data-score-bar={cell.kind}
    >
      {cell.kind === "scored" && bar.thick > 0 && (
        <span
          className="absolute bottom-0 left-0 rounded-r-[2px] bg-sub [print-color-adjust:exact]"
          style={{ width: `${bar.length}%`, height: bar.thick }}
        />
      )}
    </span>
  );
}

/** An arc of the dial `r` round (x, y), `from` and `to` as leans: 1 is the leader's end. */
function dialArc(x: number, y: number, r: number, from: number, to: number): string {
  const at = (lean: number) => {
    const a = -Math.PI / 2 - (lean * Math.PI) / 4;
    return `${r1(x + Math.cos(a) * r)} ${r1(y + Math.sin(a) * r)}`;
  };
  return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`;
}

const DIAL = 27;

/** The scales' dial: the painted middle is a tie, and the needle leans to the leader. */
function Dial({ x, y, lean }: { x: number; y: number; lean: number }) {
  const a = -Math.PI / 2 - (lean * Math.PI) / 4;
  const [tx, ty] = [x + Math.cos(a) * (DIAL - 4), y + Math.sin(a) * (DIAL - 4)];
  const face = `M${x - DIAL - 4} ${y + 6}L${x - DIAL - 4} ${y}A${DIAL + 4} ${DIAL + 4} 0 0 1 ${x + DIAL + 4} ${y}L${x + DIAL + 4} ${y + 6}Z`;
  return (
    <g data-needle={r1(lean)}>
      <path className="ink-paint ink-fill-paper" d={face} />
      <path
        className="ink-rule ink-tone-sub"
        d={dialArc(x, y, DIAL - 2, 1.15, -1.15)}
        strokeWidth={1.5}
      />
      <path
        className="ink-rule"
        d={dialArc(x, y, DIAL - 2, TIE_SHARE, -TIE_SHARE)}
        stroke="var(--warning)"
        strokeWidth={5}
        style={{ strokeLinecap: "butt" }}
      />
      <path className="ink-fill-ink" d={nib(face, 1.8, 5)} />
      <path className="ink-fill-ink" d={nib(`M${r1(tx)} ${r1(ty)}L${x} ${y}`, 2.8, 4)} />
      <circle cx={x} cy={y} r={3.6} fill="var(--text)" />
    </g>
  );
}

/** What a slab is and what it brings, where it is high enough for a line of words. */
function SlabWords({
  slab,
  x,
  half,
}: {
  slab: Slab & { y: number; height: number };
  x: number;
  half: number;
}) {
  if (slab.height < 15) return null;
  const points = formatTotal(slab.points);
  const y = slab.y + slab.height / 2 + 4.3;
  return (
    <>
      <text className="ink-word" x={x - half + 8} y={y}>
        {cutToWidth(slab.name, half * 2 - 24 - textWidth(points))}
      </text>
      <text className="ink-word" x={x + half - 8} y={y} textAnchor="end">
        {points}
      </text>
    </>
  );
}

/**
 * The two best options on a pair of scales: every criterion lies on both pans as
 * a slab as high as the points it brings, and the beam goes down on the side of
 * the leader, further the wider the gap. While the needle stands in the dial's
 * painted middle the two are a tie.
 */
export function OptionScales({ weighing }: { weighing: Weighing }) {
  const [box, room] = useBoxWidth<HTMLDivElement>();
  const width = Math.min(room, 420);
  const drawn = useMemo(() => {
    if (width < 200) return null;
    const pans = scalesLayout(weighing, width);
    const mid = width / 2;
    const beamY = SCALES.plate + 17;
    const body = housingWidth(width) / 2;
    const foot = SCALES.height - 8;
    const housing =
      `M${r1(mid - 15)} ${beamY + 1}Q${r1(mid)} ${beamY - 6} ${r1(mid + 15)} ${beamY + 1}` +
      `L${r1(mid + body - 7)} ${beamY + 16}Q${r1(mid + body)} ${beamY + 20} ${r1(mid + body)} ${beamY + 30}` +
      `L${r1(mid + body - 1)} ${foot}L${r1(mid - body)} ${foot}L${r1(mid - body)} ${beamY + 29}` +
      `Q${r1(mid - body)} ${beamY + 20} ${r1(mid - body + 7)} ${beamY + 16}Z`;
    const [low, high] = pans;
    const beam = `M${r1(low.x)} ${r1(low.plate + 17)}Q${r1(mid)} ${beamY - 3} ${r1(high.x)} ${r1(high.plate + 17)}`;
    return {
      mid,
      foot,
      housing,
      housingLine: nib(housing, 2.2, 3),
      beam: nib(beam, 5, 8),
      ground: nib(
        draftLine(mid - body - 12, foot + 1, mid + body + 12, foot + 0.4, { seed: 4 }),
        2.4,
        6
      ),
      pans: pans.map((p, side) => ({
        ...p,
        stem: nib(
          draftLine(p.x, p.plate + 6, p.x, p.plate + 17, { seed: side + 2 }),
          2.6,
          side + 3
        ),
        dish: draftBox(p.x - p.half - 4, p.plate, p.half * 2 + 8, 6, { seed: side + 5, r: 3 }),
        slabs: p.slabs.map((s, i) => {
          const shape = draftBox(p.x - p.half, s.y, p.half * 2, s.height, {
            seed: i * 7 + side + 1,
            r: 3.4,
            bow: 0.6,
          });
          return { ...s, shape, line: nib(shape, s.height < 5 ? 1.1 : 1.7, i + 4) };
        }),
      })),
    };
  }, [weighing, width]);
  return (
    <div
      ref={box}
      className="flex min-h-[238px] justify-center"
      aria-hidden="true"
      data-scales={r1(weighing.lean)}
    >
      {drawn && (
        <svg
          width={width}
          height={SCALES.height}
          viewBox={`0 0 ${width} ${SCALES.height}`}
          className="block h-auto max-w-full"
          focusable="false"
        >
          <path className="ink-fill-ink" d={drawn.ground} />
          <path className="ink-fill-ink" d={drawn.beam} />
          {drawn.pans.map((p, side) => (
            <g key={side}>
              <path className="ink-fill-ink" d={p.stem} />
              <circle
                cx={p.x}
                cy={p.plate + 17}
                r={3.4}
                fill="var(--card)"
                stroke="var(--text)"
                strokeWidth={1.8}
              />
              <path className="ink-paint ink-fill-paper" d={p.dish} />
              <path className="ink-paint ink-fill-warning" d={p.dish} />
              <path className="ink-fill-ink" d={nib(p.dish, 1.8, side + 9)} />
              {p.slabs.map((s) => (
                <g key={s.id}>
                  <path className="ink-paint ink-fill-paper" d={s.shape} />
                  <path
                    className={cn("ink-tint", `ink-fill-${paintAt(s.index)}`)}
                    style={{ opacity: 0.45 }}
                    d={s.shape}
                  />
                  <path className="ink-fill-ink" d={s.line} />
                </g>
              ))}
              {p.slabs.map((s) => (
                <SlabWords key={s.id} slab={s} x={p.x} half={p.half} />
              ))}
              <text
                className="fill-text font-data text-base font-semibold"
                x={p.x}
                y={p.top - 7}
                textAnchor="middle"
              >
                {formatTotal(p.pan.total)}
              </text>
              {p.lines.map((line, i) => (
                <text
                  key={i}
                  className="ink-word"
                  x={side === 0 ? 4 : width - 4}
                  y={SCALES.plate + 54 + i * 15}
                  textAnchor={side === 0 ? "start" : "end"}
                >
                  {line}
                </text>
              ))}
            </g>
          ))}
          <path className="ink-paint ink-fill-paper" d={drawn.housing} />
          <path className="ink-paint ink-fill-warning" d={drawn.housing} />
          <path className="ink-fill-ink" d={drawn.housingLine} />
          <Dial x={drawn.mid} y={drawn.foot - 11} lean={weighing.lean} />
        </svg>
      )}
    </div>
  );
}
