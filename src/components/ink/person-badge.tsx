import { seedFrom } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { InkCircle } from "./ink-circle";

/** People's paints: none that also means a state (no green, amber or red). */
const PAINTS: readonly InkTone[] = ["accent2", "accent3", "accent", "wood", "info", "plum", "moss"];

/** "Priya, Head of Payments" and "Priya (PM)" are Priya: letters and paint don't come from the job. */
const personIn = (name: string) =>
  name
    .split(",")[0]
    .replace(/\s*\([^)]*\)?\s*$/, "")
    .trim() || name.trim();

/** The paint a name always gets. */
export function personPaint(name: string): InkTone {
  return PAINTS[seedFrom(personIn(name).toLowerCase()) % PAINTS.length];
}

/** "Priya Shah" → "PS", "Cher" → "C": the first letters of the first and last word. */
export function initialsOf(name: string): string {
  const words = personIn(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return ends
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();
}

/** Letters as wide as they are tall, and more: M, W, and every script written in squares. */
const isWide = (letter: string) => /[MWÆŒЖШЩЮФ]/.test(letter) || letter >= "\u1100";

/** Initials for a small ring: a wide pair ("MW") is drawn narrower, as tall as the others. */
export function Initials({ children }: { children: string }) {
  const letters = Array.from(children);
  const wide = letters.length > 1 ? letters.filter(isWide).length : 0;
  return (
    <span className={cn("inline-block", wide === 1 && "scale-x-90", wide > 1 && "scale-x-75")}>
      {children}
    </span>
  );
}

/**
 * A person as their initials on a dab of their own paint, inside an inked ring.
 * Decorative: the name is written beside it, or is the control's own name.
 */
export function PersonBadge({
  name,
  initials,
  className,
}: {
  name: string;
  /** Initials worked out elsewhere; by default from the name. */
  initials?: string;
  /** Its size and text size. Default `h-9 w-9 text-xs`. */
  className?: string;
}) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0">
      <InkCircle
        seed={seedFrom(personIn(name).toLowerCase())}
        paint={personPaint(name)}
        className={cn("h-9 w-9", className)}
      >
        <Initials>{initials ?? initialsOf(name)}</Initials>
      </InkCircle>
    </span>
  );
}
