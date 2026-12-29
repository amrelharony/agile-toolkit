import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The four parts of a module, the 4Cs, and the break between two modules. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Connections: two people who find out what the other already knows. */
const TWO_LINKED = draw("two-linked", [
  { d: "M12.6 13.4Q23.6 1.6 35 12.8", w: 2.6 },
  { d: "M12 7.2L12.2 13.8L18.6 13.6M36 6.4L35.4 13.2L29 13", w: 2.4 },
  ...person(12, 24.8, 1.2, "accent2", 2.4),
  ...person(36, 24.6, 1.2, "wood", 2.4),
]);

/** Concepts: the open book. */
const OPEN_BOOK = draw("open-book", [
  { d: "M3.6 38.8Q14 35.8 24 41.4Q34.2 35.6 44.4 38.4", w: 3 },
  { d: "M4.4 10.6Q15.6 6.4 24 12.6L24.2 38.4Q14.4 32.6 4 35.8Z", fill: "paper" },
  { d: "M43.8 10.2Q32.6 6.2 24 12.6L24.2 38.4Q34 32.4 44.2 35.4Z", fill: "accent3" },
  { d: "M9.4 16.6Q14.6 15 19 17.4M9.4 22.6Q14.6 21 19 23.4M9.4 28.4Q14 27 17.4 28.6", w: 1.9 },
  { d: "M29.6 27.4L33.6 17.4L38.6 26.6Z", fill: "warning", w: 2 },
]);

/** Concrete practice: they do it themselves, hammer in hand. */
const HAMMER = draw("hammer-and-nail", [
  { d: "M3.6 35.6L44.4 34.8L44.6 42.4L3.8 43.2Z", fill: "wood" },
  { d: "M12.6 27L12.8 35.4M8.4 27L16.8 26.8", w: 2.8 },
  { d: "M19.6 14L43 26.6L40.8 30.8L17.4 18.2Z", fill: "warning" },
  { d: "M17.4 3.6L25.2 7.8L16.4 24.4L8.6 20.2Z", fill: "danger" },
  { d: "M4 23.4L6 25.6M3.4 30.4L6.4 30.6M20.4 30.4L23.4 29.4", tone: "sub", w: 1.8 },
]);

/** Conclusions: tied up, to take away. */
const PARCEL = draw("parcel", [
  { d: "M5.4 17.8L42.6 17.2L43 43L5.8 43.6Z", fill: "wood" },
  { d: "M20.6 17.6L27.6 17.4L27.8 43.2L20.8 43.4Z", fill: "danger", w: 2 },
  { d: "M5.6 27.4L20.6 27.2M27.8 27L42.8 26.8M5.6 33L20.6 32.8M27.8 32.6L42.8 32.4", w: 1.9 },
  { d: "M24 17.4Q13 17.6 11.6 11Q12.4 4.4 18 6Q23 8.6 24 17.4Z", fill: "danger", w: 2.2 },
  { d: "M24.2 17.4Q35.2 17 36.6 10.4Q35.6 4 30.2 5.8Q25.2 8.4 24.2 17.4Z", fill: "danger", w: 2.2 },
]);

export const FOUR_C_ART = {
  connections: TWO_LINKED,
  concepts: OPEN_BOOK,
  practice: HAMMER,
  conclusions: PARCEL,
} as const;

/** A break: a cup, steaming. */
export const BREAK_CUP = draw("break-cup", [
  { d: "M5.4 41.6Q20 44.6 36.4 41.2", w: 2.6 },
  { d: "M33.4 21.8Q44 20.4 43 28Q41.4 35 31.6 34.2", w: 3 },
  { d: "M7 18.6L34.4 18.2Q34.8 32.6 27.6 38.4L14.2 38.6Q7 32.8 7 18.6Z", fill: "accent2" },
  { d: ring(20.8, 18.6, 13.6, 3.6, -2.8, 0.2), fill: "wood", w: 2 },
  {
    d: "M14.6 11.4Q11.8 8.4 14.6 4.4M21.2 11Q18.4 7.8 21.2 3.6M27.8 11.2Q25 8.2 27.8 4.2",
    tone: "sub",
    w: 1.9,
  },
]);
