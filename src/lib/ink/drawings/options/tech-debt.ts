import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Technical debt: what is owed, what it drips away each sprint, how long it has
 * been left, and the two things an item is rated on. Impact is a wall with a
 * crack to a step, effort a pile with a weight to a step.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A slip that says I owe you. */
export const IOU = draw("iou", [
  { d: "M9.6 8.6L43.6 5.4L45 34.4L11.4 37.6Z", fill: "accent2" },
  { d: "M4 13.4L38.6 11.6L39.8 41.4L4.8 43Z", fill: "paper" },
  { d: "M10.8 20L11.4 31.6M8.4 20.2L13.4 19.8M9 31.8L14 31.4", w: 2.6 },
  { d: ring(20.8, 25.4, 4, 5.8, -2, 0.3), w: 2.6 },
  { d: "M28.4 19L28.8 27.4Q29.6 31.2 32.2 30.8Q35 30.2 34.8 26.8L34.4 18.6", w: 2.6 },
  { d: "M9.8 37.4L24.6 36.6", tone: "sub", w: 1.8 },
]);

/** A coin that leaks: a little of it gone every sprint. */
export const LEAKING_COIN = draw("leaking-coin", [
  { d: ring(22, 18, 14.6, 14.2, -2.2, 0.3), fill: "warning", fillD: disc(22, 18, 14.6, 14.2) },
  { d: ring(22, 18, 9.4, 9, -1.2, 0.2), tone: "sub", w: 1.8 },
  { d: "M18.2 22.4L26 13.6", w: 2.4 },
  { d: `${dot(18.4, 14.8)}${dot(25.4, 21)}`, w: 3.6 },
  {
    d: "M33.6 25Q38.4 31 37.4 34Q36 37 33.2 36.8Q30 36.2 30 33.2Q30.2 30.4 33.6 25Z",
    fill: "warning",
  },
  {
    d: "M20.6 36Q23.4 39.6 22.8 41.8Q21.8 43.8 20 43.6Q17.8 43 18 40.8Q18.2 39.2 20.6 36Z",
    fill: "warning",
    w: 2,
  },
]);

/** The box nobody has opened for a long time. */
export const COBWEBBED_BOX = draw("cobwebbed-box", [
  { d: "M7.4 16.4L40.4 15.6L41.4 43L8.4 44Z", fill: "wood" },
  { d: "M4 7.4L43.6 6.2L44.2 15.4L4.6 16.6Z", fill: "wood" },
  { d: "M8.6 17L25.4 17M8.6 17L22.4 27.4M8.6 17L9 35.4", w: 1.8 },
  {
    d: "M14.8 17.2Q14 19.4 13.6 20.8Q11.8 22.2 8.8 23.2M21.2 17.2Q20 22 18.6 24.4Q14.6 28.2 9 29.8",
    w: 1.8,
  },
  { d: "M33 15.6L33.2 27.4", w: 1.6 },
  { d: "M29.6 29.4L25.8 27M29.4 32L25.4 34.6M36.8 29.4L40 27M37 32L40.2 34.6", w: 1.8 },
  { d: ring(33.2, 31, 3.8, 4, -2, 0.2), fill: "danger", fillD: disc(33.2, 31, 3.8, 4), w: 2 },
]);

/** The tray work waits in, this debt's slip going in on top. */
export const IN_THE_TRAY = draw("in-the-tray", [
  { d: "M12.6 4.6L33.4 3.6L34.4 26L13.6 27Z", fill: "paper" },
  { d: "M17.6 10.4L28.8 9.8M17.8 15.8L25.4 15.4", tone: "sub", w: 2 },
  { d: "M8 21L40.4 19.8L41 27L8.4 28Z", fill: "accent2" },
  {
    d: "M3.6 24.4L10.4 24.2L12.8 32.4L35.4 31.8L37.6 23.6L44.6 23.4L42.4 43L5.8 43.8Z",
    fill: "wood",
  },
]);

/** The far corner of the map, where nothing gets paid down first. */
export const COBWEB = draw("cobweb", [
  { d: "M45 45L4 44M45 45L12 12M45 45L44 4M45 45L6 27M45 45L27 6", tone: "sub", w: 2 },
  {
    d: "M33 44.8Q33.2 41.6 34 40.2Q34.6 37.4 36.6 36.6Q37.6 34.4 40.2 34Q42 32.8 44.8 33M21 44.4Q21.6 38.6 23.4 35.2Q24.2 29.6 28.4 28.4Q30 23.6 35.2 23.4Q38.8 21.2 44.4 21M9.6 44.2Q10 35.4 12.6 30.2Q13.6 22.6 19.8 19.8Q22.4 13.4 30.2 12.6Q35.6 9.4 44 9.6",
    tone: "sub",
    w: 1.8,
  },
]);

const BRICKS: InkStroke[] = [
  { d: "M4.6 6L43.4 4.8L44 43L5 44Z", fill: "wood" },
  {
    d: "M5 15.4L43.6 14.4M5 25L43.6 24.2M5 34.6L43.8 33.8M18 6L18.2 15M31.4 5.4L31.6 14.6M11.6 15.4L11.8 24.8M25 15L25.2 24.4M37.6 14.8L37.8 24.2M18.2 25L18.4 34.4M31.6 24.4L31.8 34M11.8 34.8L12 43.6M25.2 34.4L25.4 43.4M37.8 34L38 43",
    tone: "sub",
    w: 1.4,
  },
];
/** A crack to a step; the fifth goes right through and takes a brick out. */
const CRACKS: InkStroke[] = [
  { d: "M29 5.2L26.4 10.6L30.4 14.8L27.4 20.6", w: 3 },
  { d: "M5 29.6L11 27.4L14.6 32.4L20.4 30.4", w: 3 },
  { d: "M43.8 30L37.8 31.6L35.4 27L30.8 29.2L27.4 25.4", w: 3 },
  { d: "M14.4 43.6L17.6 38.4L14.6 34.6M12.4 5.8L14.4 11.4L10.6 15.4L13 20.6", w: 3 },
  {
    d: "M27.4 20.6L20.4 30.4L26.6 35.4L23.4 43.4L36 43.2L33.6 36.8L37 32.4L30.8 29.2Z",
    fill: "ink",
    w: 2.6,
  },
];

/** The wall as it stands at an impact of 0 (not rated: whole) to 5. */
export const WALLS: readonly InkDrawing[] = [0, 1, 2, 3, 4, 5].map((n) =>
  draw(`impact-${n}`, [...BRICKS, ...CRACKS.slice(0, n)])
);

const FLOOR: InkStroke = { d: "M4 44.6Q24 45.6 44 44.4", tone: "sub", w: 1.6 };
/** The pile from the floor up, each a little askew. */
const SLABS = [
  "M5 37.2L43 36.8L43.6 44L4.4 44.2Z",
  "M7.2 30L41.4 29.8L42.2 36.6L6.4 37.2Z",
  "M5.6 23L39.4 22.4L40.4 29.4L5 30Z",
  "M8.4 15.8L42 15.6L42.6 22.4L7.8 23Z",
  "M7 8.8L39.6 8.4L40.2 15.4L6.4 15.8Z",
];
/** Where the top one is taken hold of: its middle, and how high the pile is there. */
const GRIPS: readonly (readonly [number, number])[] = [
  [24, 37],
  [24.2, 30],
  [22.6, 22.8],
  [25.2, 15.8],
  [23.4, 8.8],
];

/** The pile at an effort of 0 (not rated: the place for it) to 5. */
export const WEIGHTS: readonly InkDrawing[] = [0, 1, 2, 3, 4, 5].map((n) => {
  if (n === 0) {
    const place =
      "M5 44L5.2 41M5.6 37.4L9 37.2M14 37L20 37M25 36.8L31 36.8M36 36.8L42 36.8M43 40L43.4 44";
    return draw("effort-0", [FLOOR, { d: place, tone: "sub", w: 1.8 }]);
  }
  const [x, y] = GRIPS[n - 1];
  const grip = `M${x - 5} ${y}Q${x - 5.4} ${y - 5.6} ${x} ${y - 5.6}Q${x + 5.4} ${y - 5.4} ${x + 5} ${y}`;
  return draw(`effort-${n}`, [
    FLOOR,
    { d: grip, w: 2.6 },
    ...SLABS.slice(0, n).map((d): InkStroke => ({ d, fill: "info" })),
  ]);
});
