import type { PinBackdrop } from "@/lib/quick-vote/backdrop-ids";
import type { PresetId } from "@/lib/quick-vote/presets";
import { disc, dot, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Quick Vote's formats, each as the thing it is voted with. */
export const FORMAT_ART: Record<PresetId, InkDrawing> = {
  "fist-of-five": draw("open-hand", [
    {
      d: "M18 43Q18 41 15.8 38.8Q12.4 34.6 6.8 27.4Q4.6 23.4 7.4 21.8Q9.8 20.6 12 23.6L15 27.4L12.4 10Q13.1 6.8 14.8 6.9Q17.2 7.2 17 10.2L19.9 24L19.5 7Q20.3 3.8 22 3.9Q24.5 4.2 24.2 7.2L25.2 24L26.6 9.2Q27.3 6 29 6.1Q31.4 6.4 31.2 9.4L30.2 24L33.4 14.8Q34.1 11.6 35.6 11.7Q37.8 12 37.5 15L34.7 24Q35.8 31.4 34.4 36.2Q33 40 32.8 43",
      fill: "warning",
    },
    { d: "M20.4 33.4Q25 29.6 30.6 31.2", tone: "sub", w: 1.6 },
    { d: "M14.6 39.4Q24.8 41.6 35.6 39L36.6 44.8L13.8 45Z", fill: "accent2" },
  ]),
  roman: draw("thumb-up", [
    {
      d: "M13 23.6Q19 20.4 19.4 12.8Q19.2 5.8 23.4 5.8Q28.4 6.8 26.8 15L25.8 19.6L37.2 19.4Q41 20 40.8 23.2Q40.4 25.8 38.6 26.2Q41.6 27.4 40.8 30.2Q39.8 32.4 37.8 32.6Q40.2 34 39 36.6Q37.8 38.4 35.8 38.4Q36.6 41.6 33.2 42.2L20.6 42Q16.4 41.4 13 39.6Z",
      fill: "warning",
    },
    { d: "M4.8 21.8L12.6 21.2L13.4 41.8L5.4 42.4Z", fill: "accent2" },
    { d: "M38.6 26.2L31.4 26M37.8 32.6L31 32.4M35.8 38.4L30.4 38.2", w: 1.8 },
  ]),
  confidence: draw("dial", [
    {
      d: "M4.6 34.2A19.4 19.4 0 0 1 10.3 20.3L15.8 25.8A11.6 11.6 0 0 0 12.4 34.2Z",
      fill: "danger",
    },
    {
      d: "M10.3 20.3A19.4 19.4 0 0 1 37.7 20.3L32.2 25.8A11.6 11.6 0 0 0 15.8 25.8Z",
      fill: "warning",
    },
    {
      d: "M37.7 20.3A19.4 19.4 0 0 1 43.4 34L35.6 34A11.6 11.6 0 0 0 32.2 25.8Z",
      fill: "success",
    },
    { d: "M4 38.8Q24 40.2 44 38.6" },
    { d: "M24 34.4L36.4 22.6", w: 3 },
    { d: disc(24, 34.4, 3), fill: "ink" },
  ]),
  roti: draw("coin-and-clock", [
    { d: ring(19.4, 20, 15.4, 15.2, -2.2, 0.3), fill: "paper" },
    { d: "M19.4 11L19.6 20.6L26.4 24.2", w: 2.6 },
    { d: "M19.4 7.2L19.4 8.2M6.8 20L7.8 20M19.6 32.8L19.6 31.8", w: 2 },
    { d: ring(33.8, 33.8, 10.4, 10.2, -1.6, 0.3), fill: "warning" },
    { d: ring(33.8, 33.8, 6, 5.9, 0.4, 0.2), w: 1.7 },
  ]),
  "custom-scale": draw("ruler", [
    { d: "M3.8 32.8L35.4 5.2L44.4 15.6L12.6 43.2Z", fill: "warning" },
    {
      d: "M8.4 29L12.6 33.8M12.8 25.2L15.4 28.2M17.2 21.4L21.4 26.2M21.6 17.6L24.2 20.6M26 13.8L30.2 18.6M30.4 10L33 13",
      w: 2,
    },
    { d: ring(36.8, 15.4, 1.8, 1.8, 0, 0.2), fill: "paper", w: 1.6 },
  ]),
  poll: draw("ballot", [
    { d: "M8.6 4.6L37.8 3.8L39.6 43.6L9.8 44.4Z", fill: "paper" },
    { d: "M13.6 10.8L19.8 10.6L20 16.6L13.8 16.8Z", w: 1.8 },
    { d: "M14 21L20.4 20.8L20.6 27.2L14.2 27.4Z", fill: "success", w: 1.8 },
    { d: "M14.4 31.6L20.6 31.4L20.8 37.4L14.6 37.6Z", w: 1.8 },
    { d: "M25 13.8L33.2 13.4M27.6 24.4L33.8 24M25.6 34.6L32.6 34.2", tone: "sub", w: 2.2 },
    { d: "M14.4 22.4L18.2 26.4Q20.4 20 25.4 16.8", w: 3 },
  ]),
  ranking: draw("podium", [
    { d: "M24.2 16.8L24.2 4L33.6 7L24.4 10.6", fill: "danger" },
    { d: "M4 26.4L17.2 26L17.2 43.4L3.8 43.6Z", fill: "accent2" },
    { d: "M30.8 31.4L44 31.6L44.2 43.4L30.8 43.4Z", fill: "wood" },
    { d: "M17.2 17L30.8 16.8L30.8 43.4L17.2 43.4Z", fill: "warning" },
    { d: "M22.4 24.8L24.8 22.8L24.8 32.6" },
    { d: "M8 31.8Q10.4 29.8 12.6 31.6Q13 33.6 8.2 38L13.2 37.8", w: 1.8 },
    {
      d: "M35.2 35.2Q38 33.6 39.2 35.6Q38.8 37 37 37.2Q39.8 37.4 39.2 39.6Q37.6 41 35 39.8",
      w: 1.7,
    },
  ]),
  consent: draw("eight-steps", [
    {
      d: "M3.6 35.6A20.4 20.4 0 0 1 5.2 27.8L13.7 31.3A11.2 11.2 0 0 0 12.8 35.6Z",
      fill: "success",
    },
    {
      d: "M5.2 27.8A20.4 20.4 0 0 1 9.6 21.2L16.1 27.7A11.2 11.2 0 0 0 13.7 31.3Z",
      fill: "success",
    },
    { d: "M9.6 21.2A20.4 20.4 0 0 1 16.2 16.8L19.7 25.3A11.2 11.2 0 0 0 16.1 27.7Z", fill: "moss" },
    { d: "M16.2 16.8A20.4 20.4 0 0 1 24 15.2L24 24.4A11.2 11.2 0 0 0 19.7 25.3Z", fill: "moss" },
    { d: "M24 15.2A20.4 20.4 0 0 1 31.8 16.8L28.3 25.3A11.2 11.2 0 0 0 24 24.4Z", fill: "warning" },
    {
      d: "M31.8 16.8A20.4 20.4 0 0 1 38.4 21.2L31.9 27.7A11.2 11.2 0 0 0 28.3 25.3Z",
      fill: "wood",
    },
    {
      d: "M38.4 21.2A20.4 20.4 0 0 1 42.8 27.8L34.3 31.3A11.2 11.2 0 0 0 31.9 27.7Z",
      fill: "danger",
    },
    {
      d: "M42.8 27.8A20.4 20.4 0 0 1 44.4 35.6L35.2 35.6A11.2 11.2 0 0 0 34.3 31.3Z",
      fill: "danger",
    },
    { d: "M18.2 29.2L29.6 28.8L30 43L18.4 43.4Z", fill: "paper", w: 2 },
    { d: "M21.4 33.6L26.8 33.4M21.6 38L25.2 37.8", tone: "sub", w: 1.7 },
  ]),
  elmo: draw("stop-sign", [
    {
      d: "M16.1 4.6L32 4.4L43.4 15.8L43.6 31.8L32.2 43.4L16.2 43.6L4.6 32.2L4.4 16.2Z",
      fill: "danger",
    },
    {
      d: "M17 37.8Q12.8 32 10.6 26.8Q10 23.4 12.6 23.4L16.2 27.6L16 15.6Q16.8 12.8 19.6 13.8L20 23.4L20.2 11.6Q21.8 9 24 11.4L24 23L24.6 12Q26.6 9.8 28.2 12.6L28 23.6L28.8 16Q30.8 14.2 32.2 16.8L31.8 29.4Q31 34.6 28.6 38Z",
      fill: "paper",
    },
  ]),
  dots: draw("sticky-dots", [
    { d: "M6 4.8L41.6 4.2L42.2 43.2L6.8 43.8Z", fill: "paper" },
    { d: "M11 13.4L19 13.2M11.2 24.2L14.4 24M11.4 35L21 34.8", tone: "sub", w: 2.2 },
    { d: ring(26, 13.2, 3.4, 3.4, -2, 0.2), fill: "danger", w: 1.8 },
    { d: ring(35, 13, 3.4, 3.4, -1, 0.2), fill: "info", w: 1.8 },
    { d: ring(20.4, 24, 3.4, 3.4, 0, 0.2), fill: "warning", w: 1.8 },
    { d: ring(28, 24, 3.4, 3.4, 1, 0.2), fill: "danger", w: 1.8 },
    { d: ring(35.4, 23.8, 3.4, 3.4, 2, 0.2), fill: "moss", w: 1.8 },
    { d: ring(28, 34.8, 3.4, 3.4, -1.4, 0.2), fill: "info", w: 1.8 },
  ]),
  esvp: draw("compass", [
    { d: ring(24, 6.4, 3, 2.8, 1, 0.2) },
    { d: ring(24, 27, 17.4, 17, -2.2, 0.3), fill: "paper" },
    { d: "M24 13.6L24 15.6M37.6 27L35.6 27M24 40.4L24 38.4M10.4 27L12.4 27", w: 2 },
    { d: "M32.6 16.2L27.2 29.4L20.8 24.6Z", fill: "danger" },
    { d: "M15.4 37.8L27.2 29.4L20.8 24.6Z", fill: "accent2" },
  ]),
  "safety-check": draw("umbrella", [
    { d: "M24 24L24.2 39.4Q24.6 44 28.6 43.8Q32.2 43.2 31.8 39.2", w: 2.6 },
    {
      d: "M4.4 25.6Q6.2 8.4 23.8 7.8Q41.8 8.2 43.8 25.2Q38.6 21.6 33.8 25.4Q28.8 21.4 24 25.4Q19.2 21.4 14.4 25.6Q9.6 21.8 4.4 25.6Z",
      fill: "accent",
    },
    { d: "M23.8 7.8Q15.6 14 14.4 25.6M23.8 7.8Q32.6 14 33.8 25.4M23.8 7.8L23.8 4", w: 1.8 },
    {
      d: "M8.8 5L7.2 9M39.8 4.6L38.2 8.6M10.4 32.4L8.8 36.4M39.6 31.6L38 35.6",
      tone: "info",
      w: 2,
    },
  ]),
  "guess-number": draw("jar-of-beans", [
    {
      d: "M10.6 14.2Q7 16.8 7.2 21.4L8 39.2Q8.6 43.8 13 44L35 43.8Q39.6 43.4 39.8 39L40.6 21Q40.8 16.6 37.2 14Z",
      fill: "paper",
    },
    { d: "M11 5.2L36.6 4.8L37.2 12.8L10.8 13.2Z", fill: "accent2" },
    { d: ring(15.4, 38.2, 4.2, 2.9, 0, 0.2, 18), fill: "danger", w: 1.7 },
    { d: ring(24.6, 39, 4.2, 2.9, 1, 0.2, -8), fill: "warning", w: 1.7 },
    { d: ring(33.4, 37.6, 4.2, 2.9, 2, 0.2, 32), fill: "moss", w: 1.7 },
    { d: ring(19.6, 31.8, 4.2, 2.9, 3, 0.2, -28), fill: "moss", w: 1.7 },
    { d: ring(29.2, 31.4, 4.2, 2.9, 0.5, 0.2, 12), fill: "danger", w: 1.7 },
    { d: ring(13.2, 27.4, 4, 2.8, 2, 0.2, 50), fill: "warning", w: 1.7 },
    { d: ring(24.4, 25.2, 4.2, 2.9, 1.4, 0.2, -14), fill: "wood", w: 1.7 },
  ]),
  feelings: draw("feelings-wheel", [
    { d: "M24 24L13.8 6.6A20.2 20.2 0 0 1 34 6.6Z", fill: "warning" },
    { d: "M24 24L34 6.6A20.2 20.2 0 0 1 44.2 24Z", fill: "moss" },
    { d: "M24 24L44.2 24A20.2 20.2 0 0 1 34 41.4Z", fill: "accent2" },
    { d: "M24 24L34 41.4A20.2 20.2 0 0 1 14 41.4Z", fill: "plum" },
    { d: "M24 24L14 41.4A20.2 20.2 0 0 1 3.8 24Z", fill: "danger" },
    { d: "M24 24L3.8 24A20.2 20.2 0 0 1 13.8 6.6Z", fill: "wood" },
    { d: ring(24, 24, 8.8, 8.6, -2.2, 0.3), fill: "paper" },
    { d: `${dot(21, 22.6)}${dot(26.8, 22.5)}`, w: 2.8 },
    { d: "M20.2 26Q24 29.4 27.8 25.8", w: 1.9 },
  ]),
  perfection: draw("star", [
    {
      d: "M24.2 4.4L29.6 17.2L43.8 18.4L33.2 27.8L36.4 41.8L24 34.4L11.8 42L14.8 28L4 18.8L18.4 17.4Z",
      fill: "warning",
    },
    { d: "M37.8 7.2L40.6 3.8M41.6 11.6L45 10M9.8 7.6L7 4.4", tone: "sub", w: 1.8 },
  ]),
  "value-poker": draw("value-card", [
    { d: "M4 12.8L22.6 5.4L33.8 33.4L15 40.8Z", fill: "accent2" },
    { d: "M18.4 6.8L41.6 9.8L37.8 43.6L14.4 40.6Z", fill: "paper" },
    { d: ring(28, 25.2, 8.2, 8, -2, 0.3), fill: "warning" },
    { d: ring(28, 25.2, 4.4, 4.3, 0.6, 0.2), w: 1.7 },
    { d: "M22.4 12.6L25.6 13M30.6 37.6L33.8 38", w: 2 },
  ]),
  xy: draw("two-axes", [
    { d: "M9.4 22.4L42 22M25.4 7.6L25.8 38.4", tone: "sub", w: 1.6 },
    { d: "M8.4 43.4L8.2 4.8M4.2 9.6L8.2 4.4L12.2 9.4" },
    { d: "M4.4 39.8L43.8 39.4M39 35.6L44.4 39.4L39.2 43.4" },
    { d: ring(16.8, 14, 3.7, 3.7, -2, 0.2), fill: "success", w: 1.9 },
    { d: ring(34.4, 13.2, 3.7, 3.7, 0, 0.2), fill: "warning", w: 1.9 },
    { d: ring(33, 30.6, 3.7, 3.7, 1, 0.2), fill: "danger", w: 1.9 },
  ]),
  pin: draw("map-pin", [
    {
      d: "M3.8 25L16.2 20.8L31.8 25L44.4 20.4L44.2 40L31.8 44.4L16.2 40.4L4 44.2Z",
      fill: "moss",
    },
    { d: "M16.2 20.8L16.2 40.4M31.8 25L31.8 44.4", w: 1.7 },
    {
      d: "M24 35Q14 22.4 14.2 14.4Q15 4.4 24.2 4.2Q33.6 4.6 33.8 14.4Q33.4 22.6 24 35Z",
      fill: "danger",
    },
    { d: ring(24, 14.2, 3.9, 3.8, -2, 0.3), fill: "paper" },
  ]),
};

/** The pictures a round can be pinned on, each small: the board itself draws them large. */
export const PICTURE_ART: Record<PinBackdrop, InkDrawing> = {
  grid: draw("plain-grid", [
    { d: "M5 5.4L43 5L43.4 42.8L5.2 43.2Z", fill: "paper" },
    {
      d: "M12.8 6L12.8 42.6M20.4 6L20.4 42.6M28 5.8L28 42.4M35.6 5.8L35.6 42.4M6 13L42.6 12.8M6 20.6L42.6 20.4M6 28.2L42.6 28M6 35.8L42.6 35.6",
      tone: "sub",
      w: 1.4,
    },
  ]),
  target: draw("bullseye", [
    { d: ring(24, 24, 20, 19.8, -2.2, 0.3), fill: "danger" },
    { d: ring(24, 24, 13.8, 13.6, 0.4, 0.2), fill: "paper" },
    { d: ring(24, 24, 7.8, 7.6, 2, 0.2), fill: "danger" },
    { d: disc(24, 24, 2.4), fill: "warning", w: 1.8 },
  ]),
  road: draw("road-to-a-flag", [
    {
      d: "M4 44.4Q15 40 13.2 33.6Q11.6 26.2 21 25Q30.8 23.8 30.2 19.2Q29.8 16.2 33 14.2L39.6 14.6Q37.2 17.2 37.8 20.6Q38.6 30.6 27.2 31.6Q21.8 32.4 22.6 36.6Q23.2 41 17.6 44.6Z",
      fill: "sub",
    },
    {
      d: "M12.4 42.4L15.4 39.6M17.8 35L17.6 31.6M21.4 28.6L25.2 27.8M32.6 23.6L34 20.4",
      tone: "paper",
      w: 1.8,
    },
    { d: "M36.2 14.6L36 3.6L45 6.4L36.2 9.8", fill: "danger" },
  ]),
  mountain: draw("mountain-with-a-flag", [
    { d: "M27 43.2L36.8 24.2L45 43Z", fill: "accent2" },
    { d: "M3 43.4L23.4 13.2L38.6 43.2Z", fill: "accent2" },
    { d: "M17 22.8L20.4 26L23.4 22.4L26.6 25.8L28.6 23.4L23.4 13.2Z", fill: "paper" },
    { d: "M23.4 13.2L23.4 3.8L31.6 6.4L23.6 9.4", fill: "danger" },
    { d: "M14.4 43Q22.6 40 19.6 35.6Q17.4 32 23.2 29.8", tone: "sub", w: 1.8 },
  ]),
  weather: draw("sun-to-storm", [
    { d: ring(33, 14.6, 6.4, 6.2, -2.2, 0.3), fill: "warning" },
    {
      d: "M33 5.6L33 3.6M42 14.6L44.6 14.6M39.6 8.2L41.4 6.2M39.6 21L41.2 22.8M26.6 8.2L25 6.4",
      w: 2,
    },
    {
      d: "M9.6 35.4Q3.4 34.4 4.4 28.6Q5.8 24.4 10.4 25.2Q12.6 18.4 19.4 20Q24.8 21.4 24.8 26.2Q31.4 25.6 31.6 31Q31.4 35.4 26.4 35.4Z",
      fill: "sub",
    },
    { d: "M18.4 31.6L13.4 38.4L18 38.2L14.6 44.6", tone: "warning", w: 2.8 },
    { d: "M9.6 38.4L8.2 42M24.8 38.2L23.4 41.8", tone: "sub", w: 1.8 },
  ]),
  sea: draw("boat-at-sea", [
    { d: "M22 28.6L21.8 5.4L38.4 26.4Z", fill: "danger" },
    { d: "M18.8 28.4L18.8 11.4L8.4 28.2Z", fill: "paper" },
    { d: "M6.4 31.6L41.6 31L36.4 39.4L11.6 39.8Z", fill: "wood" },
    {
      d: "M3.4 43.4Q8.6 39.6 13.8 43.2Q19 46 24 43Q29.2 39.8 34.2 43Q39.6 45.8 44.6 42.6",
      tone: "accent2",
      w: 2.8,
    },
  ]),
  own: draw("your-own-picture", [
    { d: "M4.6 7.4L43.2 6.8L43.6 40.8L4.8 41.4Z", fill: "paper" },
    {
      d: "M3.6 13.8L3.4 5.8L12 5.6M36 5.4L44.4 5.6L44.4 13.6M44.6 34.4L44.6 42L36.4 42.2M12.2 42.6L3.6 42.6L3.6 34.6",
      w: 3,
    },
    { d: "M24 17L24.2 31.4M16.8 24.4L31.4 24", w: 3.2, tone: "accent" },
  ]),
};

/** A star or a burst: `n` points `far` out, with `near` between them. */
const rays = (cx: number, cy: number, n: number, far: number, near: number) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / n;
    // One point in three reaches a little further, as a hand's would.
    const r = i % 2 ? near : far + (i % 3 ? 0 : 0.7);
    return `${i ? "L" : "M"}${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  }).join("") + "Z";

/** Two axes with what each one asks about at its end: `up` beside the upright, `across` over the other. */
const pair = (name: string, up: InkStroke[], across: InkStroke[]) =>
  draw(name, [
    { d: "M7.6 43.6L7.4 4.8M3.6 9.2L7.4 4.4L11.2 9" },
    { d: "M4 40.2L43.8 39.8M39.2 36L44.2 39.8L39.4 43.6" },
    ...up,
    ...across,
  ]);

const WEIGHT: InkStroke[] = [
  { d: ring(21.4, 8.2, 3.7, 3.5, 1.4, 0.2), w: 2.4 },
  { d: "M12.8 23.6L16 12.4L26.8 12.2L30.4 23.2Z", fill: "accent2" },
];
const STAR: InkStroke[] = [{ d: rays(21.6, 14.6, 5, 9.6, 4.4), fill: "warning" }];
const BULB: InkStroke[] = [
  {
    d: "M18.4 19Q18.2 16.6 16 14.4Q13.8 11 16.2 7.4Q19 4 23.4 4.6Q28.6 5.8 28.6 10.6Q28.4 13.6 26.2 15.4Q25 16.8 25 18.8Z",
    fill: "warning",
  },
  { d: "M18.8 22L24.8 21.6M20.2 24.8L23.6 24.6", w: 2 },
];

/** The ready-made pairs of questions, by their id. */
export const PAIR_ART: Record<string, InkDrawing> = {
  "value-effort": pair("value-and-effort", WEIGHT, [
    { d: ring(34.4, 27.4, 8, 7.8, -2, 0.3), fill: "warning" },
    { d: ring(34.4, 27.4, 4.2, 4.1, 0.6, 0.2), w: 1.7 },
  ]),
  "impact-effort": pair("impact-and-effort", WEIGHT, [
    { d: rays(34.4, 27, 8, 9, 5), fill: "danger" },
  ]),
  "urgent-important": pair("urgent-and-important", STAR, [
    { d: "M28.4 34.4L26.4 36.8M39.4 34.4L41.2 36.8", w: 2 },
    { d: "M26.2 21.6Q25.4 17.8 29.6 17.6M42 21.6Q43 17.8 38.8 17.6", w: 2.6 },
    { d: ring(34.2, 27.8, 8, 7.8, -2.2, 0.3), fill: "paper" },
    { d: "M34.2 23.2L34.4 28L37.8 29.8", w: 2 },
  ]),
  "known-unknown": pair("known-and-unknown", BULB, [
    { d: ring(34.4, 27.2, 8.4, 8.2, -2.2, 0.3), fill: "danger" },
    { d: ring(34.4, 27.2, 4.8, 4.7, 0.6, 0.2), fill: "paper", w: 1.8 },
    { d: disc(34.4, 27.2, 1.3), fill: "ink", w: 1.4 },
  ]),
  "confidence-importance": pair("confidence-and-importance", STAR, [
    { d: ring(34.4, 27.2, 8.4, 8.2, -2.2, 0.3), fill: "success" },
    { d: "M30.4 27.6Q32.4 28.8 33.6 31Q35.6 25.6 39 23.4", w: 2.6 },
  ]),
};
