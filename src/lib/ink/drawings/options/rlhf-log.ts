import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Two answer sheets, A and B: the better one stands in front under a crown, or both weigh the same. */
export const VERDICT_ART: Record<"A" | "B" | "tie", InkDrawing> = {
  A: draw("answer-a-wins", [
    { d: "M25 21.4L44.4 20.8L44.8 43.4L25.4 43.6Z", fill: "paper" },
    {
      d: "M33.4 27.4L33.6 37.8M33.4 27.4Q39 27 38.8 30Q38.4 32.2 33.6 32.4Q40 32.4 39.6 35.4Q39.2 38 33.6 37.8",
      tone: "sub",
      w: 1.9,
    },
    { d: "M4 14.8L27.6 14L28 43.6L4.4 44.2Z", fill: "accent" },
    { d: "M9.8 38.4L16 20.4L22.6 38M12 32.4L20.4 32.2", w: 2.8 },
    { d: "M7.6 11.8L6.4 3.4L11.8 7.2L15.8 2.2L20 7L25.4 3L24.4 11.4Z", fill: "warning", w: 1.8 },
  ]),
  B: draw("answer-b-wins", [
    { d: "M3.4 21.4L22.8 20.8L23.2 43.4L3.8 43.6Z", fill: "paper" },
    { d: "M7.6 38L11.8 27L16.2 37.8M9.2 34.2L14.6 34", tone: "sub", w: 1.9 },
    { d: "M20.2 14.8L43.8 14L44.2 43.6L20.6 44.2Z", fill: "plum" },
    {
      d: "M27.6 20.6L28 38M27.6 20.6Q36.4 19.8 36 24.8Q35.4 28.6 28 28.8Q38 28.6 37.4 33.4Q36.8 38.4 28 38",
      w: 2.8,
    },
    { d: "M23.8 11.8L22.6 3.4L28 7.2L32 2.2L36.2 7L41.6 3L40.6 11.4Z", fill: "warning", w: 1.8 },
  ]),
  tie: draw("answers-tie", [
    { d: "M3.6 9.4L21 9L21.4 33.6L4 33.8Z", fill: "accent" },
    { d: "M8 28.6L12.4 15L17 28.4M9.6 24.2L15.4 24", w: 2.4 },
    { d: "M26.6 9L44 9.4L44 33.8L26.8 33.6Z", fill: "plum" },
    {
      d: "M32.4 15L32.6 28.4M32.4 15Q38.6 14.6 38.4 18.2Q38 21 32.6 21.2Q39.8 21 39.4 24.8Q39 28.6 32.6 28.4",
      w: 2.4,
    },
    { d: "M2.4 37L45.6 36.8", w: 3 },
    { d: "M24 38.4L18.4 45.2L29.8 45Z", fill: "wood" },
  ]),
};
