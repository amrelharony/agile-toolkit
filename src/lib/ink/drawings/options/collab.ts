import { dot, ring } from "../../pen";
import { r1 } from "../../rng";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/** Live rooms: the two ways to run one, and the way in. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The same three people in both pictures. */
const PEOPLE: readonly InkTone[] = ["accent2", "wood", "plum"];

/** Everybody looks at one screen. */
export const ONE_SCREEN = draw("one-screen", [
  { d: "M5.4 4.6L42.6 4L43 27L5.8 27.6Z", fill: "paper" },
  { d: "M14 15.8L20.6 21.4L33.4 9.6", tone: "accent", w: 3 },
  ...PEOPLE.flatMap((tone, i): InkStroke[] => {
    const x = 10 + i * 14;
    const y = i === 1 ? 32.4 : 31.2;
    return [
      {
        d: `M${r1(x - 6.6)} 44.8Q${r1(x - 6)} ${r1(y + 5.4)} ${r1(x)} ${r1(y + 5)}Q${r1(x + 6)} ${r1(y + 5.4)} ${r1(x + 6.6)} 44.8Z`,
        fill: tone,
      },
      { d: ring(x, y, 4.7, 4.9, -2.2, 0.3), fill: tone },
    ];
  }),
]);

/** Everybody has a screen of their own. */
export const OWN_DEVICES = draw("own-devices", [
  ...PEOPLE.flatMap((tone, i): InkStroke[] => {
    const x = 9.6 + i * 14.4;
    const y = i === 1 ? 8 : 8.8;
    return [
      {
        d: `M${r1(x - 6)} 22.4Q${r1(x - 5.4)} ${r1(y + 5.4)} ${r1(x)} ${r1(y + 5)}Q${r1(x + 5.4)} ${r1(y + 5.4)} ${r1(x + 6)} 22.4Z`,
        fill: tone,
      },
      { d: ring(x, y, 4.5, 4.7, -2.2, 0.3), fill: tone },
      {
        d: `M${r1(x - 4.6)} 26.6L${r1(x + 4.4)} 26.4L${r1(x + 4.7)} 44.4L${r1(x - 4.4)} 44.6Z`,
        fill: "paper",
      },
      { d: `M${r1(x - 2.2)} 35.4L${r1(x - 0.4)} 37.8L${r1(x + 2.4)} 32.4`, tone: "accent", w: 2.4 },
    ];
  }),
]);

/** Point a phone at the code: its camera's frame, and the way to look. */
export const SCAN_PHONE = draw("scan-phone", [
  {
    d: "M11.4 11.6Q11.4 8.6 14.4 8.6L29.4 8.2Q32.4 8.2 32.4 11.2L32.8 41.6Q32.8 44.6 29.8 44.6L15 45Q12 45 12 42Z",
    fill: "accent2",
  },
  { d: "M15 13.6L29.2 13.2L29.6 37.6L15.4 38Z", fill: "paper", w: 1.9 },
  {
    d: "M18.2 21.6L18.2 18.2L21.4 18.2M24.2 18L27 18L27 21.4M27.2 27L27.2 30.4L24.4 30.4M21.6 30.6L18.4 30.6L18.4 27.4",
    w: 1.9,
  },
  { d: `${dot(21.4, 22.6)}${dot(24.4, 22.4)}${dot(21.6, 26.4)}`, w: 2.6 },
  { d: dot(22.2, 41.4), w: 2.4 },
  { d: "M36.4 30Q43.4 23.4 40.4 8.8M35.8 13.2L40.2 6.8L45 12.2", w: 2.4 },
]);
