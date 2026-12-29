/**
 * An item kept from the notes is a slip torn off the meeting's pad: a coat of its
 * kind's paint, and a torn edge along the top. A dropped one is plain paper again.
 */

import type { CSSProperties } from "react";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import { mulberry32 } from "@/lib/ink/rng";
import type { MeetingNoteItem, MeetingNoteItemKind } from "@/lib/stores/workspace-types";

const KIND_PAINT: Record<MeetingNoteItemKind, InkTone> = {
  action: "success",
  decision: "wood",
  impediment: "danger",
  story: "accent2",
  bug: "warning",
  question: "accent3",
};

/** The slip's coat, for `.ink-note`. */
export function slipStyle({ kind, status }: Pick<MeetingNoteItem, "kind" | "status">) {
  const paint = status === "dropped" ? "paper" : KIND_PAINT[kind];
  return { "--note": PIGMENT_VAR[paint] } as CSSProperties;
}

/** The torn edge, long enough for any page: a wider slip than this has a straight end. */
const WIDE = 1600;
const TEAR = (() => {
  const rand = mulberry32(11);
  let d = "M0.75 9L0.75 4.6";
  for (let x = 0; x < WIDE; x += 7) {
    d += `L${(x + 3 + rand() * 2.4).toFixed(1)} ${(2 + rand() * 1.8).toFixed(1)}`;
    d += `L${x + 7} ${(4.6 + rand() * 1.6).toFixed(1)}`;
  }
  return d;
})();

export function TornEdge() {
  return (
    <span
      className="pointer-events-none absolute -inset-x-px -top-[7px] block h-2 overflow-hidden print:hidden"
      aria-hidden="true"
      data-torn=""
    >
      <svg
        viewBox={`0 0 ${WIDE} 8`}
        preserveAspectRatio="xMinYMin slice"
        className="h-full w-full"
        focusable="false"
      >
        {/* Paper under the coat: high contrast takes the coat away, here as on the slip. */}
        <path d={`${TEAR}L${WIDE} 9Z`} className="ink-paint ink-fill-paper" />
        <path
          d={`${TEAR}L${WIDE} 9Z`}
          className="ink-paint"
          style={{ fill: "color-mix(in srgb, var(--note) 26%, var(--card))" }}
        />
        <path d={TEAR} className="ink-rule ink-tone-ink" strokeWidth={1.5} />
      </svg>
      <span className="absolute bottom-0 right-0 h-1 border-r-[1.5px] border-text" />
    </span>
  );
}
