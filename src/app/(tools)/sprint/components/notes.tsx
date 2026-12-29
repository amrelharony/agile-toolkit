"use client";

import type { CSSProperties } from "react";
import Link from "@/components/motion/transition-link";
import { ArrowRight } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { FLAG_ASKED } from "@/lib/ink/drawings/options/signs";
import improveArt from "@/lib/ink/drawings/tools/retro-actions";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import type { CockpitNote } from "../view";

const PICTURE: Record<CockpitNote["id"], InkDrawing> = {
  "goal-answer": FLAG_ASKED,
  "improvement-in": improveArt,
  "improvement-none": improveArt,
};
/** The slip's paint: yellow where there is something to do, the tool's own where it only says. */
const PAPER: Record<CockpitNote["tone"], string> = {
  warning: "var(--pigment-warning)",
  info: "var(--tool-pigment, var(--pigment-accent))",
};

/**
 * The cockpit's notes, each a slip of paper with one link to where it is dealt with:
 * a closed sprint whose goal has no answer yet, how many of the last
 * retro's actions are in the sprint, or that no improvement item is. They
 * stay on the page until what they point at is done; nothing here pops up.
 */
export function CockpitNotes({ notes }: { notes: readonly CockpitNote[] }) {
  if (notes.length === 0) return null;
  return (
    <ul aria-label="Worth a look" className="space-y-2 @container/note">
      {notes.map((note) => (
        <li
          key={note.id}
          data-note={note.id}
          className="ink-note grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-3 @[39rem]/note:grid-cols-[auto_minmax(0,1fr)_auto]"
          style={{ "--note": PAPER[note.tone], "--note-coat": "10%" } as CSSProperties}
        >
          <InkArt drawing={PICTURE[note.id]} still rich className="h-12 w-12 shrink-0" />
          <div>
            <p className="break-words text-sm font-medium text-text">{note.title}</p>
            <p className="break-words text-sm text-text">{note.detail}</p>
          </div>
          <Link
            href={note.href}
            className={cn(
              "col-start-2 inline-flex items-center gap-1 justify-self-start text-sm font-medium text-accent hover:underline @[39rem]/note:col-start-3",
              TOUCH_LINK
            )}
          >
            {note.cta}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
