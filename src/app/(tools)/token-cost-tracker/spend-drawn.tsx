import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { PURSE, PURSE_TORN } from "@/lib/ink/drawings/options/token-cost-tracker";
import { formatSignedCostUsd } from "@/lib/llm/pricing";
import { cn } from "@/lib/utils";

/** The gaps between the coins of a roll wider than any page: the roll shows as many as it is long. */
const EDGES = Array.from({ length: 260 }, (_, i) => `M${(i + 1) * 7} 0V14`).join("");

/**
 * A roll of coins lying on its side, as long as its box. The box gives the exact
 * length. Painted in the drawing: paper leaves a background colour out.
 */
function Roll({ className }: { className?: string }) {
  return (
    <span className={cn("block h-full overflow-hidden rounded-sm text-accent", className)}>
      <svg
        width={1820}
        height={14}
        className="block h-full max-w-none"
        aria-hidden="true"
        focusable="false"
      >
        <rect width={1820} height={14} fill="currentColor" />
        <path d={EDGES} stroke="var(--card)" strokeWidth={1.5} />
      </svg>
    </span>
  );
}

const share = (part: number, whole: number) =>
  whole > 0 && part > 0 ? Math.min(1, part / whole) : 0;
const pct = (x: number) => `${x * 100}%`;

/**
 * What a feature cost as a roll of coins on a line as long as the dearest one's.
 * A credit (below zero) leaves the line empty; a cost nobody knows is a dashed
 * box. Decorative: the amount is written over it.
 */
export function FeatureRoll({ cost, dearest }: { cost: number | null; dearest: number }) {
  return cost === null ? (
    <span
      className="block h-2.5 rounded-sm border-[1.5px] border-dashed border-sub"
      aria-hidden="true"
      data-roll="unknown"
    />
  ) : (
    <span className="block border-b-[1.5px] border-border" aria-hidden="true" data-roll="">
      <span className="block h-2.5" style={{ width: pct(share(cost, dearest)) }}>
        <Roll />
      </span>
    </span>
  );
}

export interface PurseMarks {
  /** Where the purse ends, as a share of the line. 1 unless something goes past it. */
  rim: number;
  /** How far the spend and the projection reach, as shares of the same line. */
  spent: number;
  projected: number;
}

/** Spend, projection and budget on one line, from 0 to the largest of them. */
export function purseMarks(spent: number, projected: number, budget: number): PurseMarks {
  const most = Math.max(budget, spent, projected);
  return {
    rim: share(budget, most),
    spent: share(spent, most),
    projected: share(projected, most),
  };
}

/**
 * The month against its budget: the purse is a tube as long as the budget, the
 * last 30 days lie in it as coins, and the flag stands where the projection
 * lands. Anything past the purse's end lies outside it. Without a budget there is
 * nothing to measure against. Decorative: the figures at the top say the same.
 */
export function PurseMeter({
  spent,
  projected,
  budget,
  danger,
}: {
  spent: number;
  projected: number;
  budget: number;
  /** The page's own verdict: a few early bills are no overrun yet. */
  danger: boolean;
}) {
  if (!(budget > 0)) return null;
  const m = purseMarks(spent, projected, budget);
  const flagged = projected > 0;
  const flag = danger ? "var(--danger)" : "var(--accent)";
  const inside = (x: number) => pct(Math.min(1, x / m.rim));
  return (
    <div className="flex min-w-0 items-center gap-3" aria-hidden="true" data-purse="">
      <InkArt
        drawing={danger ? PURSE_TORN : PURSE}
        still
        rich
        className="h-12 w-12 shrink-0 sm:h-14 sm:w-14"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="mr-3 pt-5">
          <div className="relative h-4">
            {/* Past the purse's end: what is spent, then what is still to come. */}
            {m.projected > m.rim && (
              <span
                className={cn(
                  "absolute inset-y-[3px] rounded-r-sm border-[1.5px] border-l-0 border-dashed",
                  danger ? "border-danger" : "border-sub"
                )}
                style={{ left: pct(m.rim), right: pct(1 - m.projected) }}
              />
            )}
            {m.spent > m.rim && (
              <span
                className="absolute inset-y-[3px]"
                style={{ left: pct(m.rim), right: pct(1 - m.spent) }}
              >
                <Roll className="rounded-l-none text-danger" />
              </span>
            )}
            <span
              className="absolute inset-y-0 left-0 overflow-hidden rounded-md border-2 border-text bg-card"
              style={{ width: pct(m.rim) }}
            >
              {flagged && (
                <span
                  className={cn(
                    "absolute inset-y-px left-0 rounded-sm border-[1.5px] border-dashed border-sub",
                    // It goes on outside: no end at the rim.
                    m.projected > m.rim && "border-r-0"
                  )}
                  style={{ width: inside(m.projected) }}
                />
              )}
              <span className="absolute inset-y-px left-0" style={{ width: inside(m.spent) }}>
                <Roll />
              </span>
            </span>
            {flagged && (
              <PoleFlag
                color={flag}
                className="absolute bottom-3"
                style={{ left: `calc(${pct(m.projected)} - 2.5px)` }}
              />
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub">
          <span className="flex items-center gap-1.5">
            <span className="block h-2.5 w-4">
              <Roll />
            </span>
            <span>Last 30d {formatSignedCostUsd(spent)}</span>
          </span>
          {flagged && (
            <span className="flex items-center gap-1.5">
              <span className="flex w-4 shrink-0 justify-center">
                <PoleFlag color={flag} className="h-4 w-2.5" />
              </span>
              <span>Projected {formatSignedCostUsd(projected)}</span>
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="block h-3 w-4 rounded-sm border-2 border-text bg-card" />
            <span>Budget {formatSignedCostUsd(budget)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
