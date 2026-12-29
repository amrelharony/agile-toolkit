import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { STAMPED_STORY } from "@/lib/ink/drawings/options/dod-builder";
import { disc, ring } from "@/lib/ink/pen";

/* ── The clipboard ───────────────────────────────────────────────────── */

const PLATE =
  "M6.4 20.6Q6.4 17 10 16.8L40.6 16.4Q42.4 4.4 60 4Q77.6 4.4 79.4 16.2L110 16.6Q113.6 16.8 113.6 20.4L113.2 33.6Q113 37 109.6 37.2L10.4 37.6Q7 37.4 6.8 34Z";
const EYE = disc(60, 14.6, 4.6);
const PLATE_INK = nib(PLATE, 2.2, 3);
const EYE_INK = nib(ring(60, 14.6, 4.6, 4.6, -2.2, 0.3), 1.8, 5);
const FOLD_INK = nib("M12.4 29.8Q60 28.6 107.4 29.6", 1.4, 7);
const WOOD = { background: "var(--pigment-wood)" };

/**
 * The team's Definition of Done as the one list it is: a sheet held by the clip of
 * a clipboard. The sheet starts below the clip, so nothing on it is ever covered.
 */
export function Clipboard({ children }: { children: ReactNode }) {
  return (
    <div className="relative mt-9 rounded-xl border-2 border-text px-1.5 pb-1.5 pt-4 sm:px-3 sm:pb-3">
      <span
        className="ink-paint pointer-events-none absolute inset-0 rounded-[inherit] print:hidden"
        style={WOOD}
        aria-hidden="true"
      />
      <div className="relative rounded-sm border border-text bg-card px-3 pb-2 pt-6 sm:px-5 sm:pb-4">
        {children}
      </div>
      <svg
        viewBox="0 0 120 40"
        className="pointer-events-none absolute -top-4 left-1/2 h-10 w-[7.5rem] -translate-x-1/2"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-shade" d={PLATE} transform="translate(1.8 2)" />
        <path className="ink-paint ink-fill-paper" d={PLATE} />
        <path className="ink-paint ink-fill-accent2" d={PLATE} />
        <path className="ink-paint ink-fill-paper" d={EYE} />
        <path className="ink-fill-ink" d={`${PLATE_INK}${EYE_INK}${FOLD_INK}`} />
      </svg>
    </div>
  );
}

/* ── Done stories: stamped, or with the stamp still to come ──────────── */

const PLACE = disc(20, 20, 16.4);

/** Where the stamp goes once every box above is ticked. */
export function StampPlace() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="pointer-events-none h-10 w-10 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-stamp-place=""
    >
      <path
        className="ink-rule ink-tone-sub"
        d={PLACE}
        strokeWidth={1.8}
        strokeDasharray="4.2 4.4"
      />
    </svg>
  );
}

/** So many places on the table: past that the last one holds a number for the rest. */
const PLACES = 12;

/**
 * The done stories that meet the DoD, a small card with the stamp on it for each.
 * Decorative: the sentence on top of the page counts them.
 */
export function StampedStories({ count }: { count: number }) {
  if (count <= 0) return null;
  const cards = count > PLACES ? PLACES - 1 : count;
  return (
    <span
      className="pointer-events-none flex flex-wrap items-center gap-1.5"
      aria-hidden="true"
      data-stamped={count}
    >
      {Array.from({ length: cards }, (_, i) => (
        <InkArt key={i} drawing={STAMPED_STORY} still rich prints className="h-12 w-12 shrink-0" />
      ))}
      {count > cards && <span className="px-1 font-data text-sm text-sub">+{count - cards}</span>}
    </span>
  );
}
