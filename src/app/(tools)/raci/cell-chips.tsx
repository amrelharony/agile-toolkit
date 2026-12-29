"use client";

import type { RaciLetter } from "@/lib/stores/workspace-types";
import { RACI_LETTERS, RACI_LETTER_NAME, toggleLetter } from "@/lib/raci/model";
import { cn } from "@/lib/utils";
import { LetterMark } from "./raci-art";

/**
 * One cell of the matrix as four toggle chips, R, A, C and I, instead of a
 * menu that cycled one letter: a role can be Accountable and Responsible
 * at once (A/R). Pressing C or I replaces what was there (someone
 * consulted isn't doing the work); pressing R or A toggles it alongside
 * the other. Each chip is a toggle button named in full words, and the
 * group is named by its activity and role. A letter that is held stands
 * out in its own painted shape; the others keep to pencil.
 */
export function CellChips({
  letters,
  label,
  onChange,
  className,
}: {
  letters: readonly RaciLetter[];
  /** "Sprint planning, Sam". */
  label: string;
  onChange: (next: RaciLetter[]) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap gap-1 print:flex-nowrap", className)}
    >
      {RACI_LETTERS.map((l) => {
        const on = letters.includes(l);
        return (
          <button
            key={l}
            type="button"
            aria-pressed={on}
            aria-label={RACI_LETTER_NAME[l]}
            title={RACI_LETTER_NAME[l]}
            onClick={() => onChange(toggleLetter(letters, l))}
            className={cn(
              "min-touch-coarse inline-flex h-7 w-7 items-center justify-center rounded",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              // On paper only what is assigned is left.
              !on && "hover:bg-surface-hover print:hidden"
            )}
          >
            <LetterMark
              letter={l}
              on={on}
              className="pointer-coarse:h-9 pointer-coarse:w-9 pointer-coarse:text-sm"
            />
          </button>
        );
      })}
    </div>
  );
}
