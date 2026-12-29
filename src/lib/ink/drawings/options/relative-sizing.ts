import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Two ways to sort the cards, and what a card carries on the board. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** Silent sort: a finger to the lips. */
export const FINGER_ON_LIPS = draw("finger-on-lips", [
  { d: ring(21.4, 21, 16.6, 17, -2, 0.3), fill: "accent" },
  { d: "M13.2 16.4Q15 14.6 16.8 16.2M25.4 16Q27.2 14.4 29 15.8", w: 2.4 },
  { d: "M14.4 28.6Q21.4 25.8 28.8 28.2", tone: "danger", w: 2.8 },
  {
    d: "M18.4 21Q21.2 17.6 24 20.8L24.6 32.2L33.6 33.4Q37.4 34.6 36.8 38.4L35.6 45L17.4 45L15.2 38.4Q14.6 34.4 18 32.8Z",
    fill: "paper",
  },
  { d: "M24.6 32.2L24.4 37M29.2 33L29 37", w: 1.8 },
]);

/** Anchor and deal: one card stands fast, the rest are dealt round it. */
export const ANCHOR_AND_CARDS = draw("anchor-and-cards", [
  { d: "M4.4 20.4L14 16.6L20.4 32L10.8 35.8Z", fill: "accent2" },
  { d: "M43.6 20.4L34 16.6L27.6 32L37.2 35.8Z", fill: "accent2" },
  { d: "M13.6 5L34.6 4.6L35 43.2L14 43.6Z", fill: "paper" },
  { d: ring(24.2, 12.4, 3, 3, -2, 0.3), w: 2.2 },
  { d: "M24.2 15.6L24.2 36.4M18.8 20L29.6 19.8", w: 2.6 },
  { d: "M16.8 28.2Q17.6 36 24.2 36.6Q30.8 36 31.8 28", tone: "accent", w: 3 },
  { d: "M14.8 31.4L16.8 27.8L20 30.2M28.8 30.2L31.8 27.8L33.8 31.2", tone: "accent", w: 2 },
]);

/** The story everything else is sized against. */
export const ANCHOR = draw("anchor", [
  { d: ring(24, 9.2, 5, 5, -2, 0.3), fill: "accent" },
  { d: "M24 14.4L24.2 42M14 20.4L34.2 20", w: 4 },
  { d: "M8.4 28Q10 41.4 24.2 42.4Q38.2 41.4 39.8 27.8", w: 4 },
  { d: "M4.6 33.2L8.4 27L14.4 31.4M33.6 31.2L39.8 27L43.4 33", w: 3.2 },
]);

const NEAR =
  "M3.6 11.4Q4.4 5.6 10.4 5L23.6 5Q29.4 5.6 29.6 11.4L29.4 18.8Q28.8 24.2 23.4 24.8L17.6 24.8L9.6 33L9.8 24.6Q4.2 24 3.8 18.8Z";

/** Talk about it: two people, both with something to say. */
export const TWO_BALLOONS = draw("two-balloons", [
  {
    d: "M20 14.6Q21 9.8 27 9.4L39 9.2Q44.6 10 44.4 16L44 25.4Q43.4 30.6 38.6 31L38.8 39.4L30.8 31.2L26 31.2Q20.4 30.6 20 25Z",
    fill: "accent2",
  },
  { d: NEAR, fill: "paper" },
  { d: NEAR, fill: "warning" },
  { d: "M9.6 12.2L23.2 11.8M9.8 17.8L18.6 17.6", w: 2.2 },
]);
