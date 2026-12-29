import { InkArt } from "@/components/ink/ink-art";
import type { InkDrawing } from "@/lib/ink/types";
import { unpainted } from "@/lib/ink/unpainted";
import {
  BROKEN,
  CRACKED,
  HAIRLINE,
  LABELLED,
  MENDED,
  NOTEBOOK,
  ON_FIRE,
  RIGHT,
  WARNED,
  WOBBLY,
} from "@/lib/ink/drawings/options/hallucination-log";
import type { Hallucination } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { splitFixApplied } from "./resolve-dialog";

/** What each tile counts: painted once there is one. */
export const TILE_ART = {
  total: [unpainted(NOTEBOOK), NOTEBOOK],
  open: [unpainted(WOBBLY), WOBBLY],
  resolved: [unpainted(RIGHT), RIGHT],
  critical: [unpainted(WARNED), WARNED],
} as const;

/** How bad each severity is. */
export const SEVERITY_PLATE: Record<Hallucination["severity"], InkDrawing> = {
  low: HAIRLINE,
  medium: CRACKED,
  high: BROKEN,
  critical: ON_FIRE,
};
const CLOSED_PLATE = {
  low: unpainted(HAIRLINE),
  medium: unpainted(CRACKED),
  high: unpainted(BROKEN),
  critical: unpainted(ON_FIRE),
};

/**
 * The plate an incident left: as bad as its severity while it is open, then
 * mended, or kept with its chip as an accepted limitation. One closed without a
 * word on what fixed it stays as it was, without its paint.
 */
export function plateOf(x: Pick<Hallucination, "severity" | "resolvedAt" | "fixApplied">) {
  const severity = x.severity in SEVERITY_PLATE ? x.severity : "medium";
  if (!x.resolvedAt) return SEVERITY_PLATE[severity];
  if (!x.fixApplied) return CLOSED_PLATE[severity];
  return splitFixApplied(x.fixApplied).kind === "accepted" ? LABELLED : MENDED;
}

export function IncidentPlate({ incident }: { incident: Hallucination }) {
  return <InkArt drawing={plateOf(incident)} still className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />;
}

const WAVE = "M5 -12Q9 -9 5 -6Q1 -3 5 0Q9 3 5 6Q1 9 5 12Q9 15 5 18";

/** The strips the wavy lines are cut from; once on the page, before the first WavyMargin. */
export function WaveStrips() {
  return (
    <svg className="absolute h-0 w-0" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="wave-wrong" width="10" height="12" patternUnits="userSpaceOnUse">
          <path className="ink-rule ink-tone-danger" d={WAVE} strokeWidth={1.8} />
        </pattern>
        <pattern id="wave-settled" width="10" height="12" patternUnits="userSpaceOnUse">
          <path className="ink-rule ink-tone-sub" d={WAVE} strokeWidth={1.8} />
        </pattern>
      </defs>
    </svg>
  );
}

/** A wavy line down the margin of an answer that is wrong, as a teacher marks one. */
export function WavyMargin({ settled = false }: { settled?: boolean }) {
  return (
    <svg
      className={cn("absolute bottom-2 left-2.5 top-2 h-[calc(100%-1rem)] w-2.5")}
      aria-hidden="true"
      focusable="false"
      data-wave={settled ? "settled" : "wrong"}
    >
      <rect width="100%" height="100%" fill={settled ? "url(#wave-settled)" : "url(#wave-wrong)"} />
    </svg>
  );
}
