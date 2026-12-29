import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What WSJF's four parts measure. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Business value: two piles of coins. */
export const COINS = draw("coins", [
  {
    d: "M4.6 11.4L4.4 39.4Q5 43.6 15.6 43.8Q26 43.6 26.6 39.2L26.8 11.2Q26.2 7 15.6 6.8Q5 7 4.6 11.4Z",
    fill: "warning",
  },
  {
    d: "M4.8 11.6Q6 15.6 15.6 15.8Q25.2 15.6 26.6 11.4M4.6 18.6Q6 22.8 15.6 23Q25.2 22.8 26.6 18.4M4.6 25.6Q6 29.8 15.6 30Q24.2 29.8 26 26.4M4.6 32.6Q6 36.8 15.6 37Q21.6 36.8 24.2 35.4",
    w: 2,
  },
  {
    d: "M24.4 29.4L24.2 39.8Q24.8 44 34.4 44.2Q44 44 44.6 39.6L44.8 29.2Q44 25.2 34.6 25Q25 25.2 24.4 29.4Z",
    fill: "warning",
  },
  {
    d: "M24.6 29.6Q25.6 33.4 34.6 33.6Q43.4 33.4 44.6 29.4M24.4 36.4Q25.6 40.4 34.6 40.6Q43.4 40.4 44.6 36.2",
    w: 2,
  },
  { d: "M35 17.6L35 12M41 19.4L44 15M29.8 18.6L28.8 16", tone: "sub", w: 1.8 },
]);

/** Time criticality: the sand runs out. */
export const HOURGLASS = draw("hourglass", [
  {
    d: "M12.6 8Q12.8 17.4 21.4 24Q12.8 30.4 12.6 40L35.4 39.8Q35.2 30.4 26.6 24Q35.2 17.4 35.4 8Z",
    fill: "info",
  },
  { d: "M16.6 15.4Q24 17.6 31.6 15.2Q29.4 20 24 23.6Q18.8 20 16.6 15.4Z", fill: "warning", w: 1.8 },
  { d: "M14.6 39.6Q17.4 32 24 31.4Q30.8 32 33.4 39.6Z", fill: "warning", w: 1.8 },
  { d: "M24 23.8L24.2 31.2", w: 1.8 },
  { d: "M8.4 3.2L39.6 3L39.8 8.6L8.2 8.8Z", fill: "wood" },
  { d: "M8.2 39.4L39.8 39.2L39.6 45L8.4 45.2Z", fill: "wood" },
]);

/** Risk reduction and opportunity enablement: an umbrella, and a key under it. */
export const UMBRELLA_KEY = draw("umbrella-key", [
  { d: "M22 21L22 39.2Q21.8 44.8 16.6 44.6Q12 44.2 12.4 39.2", w: 2.8 },
  {
    d: "M2.8 24Q4 6.8 22 5.6Q40.2 6.8 41.4 24Q38.4 20.8 35 21Q31.4 21.2 28.6 24Q25.6 20.8 22 20.8Q18.4 20.8 15.6 24Q12.8 21.2 9.2 21Q5.8 20.8 2.8 24Z",
    fill: "plum",
  },
  { d: "M22 5.4L22 2.2M22 5.8Q15.6 12.4 15.6 23.4M22 5.8Q28.4 12.4 28.6 23.4", w: 1.8 },
  { d: "M36.4 35L36.4 45.4M36.6 39.6L41.4 39.6M36.6 44.6L40.4 44.6", w: 2.6 },
  { d: ring(36.4, 30.4, 5, 4.8, -2.2, 0.3), fill: "warning", w: 2.4 },
  { d: ring(36.4, 30.2, 1.4, 1.3, -2, 0.2), fill: "paper", w: 1.4 },
]);

/** Job size: crates to be carried. */
export const CRATES = draw("crates", [
  { d: "M13.6 5.2L34.6 5L34.4 24.4L13.4 24.6Z", fill: "wood" },
  { d: "M13.8 10.6L34.4 10.4M13.6 19.2L34.4 19M17 10.8L30.8 18.8", w: 1.8 },
  { d: "M2.8 25.4L23.2 25.2L23.4 44.8L2.6 45Z", fill: "wood" },
  { d: "M3 31L23 30.8M2.8 39.4L23.2 39.2M6 31.2L19.6 39", w: 1.8 },
  { d: "M24.8 25.2L45.2 25.4L45.4 45L24.6 44.8Z", fill: "wood" },
  { d: "M25 30.8L45 31M24.8 39.2L45.2 39.4M28.2 31L41.8 39.2", w: 1.8 },
]);
