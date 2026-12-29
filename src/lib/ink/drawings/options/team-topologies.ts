import { disc, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** Team Types' pictures: the four types of team, and the three ways two of them work together. */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A cog's outline: flat teeth, evenly round it. */
function cog(cx: number, cy: number, root: number, tip: number, teeth: number, turn = 0): string {
  const at = (r: number, a: number) => `${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  const step = (2 * Math.PI) / teeth;
  let d = "";
  for (let i = 0; i < teeth; i++) {
    const a = turn + i * step;
    d += `${i ? "L" : "M"}${at(root, a - step * 0.3)}L${at(tip, a - step * 0.18)}L${at(tip, a + step * 0.18)}L${at(root, a + step * 0.3)}`;
  }
  return `${d}Z`;
}

/** Stream-aligned: a boat that goes with its own stream. */
export const TYPE_STREAM = draw("type-stream", [
  { d: "M22.6 27.6L22.4 5.6", w: 2.4 },
  { d: "M25 8L25.2 23.4L37.8 23.2Q34.6 12.8 25 8Z", fill: "paper" },
  { d: "M20 12.4L20.2 23.6L11.4 23.4Q13.4 16.8 20 12.4Z", fill: "warning" },
  { d: "M8.4 27.6L38.6 27.2Q36.4 37.4 29.4 37.6L17 37.6Q10.4 36.4 8.4 27.6Z", fill: "wood" },
  {
    d: "M2.4 34.4Q8 30.2 13.6 34.4Q19.4 38.6 25 34.4Q30.6 30.4 36.2 34.4Q41 37.6 45.6 34L45.4 44.4L2.8 44.6Z",
    fill: "accent2",
  },
  { d: "M9 40.6Q13 38.4 17 40.6M28 40.4Q32 38.2 36.4 40.4", w: 1.6 },
]);

/** Platform: a deck others stand their own things on. */
export const TYPE_PLATFORM = draw("type-platform", [
  { d: "M8 30L14.4 30L14 43.8L8.4 44ZM33.8 30L40.4 30L39.8 43.8L34 44Z", fill: "wood" },
  { d: "M8.4 9.6L21 9.4L21.2 22.4L8.2 22.6Z", fill: "accent2" },
  { d: "M27 13.4L33.4 6.4L40 13.2L39.8 22.4L27.2 22.6Z", fill: "accent3" },
  { d: "M31.6 22.2L31.8 17L35.6 17L35.6 22.2M12 13.6L17.4 13.4", w: 1.7 },
  { d: "M2.8 22.8L45.2 22.4L45 30L3.2 30.4Z", fill: "wood", w: 2.4 },
]);

/** Enabling: somebody showing how it's done. */
export const TYPE_ENABLING = draw("type-enabling", [
  { d: "M27.4 28L24.2 44M39.8 28L43.4 43.8", w: 2.2 },
  { d: "M20.6 5.4L45.4 5L45.2 28L21 28.4Z", fill: "paper", w: 2.4 },
  { d: "M26 22.4L31.2 15.4L35.4 18.6L41 10.8M36.8 10.6L41.2 10.4L41.4 14.6", w: 2 },
  ...person(11.4, 20, 1.36, "accent3"),
  { d: "M17.2 31.4L25.4 25.8", w: 2.8 },
]);

/** Complicated subsystem: wheels that have to mesh. */
export const TYPE_SUBSYSTEM = draw("type-subsystem", [
  { d: cog(17.2, 18, 10.6, 15, 8, 0.2), fill: "plum" },
  { d: cog(35.4, 34.6, 7.6, 11.4, 7, -0.46), fill: "wood" },
  { d: ring(17.2, 18, 4, 4, -2, 0.3), fill: "paper", w: 2 },
  { d: disc(35.4, 34.6, 2.4), fill: "paper", w: 1.8 },
]);

/** No type yet: a tag nobody has written on. */
export const TYPE_NONE = draw("type-none", [
  { d: "M4 25.4L15.6 11.4L44.2 11.8L44 38.4L15.4 38.6Z", fill: "paper" },
  { d: ring(14.4, 25, 2.8, 2.8, -2, 0.3), fill: "wood", w: 1.8 },
]);

/** Collaborating: two carry one thing. */
export const MODE_COLLABORATING = draw("mode-collaborating", [
  ...person(10.6, 13.6, 1.4, "accent2"),
  ...person(37.4, 13.4, 1.4, "accent3"),
  { d: "M14.6 24.4L33.6 24.2L33.4 40L14.8 40.2Z", fill: "wood", w: 2.4 },
  { d: "M14.8 30L33.4 29.8M24 24.4L24.2 29.8", w: 1.7 },
]);

/** As a service: a plug, and the socket it goes in. */
export const MODE_SERVICE = draw("mode-service", [
  { d: "M3.4 10.4L16.4 10.2L16.6 37.4L3.6 37.6Z", fill: "accent2", w: 2.4 },
  { d: "M16.4 19L10.4 19M16.4 29L10.4 29", w: 3 },
  { d: "M20.6 19.2L27.4 19M20.6 29L27.4 29", w: 2.8 },
  { d: "M27.2 14.2L33.6 14Q40.4 16.4 40.4 24Q40.2 31.6 33.8 33.8L27.4 34Z", fill: "warning" },
  { d: "M40.4 24Q46.6 24.6 44.4 33Q42 43 31.4 43.6", w: 2.6 },
]);

/** Facilitating: one steadies the ladder, the other climbs. */
export const MODE_FACILITATING = draw("mode-facilitating", [
  { d: "M25.4 44.4L31.4 5.4M37.6 44.2L41.4 5.2", w: 2.4 },
  { d: "M26.6 37L38 36.8M27.8 29.4L38.8 29.2M30.8 9.6L41 9.4", w: 1.9 },
  ...person(35, 9.8, 1.1, "warning"),
  ...person(12, 19.6, 1.4, "accent3"),
  { d: "M18.4 31L26 27.4", w: 2.8 },
]);
