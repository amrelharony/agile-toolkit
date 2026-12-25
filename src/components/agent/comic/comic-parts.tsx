/**
 * The comic part Amr's panel shares (DNA-SPEC §6 "Amr's panel"):
 *
 *   Narration        a line that isn't Amr's own words, told in the third
 *                    person ("Amr's panel ran into a problem..."): notes and
 *                    errors
 *
 * Every page loads this file with Amr. Keep a part here only when every-page
 * code draws it.
 *
 * Runtime-free on purpose: no hooks, no stores, no agent code, and imports from
 * react, @/lib/utils and the ink art only (test/agent/bundle-boundary.test.ts
 * walks this folder), so a part can ship on every page and render on a server.
 * The look is globals.css (`.balloon[data-tail]`, `.comic-caption`); these only
 * add spacing.
 *
 * Everything is Inter at text-sm.
 */

import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A part's own div props: it sets the children and the reading direction. */
type DivProps = Omit<HTMLAttributes<HTMLDivElement>, "children" | "dir">;

/** An optional slot was given something to draw. */
const given = (node: ReactNode) => node != null && node !== false && node !== "";

/**
 * The words a part's body shares: Inter (named, so a lettered parent such as a
 * card title can't pass Shantell down), small, roomy, long words wrap.
 */
const BODY = "font-sans text-sm leading-relaxed break-words";

export type NarrationTone = "note" | "error";

export interface NarrationProps extends DivProps {
  /** The line, in the third person. An error says in words what went wrong. */
  children: ReactNode;
  /** `error` draws the danger line; the words still carry the meaning. */
  tone?: NarrationTone;
  /** A short name for the line, drawn first in medium weight (a tool, "Note"). */
  label?: ReactNode;
  /** Buttons for the line (Try again, Go on, Open), after the words. */
  actions?: ReactNode;
}

/**
 * A narration caption: the narrator's box for every line that isn't Amr's
 * own words. Not a live region; the app's announcer speaks.
 */
export function Narration({
  children,
  tone = "note",
  label,
  actions,
  className,
  ...rest
}: NarrationProps) {
  return (
    <div
      {...rest}
      className={cn(
        "comic-caption flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2",
        BODY,
        className
      )}
      data-voice="narration"
      data-tone={tone}
    >
      <div className="min-w-0 flex-1 basis-40" data-comic-content="">
        {/* A real space, not a margin, so the label never runs into the words. */}
        {given(label) && (
          <>
            <span className="font-medium" data-caption-label="">
              {label}
            </span>{" "}
          </>
        )}
        {children}
      </div>
      {given(actions) && (
        <div className="flex flex-wrap items-center gap-2" data-caption-actions="">
          {actions}
        </div>
      )}
    </div>
  );
}
