import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/**
 * What one side of a dependency does to the other: the first side is the card on
 * the left. The arrow runs from the side that delivers, as it does on the graph.
 */
export const KIND_ART = {
  /** The first has to be done; until then a barrier stands across the second. */
  blocks: draw("link-blocks", [
    { d: "M11.4 16.6Q22 4.4 34.4 13.2", w: 2.6 },
    { d: "M28.6 14.2L35.2 14L34 7.6", w: 2.6 },
    { d: "M4 21L18.4 20.4L18.8 42.4L4.4 42.8Z", fill: "accent2" },
    { d: "M29.4 20.8L43.8 20.4L44.2 42.4L29.8 42.8Z", fill: "paper" },
    { d: "M25.6 29L45 27.8L45 34.8L25.8 36Z", fill: "warning" },
    { d: "M30.4 35.6L33.4 28.6M36.4 35.2L39.4 28.2", w: 2 },
  ]),
  /** The first lacks a part, and it comes from the second. */
  needs: draw("link-needs", [
    { d: "M36.6 16.6Q26 4.4 13.6 13.2", w: 2.6 },
    { d: "M19.4 14.2L12.8 14L14 7.6", w: 2.6 },
    { d: "M4 21L18.4 20.4L18.8 42.4L4.4 42.8Z", fill: "paper" },
    {
      d: "M8 30.4L8 27.6L10.4 27.6M12.6 27.4L14.8 27.4L14.8 30M14.9 33L15 35.6L12.6 35.8M10.4 35.8L8.2 35.8L8.1 33.2",
      tone: "sub",
      w: 1.7,
    },
    { d: "M29.4 20.8L43.8 20.4L44.2 42.4L29.8 42.8Z", fill: "accent2" },
    { d: "M33.2 27.4L40.2 27.2L40.4 35.4L33.4 35.6Z", fill: "warning", w: 2 },
  ]),
  /** Word of a change goes over; nobody waits for it. */
  informs: draw("link-informs", [
    { d: "M4 26L16.4 25.4L16.8 43.4L4.4 43.8Z", fill: "accent2" },
    { d: "M31.6 25.8L43.8 25.4L44.2 43.4L32 43.8Z", fill: "paper" },
    { d: "M19.6 35.2L21.6 35.1M24.4 31.8L28.2 35L24.6 38.4", w: 2.2 },
    {
      d: "M9 4.2L38 3.6Q41.6 3.8 41.6 7L41.4 14Q41.2 17.2 38 17.2L20 17.6L12.2 23.4L13.4 17.6L9 17.4Q5.8 17.2 5.8 14L5.8 7.4Q5.8 4.4 9 4.2Z",
      fill: "paper",
    },
    { d: "M12 9L35.2 8.4M12.2 13L27.4 12.6", tone: "sub", w: 1.8 },
  ]),
} as const;
