import { InkArt } from "@/components/ink/ink-art";
import { KIND_ART, ROAM_ART } from "@/lib/ink/drawings/options/pi-planning";
import { ROAM_STATUSES, type PiItem } from "@/lib/pi-planning/model";
import { ROAM_LABEL, ROAM_MEANING, type RoamGroup } from "@/lib/pi-planning/roam";

/** Risks one corner can show side by side; the rest are a number. */
const SIGNS_MAX = 8;

const ACROSS = "M0 3.2C28 1.8 66 4.4 100 2.6";
const DOWN = "M3 0C1.8 30 4.4 64 2.8 100";

/**
 * The ROAM sheet a train fills in: one page ruled in four, what each corner
 * means with its picture, and a sign for every risk that lies there now. The
 * risks themselves are listed below it, with their count.
 */
export function RoamSheet({ groups }: { groups: Record<RoamGroup, readonly PiItem[]> }) {
  return (
    <div className="ink-box relative">
      <ul className="grid grid-cols-1 text-xs text-sub max-sm:divide-y max-sm:divide-border sm:grid-cols-2">
        {ROAM_STATUSES.map((s) => {
          const count = groups[s].length;
          return (
            <li key={s} className="flex min-w-0 items-start gap-3 p-3 sm:p-4">
              <InkArt drawing={ROAM_ART[s]} still rich className="h-14 w-14 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="text-sm font-medium text-text">{ROAM_LABEL[s]}</span>:{" "}
                {ROAM_MEANING[s]}
                {/* Off paper whole: the signs hide there, and "+2" alone would read as a count. */}
                <span
                  aria-hidden="true"
                  className="mt-1.5 flex min-h-6 flex-wrap items-center gap-1 print:hidden"
                  data-signs={count}
                >
                  {Array.from({ length: Math.min(count, SIGNS_MAX) }, (_, i) => (
                    <InkArt key={i} drawing={KIND_ART.risk} still className="h-6 w-6 shrink-0" />
                  ))}
                  {count > SIGNS_MAX && (
                    <span className="font-medium text-text">+{count - SIGNS_MAX}</span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <svg
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-1/2 hidden h-1.5 w-full -translate-y-1/2 sm:block"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={ACROSS}
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <svg
        viewBox="0 0 6 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-y-0 left-1/2 hidden h-full w-1.5 -translate-x-1/2 sm:block"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={DOWN}
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
