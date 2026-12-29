import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** A wall room: how its posts show, and what a score of one to four says of an idea. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Posts wait behind a drawn curtain; one corner shows. */
export const POSTS_HIDDEN = draw("posts-hidden", [
  { d: "M24.6 27.6L38.8 28.8L37.4 44.4L23.2 43.2Z", fill: "warning" },
  {
    d: "M7.4 7.6L23.8 7.4Q24.6 22 24.2 38.6Q20.8 41.4 17.2 38.8Q13.4 41.6 10 38.8Q8.2 40.4 5.8 39.4Q8 24 7.4 7.6Z",
    fill: "danger",
  },
  {
    d: "M23.8 7.4L40.4 7.2Q40 23.6 42.4 38.8Q39.8 40.2 38 38.4Q34.6 41.2 31 38.6Q27.6 41 24.2 38.6Q24.6 22 23.8 7.4Z",
    fill: "danger",
  },
  {
    d: "M12.8 10Q13.6 24 12.4 35.4M18.4 10Q18.8 24 18.6 35.4M29.4 9.8Q29 24 30 35.2M35 9.8Q35 24 36.4 35",
    w: 1.6,
  },
  { d: "M3.6 6.6L44.4 6.2", w: 3 },
  { d: `${dot(3.6, 6.6)}${dot(44.4, 6.2)}`, w: 5 },
]);

/** Posts go up as they come: one is still on its way. */
export const POSTS_LIVE = draw("posts-live", [
  { d: "M3.6 13.4L44.2 12.6L44.6 43.6L4 44.4Z", fill: "wood" },
  { d: "M8.4 18.4L20.4 17.8L20.8 28.6L8.8 29.2Z", fill: "paper", w: 1.9 },
  { d: "M9.4 32.6L20.6 32.2L20.8 40L9.6 40.4Z", fill: "info", w: 1.9 },
  { d: "M11.4 22L17.4 21.8M11.6 25.4L15.4 25.2", tone: "sub", w: 1.6 },
  { d: "M24.4 12.4L38.6 9.2L41.6 23L27.4 26.2Z", fill: "warning" },
  { d: "M28.8 15.6L36.2 14M29.8 20L34.4 19", w: 1.8 },
  { d: "M27.4 6.4L26.8 3.4M32.6 5.2L32.4 3M37.6 4.6L38 3", tone: "sub", w: 1.6 },
]);

/** "Leave it": into the bin. */
export const SCORE_BIN = draw("score-bin", [
  { d: "M20 9.4L22.4 4.4L28 3.6L31.4 7L29.6 12L23.8 12.8Z", fill: "paper", w: 2 },
  { d: "M22.4 4.4L25 8.4L31.4 7M25 8.4L23.8 12.8", tone: "sub", w: 1.4 },
  { d: "M10.4 20.2L37.8 19.6L34.8 43.8L13.8 44.2Z", fill: "info" },
  { d: "M7.4 16.4L40.6 15.8L40.8 20L7.6 20.6Z", fill: "info" },
  { d: "M17.8 25L19.2 39.4M24.2 24.8L24.4 39.4M30.6 24.6L29.4 39.2", w: 1.9 },
]);

/** "A little": not sure about it. */
export const SCORE_DOUBT = draw("score-doubt", [
  { d: ring(24, 24.4, 18.6, 18.2, -2.2, 0.34), fill: "warning" },
  { d: `${dot(17.4, 23.4)}${dot(30.6, 22.4)}`, w: 4 },
  { d: "M12.6 19.4L21 19.8M26 13.4Q30.4 9.6 35 14", w: 2.4 },
  { d: "M17.6 34.4Q22 31.8 25.4 32.4Q29 32.8 32 30.4", w: 2.4 },
]);

/** "Worth a look": the note under a glass. */
export const SCORE_LOOK = draw("score-look", [
  { d: "M4.6 6.4L30.4 4.6L32.4 33.4L6.6 35.2Z", fill: "warning" },
  { d: "M10 13L25 12M10.6 19L16 18.6", w: 2 },
  { d: "M35 33.4L43.4 42.2", w: 5 },
  { d: ring(27.6, 25.6, 10.4, 10.4, -2.2, 0.3), fill: "paper", w: 2.6 },
  { d: "M21.6 23.4L33.4 22.6M22.2 28.6L31.6 28", w: 2.6 },
]);
