import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "../../types";

/** Time's up: a bell, ringing. */
export const RINGING_BELL: InkDrawing = {
  name: "ringing-bell",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [
    { d: ring(24, 7.4, 3.2, 3.2, -2.2, 0.3), fill: "paper" },
    { d: "M18.4 37Q19.4 43.8 24.2 43.8Q29 43.6 29.8 36.8Z", fill: "wood" },
    {
      d: "M9 37.2Q13.6 32.8 13.8 23.6Q14.4 11 24 10.8Q33.8 11 34.2 23.4Q34.6 32.6 39.2 36.8Q24 38.8 9 37.2Z",
      fill: "warning",
    },
    { d: "M18.4 27.6Q18.4 19 22 16.4", w: 2 },
    { d: "M8.4 10.6Q4 16 4.4 23M39.8 10.4Q44.2 15.8 43.8 22.8", w: 2.6 },
  ],
};
