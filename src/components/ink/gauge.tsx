import { nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

export interface GaugeBand {
  /** Where the band ends, on the gauge's own scale. */
  to: number;
  /** A status or chart token, e.g. "var(--warning)". */
  color: string;
}

const CX = 60;
const CY = 57;
/** The foot stands clear of a needle that lies flat, at either end of the scale. */
const FLOOR = 63;
const R = 44;
const BAND = 11;

/** A place on the half circle: share 0 is the left end, 1 the right. */
function at(share: number, r: number): [number, number] {
  const a = Math.PI * (1 - share);
  return [CX + Math.cos(a) * r, CY - Math.sin(a) * r];
}
function arc(from: number, to: number, r: number): string {
  const [x1, y1] = at(from, r);
  const [x2, y2] = at(to, r);
  return `M${r1(x1)} ${r1(y1)}A${r} ${r} 0 0 1 ${r1(x2)} ${r1(y2)}`;
}

const RIM = R + BAND / 2 + 3;
const CASE = nib(
  `M${CX - RIM} ${FLOOR}V${CY}A${RIM} ${RIM} 0 0 1 ${CX + RIM} ${CY}V${FLOOR}`,
  2.6,
  3
);
const FOOT = nib(`M4 ${FLOOR + 0.6}Q60 ${FLOOR - 0.8} 116 ${FLOOR}`, 2.6, 5);

/**
 * A half dial: flat bands at the caller's own limits and an ink needle on the
 * value (DNA-SPEC §9, "Inside a tool"). Decorative: the number and its band are
 * written beside it. Without a value there is no needle and the bands stand pale.
 */
export function Gauge({
  value,
  min = 0,
  max = 100,
  bands,
  className,
}: {
  value: number | null;
  min?: number;
  max?: number;
  /** In order, the last ending at `max`. */
  bands: readonly GaugeBand[];
  className?: string;
}) {
  const share = (v: number) => (max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0);
  const needle = value === null ? null : at(share(value), R - BAND / 2 - 3);
  // A sliver of paper between a band and the next.
  const gap = 0.008;
  return (
    <svg
      viewBox="0 0 120 66"
      className={cn("pointer-events-none h-16 w-auto shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-gauge={value === null ? "empty" : Math.round(share(value) * 100)}
    >
      <path d={`${arc(0, 1, RIM)}V${FLOOR}H${CX - RIM}Z`} fill="var(--card)" />
      {bands.map((band, i) => {
        const from = i ? share(bands[i - 1].to) + gap : 0;
        const to = share(band.to) - (i < bands.length - 1 ? gap : 0);
        return to > from ? (
          <path
            key={band.to}
            d={arc(from, to, R)}
            fill="none"
            stroke={band.color}
            strokeWidth={BAND}
            className="[.hc_&]:opacity-100"
            opacity={value === null ? 0.3 : 1}
          />
        ) : null;
      })}
      <path className="ink-fill-ink" d={CASE} />
      <path className="ink-fill-ink" d={FOOT} />
      {needle && (
        <path
          className="ink-fill-ink"
          d={nib(`M${r1(needle[0])} ${r1(needle[1])}L${CX} ${CY - 1}`, 3.2, 7)}
        />
      )}
      <circle cx={CX} cy={CY - 1} r={5} fill="var(--text)" />
      <circle cx={CX} cy={CY - 1} r={1.8} fill="var(--card)" />
    </svg>
  );
}
