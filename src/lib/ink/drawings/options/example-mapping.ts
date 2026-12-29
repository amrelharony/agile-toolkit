import { dot, ring, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Cards lie on one another here, so their paint covers what is under it. */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Where a card belongs and none lies yet: its outline in dashes. */
const missing = (x: number, y: number, w: number, h: number): InkStroke => {
  const along = (x1: number, y1: number, dx: number, dy: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const [a, b] = [(i + 0.12) / n, (i + 0.7) / n];
      const at = (t: number) => `${+(x1 + dx * t).toFixed(1)} ${+(y1 + dy * t).toFixed(1)}`;
      return `M${at(a)}L${at(b)}`;
    }).join("");
  const [across, down] = [Math.max(3, Math.round(w / 6.5)), Math.max(2, Math.round(h / 6))];
  return {
    d: `${along(x, y, w, 0, across)}${along(x, y + h, w, 0, across)}${along(x, y, 0, h, down)}${along(x + w, y, 0, h, down)}`,
    tone: "sub",
    w: 1.9,
  };
};

/** Where the stamp goes once somebody has decided. */
const noStamp = (cx: number, cy: number, r: number): InkStroke => {
  const at = (a: number) =>
    `${+(cx + r * Math.cos(a)).toFixed(1)} ${+(cy + r * Math.sin(a)).toFixed(1)}`;
  const dashes = Array.from({ length: 7 }, (_, i) => (i * Math.PI * 2) / 7 - 1.4);
  return {
    d: dashes.map((a) => `M${at(a)}A${r} ${r} 0 0 1 ${at(a + 0.52)}`).join(""),
    tone: "sub",
    w: 2,
  };
};

const FAN = "M18.4 14L30.2 13.6L30.6 33.6L18.8 34Z";
const TICK = "M27.4 32.6L30.4 35.8L36 28.8";

/** What the map says about the story, a picture for each kind of sentence. */
export const SAYS_ART = {
  /** The story lies there alone. */
  "no-rules": draw("map-no-rules", [
    { d: "M4 6.4L43.8 5.4L44.2 19.4L4.4 20.4Z", fill: "warning" },
    { d: "M9.6 13.4L30 12.8", tone: "sub", w: 1.9 },
    missing(5, 27, 17, 15),
    missing(27, 26.6, 17, 15),
  ]),
  /** Questions nobody has answered. */
  "not-ready": draw("map-not-ready", [
    { d: "M16.6 5.4L43.4 8.6L40.6 31L14 27.8Z", fill: "danger" },
    { d: "M4.4 14.4L33.2 13.2L34.2 42.4L5.6 43.6Z", fill: "danger" },
    {
      d: "M14 23.8Q14.6 19 19 19Q24.2 19.4 23.8 24Q23.2 27 20 28.8Q18.8 29.8 18.8 32.4",
      w: 3,
    },
    { d: dot(19, 37.4), w: 4.2 },
  ]),
  /** A whole hand of rules. */
  "too-big": draw("map-too-big", [
    { d: turn(FAN, -27, 24.4, 48), fill: "info" },
    { d: turn(FAN, -9, 24.4, 48), fill: "info" },
    { d: turn(FAN, 9, 24.4, 48), fill: "info" },
    { d: turn(FAN, 27, 24.4, 48), fill: "info" },
  ]),
  /** A rule, and nothing hanging from it. */
  "no-example": draw("map-no-example", [
    { d: "M5.4 5.4L42.4 4.6L42.8 20.4L5.8 21.2Z", fill: "info" },
    { d: "M10.8 12.8L31.4 12.4", tone: "sub", w: 1.9 },
    { d: "M10.8 21.4Q10.4 33 17 34.8", tone: "sub", w: 2 },
    missing(18.6, 27, 24, 15.6),
  ]),
  /** A second rule behind the first, under one pile of examples. */
  "busy-rule": draw("map-busy-rule", [
    { d: "M17.6 4.4L44 6.6L42.6 21L16.2 18.8Z", fill: "accent3" },
    { d: "M4 9.4L35 8.4L35.4 23.6L4.4 24.6Z", fill: "info" },
    { d: "M9.2 16.8L26.4 16.2", tone: "sub", w: 1.9 },
    { d: "M5.6 29L17 28.6L17.2 35L5.8 35.4Z", fill: "success", w: 1.8 },
    { d: "M20.4 28.6L31.8 28.2L32 34.6L20.6 35Z", fill: "success", w: 1.8 },
    { d: "M35 28.2L44.2 27.8L44.4 34.2L35.2 34.6Z", fill: "success", w: 1.8 },
    { d: "M5.8 38.6L17.2 38.2L17.4 44.2L6 44.6Z", fill: "success", w: 1.8 },
    { d: "M20.6 38.2L32 37.8L32.2 43.8L20.8 44.2Z", fill: "success", w: 1.8 },
  ]),
  /** Stamped ready, with an example still missing under it. */
  "ready-unbacked": draw("map-ready-unbacked", [
    { d: "M4 5.4L43.8 4.4L44.2 21.4L4.4 22.4Z", fill: "warning" },
    { d: ring(33.4, 13.4, 6.4, 6.4, -2.2, 0.3), fill: "success", w: 2 },
    { d: "M30.2 13.6L32.6 16.2L37 10.6", w: 2.2 },
    { d: "M9 11.4L22.4 11M9.2 16.4L18 16.2", tone: "sub", w: 1.9 },
    missing(12, 28.4, 25, 14.4),
  ]),
} as const;

const STORY = "M4 8.6L43.8 7.4L44.4 39.4L4.6 40.6Z";
const LINES: InkStroke = { d: "M9.6 15.6L27.4 15M9.8 21.6L20.6 21.2", tone: "sub", w: 1.9 };

/** What becomes of the story: the same yellow card, four ways. */
export const VERDICT_ART = {
  ready: draw("verdict-ready", [
    { d: STORY, fill: "warning" },
    LINES,
    { d: ring(31.8, 32.2, 9.4, 9.4, -2.2, 0.3), fill: "success", w: 2.4 },
    { d: TICK, w: 2.8 },
  ]),
  split: draw("verdict-split", [
    { d: "M3.8 9.4L20 5.8L21.4 11.6L18.4 17.2L21.8 23.6L19.8 29.8L7 32.6Z", fill: "warning" },
    { d: "M27.6 5.8L44.2 9.6L41 32.8L27.8 29.8L29.6 23.6L26.2 17.2L29 11.6Z", fill: "warning" },
    { d: "M23.8 16.6L29.4 35.4M24.2 16.6L18.6 35.4", w: 2.6 },
    { d: ring(16, 39.6, 4.6, 4.6, -1, 0.3), fill: "danger", w: 2.4 },
    { d: ring(32, 39.6, 4.6, 4.6, -2.2, 0.3), fill: "danger", w: 2.4 },
  ]),
  "not-yet": draw("verdict-not-yet", [
    { d: STORY, fill: "warning" },
    {
      d: "M17.6 44.4L17.4 36.6Q12.6 32 11 27.8Q10.8 25.4 13 25.4Q15.8 26.4 18.4 30L18 16.4Q18.2 14 20.2 14Q22.4 14.2 22.4 16.4L22.8 26L23 12.8Q23.2 10.4 25.4 10.4Q27.6 10.6 27.6 12.8L27.6 26L28.8 14.8Q29.2 12.6 31.2 12.8Q33.2 13.2 33 15.4L32.2 27L34.4 19Q35.2 17.2 36.8 17.8Q38.4 18.4 38.2 20.4L36.2 33.4Q35.4 38 33.6 40.2L33.6 44.4Z",
      fill: "paper",
      w: 2.4,
    },
  ]),
  undecided: draw("verdict-undecided", [
    { d: STORY, fill: "paper" },
    LINES,
    noStamp(32.6, 28.4, 7.4),
  ]),
} as const;
