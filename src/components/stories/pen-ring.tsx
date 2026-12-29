import type { ReactNode } from "react";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";

const RING = nib(ring(20, 20, 17, 16, -2.4, 0.5), 2.2, 6);

/** The size the page suggests or the group agreed on, circled with the pen. The words beside it say so. */
export function PenRing({ children }: { children: ReactNode }) {
  return (
    <span className="relative min-w-0">
      {children}
      <svg
        viewBox="0 0 40 40"
        // As wide as the size asks: "8" gets a circle, "Medium" an oval.
        className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-[calc(130%+0.5rem)] min-w-8 -translate-x-1/2 -translate-y-1/2 overflow-visible"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
        data-pen-ring=""
      >
        <path className="ink-fill-accent" d={RING} />
      </svg>
    </span>
  );
}
