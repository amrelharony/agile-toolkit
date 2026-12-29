import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** An RFC's page as it goes round: being written, being talked over, decided, taken back; and waiting. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const PAGE =
  "M5.4 5.2Q15 4.2 25.4 4.6L32.6 11.6Q33.4 27 32.8 43.4Q19 44.4 5.6 43.6Q4.6 24 5.4 5.2Z";

/** Asking something, with the pencil still on it. */
export const PROPOSED = draw("rfc-proposed", [
  { d: PAGE, fill: "paper" },
  {
    d: `M14.2 14.8Q14.6 9.6 19.2 9.8Q24 10.2 23.4 14.4Q22.8 17.4 19.4 18.4L19.2 20.4${dot(19.1, 25.2)}`,
    w: 2.6,
  },
  { d: "M10.6 32L22 31.6M10.6 37.8L17.6 37.6", tone: "sub", w: 2.2 },
  { d: "M40.4 13.4L45 18.4L29.2 34.8L22.6 37L24.4 30.2Z", fill: "warning", w: 2.3 },
  { d: "M24.4 30.2L29.2 34.8", w: 2 },
]);

/** Two people talking over the page. */
export const TALKED_OVER = draw("rfc-talked-over", [
  { d: PAGE, fill: "paper" },
  {
    d: "M10.8 12L20 11.8M10.8 18.4L17 18.2M10.8 31.6L16 31.4M10.8 37.8L24 37.4",
    tone: "sub",
    w: 2.2,
  },
  {
    d: "M22.4 8.4Q33 7 44.2 8.2Q45.6 14 44.4 19.8L38.6 20.2L41.4 25.4L33 20.4L22.6 20Q21 14 22.4 8.4Z",
    fill: "accent2",
    w: 2.2,
  },
  { d: `${dot(28, 14.2)}${dot(33.2, 14.2)}${dot(38.4, 14.2)}`, w: 2.8 },
  {
    d: "M19.8 25.4Q29 24 39.6 25.2Q41 30.2 39.8 35.2L30.4 35.6L24 41L25 35.6L20 35.2Q18.4 30.2 19.8 25.4Z",
    fill: "warning",
    w: 2.2,
  },
  { d: "M24.6 30.4L34.8 30.2", w: 2.2 },
]);

/** The page with the mark of a decision on it. */
export const DECIDED = draw("rfc-decided", [
  { d: PAGE, fill: "paper" },
  { d: "M10.8 12.2L21 11.8M10.8 18.4L26.6 18M10.8 37.8L15.4 37.6", tone: "sub", w: 2.2 },
  { d: ring(31, 31, 13, 12.6, -2.2, 0.34), fill: "success", w: 2.8 },
  { d: "M24.6 31.4L29.4 36.2L38 25.6", w: 3.6 },
]);

/** Taken back: struck through, corner to corner. */
export const WITHDRAWN = draw("rfc-withdrawn", [
  {
    d: "M9.4 5.2Q19 4.2 31.4 4.6L38.6 11.6Q39.4 27 38.8 43.4Q24 44.4 9.6 43.6Q8.6 24 9.4 5.2Z",
    fill: "paper",
  },
  { d: "M15 13.4L26 13M15 20.4L32.6 20M15 27.4L32.4 27.2M15 34.6L25 34.4", tone: "sub", w: 2.2 },
  { d: "M12.4 9.6L35.8 39.4M35.4 9.8L12.2 39.2", tone: "danger", w: 3.8 },
]);

/** The page and the sand running beside it. */
export const HOW_LONG = draw("rfc-how-long", [
  { d: PAGE, fill: "paper" },
  {
    d: "M10.8 12.2L20.4 11.8M10.8 18.6L17.8 18.4M10.8 25L16 24.8M10.8 31.4L16.6 31.2",
    tone: "sub",
    w: 2.2,
  },
  {
    d: "M23.6 17.6L41.8 17.4Q42 25 34.4 30Q42 35.4 41.8 43L23.8 43Q23.6 35.2 31 30Q23.8 25 23.6 17.6Z",
    fill: "paper",
  },
  { d: "M26.4 22.4L39 22.2Q37.6 26.2 32.8 29.6Q28 26.4 26.4 22.4Z", fill: "warning", w: 1.8 },
  { d: "M26.8 41.6Q28.6 37 32.8 36.2Q37 37 38.8 41.6Z", fill: "warning", w: 1.8 },
  { d: "M21.4 17.2L44 16.8M21.6 43.6L44 43.2", w: 3.2 },
]);
