/**
 * The mountain beside the goals, a slice to a goal: the flag on its top, a camp
 * on the way, the boots at its foot. Each slice stretches with the words
 * beside it, and its sides meet the next one's at the same places, so the three
 * stay one mountain however long a goal is. On a narrow page they stand together
 * above the words, and each goal keeps its mark.
 */

import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { BOOT, CAMP } from "@/lib/ink/drawings/options/ebm-dashboard";
import { cn } from "@/lib/utils";

export const SLICE_PARTS = ["summit", "camp", "foot"] as const;
export type SlicePart = (typeof SLICE_PARTS)[number];

/** In hundredths of a slice's width and height; where a slice ends, the next one starts. */
const SLICES: Record<SlicePart, { left: string; right: string; ridge: string; way: string }> = {
  summit: {
    left: "M52 50L47 63L44 71L38 100",
    right: "M52 50L57 62L60 68L67 100",
    ridge: "M52 50L49 66L55 80L51 100",
    way: "M40 104Q43 92 48 84Q54 76 52 56",
  },
  camp: {
    left: "M38 0L33 24L31 40L25 70L22 100",
    right: "M67 0L71 26L77 42L80 70L85 100",
    ridge: "M51 0L56 30L49 58L54 100",
    way: "M34 104Q38 84 50 74Q62 66 60 50Q56 26 46 18Q41 12 40 4",
  },
  foot: {
    left: "M22 0L18 26L10 62L1 100",
    right: "M85 0L89 30L95 60L100 100",
    ridge: "M54 0L48 36L56 72L52 100",
    way: "M60 56Q50 44 40 32Q34 20 34 4",
  },
};
const SNOW = "M52 50L47 63L44 71L48 76L51 70L55 78L58 71L60 68L57 62Z";

/** One line down and the other back up: the shape between them. */
const between = (a: string, b: string) => `${a}L${b.slice(1).split("L").reverse().join("L")}Z`;

/** A goal's mark: the flag, the camp or the boots, or the empty place they'll take. */
export function GoalMark({
  part,
  set,
  className,
}: {
  part: SlicePart;
  set: boolean;
  className?: string;
}) {
  if (part === "summit") {
    return (
      <span className={cn("block h-9 w-6", className)} aria-hidden="true" data-set={set}>
        {set ? (
          <PoleFlag className="h-full w-full" />
        ) : (
          <svg viewBox="0 0 14 22" className="h-full w-full" focusable="false">
            <path className="ink-rule ink-tone-ink" d="M2.5 21.4L2.4 1.2" strokeWidth={1.6} />
            <path
              className="ink-rule ink-tone-sub"
              d="M2.6 2L12.4 3.4L10.8 6.6L12.6 10L2.6 9.6"
              strokeWidth={1.2}
              strokeDasharray="1.8 2.2"
            />
          </svg>
        )}
      </span>
    );
  }
  return (
    <span className={cn("block", className)} aria-hidden="true" data-set={set}>
      {set ? (
        <InkArt drawing={part === "camp" ? CAMP : BOOT} still rich className="h-full w-full" />
      ) : (
        <span className="block h-full w-full scale-75 rounded-full border-2 border-dashed border-sub bg-card" />
      )}
    </span>
  );
}

export function MountainSlice({
  part,
  set,
  lead = false,
  className,
}: {
  part: SlicePart;
  set: boolean;
  /** A line from the mark to the words on the right. */
  lead?: boolean;
  className?: string;
}) {
  const { left, right, ridge, way } = SLICES[part];
  return (
    <div className={cn("relative", className)} aria-hidden="true" data-slice={part}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        <path className="ink-tint" d={between(left, right)} style={{ fill: "var(--mark)" }} />
        <path className="ink-shade" d={between(ridge, right)} />
        {part === "summit" && <path className="ink-paint ink-fill-paper" d={SNOW} />}
        {[left, right].map((d) => (
          <path
            key={d}
            className="ink-rule ink-tone-ink"
            d={d}
            strokeWidth={2.2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          className="ink-rule ink-tone-sub"
          d={ridge}
          strokeWidth={1.25}
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="ink-rule ink-tone-ink"
          d={way}
          strokeWidth={2.4}
          strokeDasharray="0.1 6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {lead && (
        <span
          className={cn(
            "absolute right-0 top-1/2 border-t border-sub",
            part === "summit" ? "left-[56%]" : "left-[70%]"
          )}
        />
      )}
      <GoalMark
        part={part}
        set={set}
        className={
          part === "summit"
            ? "absolute bottom-1/2 left-[52%] -ml-1"
            : "absolute left-[60%] top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 @xl:h-12 @xl:w-12"
        }
      />
    </div>
  );
}
