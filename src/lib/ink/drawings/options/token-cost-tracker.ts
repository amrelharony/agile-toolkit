import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Tokens are paid for: spend is coins, and the monthly budget is the purse they come out of. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const GROUND: InkStroke = { d: "M3 44.2Q24 45.4 45 44", tone: "sub", w: 1.6 };

/** A coin seen from the side, lying on the one below it. */
const coin = (x: number, y: number, lean = 0) =>
  `M${x} ${y}L${x + 11.4} ${y - 0.3 + lean}Q${x + 13} ${y + 2.6} ${x + 11.6} ${y + 5.4 + lean}L${x + 0.2} ${y + 5.8}Q${x - 1.4} ${y + 2.8} ${x} ${y}Z`;

/** All of it: three piles. */
export const COIN_PILES = draw("coin-piles", [
  { d: `${coin(4.4, 38)}${coin(5.2, 32.2)}`, fill: "warning", w: 2.2 },
  {
    d: `${coin(18, 38)}${coin(17.2, 32.2)}${coin(18.4, 26.4)}${coin(17.4, 20.6)}${coin(18.2, 14.8, 0.3)}`,
    fill: "warning",
    w: 2.2,
  },
  { d: `${coin(32, 38)}${coin(31.4, 32.2)}${coin(32.6, 26.4)}`, fill: "warning", w: 2.2 },
  { d: ring(37.6, 14.4, 6.6, 6.6, -2.2, 0.3), fill: "warning", w: 2.2 },
  GROUND,
]);

/** One month of it: a coin on the calendar's leaf. */
export const COINS_OF_A_MONTH = draw("coins-of-a-month", [
  { d: "M6.4 9.4L41.2 8.6L42 42.6L5.8 43.2Z", fill: "paper" },
  { d: "M6.4 9.4L41.2 8.6L41.4 17.4L6.2 18Z", fill: "danger", w: 2.4 },
  { d: "M14.8 4.6L15 12.4M32.8 4L33 11.8", w: 2.8 },
  { d: ring(24, 30.4, 8.6, 8.4, -2.2, 0.3), fill: "warning", w: 2.4 },
  { d: ring(24, 30.4, 4.4, 4.2, -1.8, 0.2), w: 1.8 },
]);

/** What is still to come: the pile goes on, not yet paid. */
export const COINS_TO_COME = draw("coins-to-come", [
  {
    d: `${coin(12.4, 20.6)}${coin(13.2, 14.8)}${coin(12.4, 9)}`,
    fill: "paper",
    tone: "sub",
    w: 1.8,
  },
  { d: `${coin(12.4, 38)}${coin(13.2, 32.2)}${coin(12.4, 26.4)}`, fill: "warning", w: 2.4 },
  { d: "M35.4 26.4L35.2 9.4M30 15.4L35.2 8L40.2 15.2", w: 2.8 },
  GROUND,
]);

const BAG = "M10.4 19.4Q3 27.6 5.4 36.4Q8 43.6 24 43.6Q40 43.4 42.6 36Q45 27.4 37.4 19.2Z";
const CLASP: InkStroke = { d: "M9.4 14.8L38.4 14.2L39 20L9 20.4Z", fill: "accent2", w: 2.4 };

/** The budget: a purse, shut. */
export const PURSE = draw("purse", [
  { d: BAG, fill: "plum" },
  CLASP,
  { d: ring(20.4, 10, 3.6, 3.6, -2.2, 0.3), fill: "warning", w: 2.2 },
  { d: ring(28, 9.8, 3.6, 3.6, -2, 0.3), fill: "warning", w: 2.2 },
  { d: "M14.6 26.4Q12.4 30.4 13.4 34.6M33.6 26.2Q35.6 30 34.8 34", w: 1.8 },
]);

/** More than it holds: its side has gone, and the coins roll away. */
export const PURSE_TORN = draw("purse-torn", [
  {
    d: "M8.4 19.4Q2 27.6 4 36.4Q6.4 43.6 19 43.6L25.4 43.2L23 38.6L28.4 35.4L24.6 30.8L30.6 27.6Q30 22.6 27.4 19.2Z",
    fill: "plum",
  },
  { d: "M7.4 14.8L28.4 14.2L29 20L7 20.4Z", fill: "accent2", w: 2.4 },
  { d: ring(14.4, 10, 3.4, 3.4, -2.2, 0.3), fill: "warning", w: 2.2 },
  { d: ring(21.4, 9.8, 3.4, 3.4, -2, 0.3), fill: "warning", w: 2.2 },
  { d: ring(35, 28, 4.6, 4.6, -2.2, 0.3), fill: "warning", w: 2.2 },
  { d: ring(39.4, 39, 5, 5, -2.2, 0.3), fill: "warning", w: 2.2 },
  { d: ring(30, 41, 3.4, 3.2, -2, 0.3), fill: "warning", w: 2 },
]);
