import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four places quality costs money, the purse it comes out of, and one failure weighed against the other. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Kept out: a shield with the mark on it. */
export const PREVENTION = draw("cost-prevention", [
  {
    d: "M24 4.2Q31.4 9.4 41 9.6Q43 31.6 24 44Q5 31.6 7 9.6Q16.6 9.4 24 4.2Z",
    fill: "success",
    w: 2.8,
  },
  { d: "M15.8 24.4L22 31L33.4 17.4", w: 4 },
]);

/** Looked for: a bug on the sheet, under the glass. */
export const DETECTION = draw("cost-detection", [
  {
    d: "M4.6 5Q15 4 26.4 4.4L34 11.8Q34.6 27 34 43.2Q19 44.2 4.8 43.4Q3.8 24 4.6 5Z",
    fill: "paper",
  },
  {
    d: "M10 12L22 11.8M10 18.6L14 18.4M10 25.2L13 25M10 31.8L14.4 31.6M10 38L25 37.6",
    tone: "sub",
    w: 2.2,
  },
  { d: ring(27.6, 24, 10.6, 10.4, -2.2, 0.3), fill: "accent2", w: 2.8 },
  { d: "M35.6 31.8L43.4 40.6", tone: "wood", w: 5.4 },
  {
    d: "M27.6 19.4Q31.6 19.6 31.4 24.4Q31 29 27.6 29Q24.2 29 23.8 24.4Q23.6 19.6 27.6 19.4Z",
    fill: "ink",
    w: 1.4,
  },
  {
    d: "M20.8 20.8L24 22.4M20.4 25.4L23.8 25.2M21.6 29.8L24.6 27.6M34.4 20.8L31.2 22.4M34.8 25.4L31.4 25.2M33.6 29.8L30.6 27.6",
    w: 1.7,
  },
]);

/** Mended before it leaves: a spanner on the workbench. */
export const INTERNAL_FAILURE = draw("cost-internal-failure", [
  { d: "M9 30.4L8 44M39 30.4L40 44", w: 4.4 },
  { d: "M9.6 38.6L38.6 38.2", w: 2.4 },
  { d: "M3.6 23.8Q24 22.8 44.4 23.4L44.2 30.6Q24 31.4 3.8 30.8Z", fill: "wood" },
  {
    d: "M8.4 9.8L13.8 13.4L17.2 12.4L18 9L12.8 5.4Q19 3.4 22.6 8.2Q23.6 10.4 23 12.6L41 14.4Q43.8 16.8 41 19.4L21.4 17.4Q16.4 21 11.4 18.4Q7.4 15.4 8.4 9.8Z",
    fill: "warning",
    w: 2.2,
  },
  { d: dot(38.8, 16.8), w: 2.6 },
]);

/** Broken when it reached the door. */
export const EXTERNAL_FAILURE = draw("cost-external-failure", [
  { d: "M4.6 4.6Q16 3.8 28.4 4.2L28.8 43.4L4.8 43.8Q4 24 4.6 4.6Z", fill: "accent2" },
  { d: "M9.6 9.6L23.4 9.4L23.6 18.4L9.6 18.6Z", fill: "paper", w: 2 },
  { d: dot(9.4, 26.4), w: 3.2 },
  { d: "M15.4 23.4Q30 22.4 44.4 23L44.2 44Q30 44.8 15.2 44.2Q14.6 34 15.4 23.4Z", fill: "wood" },
  { d: "M33.6 23.4L29.4 29.8L34.4 33L28.6 38.6L31.4 44", tone: "danger", w: 3 },
  { d: "M20 28.4L24.6 28.2M20 32.8L23.4 32.6", tone: "sub", w: 2 },
]);

/** What all of it comes out of. */
export const PURSE = draw("cost-purse", [
  { d: ring(35.6, 10.4, 6.6, 6.4, -2, 0.3), fill: "warning", w: 2.2 },
  {
    d: "M13.6 18.6Q24 16.6 34.6 18.6Q45.4 27 43.4 36.6Q41.2 44 24 44Q6.8 44 4.6 36.6Q2.6 27 13.6 18.6Z",
    fill: "plum",
  },
  { d: "M11.4 17.8Q24 14.6 36.6 17.8L36 23Q24 20.4 12 23Z", fill: "warning", w: 2.2 },
  {
    d: `${ring(21, 12.6, 2.6, 2.5, -2, 0.3)}${ring(27, 12.4, 2.6, 2.5, -1, 0.3)}`,
    fill: "warning",
    w: 2,
  },
  {
    d: "M29 28.4Q23.6 25.6 20 28.2Q18.4 31.4 23.8 32.6Q29.8 33.8 28.2 37.2Q24.4 40 18.6 37.4M24 24.8L23.8 41",
    w: 2.2,
  },
]);

/** The parcel that broke at the door on the left pan, the spanner on the right; `tilt` drops the left one. */
const scales = (name: string, tilt: number): InkDrawing => {
  const l = 13 + tilt;
  const r = 13 - tilt;
  return draw(name, [
    { d: "M24 8L24.2 41", w: 3 },
    { d: "M14 43.6Q24 38.6 34 43.6Z", fill: "wood", w: 2.4 },
    { d: `M9.4 ${l}L24 11.6L38.6 ${r}`, w: 3 },
    { d: dot(24, 7.4), w: 4.6 },
    {
      d: `M9.4 ${l}L4 ${l + 15}M9.4 ${l}L15.6 ${l + 15}M38.6 ${r}L32.6 ${r + 15}M38.6 ${r}L44 ${r + 15}`,
      w: 1.6,
    },
    { d: `M5.6 ${l + 7}L14 ${l + 6.8}L14 ${l + 15}L5.6 ${l + 15}Z`, fill: "wood", w: 2 },
    {
      d: `M10.4 ${l + 7}L8.2 ${l + 9.8}L11.2 ${l + 11.4}L9.2 ${l + 14.6}`,
      tone: "danger",
      w: 1.9,
    },
    {
      d: `M35.4 ${r + 14}L40.6 ${r + 7.4}M38.4 ${r + 5.2}L40.4 ${r + 7.8}L43 ${r + 7.6}`,
      tone: "warning",
      w: 3,
    },
    { d: `M3.4 ${l + 15}Q9.6 ${l + 21.4} 16.2 ${l + 15}Z`, fill: "accent", w: 2.2 },
    { d: `M32 ${r + 15}Q38.4 ${r + 21.4} 44.6 ${r + 15}Z`, fill: "accent", w: 2.2 },
  ]);
};
/** External failure costs more than internal, less, or as much. */
export const EXTERNAL_HEAVIER = scales("cost-external-heavier", 4.6);
export const INTERNAL_HEAVIER = scales("cost-internal-heavier", -4.6);
export const BOTH_LEVEL = scales("cost-both-level", 0);
