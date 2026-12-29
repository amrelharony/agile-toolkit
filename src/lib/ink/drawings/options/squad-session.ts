import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The session's three steps, by the id of the step: read, discuss, agree actions. */
export const STEP_ART: Record<string, InkDrawing> = {
  /** The comic open on its story: a wide panel and two small ones on each side. */
  read: draw("read-the-story", [
    { d: "M3.4 13.6L3.8 41Q14 38.4 24 42.6Q34 38.4 44.4 40.8L44.6 13.4Z", fill: "accent" },
    { d: "M24 12.4Q15.6 7.6 5.8 9.8L6 36.8Q16 34.8 24 39.2Z", fill: "paper" },
    { d: "M24 12.4Q32.6 7.6 42.2 9.6L42.2 36.6Q32.2 34.8 24 39.2Z", fill: "paper" },
    { d: "M9 13.4Q15 12.4 20.6 14.8L20.6 23.2Q15 21.2 9 22Z", fill: "warning", w: 1.6 },
    {
      d: "M9 25.6Q11.6 25.2 13.2 25.4L13.2 32.6Q11 32.4 9 32.6ZM16.4 25.8Q18.6 26.2 20.6 27L20.6 34.2Q18.6 33.4 16.4 33Z",
      w: 1.6,
    },
    {
      d: "M27.4 14.8Q29.4 13.8 31.4 13.4L31.4 20.8Q29.4 21.4 27.4 22.4ZM34.8 13Q37 12.6 39 12.8L39 20.2Q37 20 34.8 20.2Z",
      w: 1.6,
    },
    { d: "M27.4 26Q33 23.2 39 23.8L39 32.4Q33 31.8 27.4 34.4Z", fill: "plum", w: 1.6 },
  ]),
  /** Somebody asks it, somebody answers. */
  discuss: draw("discuss-its-question", [
    { d: "M22 20.6L45 21L44.6 36.8L40.6 37L41 43.4L33.8 37L22.2 36.8Z", fill: "accent2" },
    { d: "M3.4 4.4L29.4 4L29.2 25.6L14.8 25.8L7.6 32.4L8 25.8L3.6 25.6Z", fill: "paper" },
    { d: "M12.2 11.6Q12.8 7.8 16.6 8Q20.6 8.4 20.2 12Q19.6 14.6 16.4 15.4L16.2 17.6", w: 2.6 },
    { d: dot(16, 21.6), w: 3.4 },
    { d: "M33 27L40.4 27.2M27 31.8L38.4 32", w: 1.8 },
  ]),
  /** Two lines agreed and ticked, a third being written. */
  actions: draw("agree-actions", [
    { d: "M6 5.6L34.6 4.6L35.4 42.2L6.6 43Z", fill: "paper" },
    {
      d: "M10.6 11L16.4 10.8L16.6 16.6L10.8 16.8ZM10.8 21.6L16.6 21.4L16.8 27.2L11 27.4ZM11 32.2L16.8 32L17 37.8L11.2 38Z",
      w: 1.6,
    },
    { d: "M11.6 13.4L13.8 15.6L18.8 8.6M11.8 24L14 26.2L19 19.2", tone: "success", w: 2.8 },
    { d: "M21.2 14L30.4 13.6M21.4 24.6L28 24.4M21.4 35.4L24.6 35.2", tone: "sub", w: 1.8 },
    { d: "M26.8 35.6L28.4 29.2L40.6 14.2L45 17.8L32.8 32.8Z", fill: "warning" },
    { d: "M28.4 29.2L32.8 32.8M37.8 17.6L42.2 21.2", w: 1.6 },
  ]),
};
