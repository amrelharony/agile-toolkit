import { ring } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Flow Games: three stations on a floor line joined by arrows, a coin mid-flip over the first gap, and a three-step bar chart rising behind the last. */
const art: InkDrawing = {
  name: "flow-games",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 58, rx: 42, ry: 30, seed: 4413, tone: "success" }],
  strokes: [
    {
      d: "M69.4 61.8L69.6 53.4L75.2 53.2L75.4 61.6ZM76.8 61.6L76.8 46.4L82.4 46.2L82.6 61.4ZM84 61.4L84 37.6L89.6 37.4L89.8 61.2Z",
      fill: "accent2",
      w: 1.8,
    },
    { d: "M5.6 78.4L90.6 77.8", w: 2.4 },
    {
      d: "M10.2 61.6L24.6 61.4Q26.2 61.4 26.2 63L26.4 78.2L8.4 78.4L8.4 63.4Q8.4 61.6 10.2 61.6Z",
      fill: "paper",
    },
    {
      d: "M40.2 61.4L54.6 61.2Q56.2 61.2 56.2 62.8L56.4 78L38.4 78.2L38.4 63.2Q38.4 61.4 40.2 61.4Z",
      fill: "paper",
    },
    {
      d: "M70.2 61.2L84.6 61Q86.2 61 86.2 62.6L86.4 77.8L68.4 78L68.4 63Q68.4 61.2 70.2 61.2Z",
      fill: "paper",
    },
    {
      d: "M28.4 70.2L35.6 70M32.6 66.8L36 70L32.6 73.2M58.4 70L65.6 69.8M62.6 66.6L66 69.8L62.6 73",
      w: 2,
    },
    {
      d: ring(31.4, 40, 7.6, 3, -2.3, 0.4, -22),
      fill: "warning",
      fillD: `${ring(31.4, 40, 7.6, 3, 0, 0, -22)}Z`,
      w: 2.2,
    },
    { d: ring(31.4, 40, 4.4, 1.5, -2, 0.3, -22), tone: "warning", w: 1.4 },
    { d: "M19.6 55.4Q20.8 48.4 25.2 45M23.6 58.4Q25.4 50.8 29.6 47.8", tone: "sub", w: 1.6 },
  ],
};

export default art;
