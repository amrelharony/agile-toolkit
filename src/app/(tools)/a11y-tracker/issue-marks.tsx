import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { principleArt } from "@/lib/ink/drawings/options/a11y-tracker";
import type { WcagCriterion } from "@/lib/a11y/wcag";
import type { A11ySeverity } from "@/lib/stores/workspace-types";
import { SEVERITY_SCALE } from "@/lib/utils/severity-color";

/** What the tracker draws beside an issue's words. All but the level is decorative. */

export const SEVERITY_COLOR: Record<A11ySeverity, string> = {
  critical: SEVERITY_SCALE.critical,
  serious: SEVERITY_SCALE.high,
  moderate: SEVERITY_SCALE.medium,
  minor: SEVERITY_SCALE.low,
};

export const SEVERITY_RANK: Record<A11ySeverity, number> = {
  critical: 4,
  serious: 3,
  moderate: 2,
  minor: 1,
};

/** Which principle the issue breaks, with a tick over it once it is resolved. */
export function PrinciplePicture({
  criterion,
  resolved,
}: {
  criterion: WcagCriterion | null;
  resolved: boolean;
}) {
  return (
    <span className="relative self-start" aria-hidden="true">
      <InkArt drawing={principleArt(criterion?.id)} still className="h-9 w-9 sm:h-10 sm:w-10" />
      {resolved && (
        <span className="ink-slot absolute -bottom-1 -right-1 rounded-full border-[1.5px] border-success bg-card p-px">
          <InkTick still className="block h-3.5 w-3.5 text-success" />
        </span>
      )}
    </span>
  );
}

/** " (AA)" read out and copied as before, and stamped in a square for the eye. */
export function LevelStamp({ level }: { level: WcagCriterion["level"] }) {
  return (
    <>
      <span className="sr-only"> (</span>
      <span className="ml-1.5 inline-block min-w-5 rounded-[3px] border-[1.5px] border-current px-0.5 text-center text-xs font-bold leading-4">
        {level}
      </span>
      <span className="sr-only">)</span>
    </>
  );
}

const MOST = 12;

/** A square for each open issue, the worst first and filled the higher the worse it is. */
export function IssueSquares({ severities }: { severities: readonly A11ySeverity[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1" aria-hidden="true" data-squares="">
      {severities.slice(0, MOST).map((s, i) => (
        <span
          key={i}
          className="relative h-4 w-4 shrink-0 overflow-hidden rounded-[3px] border-[1.5px] border-text bg-card"
        >
          <span
            className="absolute inset-x-0 bottom-0"
            style={{
              height: `${(SEVERITY_RANK[s] ?? 0) * 25}%`,
              backgroundColor: SEVERITY_COLOR[s],
            }}
          />
        </span>
      ))}
      {severities.length > MOST && <span className="font-bold leading-4 text-text">+</span>}
    </span>
  );
}
