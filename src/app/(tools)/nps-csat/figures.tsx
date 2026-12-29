/** What the survey's numbers look like, all decorative: the numbers are written beside it. */

import type { ReactNode } from "react";
import { Meter } from "@/components/ink/meter";
import { MoodFace, type MoodLevel } from "@/components/ink/mood-face";
import { Ruler } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import {
  csatCategory,
  isReadableScore,
  npsCategory,
  type NpsSummary,
  type SurveyKind,
} from "@/lib/nps/score";
import { cn } from "@/lib/utils";

/** The face a score wears: by the group it counts in, so a 7 is never a smile. */
export function scoreFace(kind: SurveyKind, score: number): MoodLevel | null {
  if (!isReadableScore(kind, score)) return null;
  if (kind === "csat") {
    const c = csatCategory(score);
    return c === "satisfied" ? (score >= 5 ? 5 : 4) : c === "neutral" ? 3 : score >= 2 ? 2 : 1;
  }
  const c = npsCategory(score);
  return c === "promoter" ? (score >= 10 ? 5 : 4) : c === "passive" ? 3 : score >= 4 ? 2 : 1;
}

/** A line of figures from an unhappy face to a happy one. */
function BetweenFaces({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      <MoodFace level={1} className="h-6 w-6" />
      <div className="min-w-0 flex-1">{children}</div>
      <MoodFace level={5} className="h-6 w-6" />
    </div>
  );
}

/** Where a score stands from −100 to 100, and the answers that put it there. */
export function NpsFigure({ nps }: { nps: NpsSummary }) {
  if (nps.score === null) return null;
  const share = (n: number) => `${(n / nps.n) * 100}%`;
  return (
    <div className="max-w-xs space-y-2 pb-1 pt-1.5" data-nps-figure="">
      <BetweenFaces>
        {/* The ruler keeps room for flags over its line; none stand here. */}
        <Ruler
          min={-100}
          max={100}
          ticks={4}
          marks={[
            { kind: "gate", at: 0, color: "var(--sub)" },
            { kind: "now", at: nps.score },
          ]}
          className="-mt-3.5 mb-1"
        />
      </BetweenFaces>
      <div className="meter" aria-hidden="true" data-nps-shares="">
        {(
          [
            ["bg-danger", nps.detractors],
            ["bg-warning", nps.passives],
            ["bg-success", nps.promoters],
          ] as const
        ).map(
          ([fill, n]) =>
            n > 0 && (
              <div key={fill} className={cn("meter-fill", fill)} style={{ width: share(n) }} />
            )
        )}
      </div>
    </div>
  );
}

/** The satisfied share of the answers. */
export function CsatFigure({ satisfiedPct }: { satisfiedPct: number | null }) {
  if (satisfiedPct === null) return null;
  return (
    <div className="max-w-xs pb-1 pt-1.5">
      <BetweenFaces>
        <Meter value={satisfiedPct} fill="bg-success" places={4} />
      </BetweenFaces>
    </div>
  );
}

const PILE = 20;

/** The answers one by one, as slips. */
export function AnswerPile({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="flex max-w-xs flex-wrap items-end gap-1 pb-1 pt-1.5" aria-hidden="true">
      <Tally shape="slip" count={count} limit={PILE} itemClassName="h-[1.125rem] w-[1.125rem]" />
    </div>
  );
}

const GROUPS = [
  { word: "Detractor", scores: "0–6", span: "@[34rem]:col-span-7", level: 1 },
  { word: "Passive", scores: "7–8", span: "@[34rem]:col-span-2", level: 3 },
  { word: "Promoter", scores: "9–10", span: "@[34rem]:col-span-2", level: 5 },
] as const;

/**
 * The scale's three groups: under a full row of buttons a bracket reaches over each
 * group's own; where the buttons take two rows, the scores stand in the bracket's place.
 */
export function NpsGroups() {
  return (
    <span
      aria-hidden="true"
      className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 @[34rem]:grid @[34rem]:grid-cols-11 @[34rem]:gap-1"
      data-nps-groups=""
    >
      {GROUPS.map((g) => (
        <span key={g.word} className={cn("flex min-w-0 flex-col items-center", g.span)}>
          <svg
            viewBox="0 0 100 8"
            preserveAspectRatio="none"
            className="hidden h-2 w-full overflow-visible @[34rem]:block"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-sub"
              d="M1 1Q1.2 6.4 3 6.4L97 6.6Q98.8 6.6 99 1"
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span className="flex min-w-0 items-center gap-1.5">
            <MoodFace level={g.level} className="h-7 w-7" />
            <span
              data-text={g.scores}
              className="font-data text-xs text-text before:content-[attr(data-text)] @[34rem]:hidden"
            />
            <span
              data-text={g.word}
              className="hidden text-xs text-text before:content-[attr(data-text)] @[34rem]:inline"
            />
          </span>
        </span>
      ))}
    </span>
  );
}
