"use client";

import { useEffect, useRef, useState } from "react";
import type { InkDrawing } from "@/lib/ink/types";
import { isQuietNow } from "@/lib/notify/quiet-now";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/**
 * A page header's drawing (DNA-SPEC §9). It inks in as the page loads, leans a
 * little while a mouse is over its `.ink-host`, and inks in again when it is
 * clicked or tapped, except in a quiet context (a ceremony, presenting, Focus).
 * The one drawing that prints: as pen lines, beside the page's title.
 *
 * A play thing, not a control: the listener is a native one on the picture's
 * own box, which has no role, no tab stop and no words.
 */
export function InkPlay({ drawing, className }: { drawing: InkDrawing; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [take, setTake] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const again = () => {
      if (!isQuietNow(null)) setTake((n) => n + 1);
    };
    el.addEventListener("click", again);
    return () => el.removeEventListener("click", again);
  }, []);

  return (
    <div ref={box} aria-hidden="true" data-paper="lines" className={cn("ink-lean", className)}>
      <InkArt key={take} drawing={drawing} rich boil className="h-full w-full" />
    </div>
  );
}
