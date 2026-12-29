import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/**
 * The six hats, each a hat of its own shape, so its colour is never the only
 * sign of which one it is. They all sit on the same head: the opening is about
 * 24 units wide, round x = 24 and y = 34, which is where HEAD wears them.
 *
 * White and Black are painted in `paper`, with their inner lines in `sub`:
 * hat-picture.tsx keeps that paper white for the one and black for the other,
 * and those lines light on dark or dark on light, in every theme.
 */
export const HAT_ART = {
  /** Facts: a plain cap. */
  white: draw("white-hat", [
    { d: "M9.4 34Q7.4 11.8 23.4 11.2Q38 11.6 37.4 33.4Q23 30.6 9.4 34Z", fill: "paper" },
    { d: "M23.4 11.4Q16.8 19 18 31.6M23.6 11.4Q30.6 19 30.8 31.4", tone: "sub", w: 1.6 },
    { d: "M21.4 32.2Q35.6 29.4 45 35.2Q44.4 38.6 39.8 38.2Q31 35.2 21.8 36.4Z", fill: "paper" },
    { d: "M24.6 34.2Q35 32.4 41.8 36", tone: "sub", w: 1.4 },
    { d: dot(23.2, 10), w: 4.4 },
  ]),
  /** Feelings: a warm woollen hat with a bobble. */
  red: draw("red-hat", [
    { d: "M11 29Q10.2 13.6 24 13.2Q37.8 13.6 37.2 28.8Q24 26.4 11 29Z", fill: "danger" },
    {
      d: "M12.4 23.4L16.4 19.4L20.2 23.2L24.2 19L28 23.2L31.8 19.4L35.8 23.2",
      tone: "sub",
      w: 1.6,
    },
    { d: "M8.8 29Q24 26.4 39.4 28.8L39.6 37.4Q24 35.2 8.6 37.6Z", fill: "danger" },
    { d: "M15 28.6L15 36M21 27.8L21 35.4M27 27.8L27.2 35.4M33.2 28.2L33.4 35.8", w: 1.6 },
    { d: ring(24, 8.6, 5.2, 4.9, -2.2, 0.3), fill: "danger" },
  ]),
  /** Risks: a bowler. */
  black: draw("black-hat", [
    { d: "M12.6 32.6Q10.8 11.6 24.2 11.2Q37.4 11.6 35.6 32.4Z", fill: "paper" },
    { d: "M12.6 27.2Q24 29.8 35.8 27L35.8 32.8Q24 35 12.6 32.8Z", fill: "sub", w: 1.8 },
    {
      d: "M3.8 29.6Q8.8 33.2 24 33.4Q39.8 33.2 44.2 29.4Q45.4 38.6 24 39Q2.8 38.6 3.8 29.6Z",
      fill: "paper",
    },
    { d: "M20 15.4Q16.8 17.8 16.4 22.4M8 34.6Q13 36.2 19 36.4", tone: "sub", w: 1.8 },
  ]),
  /** Benefits: a straw boater for a sunny day. */
  yellow: draw("yellow-hat", [
    { d: ring(24, 33, 21, 6, -2.6, 0.3), fill: "warning" },
    { d: "M12.2 32.4L13.2 18.6Q24 15.6 35 18.4L35.8 32.2Q24 35.4 12.2 32.4Z", fill: "warning" },
    { d: "M12.8 25.8Q24 28.8 35.6 25.6L35.8 32.2Q24 35.4 12.2 32.4Z", fill: "wood" },
    { d: "M17 21.8L20 23.6M22.8 20.6L25.8 22.6M28.8 21.4L31.8 23.2", tone: "sub", w: 1.6 },
    { d: "M6.4 33.2L9 35M38.8 35L41.4 33.2M21.6 37L24.6 37.2", tone: "sub", w: 1.6 },
  ]),
  /** New ideas: a cap with a fresh leaf in it. */
  green: draw("green-hat", [
    { d: "M7.6 31.4Q12.6 17 25.4 11.6Q36.6 14.6 39.4 31Q24 34.6 7.6 31.4Z", fill: "success" },
    { d: "M3.6 33.8Q14 25.6 28.6 26.6Q39 27.6 44.8 35.4Q23.4 40.8 3.6 33.8Z", fill: "success" },
    { d: "M29.8 29.2Q24.4 14 38.6 3.8Q45.2 17.2 33 29.4Z", fill: "moss" },
    { d: "M31.6 30.2Q32.4 18.6 37.4 9.6M33 21.4L36.8 18.6", w: 1.6 },
  ]),
  /** Process: the conductor's cap. */
  blue: draw("blue-hat", [
    {
      d: "M6.4 18.6Q9.4 9.6 24 9.4Q38.8 9.6 41.6 18.4Q39.4 24.6 36.4 27Q24 24 11.6 27.2Q8.6 24.8 6.4 18.6Z",
      fill: "accent2",
    },
    { d: "M11.6 27Q24 23.8 36.6 26.8L36.6 33.2Q24 30.2 11.6 33.4Z", fill: "warning" },
    { d: "M11.4 33.4Q24 30 36.8 33.2Q37.6 39.4 24 40Q10.4 39.6 11.4 33.4Z", fill: "accent2" },
    { d: ring(24, 18.4, 3.6, 3.6, -2.2, 0.3), fill: "warning", w: 1.8 },
  ]),
};

/** Whoever wears the hat, from the crown it hides to the shoulders. */
export const HEAD = draw("hat-wearer", [
  { d: "M4.4 44.8Q6.6 36.6 18.6 35L29.6 34.8Q41.4 36.6 43.6 44.6", fill: "paper", cut: true },
  { d: "M12.6 13.6Q11.8 34.8 24 35.2Q36 34.8 35.4 13.4Z", fill: "paper", cut: true },
  { d: `${dot(21.4, 25)}${dot(30, 24.8)}`, w: 3 },
  { d: "M22.4 30.4Q25.8 32 29 30", w: 1.8 },
]);
