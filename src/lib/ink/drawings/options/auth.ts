import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The five roles somebody can pick, each by what is in its hands. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A whistle on its cord. */
const SCRUM_MASTER = draw("role-scrum-master", [
  { d: "M30.6 17.4Q34 5.4 23.4 4.4Q10.8 4.4 11.6 13.4", w: 1.9, tone: "sub" },
  {
    d: "M20 17.6L44.6 16.8L44.8 26L33.6 27.2Q33.2 41.6 19.4 42.4Q5 41.4 4.4 29Q5 17.6 20 17.6Z",
    fill: "danger",
  },
  { d: ring(19, 29.6, 6.2, 6.2, -2, 0.3), fill: "paper" },
  { d: "M31 17.4L31.2 22.4L37.4 22", w: 2 },
  { d: "M38.4 9.8L40.4 5.4M43 12.4L46 9.8", tone: "sub", w: 1.8 },
]);

/** The backlog in order, a flag at its first line. */
const PRODUCT_OWNER = draw("role-product-owner", [
  { d: "M4.4 8.8L32.6 8L33.4 43.6L4.8 44.2Z", fill: "paper" },
  { d: "M8.8 14.6L28.4 14L28.6 21.4L9 21.8Z", fill: "warning", w: 2 },
  { d: "M9 26L28.6 25.6L28.8 32L9.2 32.4Z", fill: "accent2", w: 2 },
  { d: "M9.4 37.8L22 37.6", w: 2 },
  { d: "M34 20.8L33.6 3.4", w: 2.4 },
  { d: "M33.8 4.2L45.6 7.4L34 11.8Z", fill: "danger" },
]);

/** A laptop with lines of code on it. */
const DEVELOPER = draw("role-developer", [
  { d: "M8.4 7.4L39.8 6.8L40.2 31.4L8.2 31.8Z", fill: "accent2" },
  { d: "M12 11L36.2 10.6L36.4 27.8L12 28.2Z", fill: "paper", w: 1.8 },
  { d: "M18.6 15.2L15 19.4L18.8 23.4M29.4 15L33.2 19.2L29.6 23.2M25.6 14.4L22.6 24", w: 2.2 },
  { d: "M8.2 31.8L40.2 31.4L45.4 40.6L2.8 41.2Z", fill: "sub" },
  { d: "M19.6 37.4L28.6 37.2", w: 2 },
]);

/** A glass held over a bug. */
const TESTER = draw("role-tester", [
  { d: "M31.4 31.2L42.8 43", w: 5 },
  { d: ring(19.8, 19.6, 16, 16, -2.2, 0.3), fill: "paper" },
  {
    d: "M10.8 14.2L14.8 16.6M10 21.4L14.2 21M11.6 28L15.4 25.2M28.8 14L24.8 16.6M29.6 21.2L25.4 21M28.2 27.8L24.4 25.2",
    w: 2,
  },
  { d: ring(19.8, 21.4, 5.8, 7.4, -2, 0.2), fill: "danger" },
  { d: "M15.8 14.6Q16.4 10.6 19.8 10.6Q23.2 10.6 23.8 14.6Z", fill: "ink", w: 1.8 },
  { d: "M19.8 15.4L19.8 28.2", w: 1.8 },
]);

/** Two eyes over the top of a chart. */
const STAKEHOLDER = draw("role-stakeholder", [
  { d: ring(15.4, 12.6, 8.4, 9, -2.2, 0.3), fill: "paper" },
  { d: ring(32.8, 12.4, 8.4, 9, -1.6, 0.3), fill: "paper" },
  { d: `${dot(16.8, 13.6)}${dot(34.2, 13.4)}`, w: 5.4 },
  { d: "M3.6 18.4L44.2 17.8L44.8 43.6L3.4 44.2Z", fill: "warning" },
  { d: "M9.4 38.6L18.2 31.4L25.8 34L37.8 23.6M31.4 23.4L38.2 23.2L38.4 29.8", w: 2.6 },
]);

export const ROLE_ART = {
  scrum_master: SCRUM_MASTER,
  product_owner: PRODUCT_OWNER,
  developer: DEVELOPER,
  tester: TESTER,
  stakeholder: STAKEHOLDER,
} as const;
