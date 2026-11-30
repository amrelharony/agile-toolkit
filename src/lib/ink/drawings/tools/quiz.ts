import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Quiz: a round buzzer on its stand, pressed, with two sound strokes, and an answer card of four boxes, one ticked. */
const art: InkDrawing = {
  name: "quiz",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 54, rx: 42, ry: 32, seed: 4406, tone: "moss" }],
  strokes: [
    {
      d: "M60.4 22.6L85.4 21.8Q88 21.8 88 24.4L88.6 77.2Q88.6 79.8 86 79.8L61 80.4Q58.4 80.4 58.4 77.8L57.8 25.2Q57.8 22.6 60.4 22.6Z",
      fill: "paper",
    },
    { d: "M63.6 26.8L80 26.4", tone: "sub", w: 1.6 },
    {
      d: "M63 33.4L68.6 33.2L68.8 38.8L63.2 39ZM63.2 45.4L68.8 45.2L69 50.8L63.4 51ZM63.4 57.4L69 57.2L69.2 62.8L63.6 63ZM63.6 69.4L69.2 69.2L69.4 74.8L63.8 75Z",
      w: 1.8,
    },
    {
      d: "M72.4 36.2L83 36M72.6 48.2L81 48M72.8 60.2L83.2 60M73 72.2L80.4 72",
      tone: "sub",
      w: 1.5,
    },
    { d: "M63.4 47.6L66.2 50.8L71.6 43.2", tone: "success", w: 2.6 },
    {
      d: "M14 70Q14 64.6 19.4 64.6L46.6 64.4Q52 64.4 52 69.8L52.4 82Q52.4 86.2 48.2 86.2L18.2 86.6Q14 86.6 14 82.4Z",
      fill: "accent2",
    },
    { d: "M22.4 75.6L43.6 75.2", tone: "sub", w: 1.6 },
    {
      d: "M20.4 64.6Q21.4 56 33 55.6Q44.6 56 45.6 64.4",
      tone: "danger",
      fill: "danger",
      fillD: "M20.4 64.6Q21.4 56 33 55.6Q44.6 56 45.6 64.4Z",
      w: 2.4,
    },
    { d: "M17.6 64.6L48.4 64.4", w: 2.6 },
    { d: "M26.4 59.8Q29 58.2 32.4 57.8", tone: "paper", w: 1.6 },
    { d: "M15.8 52.4L10.4 47.4M13 59.4L6.6 57.8", w: 2 },
  ],
};

export default art;
