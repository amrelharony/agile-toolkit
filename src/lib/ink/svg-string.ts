import { PIGMENT_PALETTE } from "./palette";
import { castsShadow, pressPath } from "./press";
import type { InkDrawing, InkTone } from "./types";
import { SPOT_PEN } from "./types";
import { glazePath, washEdgePath, washPath } from "./wash";

/**
 * A drawing as a finished, standalone SVG document with its colours written in:
 * for an image renderer (the link previews in app/og), which can't read the
 * page's CSS. Same layers and strengths as a `rich` InkArt in the browser (pen
 * pressure, a second glaze, paper shadows), but still: no ink-in, no boil, no
 * filters.
 */
export function drawingToSvg(
  drawing: InkDrawing,
  palette: Record<InkTone, string>,
  size = 400,
  pigment: Record<InkTone, string> = PIGMENT_PALETTE
): string {
  const pen = drawing.pen ?? SPOT_PEN;
  const lift = Math.round(pen * 11) / 10;
  const parts: string[] = [];
  const paint = (d: string, fill: string, opacity: number, shift = 0) =>
    parts.push(
      `<path d="${d}" fill="${fill}" fill-opacity="${opacity}"${shift ? ` transform="translate(${shift} ${shift})"` : ""}/>`
    );
  for (const w of drawing.washes ?? []) {
    paint(washPath(w), pigment[w.tone], 0.2);
    paint(glazePath(w), pigment[w.tone], 0.2);
    parts.push(
      `<path d="${washEdgePath(w)}" fill="none" stroke="${palette[w.tone]}" stroke-width="1.1" stroke-opacity="0.28"/>`
    );
  }
  drawing.strokes.forEach((s, i) => {
    if (s.fill) {
      const shape = s.fillD ?? s.d;
      if (s.fill === "paper") {
        if (castsShadow(s)) paint(shape, palette.ink, 0.09, lift);
        paint(shape, palette.paper, 1);
      } else {
        if (drawing.opaque) paint(shape, palette.paper, 1);
        paint(shape, pigment[s.fill], 0.6);
        paint(shape, pigment[s.fill], 0.3, lift / 2);
      }
    }
    paint(pressPath(s.d, { width: s.w ?? pen, seed: i + 1 }), palette[s.tone ?? "ink"], 1);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${drawing.viewBox}" width="${size}" height="${size}">${parts.join("")}</svg>`;
}

/** The SVG as a data URI, for an `<img src>`. */
export function drawingDataUri(
  drawing: InkDrawing,
  palette: Record<InkTone, string>,
  size = 400
): string {
  // btoa, not Buffer: this also runs on the edge. The SVG is plain ASCII.
  return `data:image/svg+xml;base64,${btoa(drawingToSvg(drawing, palette, size))}`;
}
