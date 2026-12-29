import { dot, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The five Cynefin domains, as what a problem there is like; and the flask of a probe. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Clear: a list everybody ticks off the same way. */
export const CHECKLIST = draw("checklist", [
  { d: "M8.4 8.2L39.4 7.4L40.2 44L7.8 44.4Z", fill: "wood" },
  { d: "M12.4 12.4L35.6 11.8L36 40.2L12 40.6Z", fill: "paper", w: 1.8 },
  { d: "M17.6 5.2Q24 2.8 30.2 5L31 11.4L16.8 11.8Z", fill: "accent2" },
  { d: "M15.8 19.4L18.4 22L22.6 16.2M15.8 27.4L18.4 30L22.6 24.2", tone: "success", w: 2.8 },
  { d: "M15.8 35.2L18.4 37.6L22.6 32.2", tone: "success", w: 2.8 },
  { d: "M26.2 20.2L32.4 20M26.2 28.2L32 28M26.2 36L31.6 35.8", tone: "sub", w: 1.8 },
]);

/** A cog's outline: `n` teeth between the two radii. */
function cog(cx: number, cy: number, outer: number, inner: number, n: number): string {
  const at = (r: number, a: number) => `${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  const step = (Math.PI * 2) / n;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * step - 0.12;
    pts.push(at(inner, a - step * 0.27), at(outer, a - step * 0.17));
    pts.push(at(outer, a + step * 0.17), at(inner, a + step * 0.27));
  }
  return `M${pts.join("L")}Z`;
}

/** Complicated: a mechanism somebody trained can take apart. */
export const COG_UNDER_LENS = draw("cog-under-lens", [
  { d: "M30.8 34L34.4 30.6L45 40.8Q45.4 44.6 41.4 45Z", fill: "wood" },
  { d: ring(20.4, 20.4, 17, 16.8, -2.3, 0.3), fill: "paper", w: 2.8 },
  { d: cog(20.4, 20.4, 11.6, 8.2, 8), fill: "info" },
  { d: ring(20.4, 20.4, 3.2, 3.2, -2.3, 0.3), fill: "paper", w: 1.8 },
  { d: "M8.4 15.4Q10.2 10.6 14.6 8.6", tone: "sub", w: 1.6 },
]);

/** Complex: a tangle, and the one thread somebody has begun to pull. */
export const TANGLE = draw("tangle", [
  { d: ring(17.4, 20.4, 13.8, 13.2, -1, 0.2), fill: "accent" },
  {
    d: "M28.6 26.4C22 33.4 7.4 31 8.2 19.6C9.4 9.4 24.4 8.6 26 18.4C26.4 27.4 13.8 28.2 13 20.8C13.4 14.6 21 14.8 21 20.4",
    w: 1.8,
  },
  { d: "M5.4 15.4C15 11.4 25.4 21.4 27.4 28.8M10 31C9.4 22.6 19 9.8 28.6 12.6", w: 1.7 },
  { d: "M28 29.4Q33.4 28.4 37 33.2Q38.8 39.4 33.8 40Q29.6 38.4 32.6 34Q37 30.4 45 35.6" },
]);

/** Chaotic: lightning, and everything sliding off the desk. */
export const TIPPING_DESK = draw("tipping-desk", [
  { d: "M28.4 3.2L17.8 15.6L24.2 15L20.4 26.4L34.6 11.6L27.4 12.2Z", fill: "warning" },
  { d: "M4 33.6L42.4 23.8L43.8 28.6L5.4 38.6Z", fill: "wood" },
  { d: "M11.6 37L15.2 45M37.4 30.4L43.4 40.4", w: 2.6 },
  { d: "M5 22.4L12.4 20.4L13.6 28L7 29.8Z", fill: "paper", w: 1.9 },
  { d: "M4.8 24.6Q1.8 26 4 28.4L6.2 28", w: 1.7 },
  { d: "M37 12.6L43.8 14.8L41.6 21.4L34.8 19Z", fill: "paper", w: 1.8 },
  { d: "M8 13.6L10.4 16.4M14.6 9.8L15.4 13M31 21.6L32.6 23.4", tone: "sub", w: 1.6 },
]);

/** Confused: a signpost whose arms both ask. */
export const QUERY_SIGNPOST = draw("query-signpost", [
  { d: "M21.8 45L22.6 4.4L26.2 4.2L26.4 45Z", fill: "wood" },
  { d: "M13.4 6.4L36.4 5.6L45 13L37 20.8L13.8 20.6Z", fill: "paper" },
  { d: "M34.8 23.8L11.4 23.2L3 30.4L11.2 37.6L35 37.4Z", fill: "plum" },
  { d: "M21.4 11.4Q22.6 8.2 26.2 8.8Q29.6 10 28 12.8Q25.6 13.8 25.4 15.4", w: 2 },
  { d: dot(25.2, 18), w: 2.6 },
  { d: "M17.4 28.6Q18.6 25.4 22.2 26Q25.6 27.2 24 30Q21.6 31 21.4 32.4", w: 2 },
  { d: dot(21.2, 35), w: 2.6 },
  { d: "M10 45Q24 46.4 39 44.8", tone: "sub", w: 1.6 },
]);

/** A probe under way: the flask, half full and bubbling. */
export const FLASK_TESTING = draw("flask-testing", [
  {
    d: "M19 7L19.4 18.6L7.8 39.4Q6.6 44 11.4 44.2L36.8 44Q41.4 43.4 40 39L28.6 18.4L29 7Z",
    fill: "paper",
  },
  {
    d: "M13 30.6Q20 28 25 30.4Q30 32.4 35 30.2L40 39Q41.4 43.4 36.8 44L11.4 44.2Q6.6 44 7.8 39.4Z",
    fill: "accent",
  },
  { d: "M16.4 6.6Q24 5.2 31.6 6.4", w: 2.8 },
  { d: ring(18.6, 37.4, 2.2), w: 1.7 },
  { d: ring(28.4, 38.4, 1.7), w: 1.7 },
  { d: `${dot(24, 34)}${dot(23, 22)}${dot(25.4, 15)}`, w: 2.6 },
]);

/** The probe has a result. */
export const FLASK_TESTED = draw("flask-tested", [
  {
    d: "M19 7L19.4 18.6L7.8 39.4Q6.6 44 11.4 44.2L36.8 44Q41.4 43.4 40 39L28.6 18.4L29 7Z",
    fill: "paper",
  },
  {
    d: "M13 30.6Q24 29 35 30.2L40 39Q41.4 43.4 36.8 44L11.4 44.2Q6.6 44 7.8 39.4Z",
    fill: "success",
  },
  { d: "M16.4 6.6Q24 5.2 31.6 6.4", w: 2.8 },
  { d: "M17.6 36.4L22.4 40.8L31 32.2", w: 3 },
]);
