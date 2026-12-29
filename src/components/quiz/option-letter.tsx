import { InkCircle } from "@/components/ink/ink-circle";
import { InkTick } from "@/components/ink/ink-tick";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { optionLetter } from "@/lib/quiz/game";
import { cn } from "@/lib/utils";

/** Drawn round something already circled: looser, and not quite closed the same way. */
const OWN = nib(ring(20, 20, 20.4, 19.2, -1.7, 0.75, -12), 2.4, 7);

/** The pen's ring round a person's own pick, or with `letter` a small picture of a ringed one. */
function OwnRing({ className, letter = false }: { className?: string; letter?: boolean }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-own-pick=""
    >
      {letter && <path className="ink-fill-ink" d={disc(20, 20, 10)} />}
      <path className="ink-fill-accent" d={OWN} />
    </svg>
  );
}

/**
 * An option's letter, circled in ink: in the success paint when it is right, a
 * second, looser ring round it when it is the person's own pick. `RightWords`
 * and `OwnWords` say both under the option.
 */
export function OptionLetter({
  index,
  right = false,
  mine = false,
  size = "md",
  stop = false,
}: {
  index: number;
  right?: boolean;
  mine?: boolean;
  /** "lg" on a shared screen. */
  size?: "md" | "lg";
  /** A full stop after the letter, for a screen reader. */
  stop?: boolean;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <InkCircle
        seed={index}
        paint={right ? "success" : "tool"}
        className={cn("font-data", size === "lg" ? "h-10 w-10 text-lg" : "h-7 w-7 text-sm")}
      >
        {optionLetter(index)}
        {stop && <span className="sr-only">.</span>}
      </InkCircle>
      {mine && <OwnRing className="absolute -inset-1" />}
    </span>
  );
}

/** "Right answer" with a tick, as large as the words it stands in. */
export function RightWords({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 font-medium text-success">
      <InkTick still className="h-[1.5em] w-[1.5em]" />
      {children}
    </span>
  );
}

/** "Your answer" with the ring its letter wears. */
export function OwnWords() {
  return (
    <span className="inline-flex items-center gap-1.5 text-sub">
      <OwnRing letter className="h-[1.25em] w-[1.25em] shrink-0" />
      Your answer
    </span>
  );
}
