/**
 * The classes the session with several teams shares between its Team row,
 * its start form and its summary.
 */

import { cn } from "@/lib/utils";

/** A native select sized like <Input>: 44 px on touch, denser only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full min-w-0 rounded-md border border-input bg-card px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

/**
 * A team as a tick chip (a label around its checkbox): wraps with its
 * neighbours, 44 px tall on touch, and a ticked one keeps a border of its
 * own beside the tick, so high contrast tells it apart.
 */
export function chipClass(on: boolean): string {
  return cn(
    "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm text-text min-touch-coarse focus-within:ring-2 focus-within:ring-accent",
    on ? "border-accent bg-accent/10" : "border-border bg-card hover:bg-card-hover"
  );
}
