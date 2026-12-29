import type { CSSProperties } from "react";
import type { InkTone } from "@/lib/ink/types";
import { themed } from "@/lib/utils/theme-color";

/** The pigments the brand's column colours are painted with. */
const TONE_OF: ReadonlyMap<string, InkTone> = new Map([
  ["var(--accent)", "accent"],
  ["var(--accent2)", "accent2"],
  ["var(--accent3)", "accent3"],
  ["var(--success)", "success"],
  ["var(--warning)", "warning"],
  ["var(--danger)", "danger"],
  ["var(--info)", "info"],
  ["var(--neon-green)", "moss"],
  ["var(--neon-amber)", "wood"],
  ["var(--neon-magenta)", "plum"],
]);

/** A column's saved colour as one of the ink's paints; none for a colour outside the brand's. */
export function columnTone(color: string): InkTone | undefined {
  return TONE_OF.get(themed(color));
}

/** A column's saved colour as paint for its paper: the lines and words keep the theme's own. */
export function columnPaint(color: string): string {
  const tone = columnTone(color);
  return tone ? `var(--pigment-${tone})` : themed(color);
}

/** A slip of the column's paper (class `ink-note`). */
export function columnPaper(color: string): CSSProperties {
  return { "--note": columnPaint(color) } as CSSProperties;
}
