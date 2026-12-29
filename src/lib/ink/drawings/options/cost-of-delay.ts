import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The urgency profiles as what waiting costs over time, all on the same two axes. */

const AXES: InkStroke = { d: "M6.4 4.4L6.6 41.6L44.4 41.2", w: 2.4 };

const curve = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [...strokes, AXES],
});

/** Expedite: huge from the first day. */
export const COST_JUMPS_NOW = curve("cost-jumps-now", [
  {
    d: "M7.6 40.4L9 12.4Q9.4 8.8 13 8.8L43.6 8",
    w: 3.2,
    cut: true,
    fill: "danger",
    fillD: "M7 41L8.8 12.4Q9.2 8.8 13 8.8L43.4 8.2L43.4 41Z",
  },
]);

/** Fixed date: next to nothing, then a cliff on the day with the flag. */
export const COST_JUMPS_ON_A_DAY = curve("cost-jumps-on-a-day", [
  { d: "M27.2 18L27 4", w: 2.2 },
  { d: "M26.8 4.2L16.6 7L26.8 11Z", fill: "danger", w: 2 },
  {
    d: "M7.4 37.4L26.4 36.8L27.2 18.4L43.6 18",
    w: 3.2,
    cut: true,
    fill: "warning",
    fillD: "M7 41L7 37.4L26.4 36.8L27 18.4L43.4 18L43.4 41Z",
  },
]);

/** Standard: a little more with every week. */
export const COST_GROWS_STEADILY = curve("cost-grows-steadily", [
  {
    d: "M7.6 40.2L43.4 10.2",
    w: 3.2,
    cut: true,
    fill: "accent",
    fillD: "M7 41L43.4 10.4L43.4 41Z",
  },
]);

/** Intangible: nothing to see for a long time, then more and more. */
export const COST_COMES_LATE = curve("cost-comes-late", [
  {
    d: "M7.4 38.8Q27.4 38.6 35 26.6Q39.8 18.6 43.4 8.2",
    w: 3.2,
    cut: true,
    fill: "plum",
    fillD: "M7 41L7 38.8Q27.4 38.6 35 26.6Q39.8 18.6 43.2 8.6L43.2 41Z",
  },
]);

/** No profile, or no weeks of work: nothing to draw a curve from. */
export const COST_NOT_KNOWN = curve("cost-not-known", [
  {
    d: "M19.4 18.6Q19 11.4 25.6 11.2Q32 11.4 31.4 17.2Q30.6 21 26.4 23Q25.2 24 25.4 27.4",
    tone: "sub",
    w: 3,
  },
  { d: dot(25.4, 32.8), tone: "sub", w: 3.6 },
]);

/** What a week of waiting costs: money runs through the glass. */
export const COINS_THROUGH_THE_GLASS: InkDrawing = {
  name: "coins-through-the-glass",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [
    {
      d: "M12.4 7.4Q12 18.4 21.8 23.8Q12 29.6 12.2 41L35.8 41Q36 29.4 26.2 23.8Q36.2 18 35.6 7.2Z",
      fill: "paper",
    },
    { d: ring(19.4, 14.4, 4, 3.6, -2.2, 0.3), fill: "warning", w: 1.8 },
    { d: ring(28, 13.8, 4, 3.6, -2.4, 0.3), fill: "warning", w: 1.8 },
    { d: ring(23.9, 18.8, 3.6, 3.2, -2.1, 0.3), fill: "warning", w: 1.8 },
    { d: ring(24.1, 29.4, 2.5, 2.4, -2.2, 0.3), fill: "warning", w: 1.7 },
    { d: "M15 40.4Q15.2 37.4 19 37.4Q22.8 37.4 23 40.4Z", fill: "warning", w: 1.8 },
    { d: "M24.8 40.4Q25 37.2 28.8 37.2Q32.8 37.4 33 40.4Z", fill: "warning", w: 1.8 },
    { d: "M20 37.2Q20.2 34.2 24 34.2Q27.8 34.4 28 37.2Z", fill: "warning", w: 1.8 },
    { d: "M9 6.4L39 5.8", w: 3.4 },
    { d: "M9 42.2L39 41.8", w: 3.4 },
  ],
};
