import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { RISK_LEVEL_LABEL, riskLevel, type RiskLevel } from "@/lib/risks/model";
import { cn } from "@/lib/utils";
import { LEVEL_TONE } from "./scales";

/** A risk's score as the register shows it: its tag, and the ruler it moves along. */

const LEVEL_RANK: Readonly<Record<RiskLevel, number>> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/** The score, large, and its level: in words, in colour, and in one to four notches. */
export function ScoreTag({ score }: { score: number }) {
  const level = riskLevel(score);
  const rank = LEVEL_RANK[level];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-2 rounded-md border-[1.5px] !border-current px-2 py-0.5 font-data",
        LEVEL_TONE[level]
      )}
    >
      <span className="sr-only">Score </span>
      <span className="text-xl font-bold leading-7">{score}</span>
      <span className="flex flex-col items-start gap-[3px] pt-0.5 font-sans text-xs font-medium leading-none">
        <svg
          viewBox="0 0 24 10"
          className="h-2.5 w-6"
          aria-hidden="true"
          focusable="false"
          data-notches={rank}
        >
          {[0, 1, 2, 3].map((k) => (
            <path
              key={k}
              className="fill-none stroke-current"
              d={
                k < rank
                  ? `M${3 + k * 6} 8.4L${3.4 + k * 6} ${6 - k * 1.5}`
                  : `M${3 + k * 6} 8.4h0.01`
              }
              strokeWidth={k < rank ? 3 : 1.8}
              strokeLinecap="round"
            />
          ))}
        </svg>
        {RISK_LEVEL_LABEL[level]}
      </span>
    </span>
  );
}

const MIN = 1;
const MAX = 25;

/** The levels' stretches of the 1 to 25 a risk can score, from riskLevel itself. */
export const LEVEL_SPANS: readonly { level: RiskLevel; from: number; to: number }[] = (() => {
  const starts: { level: RiskLevel; from: number }[] = [];
  for (let v = MIN; v <= MAX; v++) {
    const level = riskLevel(v);
    if (starts[starts.length - 1]?.level !== level) starts.push({ level, from: v });
  }
  return starts.map((s, k) => ({ ...s, to: starts[k + 1]?.from ?? MAX }));
})();

const SPAN_PAINT: Readonly<Record<RiskLevel, string>> = {
  low: "bg-success/20",
  medium: "bg-info/20",
  high: "bg-warning/20",
  critical: "bg-danger/20",
};
const LEVEL_COLOR: Readonly<Record<RiskLevel, string>> = {
  low: "var(--success)",
  medium: "var(--info)",
  high: "var(--warning)",
  critical: "var(--danger)",
};

const GATES: readonly RulerMark[] = LEVEL_SPANS.slice(1).map((s) => ({ kind: "gate", at: s.from }));

/** What stands on the ruler: the score, or where it came from and where the plan takes it. */
export function scoreMarks(now: number, after: number | null): RulerMark[] {
  const at = after ?? now;
  const mark: RulerMark = { kind: "now", at, color: LEVEL_COLOR[riskLevel(at)] };
  if (after === null || after === now) return [...GATES, mark];
  return [...GATES, { kind: "before", at: now }, { kind: "move", from: now, to: after }, mark];
}

/**
 * The score on a ruler from 1 to 25, ruled off where one level ends and the next
 * begins; once the risk is rated for after its mitigation, the way it goes.
 */
export function ScoreRuler({
  now,
  after,
  className,
}: {
  now: number;
  after: number | null;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)} aria-hidden="true">
      <div className="absolute inset-x-2 bottom-0 flex h-2.5 overflow-hidden rounded-sm">
        {LEVEL_SPANS.map((s) => (
          <span
            key={s.level}
            className={SPAN_PAINT[s.level]}
            style={{ flexGrow: s.to - s.from, flexBasis: 0 }}
          />
        ))}
      </div>
      <Ruler min={MIN} max={MAX} ticks={0} marks={scoreMarks(now, after)} />
    </div>
  );
}
