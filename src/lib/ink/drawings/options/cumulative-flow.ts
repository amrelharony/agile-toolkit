import { ring, turn } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A work card, its top left corner at (x, y), with a line of writing on it. */
function card(x: number, y: number, w: number, h: number, deg: number, fill: InkTone): InkStroke[] {
  const at = (d: string) => turn(d, deg, x + w / 2, y + h / 2);
  return [
    { d: at(`M${x} ${y + 0.6}L${x + w} ${y}L${x + w - 0.4} ${y + h}L${x + 0.4} ${y + h}Z`), fill },
    { d: at(`M${x + 4} ${y + 6}L${x + w - 4} ${y + 5.8}`), w: 2 },
  ];
}

/** What each figure counts. */

export const ITEMS = draw("flow-items", [
  ...card(16, 5, 25, 30, 10, "paper"),
  ...card(11, 9, 25, 30, 1, "info"),
  ...card(6, 13, 25, 30, -7, "moss"),
  { d: "M11.6 27.4L25 25.8M12.2 32.6L20.6 31.6", w: 2 },
]);

export const WIP = draw("flow-wip", [
  { d: "M9.4 38L8.4 45M38.8 38L39.8 45" },
  ...card(5, 12, 15, 21, -9, "info"),
  ...card(28, 13, 15, 20, 10, "plum"),
  ...card(16, 6, 16, 27, 1, "info"),
  { d: "M20 17L28 16.8M20 22L26 21.8", w: 2 },
  { d: "M3.6 33L44.4 32.6L44.6 38L3.8 38.4Z", fill: "wood" },
]);

export const THROUGHPUT = draw("flow-throughput", [
  { d: "M3.6 43.8L3.8 14Q4.4 4 15 3.8Q25.4 4 26 14L26.2 43.6Z", fill: "wood" },
  { d: "M8.2 43.6L8.4 15.4Q9 8.4 15 8.2Q21 8.4 21.4 15.4L21.6 43.4Z", fill: "ink" },
  { d: "M13 20.4L33.4 19.6L34 36L13.4 36.6Z", fill: "moss" },
  { d: "M18.6 28.2L22.4 31.8L28.8 24", w: 3 },
  { d: "M37 28.2L43.8 28M40.4 23.6L44.6 27.8L40.8 32.4", w: 2.8 },
  { d: "M3.4 44.2L44 43.8", w: 2.4 },
]);

export const LEAD_TIME = draw("flow-lead-time", [
  ...card(6, 17, 20, 18.4, 0, "moss"),
  { d: "M10.4 28.4L19 28.2", w: 2 },
  {
    d: "M6.4 35.8L41.6 35.4Q45 36 44.8 39.8Q44.6 43.6 41.4 43.8L6.6 44.2Q3.2 43.8 3.2 40Q3.2 36.2 6.4 35.8Z",
    fill: "sub",
  },
  { d: ring(9, 40, 1.4), w: 2.4, tone: "paper" },
  { d: ring(24, 39.9, 1.4), w: 2.4, tone: "paper" },
  { d: ring(39, 39.7, 1.4), w: 2.4, tone: "paper" },
  { d: `${ring(33.4, 14.6, 10.4, 10.4, 0, 0)}Z`, fill: "warning" },
  { d: "M33.4 8.4L33.4 14.8L38 17.4", w: 2.6 },
]);

/** Where the counts come from. */

export const SPRINT_BOARD = draw("flow-sprint-board", [
  { d: "M3.6 11.4L40 10.8L40.2 43.4L4 44Z", fill: "paper" },
  { d: "M15.8 11.4L16 43.8M28 11.2L28.2 43.6", w: 2 },
  { d: "M6.6 16L12.8 15.8L13 23.4L6.8 23.6Z", fill: "info" },
  { d: "M6.8 28L13 27.8L13 35.4L7 35.6Z", fill: "info" },
  { d: "M19 16L25.2 15.8L25.4 23.4L19.2 23.6Z", fill: "wood" },
  { d: "M24.6 5.6L44.4 5.2L44.6 26.4L25 26.8Z", fill: "paper" },
  { d: "M24.6 5.6L44.4 5.2L44.6 12.4L24.8 12.8Z", fill: "danger" },
  { d: "M30 3.4L30.2 8M39 3.2L39.2 7.8", w: 2.6 },
  { d: "M29.6 17.4L30 17.4M34.6 17.4L35 17.4M39.6 17.2L40 17.2M29.8 22L30.2 22M34.8 22L35.2 22" },
]);

export const FLOW_BOARD = draw("flow-flow-board", [
  { d: "M4 7.4L44 6.8L44.2 41.2L4.4 41.8Z", fill: "paper" },
  { d: "M17.4 7.4L17.6 41.4M30.8 7.2L31 41.4", w: 2 },
  { d: "M7.6 11.6L14 11.4L14.2 18L7.8 18.2Z", fill: "wood" },
  { d: "M34.4 11.4L40.8 11.2L40.8 17.8L34.6 18Z", fill: "moss" },
  {
    d: "M3.6 26.4Q13 21.4 22 25.6Q28.4 28.4 33.6 26.8L32.8 21.8L44.6 28.4L35.4 37.4L34.6 32.6Q27.4 34.6 20 31.4Q12.4 28 4.2 32.8Z",
    fill: "info",
  },
]);

export const TYPED = draw("flow-typed", [
  { d: "M8 4.6L33.4 4L40.4 11.4L40 43.8L8.4 44.2Z", fill: "paper" },
  { d: "M33.4 4L33.6 11.6L40.4 11.4", w: 2.2 },
  { d: "M13.4 15L13.6 24.4M17.6 14.8L17.8 24.4M21.8 14.8L22 24.4M26 14.6L26 24.2" },
  { d: "M11 22.8L28.6 16.4", w: 2.6 },
  { d: "M13.6 30.4L13.8 39.4M17.8 30.2L18 39.4M22 30.2L22 39.2" },
]);

/** What a column holds. */

export const WAITING = draw("flow-waiting", [
  ...card(5, 21, 26, 21, 3, "paper"),
  ...card(8, 17, 26, 21, -4, "wood"),
  { d: `${ring(34, 13.6, 9.6, 9.6, 0, 0)}Z`, fill: "paper" },
  { d: "M34 8L34 13.8L38 15.8", w: 2.4 },
]);

export const WORKING = draw("flow-working", [
  ...card(5, 12, 30, 28, -3, "info"),
  { d: "M10.6 25.4L26 24.4M11 31L20 30.4", w: 2 },
  { d: "M38.4 8.4L43.6 13.2L27 32.4L20.8 34.6L22 28.2Z", fill: "warning" },
  { d: "M35 12.2L40.2 17", w: 2 },
]);

export const FINISHED = draw("flow-finished", [
  ...card(7, 9, 31, 31, -3, "moss"),
  { d: "M14.6 26.4L21 33L40.6 10.6", w: 4 },
]);
