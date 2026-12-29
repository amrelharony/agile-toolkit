import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a reader might draw in the margin of a guestbook. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

const CUP = draw("guestbook-cup", [
  { d: "M8 19.4L33.4 18.4Q33.6 33.6 28.4 40.4L14 41Q8.4 34 8 19.4Z", fill: "accent3" },
  { d: "M33.2 22.4Q42.6 20.6 42 27.4Q41 33.4 31.6 33.6", w: 2.6 },
  {
    d: "M15.4 13.4Q12.6 9.8 15.8 7Q18 4.6 16.4 3.4M25 13Q22.4 9.6 25.4 6.8Q27.4 4.6 26 3.2",
    tone: "sub",
    w: 2,
  },
  { d: "M5.4 44.4L37.6 43.6", w: 2.6 },
]);

const STAR = draw("guestbook-star", [
  {
    d: "M24.4 4.4L29.6 17.4L43.8 18.2L32.8 27L36.6 41.2L24.2 33.4L12 41.6L15.6 27.4L4.4 18.6L18.6 17.4Z",
    fill: "accent",
  },
]);

const PLANT = draw("guestbook-plant", [
  { d: "M24 29.4Q24.4 18 23.2 9", w: 2.4 },
  { d: "M23.8 20.4Q12.2 21.6 8.6 9.6Q20.6 8.6 23.8 20.4Z", fill: "moss" },
  { d: "M24 24.6Q26 13.4 39.8 12.6Q38 25 24 24.6Z", fill: "moss" },
  { d: "M13.6 29.6L34.6 29L31.6 43.4L17 43.8Z", fill: "wood" },
]);

const FACE = draw("guestbook-face", [
  { d: ring(24, 24, 18.6, 18.2, -2.2, 0.3), fill: "accent3" },
  { d: "M17.6 17.4L17.8 21.6M29.8 17L30 21.2", w: 3 },
  { d: "M14.4 28Q24 39.4 33.8 27.4", w: 2.6 },
]);

export const DOODLES = [CUP, STAR, PLANT, FACE];
