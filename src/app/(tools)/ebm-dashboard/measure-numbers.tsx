/**
 * One measure's numbers in an area's panel: the latest reading, its change and
 * the target, the way from the first reading to the target's flag, and the
 * readings as a line. The words are the ones Product Metrics' own row says.
 */

import { PoleFlag } from "@/components/ink/ruler";
import type { ProductMetric } from "@/lib/stores/workspace-types";
import { formatMetric } from "@/lib/hypotheses/model";
import {
  changeText,
  latestReading,
  latestText,
  metricChange,
  metricProgress,
  metricTrend,
  progressFromText,
  progressText,
  readingOriginText,
  sortedReadings,
  trendText,
} from "@/lib/product-metrics/model";
import { cn } from "@/lib/utils";
import { measureTrack, type MeasureTrack } from "./track";

const pct = (share: number) => `${share * 100}%`;

/** From the start to the flag: painted as far as the latest reading got. */
function WayToTarget({ track }: { track: MeasureTrack }) {
  const { start, now, target, walked } = track;
  return (
    <div className="relative mr-3 pt-3" aria-hidden="true" data-way="">
      <div className="meter meter-sm">
        {walked && (
          <div
            className="meter-fill"
            style={{ marginLeft: pct(walked[0]), width: pct(walked[1] - walked[0]) }}
            data-walked=""
          />
        )}
      </div>
      {/* The start and the latest reading get a mark only where the tube itself doesn't show them. */}
      {start > 0 && start !== target && (
        <span
          className="absolute -bottom-0.5 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-text"
          style={{ left: pct(start) }}
          data-start=""
        />
      )}
      {now < start && (
        <span
          className="absolute -bottom-px h-3 w-3 -translate-x-1/2 rounded-full border-2 border-text bg-card"
          style={{ left: pct(now) }}
          data-now=""
        />
      )}
      <PoleFlag className="absolute bottom-0" style={{ left: `calc(${pct(target)} - 2.5px)` }} />
    </div>
  );
}

const SPARK = { w: 96, h: 28, pad: 5 };

/** The readings in order, ending in a dot; the words beside it say the trend. */
function ReadingsLine({ metric }: { metric: ProductMetric }) {
  const values = sortedReadings(metric).map((r) => r.value);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const { w, h, pad } = SPARK;
  const at = (v: number, i: number) => [
    pad + (i / (values.length - 1)) * (w - 2 * pad),
    span === 0 ? h / 2 : h - pad - ((v - min) / span) * (h - 2 * pad),
  ];
  const points = values.map(at);
  const [x, y] = points[points.length - 1];
  const better = metricChange(metric)?.better;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-24 shrink-0" aria-hidden="true">
      <polyline
        points={points.map((p) => p.map((v) => Math.round(v * 10) / 10).join(",")).join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <circle
        cx={x}
        cy={y}
        r={4}
        fill={
          better === true ? "var(--success)" : better === false ? "var(--danger)" : "var(--accent)"
        }
        stroke="var(--card)"
        strokeWidth={1.5}
      />
    </svg>
  );
}

const changeClass = (m: ProductMetric) => {
  const better = metricChange(m)?.better;
  return better === true ? "text-success" : better === false ? "text-danger" : "text-sub";
};

export function MeasureNumbers({ metric }: { metric: ProductMetric }) {
  const latest = latestReading(metric);
  const change = changeText(metric);
  // On a measure that reads a toolkit source, say whether the reading came from it.
  const origin = latest ? readingOriginText(metric, latest) : null;
  const progress = metricProgress(metric);
  const from = progressFromText(metric);
  const track = measureTrack(metric);
  return (
    <div className="min-w-0 space-y-1.5 text-xs text-sub">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 font-data text-base font-semibold text-text">
            {latestText(metric)}
          </span>
          {latest && (
            <span>
              on {latest.date}
              {origin && `, ${origin}`}
            </span>
          )}
          {change && <span className={cn("min-w-0", changeClass(metric))}>{change}</span>}
        </p>
        <p>
          Target{" "}
          {metric.target !== undefined ? formatMetric(metric.target, metric.unit) : "not set"}
        </p>
      </div>
      {track && <WayToTarget track={track} />}
      <p className="min-w-0">
        {progress === null
          ? "Progress: not measured"
          : `${progressText(progress)} of the way to the target${from ? `, ${from}` : ""}`}
      </p>
      <div className="flex items-center gap-2">
        <ReadingsLine metric={metric} />
        <span>{trendText(metricTrend(metric))}</span>
      </div>
    </div>
  );
}
