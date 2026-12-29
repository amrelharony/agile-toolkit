import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { HAT_ART, HEAD } from "@/lib/ink/drawings/options/six-hats";
import type { SixHatsHat } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * The page's paper and ink change places from the light theme to the dark one. A
 * white and a black hat don't: where the ink is on their side they are cut out of
 * it whole, and their inner lines take the ground's colour.
 */
const OWN_PAPER: Partial<Record<SixHatsHat, string>> = {
  white:
    "dark:[--card:var(--text)] dark:[--sub:var(--bg)] [.hc_&]:[--card:var(--text)] [.hc_&]:[--sub:var(--bg)]",
  black:
    "[--card:var(--surface-deep)] [.light_&]:[--card:var(--text)] [.light_&]:[--sub:var(--bg)]",
};

/** One of the six hats. Decorative: its name stands beside it in words. */
export function HatPicture({
  hat,
  chosen = false,
  prints = false,
  className,
}: {
  hat: SixHatsHat;
  /** A tick on its corner: the hat that was picked, or a round that is done. It prints. */
  chosen?: boolean;
  /** On paper too, as pen lines: where it heads the team's own work. */
  prints?: boolean;
  /** Its size. Default `h-12 w-12`. */
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none relative inline-block h-12 w-12 shrink-0",
        !prints && (chosen ? "print:inline-flex print:h-4 print:w-4" : "ink-slot"),
        className
      )}
      aria-hidden="true"
    >
      <span className={cn("block h-full w-full", OWN_PAPER[hat])}>
        <InkArt drawing={HAT_ART[hat]} still rich prints={prints} className="h-full w-full" />
      </span>
      {chosen && (
        <ChosenTick
          className={cn(
            "absolute -right-1.5 -top-1",
            !prints && "print:static print:h-4 print:w-4"
          )}
        />
      )}
    </span>
  );
}

/** The hat on somebody's head: the one the whole team wears in this round. */
export function WornHat({ hat, className }: { hat: SixHatsHat; className?: string }) {
  return (
    <span
      className={cn("pointer-events-none relative block h-28 w-20 shrink-0", className)}
      aria-hidden="true"
    >
      <InkArt drawing={HEAD} still rich prints className="absolute bottom-0 left-0 h-20 w-20" />
      <HatPicture hat={hat} prints className="absolute left-0 top-0 h-20 w-20" />
    </span>
  );
}
