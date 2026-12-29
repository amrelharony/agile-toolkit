"use client";

import { useMemo } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox, draftHead, draftLine } from "@/lib/ink/draft";
import { PAGER, PAGER_LEFT } from "@/lib/ink/drawings/options/oncall-roster";
import { seedFrom } from "@/lib/ink/rng";
import { HEAVY_FROM, RISK_ABOVE, type LoadBand, type ShiftLoad } from "@/lib/oncall/load";
import { cn } from "@/lib/utils";
import { layoutRota, type RotaBar, type RotaShift } from "./rota";

/** Where a dial or a tube of pages per 7 days ends: twice the limit for red. */
export const RATE_FULL = RISK_ABOVE * 2;

const RATE_BANDS: readonly GaugeBand[] = [
  { to: HEAVY_FROM, color: "var(--success)" },
  { to: RISK_ABOVE, color: "var(--warning)" },
  { to: RATE_FULL, color: "var(--danger)" },
];

/** Pages per 7 days on call against the page's own limits; no needle without a rate. */
export function RateGauge({ rate }: { rate: number | null }) {
  return <Gauge value={rate} max={RATE_FULL} bands={RATE_BANDS} className="mt-1.5 block h-14" />;
}

/** Who has the pager and the day they hand it over; or the pager, lying there. */
export function PagerWith({ shift }: { shift: RotaShift | null }) {
  if (!shift) return <InkArt drawing={PAGER_LEFT} still rich className="mt-1 block h-12 w-12" />;
  return (
    <span className="@container mt-1.5 flex items-center gap-1.5" aria-hidden="true">
      <PersonBadge name={shift.person} className="h-10 w-10 text-sm" />
      <InkArt drawing={PAGER} still rich className="-ml-4 mt-4 h-8 w-8 shrink-0" />
      <svg
        viewBox="0 0 26 14"
        className="hidden h-3.5 w-6 shrink-0 @[9.5rem]:block"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-sub"
          d={`${draftLine(2, 7, 23, 7, { seed: 4, bow: 0.8 })}${draftHead(23.4, 7, 0, 7, 3)}`}
          strokeWidth={2}
        />
      </svg>
      <CalendarLeaf date={shift.endDate} />
    </span>
  );
}

const BAND_PAINT: Record<LoadBand, string> = {
  light: "ink-fill-success",
  heavy: "ink-fill-warning",
  risk: "ink-fill-danger",
  unclear: "ink-fill-sub",
};
const BAND_LINE: Record<LoadBand, string> = {
  light: "ink-tone-success",
  heavy: "ink-tone-warning",
  risk: "ink-tone-danger",
  unclear: "ink-tone-ink",
};

const AXIS = 20;
const FOOT = 6;
/** A lane's height, its badge's size, and the two for a long roster. */
const LANE = 36;
const LANE_LOW = 30;
const MANY = 12;

function Bar({ bar, y, height }: { bar: RotaBar; y: number; height: number }) {
  const seed = seedFrom(bar.id) % 97;
  // A sliver of paper between one shift and the next.
  const wide = Math.max(2, bar.width - (bar.width > 8 ? 2 : 0));
  const x = bar.x + (bar.width > 8 ? 1 : 0);
  const box = draftBox(x, y, wide, height, { seed, r: 4, bow: 0.5 });
  if (bar.planned)
    return (
      <path
        className="ink-rule ink-tone-sub"
        d={box}
        strokeWidth={1.8}
        strokeDasharray="4 3.5"
        data-shift="planned"
      />
    );
  const served = Math.min(wide, bar.served);
  return (
    <g data-shift={bar.band ?? "none"} data-served={Math.round((served / wide) * 100)}>
      <path d={box} fill="var(--card)" />
      {bar.band && (
        <path
          className={cn("ink-paint", BAND_PAINT[bar.band])}
          d={draftBox(x, y, served, height, { seed, r: 4, bow: 0.5 })}
          style={{ opacity: bar.band === "unclear" ? 0.18 : 0.5 }}
        />
      )}
      <path
        className={cn("ink-rule", bar.band ? BAND_LINE[bar.band] : "ink-tone-ink")}
        d={box}
        strokeWidth={2}
      />
      {height >= 14 && bar.count !== null && (
        <text className="ink-word" x={bar.count} y={y + height / 2 + 4.3} textAnchor="middle">
          {bar.pages}
        </text>
      )}
    </g>
  );
}

/**
 * The rota: the calendar along the top, a lane for each person, and each shift a bar from
 * its first day to its last in the colour of its load, painted as far as it has been
 * served, with its pages in it. A planned shift is dashed. Decorative: the rows under it
 * hold the names, the dates, the counts and the rates.
 */
export function RotaLanes({
  shifts,
  byShift,
  today,
}: {
  shifts: readonly RotaShift[];
  byShift: Readonly<Record<string, ShiftLoad>>;
  today: string;
}) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const rota = useMemo(
    () => layoutRota(shifts, byShift, today, width),
    [shifts, byShift, today, width]
  );
  const people = useMemo(() => new Set(shifts.map((s) => s.person)).size, [shifts]);
  const low = people > MANY;
  const lane = low ? LANE_LOW : LANE;
  // Before it is measured it already takes the room it will need.
  const count = rota ? rota.lanes.length : people;
  const height = AXIS + count * lane + FOOT;
  return (
    <div className="@container mb-4" aria-hidden="true" data-rota={rota ? count : undefined}>
      <div className="flex gap-2">
        <div className="shrink-0 @lg:w-32" style={{ paddingTop: AXIS }}>
          {rota?.lanes.map((l) => (
            <div key={l.person} className="flex items-center gap-2" style={{ height: lane }}>
              <PersonBadge name={l.person} className="h-7 w-7" />
              <span className="hidden min-w-0 truncate text-xs font-medium text-text @lg:block">
                {l.person}
              </span>
            </div>
          ))}
        </div>
        <div ref={box} className="min-w-0 flex-1" style={{ height }}>
          {rota && (
            <svg
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              // On paper, which is narrower, each lane stays beside its badge.
              preserveAspectRatio="none"
              className="pointer-events-none block max-w-full overflow-visible"
              focusable="false"
            >
              {rota.weeks.map((w) => (
                <g key={w.x}>
                  <path
                    d={`M${w.x} ${w.label ? 3 : AXIS - 5}V${height - FOOT}`}
                    stroke="var(--border)"
                    strokeOpacity={0.4}
                  />
                  {w.label && (
                    <text className="ink-word ink-word-sub" x={w.x + 3} y={13}>
                      {w.label}
                    </text>
                  )}
                </g>
              ))}
              <path
                className="ink-rule ink-tone-ink"
                d={draftLine(0, AXIS, width, AXIS, { seed: 6, bow: 1, over: 1 })}
                strokeWidth={2}
              />
              {rota.lanes.map((l, i) => {
                const top = AXIS + i * lane;
                const room = lane - 10;
                const each = (room - (l.rows - 1) * 2) / l.rows;
                return (
                  <g key={l.person} data-lane={l.person}>
                    {i > 0 && (
                      <path d={`M0 ${top}H${width}`} stroke="var(--border)" strokeOpacity={0.4} />
                    )}
                    {l.bars.map((b) => (
                      <Bar key={b.id} bar={b} y={top + 5 + b.row * (each + 2)} height={each} />
                    ))}
                  </g>
                );
              })}
              {rota.today && (
                <>
                  <path
                    className="ink-rule ink-tone-ink"
                    d={draftLine(rota.today.x, AXIS - 3, rota.today.x, height, {
                      seed: 8,
                      bow: 0.8,
                    })}
                    strokeWidth={2.4}
                  />
                  <text className="ink-word" x={rota.today.label} y={13} textAnchor="middle">
                    today
                  </text>
                </>
              )}
              {rota.before && (
                <path
                  className="ink-rule ink-tone-sub"
                  d={draftHead(-4, AXIS, Math.PI, 7, 2)}
                  strokeWidth={2.2}
                />
              )}
              {rota.after && (
                <path
                  className="ink-rule ink-tone-sub"
                  d={draftHead(width + 4, AXIS, 0, 7, 2)}
                  strokeWidth={2.2}
                />
              )}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
