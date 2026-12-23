import type { WhiteboardText } from "@/lib/stores/workspace-types";

/** A text box's named looks: a size and a weight together, both the bar's own steps. */
export const TEXT_PRESETS = [
  { id: "title", name: "Title", fontSize: 40, fontWeight: 700 },
  { id: "heading", name: "Heading", fontSize: 28, fontWeight: 700 },
  { id: "subheading", name: "Subheading", fontSize: 20, fontWeight: 700 },
  { id: "body", name: "Body", fontSize: 20, fontWeight: 400 },
  { id: "small", name: "Small print", fontSize: 14, fontWeight: 400 },
] as const;

export type TextPreset = (typeof TEXT_PRESETS)[number];

const isBold = (weight: number | undefined) => (weight ?? 400) >= 600;

/** The look `o` has now, or null for a size and weight off the list. */
export function presetOf(o: Pick<WhiteboardText, "fontSize" | "fontWeight">): TextPreset | null {
  return (
    TEXT_PRESETS.find(
      (p) => p.fontSize === o.fontSize && isBold(p.fontWeight) === isBold(o.fontWeight)
    ) ?? null
  );
}
