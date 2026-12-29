import { draftBox, nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { DORA_BAND_ORDER, bandRank, type DoraBand, type DoraMetric } from "@/lib/dora/bands";
import { cn } from "@/lib/utils";

/** How many of the key's four teeth a band fills: Low one, Elite all four. */
export const teethOf = (band: DoraBand | null): number =>
  band === null ? 0 : DORA_BAND_ORDER.length - bandRank(band);

/** A band's paint on the key's metal, and the plain colour of its teeth. */
const BAND_INK: Record<DoraBand, { metal: string; teeth: string }> = {
  Elite: { metal: "ink-fill-success", teeth: "var(--success)" },
  High: { metal: "ink-fill-info", teeth: "var(--info)" },
  Medium: { metal: "ink-fill-warning", teeth: "var(--warning)" },
  Low: { metal: "ink-fill-danger", teeth: "var(--danger)" },
};

interface KeyShape {
  viewBox: string;
  bow: string;
  bowLine: string;
  shaft: string;
  shaftLine: string;
  teeth: { d: string; line: string }[];
}

/** A key lying down, its four teeth pointing up and each longer than the last. */
function keyShape({
  viewBox,
  bow,
  shaft: [x, y, w, h],
  teeth: { from, step, wide, rise },
  pen,
}: {
  viewBox: string;
  bow: string;
  shaft: [number, number, number, number];
  teeth: { from: number; step: number; wide: number; rise: number };
  pen: number;
}): KeyShape {
  const shaft = draftBox(x, y, w, h, { seed: 7, r: h / 2.4, bow: 0.5 });
  return {
    viewBox,
    bow,
    bowLine: nib(bow, pen, 3),
    shaft,
    shaftLine: nib(shaft, pen, 5),
    teeth: DORA_BAND_ORDER.map((_, i) => {
      const high = rise * (i + 1);
      const d = draftBox(from + step * i, y - high, wide, high + h / 2, {
        seed: 11 + i,
        r: 1.6,
        bow: 0.4,
      });
      return { d, line: nib(d, pen * 0.92, 20 + i) };
    }),
  };
}

const ROUND = disc(22, 31, 17);
const LARGE = {
  viewBox: "0 0 128 51",
  shaft: [31, 27.6, 93, 7.6],
  teeth: { from: 55, step: 17, wide: 11.6, rise: 6.2 },
  pen: 2.5,
} as const;

/** The end you hold is the number the key stands for: shipped, a clock, a warning, a repair. */
const METRIC_KEY: Record<DoraMetric, { shape: KeyShape; mark: string }> = {
  deployFreqPerWeek: {
    shape: keyShape({ ...LARGE, shaft: [...LARGE.shaft], bow: ROUND }),
    mark:
      nib("M22 36.4L22.2 22.4M16.6 27.4L22.2 21.8L27.6 27.2", 2.9, 4) +
      nib("M14.4 33.4L14.8 39.8L29.4 39.6L29.6 33.2", 2.5, 6),
  },
  leadTimeHours: {
    shape: keyShape({ ...LARGE, shaft: [...LARGE.shaft], bow: ROUND }),
    mark:
      nib("M22 31.4L21.8 20.6M22 31.4L29.4 35.4", 2.9, 4) +
      nib("M22 17.4L22 18.4M35.4 31L34.4 31M22 44.4L22 43.4M8.6 31L9.6 31", 2.3, 6),
  },
  changeFailRate: {
    shape: keyShape({
      ...LARGE,
      shaft: [...LARGE.shaft],
      bow: "M19 13.8Q22.2 9.4 25.2 13.8L40.6 41.4Q42.4 46.6 37.4 47L6.6 47.2Q1.8 46.6 3.8 41.6Z",
    }),
    mark: nib(`M22.2 23.4L22 34${dot(21.8, 40.6)}`, 3.8, 4),
  },
  mttrHours: {
    shape: keyShape({ ...LARGE, shaft: [...LARGE.shaft], bow: ROUND }),
    mark:
      nib("M14.4 39L23.4 29.8", 4.6, 4) +
      nib(
        "M31.4 21.4L27.2 25.6L23.6 21.8L27.4 18.6Q20.4 18.4 20.6 25.4Q21.6 32 28 31.2Q33.8 29.6 31.4 21.4",
        2.4,
        6
      ),
  },
};

const SMALL_BOW = disc(8.6, 20, 6.4);
const SMALL = {
  shape: keyShape({
    viewBox: "0 0 58 29",
    bow: SMALL_BOW,
    shaft: [14, 17.6, 42, 4.8],
    teeth: { from: 22, step: 8.4, wide: 5.8, rise: 3.8 },
    pen: 1.9,
  }),
  mark: nib(ring(8.6, 20, 2, 2, -2, 0.3), 1.8, 2),
};

/**
 * One of DORA's four keys. As many teeth are filled as its band has earned,
 * Low one to Elite four, in the band's colour; a number not measured leaves the
 * key an outline. With no `metric` it is the small key that stands beside a
 * band's name. Decorative: the band is always written with it.
 */
export function BandKey({
  band,
  metric,
  className,
}: {
  band: DoraBand | null;
  metric?: DoraMetric;
  className?: string;
}) {
  const { shape, mark } = metric ? METRIC_KEY[metric] : SMALL;
  const filled = teethOf(band);
  const ink = band ? BAND_INK[band] : null;
  const line = ink ? "ink-fill-ink" : "ink-fill-sub";
  return (
    <svg
      viewBox={shape.viewBox}
      className={cn("pointer-events-none shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-teeth={filled}
    >
      {shape.teeth.map((tooth, i) => (
        <g key={i}>
          <path
            d={tooth.d}
            style={{ fill: ink && i < filled ? ink.teeth : "var(--card)" }}
            data-filled={i < filled || undefined}
          />
          <path className={i < filled ? line : "ink-fill-sub"} d={tooth.line} />
        </g>
      ))}
      {[
        { d: shape.shaft, edge: shape.shaftLine },
        { d: shape.bow, edge: shape.bowLine },
      ].map(({ d, edge }) => (
        <g key={d}>
          <path className="ink-fill-paper" d={d} />
          {ink && <path className={cn("ink-paint", ink.metal)} d={d} />}
          <path className={line} d={edge} />
        </g>
      ))}
      <path className={line} d={mark} />
    </svg>
  );
}
