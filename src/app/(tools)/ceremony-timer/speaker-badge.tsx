import { ChosenTick } from "@/components/ink/choice-picture";
import { clockColor } from "@/components/ink/mini-dial";
import { initialsOf, PersonBadge } from "@/components/ink/person-badge";
import { cn } from "@/lib/utils";
import type { SlotStatus } from "./speakers";

const R = 21;
const AROUND = 2 * Math.PI * R;

/** "Priya (PM)" is a P: what stands in brackets is her role. */
const lettersOf = (name: string) => initialsOf(name.replace(/\s*\([^)]*\)?\s*$/, "") || name);

/**
 * A speaker as their initials, with where their turn is on the badge itself: the time
 * they have left runs round it while they speak, a tick once they have spoken, a dashed
 * edge when they were passed over. Always the same size, so a turn moves nothing.
 * Decorative: the name and the turn are written beside it.
 */
export function SpeakerBadge({
  name,
  status,
  left = 1,
  big = false,
}: {
  name: string;
  /** Left out before the meeting, and where turns don't matter. */
  status?: SlotStatus;
  /** The share of their turn that is left, 0 to 1; under 0 it has run over. */
  left?: number;
  /** Beside the clock rather than in a list. */
  big?: boolean;
}) {
  const over = left < 0;
  const share = over ? 1 : Math.min(1, left);
  return (
    // Two boxes: a line struck through the row stops at the inner one.
    <span className={cn("block shrink-0", big ? "h-14 w-14" : "h-9 w-9")} aria-hidden="true">
      <span
        className="relative inline-flex h-full w-full items-center justify-center"
        data-turn={status}
      >
        {status === "current" && (
          <svg
            viewBox="0 0 48 48"
            className="absolute inset-0 h-full w-full"
            focusable="false"
            data-left={share}
          >
            <circle
              cx={24}
              cy={24}
              r={R}
              fill="none"
              stroke="var(--border)"
              strokeWidth={1.2}
              strokeDasharray="1.5 3"
            />
            <circle
              cx={24}
              cy={24}
              r={R}
              fill="none"
              stroke={clockColor(share, over)}
              strokeWidth={4.4}
              strokeDasharray={`${share * AROUND} ${AROUND}`}
              transform="rotate(-90 24 24)"
            />
          </svg>
        )}
        {status === "skipped" ? (
          <span
            className={cn(
              "inline-flex items-center justify-center rounded-full border-[1.5px] border-dashed border-sub bg-card font-medium text-sub",
              big ? "h-10 w-10 text-sm" : "h-[1.625rem] w-[1.625rem] text-xs"
            )}
          >
            {lettersOf(name)}
          </span>
        ) : (
          <PersonBadge
            name={name}
            initials={lettersOf(name)}
            className={big ? "h-11 w-11 text-sm" : "h-7 w-7"}
          />
        )}
        {status === "done" && <ChosenTick className="absolute -bottom-0.5 -right-0.5 h-4 w-4" />}
      </span>
    </span>
  );
}
