import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Scrum Guide & Patterns: an open book on a lectern with its ribbon hanging below, and three linked hexagon tiles on its right page, one filled. */
const art: InkDrawing = {
  name: "scrum-guide",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 52, rx: 42, ry: 34, seed: 4405, tone: "moss" }],
  strokes: [
    {
      d: "M45 63.6L45.4 83.6L50.6 83.6L51 63.6",
      fill: "wood",
      fillD: "M45 63.6L45.4 83.6L50.6 83.6L51 63.6Z",
    },
    {
      d: "M32.4 83.8L63.6 83.4Q66 83.4 66 85.8L66 87.8L30 88.2L30 86.2Q30 83.8 32.4 83.8Z",
      fill: "wood",
    },
    { d: "M10.4 56.8L85.6 56.4L81.6 63.4L14.4 63.8Z", fill: "wood" },
    { d: "M54.4 52.4L55 72.4L57.4 69.8L59.8 72.2L59.2 52", tone: "accent", fill: "accent", w: 1.8 },
    {
      d: "M12 22.4L12.2 54.8Q30 51 48 58.2Q66 51 84 54.6L84.2 22.2",
      tone: "accent2",
      fill: "accent2",
      fillD: "M12.2 22.4L12.2 54.8Q30 51 48 58.2Q66 51 84 54.6L84 22.2Z",
    },
    {
      d: "M48 22.6Q34 15 16 18.6L16.2 51Q34 47.4 48 54.6",
      fill: "paper",
      fillD: "M48 22.6Q34 15 16 18.6L16.2 51Q34 47.4 48 54.6Z",
    },
    {
      d: "M48 22.6Q62 15 80 18.6L79.8 51Q62 47.4 48 54.6",
      fill: "paper",
      fillD: "M48 22.6Q62 15 80 18.6L79.8 51Q62 47.4 48 54.6Z",
    },
    { d: "M48 22.8L48 54.4", w: 1.8 },
    {
      d: "M21.6 26.6Q32 24 42.6 27.4M21.6 33.6Q32 31 42.6 34.4M21.6 40.6Q30 38.4 42.6 41.4",
      tone: "sub",
      w: 1.5,
    },
    { d: "M64.8 28.8L69.8 29.4M62 33L64.6 37M72.4 34L69.2 37.2", tone: "sub", w: 1.6 },
    {
      d: "M60.4 23.6L64.6 26L64.6 30.8L60.4 33.2L56.2 30.8L56.2 26ZM74.2 24.8L78.4 27.2L78.4 32L74.2 34.4L70 32L70 27.2Z",
      w: 1.8,
    },
    { d: "M66.6 36.2L70.8 38.6L70.8 43.4L66.6 45.8L62.4 43.4L62.4 38.6Z", w: 1.8, fill: "accent" },
  ],
};

export default art;
