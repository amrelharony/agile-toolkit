import { ring } from "@/lib/ink/pen";
import type { InkDrawing, InkStroke } from "@/lib/ink/types";
import type { PinBackdropId } from "@/lib/quick-vote/backdrop-ids";

/**
 * The built-in pictures a round is pinned on, in full ink on a 100-unit square,
 * for the shared screen and the phones. What stands where is what
 * `lib/quick-vote/backdrops` says each picture shows, so a spot means the same
 * to somebody who hears the sentence and somebody who sees the drawing.
 *
 * Loads with the grid views only, like the sentences.
 */
const scene = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: "0 0 100 100",
  pen: 1.15,
  opaque: true,
  strokes,
});

const tree = (x: number, y: number, h: number): InkStroke[] => [
  { d: `M${x} ${y - h * 0.28}L${x + 0.2} ${y}`, w: 1.3 },
  {
    d: `M${x + 0.4} ${y - h}L${x - h * 0.36} ${y - h * 0.26}L${x + h * 0.38} ${y - h * 0.28}Z`,
    fill: "success",
  },
];

export const PIN_SCENES: Record<Exclude<PinBackdropId, "grid">, InkDrawing> = {
  target: scene("pin-target", [
    { d: ring(50, 50, 44, 43.6, -2.2, 0.24), fill: "danger" },
    { d: ring(50, 50, 31, 30.7, 0.4, 0.2), fill: "paper" },
    { d: ring(50, 50, 18, 17.8, 2, 0.2), fill: "danger" },
    { d: ring(50, 50, 6, 5.9, -1, 0.2), fill: "warning" },
  ]),
  road: scene("pin-road", [
    {
      d: "M0 25.4Q12 14 25 22Q38 9 53 19Q62 12.6 72 18Q86 9.6 100 16.4",
      fillD: "M-1 25.4Q12 14 25 22Q38 9 53 19Q62 12.6 72 18Q86 9.6 101 16.4L101 101L-1 101Z",
      fill: "moss",
    },
    ...tree(40, 33, 15),
    {
      d: "M4 96.4Q30 84 26 66Q22 50 46 46Q70 42 66 28Q63 16 84 12L92.4 16Q76 20 78 30Q82 48 56 52Q37 56 40 66Q44 86 20 97.4",
      fillD:
        "M4 96.4Q30 84 26 66Q22 50 46 46Q70 42 66 28Q63 16 84 12L92.4 16Q76 20 78 30Q82 48 56 52Q37 56 40 66Q44 86 20 97.4Z",
      fill: "sub",
      w: 1.3,
    },
    {
      d: "M13 95.4L17.6 92.4M25 86.4L29.4 81.4M33 75.6L33.2 69.6M34.6 60.2L38.6 56M45 51.4L51 49.4M58.6 46.8L64.6 43.4M70.4 37.6L72.2 31.4M73.6 24.4L78 19.6",
      tone: "paper",
      w: 1.5,
    },
    ...tree(12, 52, 21),
    ...tree(63, 79, 22),
    ...tree(83, 91, 17),
    { d: "M87.4 14.6L87.2 2.4L96.6 5.6L87.4 9.2", fill: "danger", w: 1.3 },
  ]),
  mountain: scene("pin-mountain", [
    { d: ring(18, 18, 7, 6.9, -2, 0.26), fill: "warning" },
    {
      d: "M18 6.8L18.2 4M18.2 29.2L18 32M6.8 18L4 18.2M29.2 18.2L32 18M10.2 10.2L8.2 8.4M25.8 25.8L27.8 27.8M25.8 10.4L27.8 8.2M10.2 25.8L8.2 27.6",
    },
    {
      d: "M74.6 34.2Q73.4 28.6 79.4 28.6Q82 23 87.6 25.2Q94 24.8 93.8 30.2Q98 31 96.4 34.2Z",
      fill: "paper",
    },
    { d: "M2 94L30 46L55.4 93.8Z", fill: "info" },
    { d: "M21 94L58 20L98 93.8Z", fill: "accent2", w: 1.3 },
    {
      d: "M50.6 35L58 20L66.4 35.4L61.8 32L57.6 37.4L54.2 32.6Z",
      fill: "paper",
    },
    {
      d: "M27 93.2Q32 91.2 35 88.4M38.2 85Q39.8 82 38.6 78.6M37.4 75Q38 71.4 41.4 69.4M45.4 67.4Q49.4 66 52.6 64M56 61Q57.8 57.4 55.8 54M53.6 50.4Q52.4 47 53.6 43.6M55 40.4L56.2 38",
      w: 1.7,
    },
    { d: "M58 20.6L57.8 5.4L69.6 9.2L58.2 13.4", fill: "danger", w: 1.3 },
    ...tree(10, 94.4, 13),
    ...tree(88, 94.2, 15),
    {
      d: "M0 94.6Q50 93 100 94.2",
      fillD: "M-1 94.6Q50 93 101 94.2L101 101L-1 101Z",
      fill: "moss",
      w: 1.3,
    },
  ]),
  weather: scene("pin-weather", [
    { d: ring(80, 20, 10, 9.8, -2, 0.24), fill: "warning", w: 1.3 },
    {
      d: "M80 6.4L80.2 2.4M80.2 33.8L80 37.6M66.4 20L62.2 20.2M93.6 20.2L97.6 20M70.4 10.4L67.4 7.4M89.8 29.8L92.8 32.6M89.8 10.4L92.6 7.2M70.4 29.8L67.6 32.6",
    },
    {
      d: "M37 61.2Q32.6 51 43.4 49.6Q47.4 40.4 57.4 44.4Q68.6 42.2 68.8 52.6Q77.2 54.4 72.8 61Z",
      fill: "paper",
      w: 1.3,
    },
    {
      d: "M7 83.2Q3 72.4 14.4 70.8Q18.2 61.4 29 65.8Q40 63.8 40.2 74.6Q48.8 76.6 44.2 83Z",
      fill: "sub",
      w: 1.3,
    },
    {
      d: "M11 86.6L8.6 93.2M15.8 87.6L13 96.4M34.4 87L31.6 95.2M40 86.4L38 92.4",
      tone: "accent2",
      w: 1.5,
    },
    {
      d: "M22.6 83.2L16.8 91.8L21.8 91.6L18.4 98.8L29.2 88.6L24.4 88.8L28.2 83.2",
      fill: "warning",
    },
  ]),
  // The horizon and the waves keep clear of the grid's own lines, at each fifth.
  sea: scene("pin-sea", [
    {
      d: "M0 37.4Q50 34.6 100 37.2",
      fillD: "M-1 37.4Q50 34.6 101 37.2L101 101L-1 101Z",
      fill: "accent2",
    },
    { d: "M65 37.2Q79 23.6 95.4 37Z", fill: "warning" },
    { d: "M82 29.8Q84.4 21.2 79 13.4", w: 1.7 },
    {
      d: "M79 13.4Q71.4 11.8 68.2 18.4M79 13.4Q87.2 10.8 90.8 17.2M79 13.4Q79.8 6.4 73.2 4.2M79 13.4Q84.4 6.6 89.8 8.2",
      tone: "success",
      w: 1.9,
    },
    { d: "M28.8 60.4L28.6 33", w: 1.4 },
    { d: "M30.6 35L44.2 56.6L30.8 57Z", fill: "danger" },
    { d: "M26.6 39.8L16.6 56.8L26.8 57Z", fill: "paper" },
    { d: "M12.6 61.8L45.4 61.2L39.6 70.6L19 71Z", fill: "wood", w: 1.3 },
    {
      d: "M2.4 67.6Q5.8 65.4 9.2 67.4M49 67.4Q52.8 65.2 56.4 67.2M60 53.6Q63.6 51.4 67.2 53.4M84 47Q87.4 45 90.8 46.8M83 67.4Q86.4 65.2 89.8 67.2",
      w: 1,
    },
    { d: "M59.6 98.8L66.4 88.6L71.2 92.8L77.4 85.4L85.2 98.6Z", fill: "sub" },
    {
      d: "M1.6 76Q8 71.6 14 76Q20 80.2 26 76Q32 71.8 38 76Q44 80.2 50 76Q56 71.8 62 76Q68 80.2 74 76Q80 71.8 86 76Q92 80 98.4 76",
      w: 1.5,
    },
  ]),
};
