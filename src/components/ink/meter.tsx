import type { ReactNode } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** Paint running over the tube's end and down: it starts at the tube's own height. */
const SPILL =
  "M0 3.4Q6 2.6 9.4 5.2Q12.8 8 12 13Q11.6 17.4 9.2 17.2Q7 16.8 7.2 13.4Q7.2 10.6 5.2 10.4Q3 10.4 0 10.6Z";
const SPILL_LINE = nib(
  "M0 3.4Q6 2.6 9.4 5.2Q12.8 8 12 13Q11.6 17.4 9.2 17.2Q7 16.8 7.2 13.4Q7.2 10.6 5.2 10.4Q3 10.4 0 10.6",
  1.5,
  3
);
const DROP = "M10.4 19.4Q13.2 22.8 10.6 24.2Q7.8 23.6 10.4 19.4Z";

export interface MeterProps {
  value: number;
  /** What a full tube holds. Default 100. */
  max?: number;
  /** The fill's token, e.g. "bg-warning". Default the accent. */
  fill?: string;
  /** A target or a limit: a flag standing on the tube there. */
  flag?: number;
  /** The flag's colour token. */
  flagColor?: string;
  /** Rules the tube into this many equal places. */
  places?: number;
  /** Shorter, for a table's row. */
  small?: boolean;
  /** More parts of the same whole, after the first. */
  children?: ReactNode;
  className?: string;
}

/**
 * A share as a tube with the measure lying in it, a flag at what it is measured
 * against, and a spill past the end when there is more than it holds. Decorative:
 * the numbers are written beside it (give the row its own words, or the wrapper a
 * role and a name). For a bare tube the `.meter` classes do.
 */
export function Meter({
  value,
  max = 100,
  fill,
  flag,
  flagColor,
  places,
  small,
  children,
  className,
}: MeterProps) {
  const share = (v: number) => (max > 0 ? Math.max(0, Math.min(1, v / max)) : 0);
  const over = max > 0 && value > max;
  return (
    <div
      className={cn(flag !== undefined && "pt-2.5", over && "mr-4", className)}
      aria-hidden="true"
      data-over={over ? "" : undefined}
    >
      <div className="relative">
        <div className={cn("meter", small && "meter-sm")}>
          <div className={cn("meter-fill", fill)} style={{ width: `${share(value) * 100}%` }} />
          {children}
        </div>
        {places && places > 1
          ? Array.from({ length: places - 1 }, (_, i) => (
              <span
                key={i}
                className="absolute bottom-0 h-1.5 w-px bg-border"
                style={{ left: `${((i + 1) / places) * 100}%` }}
              />
            ))
          : null}
        {flag !== undefined && (
          <PoleFlag
            color={flagColor}
            className="absolute bottom-0"
            style={{ left: `calc(${share(flag) * 100}% - 2.5px)` }}
          />
        )}
        {over && (
          <svg
            viewBox="0 0 14 26"
            className="absolute -bottom-[14px] -right-[13px] h-[26px] w-3.5"
            focusable="false"
          >
            <path d={SPILL} fill="var(--danger)" />
            <path d={DROP} fill="var(--danger)" />
            <path className="ink-fill-ink" d={SPILL_LINE} />
          </svg>
        )}
      </div>
    </div>
  );
}
