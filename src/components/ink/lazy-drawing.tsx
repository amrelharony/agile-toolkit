"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { InkDrawing } from "@/lib/ink/types";
import { isSaveData } from "@/lib/holiday/save-data";
import { whenSeen } from "@/lib/motion/when-seen";
import { isQuietNow } from "@/lib/notify/quiet-now";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/** Fetches a set of drawings that a page shows together, keyed by id. */
export type DrawingSet = () => Promise<Record<string, InkDrawing>>;

/** Drawings already downloaded, by set, so a card shown again has its drawing at once. */
const loaded = new Map<DrawingSet, Record<string, InkDrawing>>();

interface Shown {
  id: string;
  drawing: InkDrawing;
  /** Finished from the start: its set had loaded before the card appeared, or it's quiet right now. */
  still: boolean;
}

function again(from: DrawingSet | undefined, id: string): Shown | undefined {
  const drawing = from && loaded.get(from)?.[id];
  return drawing && { id, drawing, still: true };
}

interface LazyDrawingProps {
  /** The set to ask for: the same function for every drawing in it. */
  from: DrawingSet | undefined;
  id: string;
  /** The box, which is the same size before and after the drawing arrives. */
  className?: string;
  /** Shown until then, and for good if it never does: the tool's icon. */
  children: ReactNode;
}

/**
 * A drawing below the first screen (DNA-SPEC §9): its set comes as one small
 * file, asked for when the first box that needs it is near the screen, so the
 * page's own HTML carries none of it. Until it arrives, and under Save-Data,
 * the box shows its stand-in. It inks in, except in a quiet context; a card
 * that appears once its set has loaded shows its drawing finished, at once.
 */
export function LazyDrawing({ from, id, className, children }: LazyDrawingProps) {
  const box = useRef<HTMLSpanElement>(null);
  // The map is only filled in the browser, after a card has been on screen, so
  // the first render still matches the server's.
  const [shown, setShown] = useState<Shown | undefined>(() => again(from, id));

  useEffect(() => {
    if (!from) return;
    if (loaded.has(from)) {
      setShown((now) => (now?.id === id ? now : again(from, id)));
      return;
    }
    const el = box.current;
    if (!el || isSaveData() || typeof IntersectionObserver === "undefined") return;
    let live = true;
    const fetchArt = () => {
      from().then(
        (art) => {
          loaded.set(from, art);
          if (live && art[id]) setShown({ id, drawing: art[id], still: isQuietNow(null) });
        },
        // Offline or a deploy in between: the stand-in stays.
        () => {}
      );
    };
    const stop = whenSeen(el, fetchArt, { rootMargin: "240px" });
    return () => {
      live = false;
      stop();
    };
  }, [from, id]);

  return (
    <span
      ref={box}
      aria-hidden="true"
      // An empty box would print where the drawing was; the icon does print.
      className={cn("flex shrink-0 items-center justify-center", shown && "ink-slot", className)}
    >
      {shown ? (
        <InkArt
          drawing={shown.drawing}
          rich
          still={shown.still}
          pace={420}
          className="h-full w-full"
        />
      ) : (
        children
      )}
    </span>
  );
}
