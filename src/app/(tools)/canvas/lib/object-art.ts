/**
 * Which drawing stands for what on the board (lib/ink/drawings/options/canvas),
 * for the board's own objects and for the SVG file: a diagram's kinds, and the
 * links that can't be shown in place.
 */

import { DIAGRAM_ART, EMBED_ART } from "@/lib/ink/drawings/options/canvas";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import type { WhiteboardEmbed } from "@/lib/stores/workspace-types";

/** What's drawn in a diagram's shape; a kind from a newer version has none. */
export const diagramArt = (kind: string): InkDrawing | undefined =>
  Object.prototype.hasOwnProperty.call(DIAGRAM_ART, kind)
    ? DIAGRAM_ART[kind as keyof typeof DIAGRAM_ART]
    : undefined;

interface EmbedLook {
  drawing: InkDrawing;
  /** The pigment it's painted with. */
  tone: InkTone;
}

const EMBED_LOOKS: Record<WhiteboardEmbed["kind"], EmbedLook> = {
  youtube: { drawing: EMBED_ART.video, tone: "accent2" },
  loom: { drawing: EMBED_ART.video, tone: "accent2" },
  figma: { drawing: EMBED_ART.design, tone: "accent3" },
  generic: { drawing: EMBED_ART.link, tone: "info" },
};

/** What a link that isn't shown in place leads to: a film, a design, a page. */
export const embedLook = (kind: WhiteboardEmbed["kind"] | undefined): EmbedLook =>
  EMBED_LOOKS[kind ?? "generic"] ?? EMBED_LOOKS.generic;

/**
 * How large that drawing is in a box `h` px tall. The words come first: a low
 * box has no room for a picture over them (0).
 */
export const embedArtSize = (h: number): number =>
  h >= 130 ? Math.min(72, Math.round(h * 0.3)) : 0;
