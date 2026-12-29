import type { RulerMark } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";

/** Where a 1–5 score lies along the tube, from 0 to 100. */
export const scoreShare = (score: number) => Math.max(0, Math.min(100, ((score - 1) / 4) * 100));

/**
 * A statement's score as a tube filled from 1 to 5, ruled at 2, 3 and 4, with a
 * hollow dot over it where the compared round had it. A withheld score is an
 * empty tube in dashes. Decorative: the score is written beside it.
 */
export function ScoreTube({ score, before }: { score: number | null; before: number | null }) {
  return (
    <div className="relative mb-1 mt-2.5 [print-color-adjust:exact]" aria-hidden="true">
      <div className={cn("meter meter-sm", score === null && "border-dashed")}>
        {score !== null && (
          <div className="meter-fill" style={{ width: `${scoreShare(score)}%` }} />
        )}
      </div>
      {/* Inside the tube's own rim and padding, where its fill is measured. */}
      <div className="absolute inset-x-[2.75px] inset-y-0">
        {[2, 3, 4].map((tick) => (
          <span
            key={tick}
            className="absolute top-full h-1 w-px bg-border"
            style={{ left: `${scoreShare(tick)}%` }}
          />
        ))}
        {score !== null && before !== null && (
          <span
            className="absolute bottom-full mb-px h-2 w-2 -translate-x-1/2 rounded-full border-[1.75px] border-sub bg-card"
            style={{ left: `${scoreShare(before)}%` }}
            data-before={before}
          />
        )}
      </div>
    </div>
  );
}

/** A move this long has room for an arrow between its two marks. */
const ARROW_FROM = 0.4;

/** Both rounds of a statement on one ruler: hollow before, solid now, red where it fell too far. */
export function moveMarks(from: number | null, to: number | null, fell: boolean): RulerMark[] {
  const marks: RulerMark[] = [];
  if (from !== null && to !== null && Math.abs(to - from) >= ARROW_FROM) {
    marks.push({ kind: "move", from, to });
  }
  if (from !== null) marks.push({ kind: "before", at: from });
  if (to !== null) marks.push({ kind: "now", at: to, color: fell ? "var(--danger)" : undefined });
  return marks;
}
