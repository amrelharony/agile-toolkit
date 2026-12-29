import { disc, dot, ring, turn } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** People from the front, head and shoulders; (x, y) is the middle of each head. */
const busts = (...at: [number, number][]) =>
  at
    .map(
      ([x, y]) =>
        `${disc(x, y, 3.2)}M${r1(x - 5.2)} ${r1(y + 9.6)}Q${r1(x - 4.8)} ${r1(y + 4.4)} ${x} ${r1(y + 4.2)}Q${r1(x + 4.8)} ${r1(y + 4.4)} ${r1(x + 5.2)} ${r1(y + 9.6)}Z`
    )
    .join("");

/** Who is hit, from the top rung down: everybody, a queue, two who go round it, nobody. */

export const SEV1 = draw("sev-1-shut-door", [
  { d: "M13.4 4.2L34.6 3.8L35 30L13 30.4Z", fill: "wood" },
  { d: "M10 7.4L38.4 15.8L37.4 19.8L9 11.4Z", fill: "paper" },
  { d: "M38 6.6L9.4 16L10.6 20L39.2 10.6Z", fill: "paper" },
  { d: busts([9.4, 25.4], [19.2, 24.6], [29, 25], [38.6, 25.4]), fill: "danger", w: 1.8 },
  { d: busts([14.2, 34], [24.2, 34.4], [34, 34]), fill: "danger", w: 1.8 },
]);

export const SEV2 = draw("sev-2-broken-lift", [
  { d: "M3.8 4.4L25.8 4L26 43L4 43.4Z", fill: "info" },
  { d: "M6.6 13L13.6 12.8L13.8 43L6.8 43.2Z", fill: "paper" },
  { d: "M17.6 14.6L24 12.4L25 41.4L19 43Z", fill: "paper" },
  { d: "M12.4 6.6L17.4 10.2M17.2 6.4L12.6 10.4", w: 2.2 },
  { d: busts([29.6, 20.4]), fill: "danger", w: 1.8 },
  { d: busts([34.4, 26.8]), fill: "danger", w: 1.8 },
  { d: busts([39.4, 33.4]), fill: "danger", w: 1.8 },
]);

export const SEV3 = draw("sev-3-way-round", [
  { d: "M3.6 45Q43.6 45 44.6 4.4L33.8 4.2Q33.4 34.4 3.8 34.4Z", fill: "accent2" },
  { d: "M8.2 19.6L7.4 27.4M24.6 19.2L25.2 27", w: 2.4 },
  { d: "M4 10.4L28.6 9.8L28.8 19.2L4.2 19.8Z", fill: "paper" },
  { d: "M10.6 10.4L5.4 19.4M18.8 10.2L13.4 19.4M27 10L21.6 19.4", w: 3 },
  { d: busts([15.4, 31.2], [33.6, 20.6]), fill: "warning", w: 1.8 },
]);

export const SEV4 = draw("sev-4-quiet-desk", [
  { d: "M8.8 35.4L8 44.4M39.4 35L40.2 44" },
  { d: "M22.8 25.4L22.6 31.6M17.4 31.4L28.4 31.2" },
  { d: "M11 7.4L35 7L35.2 25L11.2 25.4Z", fill: "accent" },
  { d: `M23 11L23 17.4${dot(23, 21)}`, w: 2.8 },
  { d: "M37.4 25.6L42.6 25.4L42.2 31L37.8 31.2Z", fill: "paper", w: 1.8 },
  { d: "M4 31.6L44 31L44.2 35L4.2 35.6Z", fill: "wood" },
]);

/** Where an incident stands: burning, held, out. */

const FLAME =
  "M24.6 3.6Q26.4 11 33 16.4Q40.4 23 39.6 31.4Q37.6 43.6 24.4 44.4Q10.6 43.6 8.6 31.6Q8.4 24 14.4 18.4Q15.6 23.4 19 24.4Q17.4 13.4 24.6 3.6Z";
const HEART =
  "M24.6 25Q25.6 29.4 29.4 32Q31.8 36.8 27.6 40.4Q24.4 42.2 20.4 40.4Q16.4 37 18.6 32.8Q22.8 30 24.6 25Z";

export const ACTIVE = draw("incident-active", [
  { d: FLAME, fill: "danger" },
  { d: HEART, fill: "warning", w: 1.8 },
]);

/** The flame again, at a share of its size, its foot at (x, 44.4). */
const low = (d: string, size: number, x: number) =>
  d.replace(
    /(-?[\d.]+) (-?[\d.]+)/g,
    (_, a: string, b: string) =>
      `${r1((Number(a) - 24.4) * size + x)} ${r1(44.4 - (44.4 - Number(b)) * size)}`
  );

const pour = (d: string) => turn(d, 112, 15, 15);

export const MITIGATED = draw("incident-mitigated", [
  {
    d: "M24.6 17.6Q34.4 19 34.6 31Q31.6 28.2 28.8 29.4Q27.4 24.6 20.6 24.8Z",
    fill: "info",
    w: 1.8,
  },
  { d: pour("M5.6 8.6L9 25.4Q15 27.8 21 25.4L24.4 8.6Q15 12.4 5.6 8.6Z"), fill: "accent2" },
  { d: pour("M5.6 8.6Q15 4.4 24.4 8.6Q15 12.4 5.6 8.6Z"), fill: "info" },
  { d: low(FLAME, 0.46, 32.6), fill: "danger" },
  { d: low(HEART, 0.46, 32.6), fill: "warning", w: 1.4 },
]);

export const RESOLVED = draw("incident-resolved", [
  { d: "M20.6 32.6Q13.6 28.6 19 23Q25.4 17.6 19.6 11.8Q16.2 8 20.4 4", tone: "sub", w: 2.4 },
  { d: "M10.4 28Q7.4 24.6 10.8 20.8", tone: "sub", w: 2 },
  { d: "M7 37.6L30.4 41.2L29.8 45L6.4 41.4Z", fill: "wood" },
  { d: "M29.6 34.6L6.6 41.4L7.8 45L30.8 38.4Z", fill: "wood" },
  { d: ring(35.6, 18.6, 8.6, 8.6, -2.2, 0.3), fill: "success" },
  { d: "M31.2 19L34.4 22.6L40.4 14.4", w: 2.8 },
]);

/** The figures at the top. */

export const SIREN = draw("siren", [
  {
    d: "M24 3.6L24 7.6M8.4 9.4L11.8 12.6M39.6 9.2L36.2 12.4M4 22L8.6 22.4M44 21.6L39.6 22.2",
    tone: "sub",
    w: 2,
  },
  { d: "M13.4 32.4Q12.6 13 24 12.6Q35.4 13 34.6 32.4Z", fill: "danger" },
  { d: "M20 29.6Q19.6 20.4 23.6 18.4", w: 2 },
  { d: "M8.4 32.6L39.6 32.2L40.4 43L7.8 43.4Z", fill: "paper" },
]);

export const RECOVERY = draw("recovery-watch", [
  { d: "M19.6 4.4L28.6 4.2L28 8.6L20 8.8Z", fill: "warning" },
  { d: "M36.4 15.2L38.6 12.8M36.8 11.2L40.6 14.6", w: 3 },
  { d: ring(24, 27, 17, 17, -2.2, 0.3), fill: "paper" },
  { d: "M24 27L24.2 14.4Q36.6 15.4 36.4 28.4Z", fill: "success", w: 1.8 },
  { d: "M24 27L36 28.2", w: 2.8 },
  { d: "M24 12.4L24 14M9.6 27L11 27M38.4 27L37 27M24 39.8L24 41.4", w: 1.8 },
]);

export const CRACKED = draw("cracked-shield", [
  { d: "M24 4Q32 9.4 41.4 9.4Q42.6 33.4 24 44.4Q5.4 33.4 6.6 9.4Q16 9.4 24 4Z", fill: "accent2" },
  { d: "M27.4 6.2L20.6 16.4L28.2 21.6L20.4 29.4L26.4 34.4L22.6 43.4", w: 2.8 },
  { d: "M20.6 16.4L14.4 17.8M28.2 21.6L34 19.6M20.4 29.4L16 28.4", w: 2 },
]);

export const REPORTS = draw("report-stack", [
  { d: "M9.6 12.4L33.6 4.8L41.4 33.4L17.6 41Z", fill: "accent2" },
  { d: "M7 10L32 7.4L35 38L10.2 40.8Z", fill: "wood" },
  { d: "M6 11.4L30.8 11L31.2 43.6L6.4 44Z", fill: "paper" },
  { d: "M11 18.6L26 18.4M11 25L26.2 24.8M11.2 31.4L20.6 31.2", tone: "sub", w: 2 },
  { d: "M11.2 37.4L15.6 37.4", tone: "danger", w: 2.8 },
]);

/** Who leads and who writes, in the colour of the person named. */

export const COMMANDER = draw("commander", [
  { d: "M5 44.6Q6 33.4 17 31.4L30.4 31.4Q41.6 33.4 42.6 44.6Z", fill: "accent" },
  { d: ring(23.6, 20.4, 10, 11, -2.2, 0.3), fill: "paper" },
  { d: "M11.4 16.4Q12 5 23.6 4.6Q35.2 5 35.8 16.4Q23.6 11.4 11.4 16.4Z", fill: "accent" },
  { d: `${dot(19.4, 20)}${dot(27.4, 20)}`, w: 2.8 },
  {
    d: "M22.4 24.4L31.4 23.6Q35 24.6 34.4 28.4Q32.6 31.8 28.8 30.6L26.6 27.8L22.6 28Z",
    fill: "warning",
    w: 1.8,
  },
  { d: "M38.6 22L43.4 19.6M39.4 26.4L44.6 26.8M38 30.4L41.4 33", tone: "sub", w: 1.8 },
]);

export const SCRIBE = draw("scribe", [
  { d: "M5 44.6Q6 33.4 17 31.4L30.4 31.4Q41.6 33.4 42.6 44.6Z", fill: "accent" },
  { d: ring(23.6, 20.4, 10, 11, -2.2, 0.3), fill: "paper" },
  { d: "M13 20Q10.6 6.6 23.6 6.4Q36.6 6.6 34.2 20Q31.4 13.6 24 14.4Q16 14 13 20Z", fill: "accent" },
  { d: `${dot(19.8, 21.4)}${dot(27.4, 21.4)}M20.6 26.2Q23.6 28.4 26.6 26`, w: 2.2 },
  { d: "M27.4 9.8L30.6 7L43 20.6L43.6 24.8L39.4 23.6Z", fill: "warning", w: 1.8 },
  { d: "M13.6 35.4L31.6 35L31.8 44.8L13.8 45Z", fill: "paper" },
  { d: "M17.4 39.4L27.8 39.2", tone: "sub", w: 1.8 },
]);
