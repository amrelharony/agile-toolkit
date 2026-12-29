import { useId, useMemo } from "react";
import { InkCircle } from "@/components/ink/ink-circle";
import { fmt } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import { demoMinutes } from "../doc";
import type { DemoFeature } from "../types";

/** What an item without a time takes of the strip, in percent, and what all of them may take. */
const UNTIMED = 9;
const ALL_UNTIMED = 35;

export interface DemoFrame {
  id: string;
  name: string;
  /** Null: not timed yet. */
  minutes: number | null;
  /** Its share of the strip, in percent. */
  width: number;
  /** The minute it starts at. */
  start: number;
  /** An item before it has no time, so it starts at that minute at the earliest. */
  atLeast: boolean;
}

/**
 * The demo as a strip of film: a frame for each item, as long as its minutes. The items
 * without a time stand in their place too, each in a short frame of its own.
 */
export function demoFrames(features: readonly DemoFeature[]): DemoFrame[] {
  const times = features.map(demoMinutes);
  const untimed = times.filter((m) => m === null).length;
  const total = times.reduce<number>((sum, m) => sum + (m ?? 0), 0);
  // Nothing to measure, or nothing to put it beside.
  if (total <= 0 || features.length < 2) return [];
  const short = untimed > 0 ? Math.min(UNTIMED, ALL_UNTIMED / untimed) : 0;
  const film = 100 - short * untimed;
  let start = 0;
  let atLeast = false;
  return features.map((f, i) => {
    const minutes = times[i];
    const frame: DemoFrame = {
      id: f.id,
      name: f.name.trim() || "Untitled item",
      minutes,
      width: minutes === null ? short : (minutes / total) * film,
      start,
      atLeast,
    };
    if (minutes === null) atLeast = true;
    else start += minutes;
    return frame;
  });
}

/** The holes along both edges of a film. */
function Perforations({ className }: { className?: string }) {
  const holes = `holes${useId().replace(/:/g, "")}`;
  return (
    <svg className={cn("block h-2.5 w-full", className)} focusable="false">
      <defs>
        <pattern id={holes} width={14} height={10} patternUnits="userSpaceOnUse">
          <rect className="ink-fill-paper" x={3.5} y={2.5} width={7} height={5} rx={1.4} />
        </pattern>
      </defs>
      <rect className="ink-fill-ink" width="100%" height="100%" />
      <rect width="100%" height="100%" fill={`url(#${holes})`} />
    </svg>
  );
}

const PAINT = {
  backgroundColor:
    "color-mix(in srgb, var(--tool-pigment, var(--pigment-accent)) 34%, var(--card))",
};

/** The running order at a glance. Decorative: the list under it has every name and time. */
export function DemoStrip({
  features,
  className,
}: {
  features: readonly DemoFeature[];
  className?: string;
}) {
  const frames = useMemo(() => demoFrames(features), [features]);
  if (frames.length === 0) return null;
  return (
    <div
      className={cn("[print-color-adjust:exact]", className)}
      aria-hidden="true"
      data-demo-strip={frames.length}
    >
      <div className="overflow-hidden rounded-[5px]">
        <Perforations />
        <div className="flex h-12 border-x-[1.5px] border-text">
          {frames.map((f, i) => (
            <div
              key={f.id}
              className={cn(
                "flex shrink-0 items-center justify-center overflow-hidden border-text @container",
                i > 0 && "border-l-[1.5px]",
                f.minutes === null && "bg-card"
              )}
              style={{ width: `${f.width}%`, ...(f.minutes === null ? {} : PAINT) }}
              data-frame={f.minutes ?? "untimed"}
            >
              <span className="hidden min-w-0 items-center gap-2 px-1 @[1.2rem]:flex @[9rem]:px-2.5">
                <InkCircle
                  seed={i}
                  tone={f.minutes === null ? "sub" : "ink"}
                  className="hidden h-6 w-6 font-data @[1.9rem]:inline-flex"
                >
                  {i + 1}
                </InkCircle>
                <span className="font-data text-xs font-semibold text-text @[1.9rem]:hidden">
                  {i + 1}
                </span>
                <span className="hidden min-w-0 truncate text-xs font-medium text-text @[9rem]:block">
                  {f.name}
                </span>
              </span>
            </div>
          ))}
        </div>
        <Perforations />
      </div>
      {/* The minute each frame starts at. */}
      <div className="mt-1 flex h-4">
        {frames.map((f) => (
          <div
            key={f.id}
            className="shrink-0 overflow-hidden @container"
            style={{ width: `${f.width}%` }}
          >
            <span className="hidden whitespace-nowrap font-data text-xs leading-4 text-sub @[1.5rem]:block">
              {fmt(f.start)}
              {f.atLeast && "+"}
              <span className="hidden @[4rem]:inline"> min</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
