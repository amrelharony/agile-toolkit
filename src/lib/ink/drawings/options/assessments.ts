import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { FLAG_PLANTED } from "./signs";

/** The places a team passes on its way (the stage results stand on them), and one phone going round. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Just arrived: the tent is up. */
const TENT = draw("stage-tent", [
  { d: "M2.6 44Q24 45.4 45.6 43.8", tone: "sub", w: 1.6 },
  { d: "M4.4 43.4L23.6 9.6L43.6 43Z", fill: "accent3" },
  { d: "M23.6 9.6L17 43.4L30.8 43.2Z", fill: "paper", w: 2 },
  { d: "M21 6.4L23.6 9.8L26.8 6.2", w: 2.2 },
  { d: "M4.4 43.2L1.8 40.4M43.6 43L46.2 40.2", w: 2 },
]);

/** The weather turns. */
const STORM = draw("stage-storm", [
  {
    d: "M11 27.4Q3.6 27 4 20.4Q4.6 14.6 11 15Q12.4 5.6 22 5.8Q30.4 6.2 32.2 13Q42.6 11.8 43.4 19.6Q43.4 27 36 27.2Z",
    fill: "sub",
  },
  { d: "M24.6 24L16.8 34.2L23 34L19.6 45L32 31.2L25.4 31.4L29.4 24Z", fill: "warning", w: 2 },
  { d: "M10.2 32.6L7.6 38.4M38.6 32L36 37.8M12.4 41L11.2 43.6M41 40.4L39.8 43", w: 2 },
]);

/** Two sides, one bridge. */
const BRIDGE = draw("stage-bridge", [
  { d: "M2.6 44.6L2.8 26.4L11.6 26.2Q12.6 35 9.6 44.6Z", fill: "moss" },
  { d: "M45.4 44.4L45.2 26L36.4 26Q35.4 35 38.4 44.4Z", fill: "moss" },
  { d: "M4.6 26.2Q24 20.8 43.4 25.8L43.2 31Q24 26 4.8 31.4Z", fill: "wood" },
  { d: "M10.4 25L10.2 10.6M37.6 24.6L37.8 10.4", w: 2.6 },
  { d: "M3.6 17.6L10.2 11Q24 25.6 37.8 10.8L44.4 17.2", w: 2 },
  { d: "M17.4 16.6L17.4 23.4M24 18.4L24 22.8M30.8 16.4L30.8 23.4", w: 1.7 },
  { d: "M14.4 40.8Q18 38.6 21.4 40.8T28.4 40.8T34 40.4", tone: "info", w: 2 },
]);

/** One phone, handed to the next person. */
export const PHONE_PASSED_ON = draw("phone-passed-on", [
  {
    d: "M4.6 9Q4.8 5.6 8 5.4L21.4 5.2Q24.6 5.4 24.8 8.6L25.2 39.4Q25 42.8 21.8 43L8.4 43.2Q5 43 4.8 39.6Z",
    fill: "accent2",
  },
  { d: "M8.4 11L21.2 10.8L21.4 35L8.6 35.2Z", fill: "paper", w: 1.9 },
  { d: "M11.8 17L18 16.8M11.8 22.4L18 22.2M11.8 27.8L15.6 27.7", tone: "sub", w: 1.9 },
  { d: "M13.6 39.2L16.4 39.1", w: 2 },
  { d: "M29.6 18.4Q36.6 11.4 42.4 21.4M43.6 13.6L42.8 22L34.8 20.6", w: 2.6 },
  { d: ring(38.8, 30, 4.2, 4.2, -2.2, 0.3), fill: "paper", w: 2 },
  { d: "M30.4 44.4Q31 36.4 38.8 36.2Q45.8 36.4 46.4 44.2Z", fill: "accent3", w: 2 },
]);

/** The stages of a team, by the stage's id. */
export const STAGE_PICTURES: Readonly<Record<string, InkDrawing>> = {
  forming: TENT,
  storming: STORM,
  norming: BRIDGE,
  performing: FLAG_PLANTED,
};
