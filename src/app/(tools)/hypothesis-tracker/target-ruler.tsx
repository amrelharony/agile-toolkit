import { useMemo } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { formatMetric } from "@/lib/hypotheses/model";
import type { HypothesisTarget } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { targetScale } from "./view";

const has = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const lineText = (n: number) => (Math.abs(n) >= 10_000 ? short.format(n) : formatMetric(n));

const DOT = "absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full";
const KEY = "h-2.5 w-2.5 shrink-0 rounded-full";
const START = "border-2 border-text bg-card";

/**
 * How far the number went, on a ruler: where it began, a flag at the target with
 * the ground behind it, and the measured result once there is one, each at its
 * true place. The words under it are the card's own, said beside it.
 */
export function TargetRuler({
  target,
  actual,
  met,
}: {
  target: HypothesisTarget;
  actual?: number;
  met?: boolean;
}) {
  const { min, max, lines } = useMemo(() => targetScale(target, actual), [target, actual]);
  const falls = target.direction === "decrease";
  const from = target.baseline;
  const result = met ? "bg-success" : "bg-danger";
  // The scale stops short of the ruler's two ends, so a mark at its end stands on it.
  const share = (n: number) => (n - min) / (max - min);
  const at = (n: number) => `calc(1.125rem + (100% - 2.25rem) * ${share(n)})`;
  // On a phone's ruler there is room for about 28 figures: past that, every other number.
  const all = lines.filter((l) => l.numbered);
  const tight = all.reduce((n, l) => n + lineText(l.at).length, 0) > 28;
  const numbered = all.filter((_, i) => !tight || i % 2 === 0);
  return (
    <div aria-hidden="true" className="min-w-0 [print-color-adjust:exact]">
      <div className="relative h-[4.25rem]">
        <div className="absolute inset-x-0 bottom-0 h-[1.875rem] overflow-hidden rounded-[4px_6px_5px_7px] border-[1.75px] border-text bg-card">
          <div
            className="absolute inset-y-0 bg-success/20"
            style={
              falls ? { left: 0, width: at(target.value) } : { left: at(target.value), right: 0 }
            }
          />
          <svg
            viewBox="0 0 1 10"
            preserveAspectRatio="none"
            className="absolute inset-x-[1.125rem] top-0 h-2.5 w-[calc(100%-2.25rem)] overflow-visible"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-sub"
              d={lines.map((l) => `M${share(l.at)} 0V${l.numbered ? 9 : 5}`).join("")}
              strokeWidth={1.25}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {numbered.map((l) => (
            <span
              key={l.at}
              className="absolute bottom-px -translate-x-1/2 font-data text-xs leading-none text-sub"
              style={{ left: at(l.at) }}
            >
              {lineText(l.at)}
            </span>
          ))}
        </div>
        <PoleFlag
          color="var(--pigment-success)"
          className="absolute bottom-[1.75rem] h-10 w-[1.6rem]"
          style={{ left: `calc(${at(target.value)} - 0.3rem)` }}
        />
        {has(from) && has(actual) && (
          <span
            className={cn("absolute bottom-[1.875rem] h-2", result)}
            style={{
              left: at(Math.min(from, actual)),
              width: `calc((100% - 2.25rem) * ${Math.abs(share(actual) - share(from))})`,
            }}
          />
        )}
        {has(from) && (
          <span className={cn(DOT, START, "bottom-[1.6875rem]")} style={{ left: at(from) }} />
        )}
        {has(actual) && (
          <span
            className={cn(DOT, result, "bottom-[1.6875rem]")}
            style={{ left: at(actual) }}
            data-result=""
          />
        )}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub">
        {has(from) && (
          <span className="inline-flex items-center gap-1.5">
            <span className={cn(KEY, START)} />
            from {formatMetric(from, target.unit)}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <PoleFlag color="var(--pigment-success)" className="h-4 w-2.5 shrink-0" />
          {falls ? "at most" : "at least"} {formatMetric(target.value, target.unit)}
        </span>
        {has(actual) && (
          <span className="inline-flex items-center gap-1.5 font-medium text-text">
            <span className={cn(KEY, result)} />
            {formatMetric(actual, target.unit)}
          </span>
        )}
      </p>
    </div>
  );
}
