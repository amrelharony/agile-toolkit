import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The three timers a facilitator can start, and the sounds to focus by. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const TOMATO_BODY =
  "M24 14.6Q40.6 9.8 44 25.4Q44.8 43.6 24.2 43.8Q3.6 43.4 4.2 25.6Q7.6 9.8 24 14.6Z";
const TOMATO_SEAM = "M4.4 28.8Q24 35.4 43.8 28.4";
const TOMATO_LEAVES =
  "M24.2 14.2Q18 7.8 10.4 11.2Q15 16.4 20.8 15.6Q19.6 20.4 22.8 23Q26.2 19.6 26.6 15.6Q32.4 17.4 37.2 12.2Q30.6 8 24.2 14.2Z";
const TOMATO_STEM = "M24.2 14Q23.2 8.6 26.6 4.8";

/** The kitchen timer the method is named after: a tomato whose top turns. */
export const TOMATO = draw("tomato", [
  { d: TOMATO_BODY, fill: "danger" },
  { d: TOMATO_SEAM, w: 2 },
  { d: "M12 34.8L12.4 38M20 36.8L20.2 40.4M28.2 36.8L28 40.2M36 34.6L35.4 37.6", w: 1.8 },
  { d: "M9.6 23.4Q10.4 18.6 13.8 17.2", tone: "paper", w: 2.4 },
  { d: TOMATO_LEAVES, fill: "moss", w: 2 },
  { d: TOMATO_STEM, w: 3 },
]);

/** The same tomato, not ripe yet: a round still to come. */
export const TOMATO_GREEN = draw("tomato-green", [
  { d: TOMATO_BODY, fill: "paper", tone: "sub", w: 2 },
  { d: TOMATO_LEAVES, fill: "paper", tone: "sub", w: 1.8 },
  { d: TOMATO_STEM, tone: "sub", w: 2.4 },
]);

export const MUG = draw("mug", [
  { d: "M34.2 23Q44.6 20.8 44 29.2Q42.8 36.8 33 35.4", w: 3 },
  {
    d: "M8 19.4L35.4 19L33.6 39.6Q33 43.6 28.6 43.8L15 44Q10.6 43.8 10 39.8Z",
    fill: "accent",
  },
  { d: ring(21.8, 19.2, 13.8, 3.8, -2.4, 0.3), fill: "wood" },
  {
    d: "M15.8 12.4Q12.6 9.6 15.6 6.8Q17.8 5 16.6 3.2M26 12.6Q22.8 9.8 25.8 7Q28 5 26.8 3.4",
    tone: "sub",
    w: 2.2,
  },
]);

/** A sheet folded in eight, the first ideas already in their frames. */
export const EIGHTS = draw("eights", [
  { d: "M3.8 7.6L44 6.8L44.4 41L3.6 41.6Z", fill: "paper" },
  { d: "M3.8 7.6L34.2 7L34.2 24L3.8 24.4Z", fill: "accent", w: 1.4 },
  { d: "M13.8 7.4L13.8 41.4M24 7.2L24.2 41.2M34.2 7L34.2 41M3.8 24.4L44.2 23.8", w: 1.6 },
  { d: ring(8.8, 16, 2.8, 3, -2.2, 0.3), w: 2 },
  { d: "M16.2 19.6L19 12L21.8 19.4", w: 2 },
  { d: "M27 12.6L31.6 12.4L31.4 18.8L27 19Z", w: 2 },
]);

/** The parked points of an agenda. */
export const PARKING_SIGN = draw("parking-sign", [
  { d: "M23.8 34L24 44.6", w: 3 },
  {
    d: "M9.8 4.4L38.4 4Q42.4 4.2 42.4 8.2L42.2 30.4Q42.2 34.4 38 34.6L9.6 34.8Q5.6 34.6 5.6 30.6L5.8 8.4Q6 4.6 9.8 4.4Z",
    fill: "info",
  },
  { d: "M18.6 28.8L18.4 10.6L26 10.6Q32.6 11 32.4 16.8Q32 22.4 25.6 22.4L18.6 22.4", w: 3.8 },
]);

export const RAIN = draw("soft-rain", [
  {
    d: "M12.2 26Q3.8 25.4 4 18.4Q5 12.2 11.4 12.6Q14 4.6 22.8 4.4Q30.6 4.8 32.8 11.8Q43.6 10.8 44 19.4Q43.6 26 35.2 25.8Z",
    fill: "info",
  },
  {
    d: "M12.6 31L10.4 36.6M22 30.8L19.8 36.6M31.4 30.8L29.2 36.4M39.8 30.6L37.8 35.6M16.4 39.4L14.8 43.8M26 39.4L24.4 43.8M35.2 39.2L33.6 43.4",
    tone: "info",
    w: 2.6,
  },
]);

export const FAN = draw("low-hum", [
  { d: "M20.4 35.6L20.6 41.4", w: 3 },
  { d: "M9.6 44Q10.6 40.6 20.6 40.6Q30.4 40.6 31.6 43.8Z", fill: "accent2" },
  { d: ring(20.4, 20, 16, 15.8, -2.2, 0.3), fill: "paper" },
  { d: "M20.4 20Q14.6 16 16.4 9.4Q23.4 6.6 24.8 12.4Q24.8 17 20.4 20Z", fill: "accent2", w: 1.8 },
  {
    d: "M20.4 20Q26.8 17.2 31.8 21.8Q30.8 29.4 24.8 27.6Q21 25.4 20.4 20Z",
    fill: "accent2",
    w: 1.8,
  },
  {
    d: "M20.4 20Q20.6 27.2 14.2 30.2Q7.8 25.8 11.6 21.4Q15.4 18.6 20.4 20Z",
    fill: "accent2",
    w: 1.8,
  },
  { d: dot(20.4, 20), w: 4.4 },
  { d: "M40.6 9.6Q43.8 13.2 40.8 16.8Q37.8 20.4 40.8 24Q43.8 27.6 40.8 31.2", tone: "sub", w: 2.2 },
]);

export const WAVES = draw("slow-waves", [
  {
    d: "M3.6 43.6L3.4 28.4Q8 9.6 23.4 8.8Q35.2 9 36.8 18.4Q36.4 25.4 29.4 25Q24.6 24.2 25.6 19.6Q17.2 22.6 20.2 31Q25.4 39.4 44.6 37.2L44.4 43.8Z",
    fill: "info",
  },
  { d: "M9.6 33.4Q10.6 20.8 20.2 15.2M15 38.4Q12.8 33 14 27.6", w: 1.8 },
  { d: "M31 39.4Q34 37 38 38.2", w: 1.8 },
  { d: `${dot(41.4, 13.6)}${dot(38.4, 7.4)}${dot(43.6, 21.4)}`, tone: "info", w: 3.4 },
]);
