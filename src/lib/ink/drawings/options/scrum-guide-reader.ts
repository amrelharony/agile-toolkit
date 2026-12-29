import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "../../types";

/** The toolkit's own spanner, beside every note that is not the Guide's. */
export const TOOLKIT_SPANNER: InkDrawing = {
  name: "toolkit-spanner",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [
    {
      d: "M6 35.6L24.8 18Q22.6 9.4 29.4 5Q34 2.4 39 3.8L32.2 10.8L33.6 15.4L38.2 16.6L45 9.6Q46.4 15.2 43 19.6Q38.2 25 30.6 23L12.8 42.4Q9.2 45.2 6 42Q3 38.8 6 35.6Z",
      fill: "accent2",
    },
    { d: dot(10, 38.4), w: 3.4 },
  ],
};
