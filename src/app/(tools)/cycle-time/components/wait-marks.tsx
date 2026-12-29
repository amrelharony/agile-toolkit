/**
 * Waiting, marked without colour: a pen bracket under each part of an item's
 * bar that was a wait, a small hourglass on the longest of them all, and the
 * flow efficiency as one tube of work and waiting. Decorative: the words under
 * each bar and the sentence say the same.
 */

import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import type { FlowEfficiency, ItemStageTimes, StageId } from "@/lib/flow";
import { HOURGLASS, PENCIL } from "@/lib/ink/drawings/options/cycle-time";
import { cn } from "@/lib/utils";

/** A part's share of its bar, and an even one when the item took no time at all. */
export const partWidth = (item: ItemStageTimes, days: number): string =>
  `${item.elapsedDays > 0 ? (days / item.elapsedDays) * 100 : 100 / item.stages.length}%`;

/** The longest single wait among the bars shown; null when nothing waited. */
export function longestWait(
  items: readonly ItemStageTimes[],
  waiting: ReadonlySet<string>
): { item: ItemStageTimes; stage: StageId } | null {
  let best: { item: ItemStageTimes; stage: StageId; days: number } | null = null;
  for (const item of items) {
    for (const s of item.stages) {
      if (waiting.has(s.stage) && s.days > (best?.days ?? 0)) {
        best = { item, stage: s.stage, days: s.days };
      }
    }
  }
  return best && { item: best.item, stage: best.stage };
}

export const BRACKET = "rounded-b-[3px] border-x-[1.5px] border-b-2 border-text";

/** The brackets under one item's bar: the same parts, as wide as the bar's. */
export function WaitMarks({
  item,
  waiting,
  width,
  longest,
}: {
  item: ItemStageTimes;
  waiting: ReadonlySet<string>;
  /** The bar's own width in its tube, in per cent. */
  width: number;
  /** The status here that holds the longest wait of all. */
  longest: StageId | null;
}) {
  return (
    // Set in as far as the tube's edge and padding.
    <div className="h-2 px-[3.5px] pt-0.5" aria-hidden="true" data-waits="">
      <div className="flex h-full gap-0.5" style={{ width: `${width}%` }}>
        {item.stages.map((s) => (
          <span
            key={s.stage}
            className={cn("relative h-full min-w-0.5", waiting.has(s.stage) && BRACKET)}
            style={{ width: partWidth(item, s.days) }}
          >
            {s.stage === longest && (
              <span
                className="absolute bottom-1 left-1/2 grid h-[1.375rem] w-[1.375rem] -translate-x-1/2 place-items-center rounded-full border-[1.5px] border-text bg-card print:hidden"
                data-longest-wait=""
              >
                <InkArt drawing={HOURGLASS} still className="h-4 w-4" />
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The share of the time that was work and the share that was waiting, in one
 * tube. Waiting has the bracket of the bars under it, and grey: those bars use
 * the other colours for the statuses. No figure while the sentence says that
 * the efficiency can't be told.
 */
export function EfficiencyTube({ efficiency }: { efficiency: FlowEfficiency }) {
  const all = efficiency.activeDays + efficiency.waitingDays;
  if (all <= 0) return null;
  const active = efficiency.pct ?? (efficiency.activeDays > 0 ? 100 : 0);
  return (
    <div className="max-w-xl pt-1" aria-hidden="true" data-efficiency-tube={active}>
      <div className="mb-1 flex items-end justify-between font-data text-base font-semibold text-text">
        <span className="flex items-end gap-1.5">
          <InkArt drawing={PENCIL} still rich className="h-9 w-9" />
          {efficiency.pct !== null && `${active}%`}
        </span>
        <span className="flex items-end gap-1.5">
          {efficiency.pct !== null && `${100 - active}%`}
          <InkArt drawing={HOURGLASS} still rich className="h-9 w-9" />
        </span>
      </div>
      <Meter value={active} fill="bg-success">
        <div className="meter-fill bg-sub" style={{ width: `${100 - active}%` }} />
      </Meter>
      <div className="flex h-2 justify-end px-[3.5px] pt-0.5">
        {active < 100 && <span className={BRACKET} style={{ width: `${100 - active}%` }} />}
      </div>
    </div>
  );
}
