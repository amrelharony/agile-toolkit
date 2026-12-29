import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The four phases of a premortem: what happens to a slip in each. */

/** A reason it failed, being written down. */
export const WRITE = draw("write", [
  { d: "M4.8 8.8L33.6 7L35.2 38.2L27.4 44.2L6.4 43.6Z", fill: "plum" },
  { d: "M10.4 14.4L17.6 21.8M17.8 14L10 22", tone: "danger", w: 3.2 },
  { d: "M11 30.4L20.4 29.8", tone: "sub", w: 1.8 },
  { d: "M20.8 34.8L38.6 11.4L45 16.2L27.2 39.4L19.2 42Z", fill: "warning" },
  { d: "M20.8 34.8L27.2 39.4M35.2 15.8L41.6 20.6", w: 1.8 },
]);

/** The same reason three times over, clipped into one. */
export const GROUP = draw("group", [
  { d: "M16.4 5.2L44.6 11L39.4 38.4L11.4 32.8Z", fill: "plum" },
  { d: "M10.6 9L40.2 9.4L39.8 38.6L10.2 38Z", fill: "paper" },
  { d: "M4.8 13.8L33.8 11.2L36 40.6L27.8 45L7 44.4Z", fill: "plum" },
  { d: "M12.6 27.4L28.2 26.2M13 34L23.6 33.2", tone: "sub", w: 1.8 },
  {
    d: "M12.2 18.6L11.8 7.6Q12 3.4 15.6 3.4Q19.2 3.6 19.4 7.6L19.8 20.4Q19.6 23.4 17.2 23.4Q14.8 23.2 14.8 20.4L14.6 9.6",
    w: 2.2,
  },
]);

/** The dots people stick on it. */
export const VOTE = draw("vote", [
  { d: "M5.6 7L41.8 5L43.6 34.4L34.8 43L7.6 43.4Z", fill: "paper" },
  { d: "M43.6 34.4L35.2 34.8L34.8 43", w: 1.8 },
  { d: "M12.6 14.2L35 12.8", tone: "sub", w: 1.8 },
  { d: ring(14, 24.6, 4.4, 4.4, -2.2, 0.3), fill: "danger" },
  { d: ring(25.6, 23.4, 4.4, 4.4, -1.6, 0.3), fill: "danger" },
  { d: ring(36.4, 21.8, 4.3, 4.4, -2.8, 0.3), fill: "danger" },
  { d: ring(17.6, 35.8, 4.4, 4.4, -2.6, 0.3), fill: "danger" },
]);

/** What keeps the rain off. */
export const ACT = draw("act", [
  { d: "M24.2 24L24.4 39.6Q24.6 44.6 28.6 44.4Q32.4 43.8 32 39.6", w: 3 },
  {
    d: "M4 26.4Q5.4 9.6 24 8.6Q42.6 9.4 44 26.2Q38.8 21.4 34 26Q29 21.2 24.2 26Q19 21.2 14 26.2Q9.2 21.6 4 26.4Z",
    fill: "accent",
  },
  { d: "M24 8.8Q15 15 14 26M24 8.8Q33 15 34 25.8M24 4.6L24 8.6", w: 1.8 },
  {
    d: "M12.4 3.4L10 9M5.8 8.2L3.6 13.4M35.8 3.2L38.2 8.8M42.4 8L44.6 13.2M7 34L5.2 38.4M41.4 34L43.2 38.4",
    tone: "info",
    w: 2.4,
  },
]);

/** The picture that goes with the story: she is going down by the stern. */
export const SINKING = draw("sinking", [
  { d: "M20 9.4Q14.4 8.6 15.2 4.6M12.8 12.4Q7.6 12.4 7.4 8.4", tone: "sub", w: 2 },
  { d: "M18.2 19.9L14.3 13.9L17.6 11.7L21.6 17.6Z", fill: "warning" },
  { d: "M23 16.6L19 10.7L22.3 8.5L26.4 14.4Z", fill: "warning" },
  { d: "M19.6 26.4L16.4 21L27.8 13.2L31.4 18.4Z", fill: "paper" },
  { d: "M6 36L43.4 9.6Q42.4 18.2 37.8 23.4L14 42Z", fill: "danger" },
  { d: "M9.6 38.2L40.8 15.8", tone: "paper", w: 2 },
  {
    d: "M3 33.6Q7.6 30.8 12.2 33.6Q16.8 36.4 21.4 33.6Q26 30.8 30.6 33.6Q35.2 36.4 39.8 33.6Q42.4 32 45 33L45 45L3.2 44.8Z",
    fill: "info",
  },
  { d: "M8 39.6Q11 37.8 14 39.6M24.4 40.4Q27.6 38.6 30.6 40.4M36.4 39Q39 37.6 41.4 39", w: 1.6 },
]);
