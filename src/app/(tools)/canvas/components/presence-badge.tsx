import type { CSSProperties } from "react";
import { Initials, initialsOf } from "@/components/ink/person-badge";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { seedFrom } from "@/lib/ink/rng";
import { washPath } from "@/lib/ink/wash";
import { IDENTITY_INK } from "@/lib/squads/colors";
import { cn } from "@/lib/utils";
import { firstChars } from "@/lib/utils/first-chars";

const SEEDS = [1, 2, 3, 4];
/** The paint lies a hair off its ring, as colour printed over a line does. */
const PAINT = SEEDS.map((seed) => washPath({ cx: 20.6, cy: 20.8, rx: 17.6, ry: 17.2, seed }, 0.06));
const RING = SEEDS.map((seed) =>
  nib(
    ring(20, 20, 17.4 - (seed % 2) * 0.4, 17 + (seed % 2) * 0.3, -2.4 + seed * 0.7, 0.32),
    2.6,
    seed
  )
);

const STAR =
  "M12.1 2.6Q13.6 6 14.8 8.9Q18.2 9.2 21.6 9.6Q19 11.9 16.6 14.2Q17.3 17.6 18.1 21Q15 19.2 12 17.5Q9.1 19.3 6 21.1Q6.7 17.6 7.4 14.3Q4.9 12 2.4 9.8Q5.8 9.3 9.2 8.9Q10.6 5.7 12.1 2.6Z";

/** The star a board's facilitator wears. `pinned` cuts a paper edge round it, for a corner of a badge. */
export function FacilitatorStar({
  pinned = false,
  className,
}: {
  pinned?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-4 w-4 shrink-0 overflow-visible", className)}
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-facilitator-star=""
    >
      {pinned && <path d={STAR} fill="var(--card)" stroke="var(--card)" strokeWidth={7} />}
      {/* Painted in high contrast too: an empty star is the button that makes somebody one. */}
      <path d={STAR} fill="var(--pigment-warning)" />
      <path d={STAR} fill="none" stroke="var(--text)" strokeWidth={2} />
    </svg>
  );
}

/** An open eye on a scrap of paper: whose view this screen follows. */
function FollowedEye({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none shrink-0", className)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-followed-eye=""
    >
      <circle cx={12} cy={12} r={11} fill="var(--card)" stroke="var(--accent)" strokeWidth={2} />
      <path
        d="M4.6 12.4Q8 7.4 12.2 7.4Q16.4 7.6 19.4 12.2Q16 16.6 12 16.6Q7.8 16.5 4.6 12.4Z"
        fill="none"
        stroke="var(--text)"
        strokeWidth={2}
      />
      <circle cx={12} cy={12} r={2.6} fill="var(--text)" />
    </svg>
  );
}

/** Their view is this screen's: one hard ring in the accent. */
const FOLLOWED: CSSProperties = { outline: "2px solid var(--accent)", outlineOffset: 1 };

/**
 * A person in a shared room as their initials on their own colour, inside an
 * inked ring (DNA-SPEC §9). The colour is data, for it is their pointer's too, so
 * it stays whole in every theme, with the one ink that reads on all of them.
 * Someone with no colour of their own is a PersonBadge. Decorative: the name is beside it, or is its control's.
 */
export function PresenceBadge({
  name,
  color,
  letters = "one",
  star = false,
  followed = false,
  className,
}: {
  name: string;
  color: string;
  /** The first letter alone, or the initials of the first and last name. */
  letters?: "one" | "initials";
  /** They facilitate the board. */
  star?: boolean;
  followed?: boolean;
  /** Its size. Default `h-8 w-8`. */
  className?: string;
}) {
  const i = seedFrom(name.trim().toLowerCase()) % SEEDS.length;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none relative isolate inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold leading-none",
        className
      )}
      style={{ color: IDENTITY_INK, ...(followed ? FOLLOWED : null) }}
      data-presence-badge=""
    >
      <svg
        viewBox="0 0 40 40"
        className="absolute inset-0 -z-10 h-full w-full overflow-visible"
        focusable="false"
      >
        <path d={PAINT[i]} fill={color} />
        <path className="ink-fill-ink" d={RING[i]} />
      </svg>
      {letters === "one" ? firstChars(name).toUpperCase() : <Initials>{initialsOf(name)}</Initials>}
      {star && <FacilitatorStar pinned className="absolute -right-1 -top-1.5 h-3.5 w-3.5" />}
      {followed && <FollowedEye className="absolute -bottom-1 -right-1 h-3.5 w-3.5" />}
    </span>
  );
}
