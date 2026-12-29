import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What became of an attack, as the lock it was tried on. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** It still works: the pick is in and the lock has sprung. */
export const PICKED = draw("lock-picked", [
  { d: "M13 22L12.8 14Q13.4 4.6 22 4.6Q30.2 4.8 31 12.4L31.2 14.6", w: 3 },
  {
    d: "M9.4 21.8L32.6 21.4Q35.6 21.6 35.8 24.6L36 39.8Q35.8 43.4 32.4 43.6L9.8 43.8Q6.6 43.6 6.4 40.2L6.4 25Q6.6 22 9.4 21.8Z",
    fill: "danger",
  },
  { d: ring(20.8, 30, 3.4, 3.4, -2.2, 0.3), fill: "paper", w: 2 },
  { d: "M20.8 33.4L20.6 38.4", w: 2.6 },
  { d: "M22 30.4L39.6 34.8", w: 2.6 },
  { d: ring(42.2, 35.6, 2.8, 2.8, -2.6, 0.3), fill: "warning", w: 2 },
]);

/** It still works and it is critical: nothing is left of the lock. */
export const BROKEN = draw("lock-broken", [
  { d: "M12.6 21.6L12.4 13.8Q13 4.8 21.6 4.8Q29.4 5 30.8 11.6", w: 3 },
  {
    d: "M9 21.8L22.4 21.4L18.8 28.4L24.4 33L20 43.8L9.2 43.6Q6 43.2 6 40L6 24.8Q6.2 22 9 21.8Z",
    fill: "danger",
  },
  {
    d: "M28.4 23.4L39.8 26.6Q42.4 27.6 41.8 30.4L38.4 43.2Q37.2 45.4 34.4 44.8L26 43L30.2 33.6L25.2 29.4Z",
    fill: "danger",
  },
  { d: "M35.6 19.8L39 14.6M39.8 22L44.6 19.4M33 17L33.4 12", tone: "sub", w: 1.7 },
]);

/** It worked once and is fixed: shut again, with a plaster over the hole. */
export const MENDED = draw("lock-mended", [
  { d: "M14.6 22L14.4 14.2Q15 5 23.8 5Q32.8 5.2 33.2 14L33.4 21.8", w: 3 },
  {
    d: "M10.8 21.8L37 21.4Q40.2 21.6 40.4 24.6L40.6 39.8Q40.4 43.4 37 43.6L11.2 43.8Q7.8 43.6 7.6 40.2L7.6 25Q7.8 22 10.8 21.8Z",
    fill: "success",
  },
  {
    d: "M12.6 34.4L32 25.4Q35.4 24.6 36.4 27.4Q36.8 30 34.4 31L15.4 39.8Q12.4 40.6 11.4 38Q10.8 35.6 12.6 34.4Z",
    fill: "paper",
    w: 2,
  },
  { d: "M20.6 31L23.6 36.2M27.2 28L29.8 33.2", w: 1.6 },
  { d: dot(25, 32.2), w: 2.4 },
]);

/** It never got through: the lock is shut, behind a shield. */
export const SHIELDED = draw("lock-shielded", [
  {
    d: "M24 3.4Q32.4 8.4 42.6 8.6Q44 30.4 24.2 45Q4.2 30.8 5.4 8.8Q15.8 8.4 24 3.4Z",
    fill: "info",
  },
  { d: "M18.4 21.6L18.4 18Q18.8 12.4 24 12.4Q29.4 12.4 29.6 18L29.6 21.4", w: 2.4 },
  {
    d: "M16 21.8L32 21.4Q33.6 21.6 33.6 23.2L33.4 33.4Q33.2 35 31.6 35L16.4 35.2Q14.6 35 14.6 33.4L14.4 23.4Q14.6 21.8 16 21.8Z",
    fill: "paper",
  },
  { d: `${dot(24, 26.8)}M24 27L24 30.6`, w: 2.8 },
]);
