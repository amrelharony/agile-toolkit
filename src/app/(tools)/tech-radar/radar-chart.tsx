/**
 * The radar, ruled like a plotting table: four rings with the middle one the
 * most settled, a cross for the quadrants, the rings' names on slips along the
 * axis, and a numbered dot for every blip.
 */

import { memo, useMemo } from "react";
import { InkLine, Nib } from "@/components/ink/diagram";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import {
  DOT_RADIUS,
  NAME_HEIGHT,
  RADAR_CENTER as C,
  RADAR_RADIUS as R,
  RADAR_SIZE,
  placeBlips,
} from "./place-blips";
import { QUADRANT_INDEX, RINGS, RING_INDEX, type Quadrant, type Ring } from "./rings";

export interface NumberedBlip {
  id: string;
  name: string;
  ring: Ring;
  quadrant: Quadrant;
  /** Its number in the ring lists. */
  num: number;
  /** It changed rings lately. */
  moved: boolean;
}

interface PlottedBlip extends NumberedBlip {
  x: number;
  y: number;
}

/** What is written on the radar, and the dots under the numbers, in the drawing's units. */
interface Lettering {
  dot: number;
  number: number;
  /** A number of three figures. */
  longNumber: number;
  word: number;
  /** Where each ring's slip begins, from the middle, and how wide it is. */
  slips: Record<Ring, readonly [number, number]>;
}

const WIDE: Lettering = {
  dot: DOT_RADIUS,
  number: 9,
  longNumber: 7,
  word: 8.6,
  slips: { adopt: [2.5, 31], trial: [41, 26], assess: [72.5, 35], hold: [113.5, 25] },
};
/**
 * A phone's radar is half as wide: the names fill the axis from end to end, and
 * they and the numbers still come out at about 12 px.
 */
const NARROW: Lettering = {
  dot: 9,
  number: 10.9,
  longNumber: 8,
  word: 10.9,
  slips: { adopt: [1.2, 36.6], trial: [41, 26.6], assess: [69, 43], hold: [114.4, 27.4] },
};
/** Under this many px the wide lettering would be smaller than 12 px. */
const NARROW_BELOW = 420;

/** A tick every ten degrees round the rim, a longer one every thirty. */
const TICKS = Array.from({ length: 36 }, (_, i) => {
  const a = (i * Math.PI) / 18;
  const at = (r: number) =>
    `${(C + Math.cos(a) * r).toFixed(1)} ${(C + Math.sin(a) * r).toFixed(1)}`;
  return `M${at(R + 2.6)}L${at(R + (i % 3 ? 5.2 : 7.6))}`;
}).join("");

/** The table itself never changes, but for the size of its words. */
const table = ({ word, slips }: Lettering) => (
  <>
    <circle className="ink-paint ink-fill-paper" cx={C} cy={C} r={R} />
    {/* One coat over another: the nearer the middle, the more paint. */}
    {[4, 3, 2, 1].map((i) => (
      <circle
        key={i}
        className="ink-tint"
        cx={C}
        cy={C}
        r={(i / 4) * R}
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.11 }}
      />
    ))}
    {[1, 2, 3].map((i) => (
      <Nib
        key={i}
        d={ring(C, C, (i / 4) * R, (i / 4) * R, -2.6 + i * 0.7, 0.05)}
        width={1.5}
        tone="sub"
        seed={i + 2}
      />
    ))}
    <InkLine from={[C - R - 3, C]} to={[C + R + 3, C]} width={1.7} seed={4} />
    <InkLine from={[C, C - R - 3]} to={[C, C + R + 3]} width={1.7} seed={9} />
    <Nib d={ring(C, C, R, R, -2.2, 0.04)} width={2.6} seed={7} />
    <path className="ink-rule ink-tone-sub" d={TICKS} strokeWidth={1.5} />
    {RINGS.map(({ id, label }, i) => {
      const [from, width] = slips[id];
      const slip = draftBox(C + from, C - NAME_HEIGHT / 2, width, NAME_HEIGHT, {
        seed: i + 3,
        r: 2.6,
        bow: 0.4,
      });
      return (
        <g key={id}>
          <path className="ink-paint ink-fill-paper" d={slip} />
          <Nib d={slip} width={1.1} tone="sub" seed={i + 3} />
          <text
            x={C + from + width / 2}
            y={C}
            textAnchor="middle"
            dominantBaseline="central"
            fontWeight={600}
            fill="var(--text)"
            fontSize={word}
          >
            {label}
          </text>
        </g>
      );
    })}
  </>
);
const WIDE_TABLE = table(WIDE);
const NARROW_TABLE = table(NARROW);

/**
 * The tail of a dot that moved: along its ring, on the side with the more room.
 * Which way it moved isn't stored, so it points neither in nor out.
 */
function tailOf(blip: PlottedBlip, all: readonly PlottedBlip[], dot: number): string {
  const { x, y } = blip;
  const [dx, dy] = [x - C, y - C];
  const r = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [dx / r, dy / r];
  const room = (way: number) => {
    const [endX, endY] = [x - ny * way * 16, y + nx * way * 16];
    // The rings' names are in the way too, as far off as a dot at their edge.
    const names = endX > C ? Math.abs(endY - C) - NAME_HEIGHT / 2 + dot : Infinity;
    return Math.min(
      names,
      ...all.filter((b) => b.id !== blip.id).map((b) => Math.hypot(b.x - endX, b.y - endY))
    );
  };
  const way = room(1) >= room(-1) ? 1 : -1;
  const at = (along: number, off: number) =>
    `${(x - ny * way * along + nx * off).toFixed(1)} ${(y + nx * way * along + ny * off).toFixed(1)}`;
  return [-4.6, 0, 4.6]
    .map((off) => `M${at(dot + (off ? 0 : 2.4), off)}L${at(dot + (off ? 6 : 9), off * 1.1)}`)
    .join("");
}

export const RadarChart = memo(function RadarChart({ blips }: { blips: readonly NumberedBlip[] }) {
  const [ref, width] = useBoxWidth<SVGSVGElement>();
  const narrow = width > 0 && width < NARROW_BELOW;
  const { dot, number, longNumber } = narrow ? NARROW : WIDE;
  const plotted = useMemo(() => {
    const places = placeBlips(
      blips.map((b) => ({
        id: b.id,
        ring: RING_INDEX[b.ring],
        sector: QUADRANT_INDEX[b.quadrant],
      })),
      dot
    );
    return blips.map((b, i) => ({ ...b, ...places[i] }));
  }, [blips, dot]);
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
      className="h-auto w-full max-w-[30rem] overflow-visible"
      role="img"
      aria-label="Technology radar chart"
    >
      {narrow ? NARROW_TABLE : WIDE_TABLE}
      {plotted
        .filter((b) => b.moved)
        .map((b) => (
          <path
            key={b.id}
            className="ink-rule ink-tone-ink"
            d={tailOf(b, plotted, dot)}
            strokeWidth={1.7}
            data-tail={b.id}
          />
        ))}
      {plotted.map(({ id, name, ring: inRing, num, x, y }) => (
        <g key={id} data-blip-id={id}>
          <title>{`${num}. ${name} — ${inRing}`}</title>
          <circle
            cx={x}
            cy={y}
            r={dot}
            fill={RINGS[RING_INDEX[inRing]]?.color ?? "var(--accent)"}
            stroke="var(--text)"
            strokeWidth={1.3}
          />
          <text
            x={x}
            y={y}
            fontWeight={700}
            fill="var(--bg)"
            textAnchor="middle"
            dominantBaseline="central"
            pointerEvents="none"
            className="font-data"
            fontSize={num >= 100 ? longNumber : number}
          >
            {num}
          </text>
        </g>
      ))}
    </svg>
  );
});
