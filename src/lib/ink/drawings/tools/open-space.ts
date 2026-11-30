import { turn } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Open Space: a ring of six chairs round an empty centre, and behind it a board of notes on two legs, one note lifting off along a dashed arc. */
const art: InkDrawing = {
  name: "open-space",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 54, rx: 42, ry: 34, seed: 4412, tone: "accent3" }],
  strokes: [
    { d: "M28.6 46L25.4 63.4M67.4 46L70.6 63.4", w: 2.2 },
    {
      d: "M24.8 8.4L71.2 8Q73.4 8 73.4 10.2L73.6 44Q73.6 46.2 71.4 46.2L24.8 46.6Q22.6 46.6 22.6 44.4L22.4 10.6Q22.4 8.4 24.8 8.4Z",
      fill: "paper",
    },
    {
      d: "M27 12.4L38.4 12.2L38.6 20L27.2 20.2ZM42.2 34.6L53.6 34.4L53.8 42.2L42.4 42.4ZM57.4 23.4L68.8 23.2L69 31L57.6 31.2Z",
      fill: "accent",
      w: 1.6,
    },
    {
      d: "M42.2 12.4L53.6 12.2L53.8 20L42.4 20.2ZM27.2 23.6L38.6 23.4L38.8 31.2L27.4 31.4ZM57.4 34.6L68.8 34.4L69 42.2L57.6 42.4Z",
      fill: "accent2",
      w: 1.6,
    },
    {
      d: "M42.2 23.6L53.6 23.4L53.8 31.2L42.4 31.4ZM27.2 34.8L38.6 34.6L38.8 42.4L27.4 42.6Z",
      fill: "warning",
      w: 1.6,
    },
    { d: "M58.2 12.6L68.4 12.4L68.6 19.8L58.4 20Z", tone: "sub", w: 1.2 },
    { d: "M64 18L66.1 13.9M68 11.4L70.4 9.3M72.6 8.4L75.5 8.3", tone: "sub", w: 1.6 },
    {
      d: turn("M78.2 4.6L89.6 4.4L89.8 12.2L78.4 12.4Z", 14, 84, 8.4),
      fill: "accent3",
      w: 1.8,
    },
    {
      d: "M17.6 63L17.6 76M17.6 71L24.6 71L24.6 76M78.4 63L78.4 76M78.4 71L71.4 71L71.4 76M35.6 51.6L35.6 64M35.6 59L42.2 59L42.2 64M60.4 51.6L60.4 64M60.4 59L53.8 59L53.8 64M35.6 75.6L35.6 88M35.6 83L42.2 83L42.2 88M60.4 75.6L60.4 88M60.4 83L53.8 83L53.8 88",
      w: 2.4,
    },
  ],
};

export default art;
