import type { InkDrawing } from "./types";

/** The same picture without its paint, for a tile that counts none of what it shows. */
export const unpainted = (drawing: InkDrawing): InkDrawing => ({
  ...drawing,
  name: `${drawing.name}-none`,
  strokes: drawing.strokes.map((s) => (s.fill ? { ...s, fill: "paper" } : s)),
});

/** The same picture in a quiet line with no paint in it: something past, not ready yet, or off. */
export const outlined = (drawing: InkDrawing): InkDrawing => ({
  ...drawing,
  name: `${drawing.name}-outline`,
  strokes: drawing.strokes.map((s) => ({
    ...s,
    tone: "sub",
    fill: s.fill && (s.fill === "ink" ? "sub" : "paper"),
  })),
});
