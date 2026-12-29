/**
 * The Stacey matrix, painted the way the page sorts its items (regionOf): a
 * corner for simple, one for chaotic, two for complicated, and the complex land
 * between them. Each item is a pin at its own agreement and certainty, with the
 * number its list shows again, and a hollow pin stands where the values being
 * typed would put the next one. A picture only: the lists beside it say it all.
 */

import { useMemo, useState } from "react";
import { DotTooltip, type StaceyPoint } from "./charts";
import { Plus } from "lucide-react";
import { MapAxes, Nib } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { draftLine } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import type { StaceyItem } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { BORDERS, along, isAside, nextPin, placeLabels, placePins } from "./place";
import { HIGH, LOW, REGION_LOOK } from "./regions";

/** The paint is drawn in a box of 400, four units to a percent. */
const u = (percent: number) => Math.round(percent * 40) / 10;
const [L, R, T, B] = [BORDERS.left, BORDERS.right, BORDERS.top, BORDERS.bottom].map(u);

const PAINT: { tone: InkTone; d: string }[] = [
  { tone: "accent3", d: `M${L} 0H${R}V${T}H400V${B}H${R}V400H${L}V${B}H0V${T}H${L}Z` },
  { tone: "success", d: `M${R} 0H400V${T}H${R}Z` },
  { tone: "info", d: `M0 0H${L}V${T}H0ZM${R} ${B}H400V400H${R}Z` },
  { tone: "danger", d: `M0 ${B}H${L}V400H0Z` },
];
/** Each corner's two inner sides. */
const SIDES: { tone: InkTone; at: [number, number, number, number][] }[] = [
  {
    tone: "success",
    at: [
      [R, 0, R, T],
      [400, T, R, T],
    ],
  },
  {
    tone: "info",
    at: [
      [L, 0, L, T],
      [0, T, L, T],
      [R, 400, R, B],
      [400, B, R, B],
    ],
  },
  {
    tone: "danger",
    at: [
      [L, 400, L, B],
      [0, B, L, B],
    ],
  },
];

const LAND = (
  <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full" focusable="false">
    {PAINT.map(({ tone, d }) => (
      <path key={tone} className={`ink-tint ink-fill-${tone}`} d={d} />
    ))}
    {SIDES.flatMap(({ tone, at }, i) =>
      at.map(([x1, y1, x2, y2], k) => (
        <Nib
          key={`${tone}${k}`}
          d={draftLine(x1, y1, x2, y2, { seed: 10 * i + k + 2, bow: 1.4 })}
          tone={tone}
          width={2.6}
          seed={10 * i + k + 2}
        />
      ))
    )}
  </svg>
);

const TICKS = [0, LOW, HIGH, 1];
const pct = (n: number) => `${n}%`;

export function StaceyMap({
  items,
  agreement,
  certainty,
}: {
  items: readonly StaceyItem[];
  /** The values typed for the next one, each when it can be plotted. */
  agreement?: number;
  certainty?: number;
}) {
  const [over, setOver] = useState<string | null>(null);
  const points = useMemo(
    () =>
      items.map(
        ({ id, title, agreement, certainty }) =>
          ({ id, title, x: certainty, y: agreement }) satisfies StaceyPoint & { id: string }
      ),
    [items]
  );
  const current = points.find((item) => item.id === over);
  const pins = useMemo(() => placePins(items), [items]);
  const labels = useMemo(() => placeLabels(pins), [pins]);
  const next =
    agreement === undefined || certainty === undefined ? null : nextPin(pins, agreement, certainty);
  return (
    <div className="mx-auto w-full max-w-[30rem] text-xs text-sub @container" aria-hidden="true">
      <p className="mb-1 font-semibold text-text">Agreement (what)</p>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)]">
        <div className="relative font-data">
          {TICKS.map((v) => (
            <span
              key={v}
              className="absolute left-0 -translate-y-1/2 leading-none"
              style={{ top: pct(100 - along(v)) }}
            >
              {v}
            </span>
          ))}
        </div>
        <div className="relative aspect-square">
          <div className="absolute inset-0 overflow-hidden rounded-lg border border-border bg-bg">
            {LAND}
          </div>
          {labels.map((l) => (
            <span key={l.key}>
              <span
                className={cn(
                  "absolute flex items-center text-xs font-semibold capitalize leading-none @sm:text-sm @sm:leading-none",
                  l.right && "justify-end",
                  REGION_LOOK[l.region].text
                )}
                style={{
                  left: pct(l.name.x),
                  top: pct(l.name.y),
                  width: pct(l.name.w),
                  height: pct(l.name.h),
                }}
              >
                {l.region}
              </span>
              {l.picture && (
                <span
                  className="absolute"
                  style={{
                    left: pct(l.picture.x),
                    top: pct(l.picture.y),
                    width: pct(l.picture.w),
                    height: pct(l.picture.h),
                  }}
                >
                  <InkArt
                    drawing={REGION_LOOK[l.region].art}
                    still
                    rich
                    className="h-full w-full"
                  />
                </span>
              )}
            </span>
          ))}
          <MapAxes x={0} y={0} />
          <svg
            viewBox="0 0 400 400"
            className="pointer-events-none absolute inset-0 h-full w-full"
            focusable="false"
          >
            {[...pins, ...(next ? [next] : [])].filter(isAside).map((p, i) => (
              <g key={i}>
                <Nib
                  d={draftLine(u(p.place.x), u(p.place.y), u(p.head.x), u(p.head.y), {
                    seed: i + 1,
                  })}
                  width={1.8}
                  seed={i + 1}
                />
                <circle className="ink-fill-ink" cx={u(p.place.x)} cy={u(p.place.y)} r={3.2} />
              </g>
            ))}
          </svg>
          {next && (
            <span
              className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-dashed border-text bg-card text-text @sm:h-8 @sm:w-8"
              style={{ left: pct(next.head.x), top: pct(next.head.y) }}
              data-next-pin=""
            >
              <Plus className="h-3.5 w-3.5" />
            </span>
          )}
          {pins.map((p) => (
            <span
              key={p.id}
              className="absolute flex -translate-x-1/2 -translate-y-1/2"
              style={{ left: pct(p.head.x), top: pct(p.head.y) }}
              onPointerEnter={() => setOver(p.id)}
              onPointerLeave={() => setOver(null)}
              data-pin={p.n}
            >
              {p.more > 0 ? (
                <span className="rounded-full bg-text px-1 font-data font-bold leading-5 text-bg [print-color-adjust:exact] @sm:leading-7">
                  +{p.more + 1}
                </span>
              ) : (
                <MapDot className={cn("h-5 w-5 @sm:h-7 @sm:w-7", REGION_LOOK[p.region].fill)}>
                  {p.n > 99 ? "" : p.n}
                </MapDot>
              )}
            </span>
          ))}
          {current && (
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 z-10 flex max-h-[48%] justify-center overflow-hidden",
                current.y > 0.5 ? "bottom-0" : "top-0"
              )}
            >
              <DotTooltip active data={points} payload={[{ payload: current }]} />
            </div>
          )}
        </div>
      </div>
      <div className="relative ml-9 mt-1.5 h-3 font-data leading-none">
        {TICKS.map((v) => (
          <span key={v} className="absolute -translate-x-1/2" style={{ left: pct(along(v)) }}>
            {v}
          </span>
        ))}
      </div>
      <p className="mt-1 text-right font-semibold text-text">Certainty (how)</p>
    </div>
  );
}
