import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { PoleFlag } from "@/components/ink/ruler";
import { KPI_DEFINITIONS, type HealthKpiId } from "@/lib/health-dashboard/settings";
import type { KpiThreshold } from "@/lib/stores/workspace-types";

/*
 * A KPI's number against the team's limits, as a dial on its card and as a
 * strip over the limits' own boxes. Both are decoration: the number, its light
 * and the limits are written beside them.
 */

const GREEN = "var(--success)";
const AMBER = "var(--warning)";
const RED = "var(--danger)";

export interface KpiScale {
  min: number;
  max: number;
  /** Lowest first; one no value falls in is left out. */
  bands: GaugeBand[];
}

/**
 * Where a KPI's lights change, on one scale. A percentage runs from 0 to 100. A
 * count or days go by whole numbers, so each has a place of its own half a step
 * to either side (with green up to 0, a 0 stands in green and not on its edge),
 * and the scale runs on past amber, further for a value further out: up to three
 * times as far, where the needle stops at the end.
 */
export function scaleOf(id: HealthKpiId, limits: KpiThreshold, value: number | null): KpiScale {
  const { unit, higherIsBetter } = KPI_DEFINITIONS[id];
  const whole = unit !== "percent";
  const room = limits.amber + Math.max(2, Math.ceil(limits.amber / 2));
  const min = whole ? -0.5 : 0;
  const max = whole ? Math.min(Math.max(room, value ?? 0), room * 3) + 0.5 : 100;
  const step = whole ? 0.5 : 0;
  const all: GaugeBand[] = higherIsBetter
    ? [
        { to: limits.amber, color: RED },
        { to: limits.green, color: AMBER },
        { to: max, color: GREEN },
      ]
    : [
        { to: limits.green + step, color: GREEN },
        { to: limits.amber + step, color: AMBER },
        { to: max, color: RED },
      ];
  return { min, max, bands: all.filter((b, i) => b.to > (i ? all[i - 1].to : min)) };
}

export function KpiDial({
  id,
  limits,
  value,
  className,
}: {
  id: HealthKpiId;
  limits: KpiThreshold;
  value: number | null;
  className?: string;
}) {
  const { min, max, bands } = scaleOf(id, limits, value);
  // Beyond the scale the needle stops at the scale's own end.
  return <Gauge value={value} min={min} max={max} bands={bands} className={className} />;
}

/** The limits as they are typed, with a flag at today's value. */
export function LimitStrip({
  id,
  limits,
  value,
}: {
  id: HealthKpiId;
  limits: KpiThreshold;
  value: number | null;
}) {
  const { min, max, bands } = scaleOf(id, limits, value);
  const share = (v: number) => Math.max(0, Math.min(1, (v - min) / (max - min))) * 100;
  return (
    <div className="relative mb-3 pt-4" aria-hidden="true" data-limits={id}>
      <div className="meter">
        {bands.map((b, i) => (
          <div
            key={b.color}
            className="meter-fill"
            style={{
              width: `${share(b.to) - (i ? share(bands[i - 1].to) : 0)}%`,
              backgroundColor: b.color,
            }}
          />
        ))}
      </div>
      {value !== null && (
        <PoleFlag
          color="var(--card)"
          className="absolute bottom-0.5"
          style={{ left: `calc(${share(value)}% - 2.5px)` }}
        />
      )}
    </div>
  );
}
