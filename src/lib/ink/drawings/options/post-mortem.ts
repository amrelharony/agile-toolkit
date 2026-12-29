import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** A post-mortem on its way out: being written, being read, on the wall; and an action past its day. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const SHEET = "M7.4 6Q18 5 29.4 5.4L37 12.8Q37.8 28 37 44Q22 44.8 7.6 44Q6.6 25 7.4 6Z";

/** Half a page written, the pencil still on it. */
export const DRAFT = draw("report-draft", [
  { d: SHEET, fill: "paper" },
  { d: "M13.4 14.2L26 13.8M13.4 21.6L24 21.4M13.4 29L18 28.8", tone: "sub", w: 2.4 },
  { d: "M40.2 14.6L45 19.4L28 36.4L20.8 38.6L23 31.6Z", fill: "warning", w: 2.4 },
  { d: "M23 31.6L28 36.4", w: 2 },
]);

/** The page under a glass: somebody else is reading it. */
export const REVIEW = draw("report-read", [
  { d: SHEET, fill: "paper" },
  {
    d: "M13.4 14.2L26 13.8M13.4 21.6L18 21.4M13.4 29L16 28.8M13.4 36.4L22 36",
    tone: "sub",
    w: 2.4,
  },
  { d: ring(29, 25.6, 9.6, 9.6, -2.2, 0.3), fill: "accent2", w: 2.6 },
  { d: "M36 33L44 41.4", w: 4.6 },
  { d: "M24.4 24.4Q25 21.4 28 20.8", tone: "paper", w: 2.2 },
]);

/** Pinned up for everybody, with its seal. */
export const PUBLISHED = draw("report-pinned", [
  { d: SHEET, fill: "paper" },
  { d: "M13.4 16.6L30 16.2M13.4 23.4L30.6 23.2M13.4 30.2L22 30", tone: "sub", w: 2.4 },
  { d: ring(22, 6.6, 3.6, 3.6, -2.2, 0.3), fill: "danger", w: 2.2 },
  { d: "M29.4 39.6L27 46L32.4 43.6L36.6 46.2L36.4 39.4Z", fill: "success", w: 2.2 },
  { d: ring(33, 34, 7.6, 7.6, -2.2, 0.3), fill: "success", w: 2.4 },
  { d: "M29.6 34.2L32.2 36.8L36.8 31.2", w: 2.4 },
]);

/** A follow-up still open when its day has gone by. */
export const LATE = draw("action-late", [
  { d: "M5.4 11.6Q18 10.6 33 11L32.8 41.6Q19 42.6 5.8 41.8Q4.8 26 5.4 11.6Z", fill: "paper" },
  {
    d: "M11.4 18.6L17.4 18.4L17.2 24.4L11.6 24.6ZM11.4 30.4L17.4 30.2L17.2 36.2L11.6 36.4Z",
    w: 2.2,
  },
  { d: "M21.4 21.6L27 21.4M21.4 33.4L25 33.2", tone: "sub", w: 2.4 },
  { d: ring(35, 14.6, 9.8, 9.8, -2.2, 0.3), fill: "danger", w: 2.5 },
  { d: "M35 8.6L35.2 14.8L39.4 17.2", w: 2.4 },
  { d: dot(35.1, 14.8), w: 3 },
]);
