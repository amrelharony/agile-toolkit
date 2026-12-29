import { disc, dot, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Meet the Cast: one thing for each colleague, named in the words of their own
 * card, and never the colleague (DNA-SPEC §9). By card id: the cards' text is for
 * readers of the book, and this file can be fetched by anybody.
 */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

const POT = draw("cast-pot", [
  { d: "M31.6 27Q39 26 39.6 16.4L44.4 13.4", w: 3.4 },
  { d: "M11.8 21Q3 19.6 4.6 30Q6 36.4 9.6 36.6", w: 3 },
  { d: "M12.4 18L30.4 17.2L34.6 41.6L8 42.6Z", fill: "wood" },
  { d: "M10.6 28.4L32.2 27.4L33.4 34L9.4 35Z", fill: "danger", w: 1.6 },
  { d: "M13 17.8Q21 7.4 30 17", fill: "wood" },
  { d: dot(21.2, 9), w: 4.6 },
  { d: "M24.4 4.6L25 3.4M17.8 4.8L17 3.6", tone: "sub", w: 1.6 },
]);

const RETURNED = draw("cast-returned", [
  { d: "M10 18.4L42.4 17L43.4 40.6L11 42Z", fill: "paper" },
  { d: "M10.4 18.8Q19 27 27.4 32Q35 25.6 42 17.4M11.4 41.4L22.4 29.4M43 40L32.6 28.6", w: 2.2 },
  { d: "M5.4 34Q0.8 12.6 19.4 8.4Q30 6.6 37.6 11.4", tone: "danger", w: 3 },
  { d: "M38.6 4.4L38.4 12L30.8 12.4", tone: "danger", w: 3 },
]);

const CHECKLIST = draw("cast-checklist", [
  { d: "M8 7.4L39.4 6.4L40.4 43.4L9 44.4Z", fill: "wood" },
  { d: "M12.4 12L35.2 11.2L36 39.4L13.2 40.2Z", fill: "paper", w: 1.8 },
  { d: "M17.4 4.4L30.4 4L30.8 10.4L17.8 10.8Z", fill: "accent2", w: 2 },
  {
    d: "M16 18.4L18 20.6L21.4 16.4M16.4 26.4L18.4 28.6L21.8 24.4M16.8 34.4L18.8 36.6L22.2 32.4",
    tone: "success",
    w: 2.6,
  },
  { d: "M25 18.8L31.6 18.4M25.4 26.8L32 26.4M25.8 34.8L32.2 34.4", w: 2 },
]);

const FULL_WEEK = draw("cast-full-week", [
  { d: "M5.4 9L42 7.8L43 41.8L6.4 43Z", fill: "paper" },
  { d: "M5.4 9L42 7.8L42.3 16.4L5.7 17.6Z", fill: "danger", w: 2 },
  { d: "M6 18.4L42.2 17.2L43 41.4L6.6 42.6Z", fill: "warning", w: 0.8 },
  {
    d: "M15 17.4L15.8 42.4M24 17.2L24.8 42.2M33 16.8L33.8 41.8M6.2 25.8L42.4 24.8M6.4 34.2L42.6 33.2",
    w: 1.9,
  },
  { d: "M14.4 4.4L14.8 11.4M33 3.8L33.4 10.8", w: 3 },
  {
    d: "M8.8 21.6L12.4 21.4M17.8 21.4L21.4 21.2M26.8 21L30.4 20.8M35.6 20.8L39.4 20.6M9 30L12.6 29.8M18 29.8L21.6 29.6M27 29.4L30.6 29.2M36 29.2L39.6 29M9.4 38.4L13 38.2M18.4 38.2L22 38M27.4 37.8L31 37.6M36.4 37.6L40 37.4",
    w: 1.8,
  },
]);

const BILL = draw("cast-bill", [
  {
    d: "M10.6 4L36.4 3.4L38 41L33.4 38L29.6 42.6L25 38.8L20.6 43L16.6 39.2L12.4 43.4Z",
    fill: "paper",
  },
  {
    d: "M17 8.6L17.2 14.2M14.2 11.6L20 11.4M17.4 17.4L17.6 23M14.6 20.4L20.4 20.2M17.8 26.2L18 31.8M15 29.2L20.8 29",
    tone: "danger",
    w: 2.4,
  },
  { d: "M24 11.4L31.6 11M24.4 20.2L32 19.8M24.8 29L32.4 28.6", w: 2 },
  { d: "M14.8 35.2L33 34.4", w: 2.6 },
]);

const REVISED = draw("cast-revised", [
  { d: "M4.6 6L33.6 5L35 41.6L6 42.8Z", fill: "paper" },
  { d: "M10.4 13.4L27.4 12.6M10.8 21L24 20.4", tone: "sub", w: 2.4 },
  { d: "M9 15Q18 11.4 29 11M9.6 22.8Q17 19 26 18.8", w: 2 },
  { d: "M11.4 30.4Q15 28 18.4 30Q20.8 31.6 23.6 29.4", tone: "success", w: 3 },
  { d: "M24.4 30L26.6 22.4L39 9.8L44.4 15.2L32 27.8Z", fill: "warning" },
  { d: "M35.8 13L41.2 18.4M26.6 22.4L32 27.8", w: 1.8 },
]);

const OLD_BOOK = draw("cast-old-book", [
  { d: "M10.4 35Q5.4 38 10.4 42.4L41 41.4L40.6 33.8Z", fill: "paper" },
  { d: "M11 38.4L40.4 37.6", tone: "sub", w: 1.7 },
  { d: "M10 5.4L40 4.4L40.6 34L10.4 35Q6 37 7.4 39.4L7 9Q7 6 10 5.4Z", fill: "wood" },
  { d: "M14.6 5.6L15 34.4", w: 2 },
  { d: "M20.6 11L35 10.6L35.2 18.6L20.8 19Z", fill: "paper", w: 1.9 },
  { d: "M24 14.8L31.8 14.6", w: 1.9 },
  { d: "M28.4 41.8L28.8 45.6L31.4 43.6L34.4 45.4L34.2 41.6", fill: "danger", w: 1.8 },
]);

const FOLDED_MAP = draw("cast-folded-map", [
  { d: "M4 11.4L17 6L31 11L44 6L44.2 36.6L31.2 42L17.2 37L4.2 42.4Z", fill: "paper" },
  { d: "M17 6L31 11L31.2 42L17.2 37Z", fill: "accent2", w: 1.9 },
  { d: "M31.4 26Q38 21.4 44 24L44.2 36.6L31.2 42Z", fill: "moss", w: 1 },
  {
    d: "M8.6 34Q10.4 25 15 26.6M19.6 27Q24 27.4 24.4 22M26 18.6Q29 14 34 16",
    tone: "danger",
    w: 2.6,
  },
  { d: "M35.8 13.4L40.4 18.4M40.6 13L35.8 18.8", tone: "danger", w: 2.8 },
]);

const CALCULATOR = draw("cast-calculator", [
  { d: "M10.4 4.4L37.4 3.8L38.2 43.8L11 44.6Z", fill: "accent3" },
  { d: "M14.8 8.6L33.4 8.2L33.6 16.4L15 16.8Z", fill: "paper", w: 2 },
  { d: "M26.4 12.6L30.2 12.5", w: 2.4 },
  {
    d:
      dot(17.4, 23) +
      dot(24.2, 22.8) +
      dot(17.6, 30.4) +
      dot(24.4, 30.2) +
      dot(17.8, 37.8) +
      dot(24.6, 37.6),
    w: 4.4,
  },
  { d: "M29.4 20.6L33.8 20.4L34.2 39.2L29.8 39.4Z", fill: "warning", w: 1.9 },
]);

const URGENT = draw("cast-urgent", [
  { d: "M6 9.4L40 8L40.8 32.6L24.4 33.2L15 42.6L14.6 33.6L6.8 33.8Z", fill: "danger" },
  { d: "M23.2 13.6L23.8 22.6", w: 4.4 },
  { d: dot(23.8, 28.4), w: 4.4 },
  { d: "M44.4 6.4L42.4 8.4M44.8 14.4L43.4 14.6M34.6 3.4L34 5.2", w: 2.2 },
]);

const LABEL = draw("cast-label", [
  { d: "M4 6Q12 3.4 14.4 14", w: 2 },
  { d: "M9.6 13.6L20.4 7.6L43.4 22.6L30.4 43.4L8.4 28.4Z", fill: "accent2" },
  { d: ring(15.6, 16.4, 2.9), fill: "paper", fillD: disc(15.6, 16.4, 2.9), w: 2 },
  { d: "M24.6 22.6Q25.4 18.4 29.4 19.6Q33 21.4 30.4 24.8Q28.4 26.8 26 26.4L25 29", w: 2.8 },
  { d: dot(23, 33.6), w: 3.6 },
]);

const FACTORY = draw("cast-factory", [
  { d: "M31.4 22L32.6 9.4L38.4 9.2L40.4 26Z", fill: "wood" },
  { d: "M35 5.6Q31 2.6 27.4 5Q24 7.4 20 5.6M42 5.4Q43.4 3.8 44.8 4", tone: "sub", w: 2.4 },
  {
    d: "M4.4 43.4L5 21.4L16.4 28.6L16.6 20.8L28.4 28L28.6 21L43.4 28.4L43.8 42.4Z",
    fill: "accent2",
  },
  {
    d: "M10 33L15.4 32.8L15.6 37L10.2 37.2ZM20 32.8L25.4 32.6L25.6 36.8L20.2 37Z",
    fill: "warning",
    w: 1.8,
  },
  { d: "M31.4 42.6L31.2 33.6L38.4 33.4L38.6 42.4", fill: "paper", w: 2 },
]);

const WALL = draw("cast-wall", [
  { d: "M4.4 11L43.6 10L44.4 42.4L5 43.4Z", fill: "danger" },
  { d: "M4.6 18.4L43.8 17.6M4.8 26.6L44 25.8M5 34.8L44.2 34", w: 2.1 },
  {
    d: "M17 10.8L17.2 18.2M31 10.4L31.2 17.8M10.8 18.4L11 26.4M24.4 18L24.6 26.2M37.6 17.8L37.8 25.8M17.4 26.4L17.6 34.4M31.2 26L31.4 34.2M11 34.8L11.2 43M24.6 34.4L24.8 42.8M37.8 34.2L38 42.4",
    w: 2.1,
  },
  { d: "M3.4 6.4L44.4 5.4L44.6 10L3.6 11Z", fill: "wood", w: 2.1 },
]);

const SIGNPOST = draw("cast-signpost", [
  { d: "M20.6 6L25.6 5.8L26.4 44L21.4 44.2Z", fill: "wood" },
  { d: "M6.4 9.6L35 8.6L44 17L35.6 25.4L7 26.4Z", fill: "success" },
  { d: "M12.4 17.8L33 17.2M28.6 13.2L33.6 17.2L28.8 21.4", w: 2.6 },
  { d: "M12 44.6Q24 42.6 37 44", w: 2.4 },
]);

const AGENDA = draw("cast-agenda", [
  { d: "M13.6 7.4L41.4 9L39 45L11.4 43.4Z", fill: "accent" },
  {
    d: "M6.4 4L36 3.4L36.6 41.4Q33 38 29.4 41.6Q26 45 22.4 41.8Q18.6 38.8 15 42Q11 44.8 7 41.8Z",
    fill: "paper",
  },
  { d: ring(12.8, 11.4, 2.7) + ring(13, 20, 2.7) + ring(13.2, 28.6, 2.7), w: 1.9 },
  {
    d: "M12.8 10L12.9 11.6L14 12M13 18.6L13.1 20.2L14.2 20.6M13.2 27.2L13.3 28.8L14.4 29.2",
    w: 1.4,
  },
  { d: "M19.4 11.2L31 10.8M19.6 19.8L31.2 19.4M19.8 28.4L31.4 28M13 36L31.4 35.4", w: 2.2 },
]);

const SAMPLE = draw("cast-sample", [
  {
    d: "M19 6L18.8 18L7 38.4Q6 43.4 11 43.6L37 43Q41.8 42.4 40.4 37.6L28.8 17.6L28.6 5.8Z",
    fill: "paper",
  },
  {
    d: "M13.6 28.4Q19 26 24 28Q29 30 34.6 27.4L40.4 37.6Q41.8 42.4 37 43L11 43.6Q6 43.4 7 38.4Z",
    fill: "success",
    w: 1.9,
  },
  { d: "M16.6 5.6L31 5.2", w: 3.2 },
  { d: ring(18.4, 35.6, 2.3), w: 1.8 },
  { d: ring(28.4, 36.4, 3), w: 1.8 },
  { d: ring(24.6, 21.6, 1.8), w: 1.6 },
]);

/** A wheel with `n` square teeth. */
function cog(cx: number, cy: number, r: number, n: number, turned: number): string {
  const at = (a: number, k: number) => `${r1(cx + Math.cos(a) * k)} ${r1(cy + Math.sin(a) * k)}`;
  const step = (Math.PI * 2) / n;
  const teeth = Array.from({ length: n }, (_, i) => {
    const a = i * step + turned;
    return [
      at(a - step * 0.32, r * 0.76),
      at(a - step * 0.2, r),
      at(a + step * 0.2, r),
      at(a + step * 0.32, r * 0.76),
    ].join("L");
  });
  return `M${teeth.join("L")}Z`;
}

const COGS = draw("cast-cogs", [
  { d: cog(17.4, 28.4, 14, 8, 0.2), fill: "accent2" },
  { d: ring(17.4, 28.4, 4.2), fill: "paper", fillD: disc(17.4, 28.4, 4.2), w: 2.2 },
  { d: cog(35.8, 12.8, 8.8, 7, 0.1), fill: "warning", w: 2.2 },
  { d: dot(35.8, 12.8), w: 4 },
  { d: cog(38.4, 36.6, 6.4, 6, 0.4), fill: "danger", w: 2 },
  { d: dot(38.4, 36.6), w: 3 },
]);

const RULER = draw("cast-ruler", [
  { d: "M3.8 33.4L33.6 3.8L44.2 14.6L14.4 44.4Z", fill: "warning" },
  {
    d: "M9 28.4L13.2 32.6M14 23.4L16.8 26.2M19 18.4L23.2 22.6M24 13.4L26.8 16.2M29 8.4L33.2 12.6",
    w: 2.2,
  },
  { d: ring(14.2, 38, 1.7), w: 1.6 },
]);

const CHAIN = draw("cast-chain", [
  { d: ring(11.4, 12.4, 8.4, 5.4, -2.3, 0.4, 42), w: 4.2 },
  { d: ring(22.4, 22.6, 8.4, 5.4, 0.8, 0.4, 42), tone: "accent2", w: 4.6 },
  { d: ring(33.2, 33, 8.4, 5.4, -2.3, 0.4, 42), w: 4.2 },
  { d: "M40.4 39.8L44.4 43.6M4.4 5.6L3.4 4.4", w: 3.4 },
]);

const QUOTE = draw("cast-quote", [
  { d: "M4.4 6.4L43 5L44 32.4L33.4 32.8L34 43L23.4 33.2L5.4 33.8Z", fill: "success" },
  { d: dot(15.6, 17.4) + dot(29.8, 16.8), w: 6.4 },
  { d: "M18 17Q18.4 22.6 13.6 25.4M32.2 16.4Q32.6 22 27.8 24.8", w: 2.8 },
]);

const TROPHY = draw("cast-trophy", [
  {
    d: "M13.6 9.6Q4.4 8.4 5.4 15.4Q7 22.6 15.4 22.8M34 9Q43.4 7.6 42.4 14.6Q41 22 33 22.4",
    w: 2.8,
  },
  { d: "M13 5L34.6 4.4Q36 27.4 24.2 28.4Q12.4 27.8 13 5Z", fill: "warning" },
  { d: "M24.2 28.4L24.4 36", w: 4 },
  { d: "M15 36.4L33.4 35.8L35.4 43.4L13.4 44Z", fill: "wood" },
  { d: "M19 10Q18.8 17 21 21", fill: "paper", w: 2.2 },
]);

const THE_DATE = draw("cast-the-date", [
  { d: "M6.4 8.4L40.6 7.4L41.8 43L7.4 44Z", fill: "paper" },
  { d: "M6.4 8.4L40.6 7.4L41 17L6.8 18Z", fill: "accent2", w: 2 },
  { d: "M15 4L15.4 11.4M31.8 3.6L32.2 11", w: 3 },
  {
    d:
      dot(13.6, 24.4) +
      dot(21.2, 24.2) +
      dot(28.8, 24) +
      dot(36, 23.8) +
      dot(13.8, 31.4) +
      dot(21.4, 31.2) +
      dot(14, 38.4) +
      dot(21.6, 38.2),
    tone: "sub",
    w: 3,
  },
  { d: ring(31.8, 33.8, 6.4, 6, -2.2, 0.8), tone: "danger", w: 3 },
  { d: dot(31.6, 33.8), w: 4 },
]);

const WEB = draw("cast-web", [
  { d: disc(24, 24, 18), fill: "accent2", w: 0.5, tone: "sub" },
  { d: "M24 3.6L24 44.4M4 14L44 34M4.4 34.4L43.6 13.6", w: 1.9 },
  {
    d: "M24 17.6Q27 19.6 29.8 20.8Q29.2 24 29.8 27.2Q27 28.4 24 30.6Q21 28.4 18.2 27.2Q18.8 24 18.2 20.8Q21 19.6 24 17.6Z",
    w: 1.8,
  },
  {
    d: "M24 10.4Q29.4 14.4 35.8 17.6Q34.6 24 35.8 30.4Q29.4 33.6 24 37.6Q18.6 33.6 12.2 30.4Q13.4 24 12.2 17.6Q18.6 14.4 24 10.4Z",
    w: 1.8,
  },
]);

const PLACARD = draw("cast-placard", [
  { d: "M22 30L26 30L26.6 45L22.4 45Z", fill: "wood", w: 2 },
  { d: "M5 5.4L42.4 4L43.6 31L6 32.4Z", fill: "accent3" },
  { d: "M18.6 14.4Q18.8 9.4 24 9.2Q29.8 9.6 29 14.2Q28 17.6 24.4 19L24.6 22", w: 3.2 },
  { d: dot(24.8, 27.2), w: 3.8 },
]);

const PATCH = draw("cast-patch", [
  { d: "M3.4 15Q8 17.4 10.6 22.4M44.6 32.4Q40.4 31.6 37.4 27.4", w: 2.8 },
  { d: "M11.6 11.4L36 9.4L38.4 35.6L13.4 38Z", fill: "moss" },
  {
    d: "M9.4 17.4L15.6 17M10 24.6L16.2 24.2M10.4 31.8L16.6 31.4M33.4 15.4L39.4 15M34 22.6L40 22.2M34.6 29.8L40.6 29.4M19 7.4L19.4 13.6M26.6 6.8L27 13M21 34.4L21.4 40.6M28.6 33.8L29 40",
    w: 2.2,
  },
]);

const PAUSE = draw("cast-pause", [
  { d: "M3.4 8L21.8 7.6L22.2 33L3.8 33.4Z", fill: "paper" },
  { d: "M9.4 14.2L17.2 20.4L9.8 26.4Z", fill: "ink", w: 1.8 },
  { d: "M25.6 12.6L44 12.2L44.4 33L26 33.2Z", fill: "warning" },
  { d: "M31 17.4L31.2 28.4M38.8 17.2L39 28.2", w: 4 },
  { d: "M2.6 33.4L45.4 32.8L45.2 42.4L3 42.8Z", fill: "wood" },
]);

const DIE = draw("cast-die", [
  { d: "M24 4.4L42.6 13L24.4 22.4L5.4 13.6Z", fill: "paper" },
  { d: "M5.4 13.6L24.4 22.4L24.8 44.4L6.6 34.6Z", fill: "danger" },
  { d: "M42.6 13L24.4 22.4L24.8 44.4L41.8 34.2Z", fill: "accent2" },
  { d: dot(24, 13.2), w: 4.2 },
  { d: dot(11, 22.4) + dot(15.4, 29) + dot(19.8, 35.6), w: 3.6 },
  { d: dot(30.2, 25.6) + dot(37.4, 21.6) + dot(30.4, 36) + dot(37.2, 31.8), w: 3.4 },
]);

const SIGNATURE = draw("cast-signature", [
  { d: "M5 4.8L34.4 4L35.4 42.6L6 43.4Z", fill: "paper" },
  { d: "M10.6 11.4L28.4 10.8M10.8 17.4L24 17", tone: "sub", w: 2.2 },
  { d: "M10.4 36L29.8 35.4", w: 2 },
  {
    d: "M11.6 32.4Q14 23.4 16.4 26Q17.4 30.6 14.6 32.4Q19 26.4 20.6 28.4Q20.6 32 24.8 28.6",
    tone: "accent2",
    w: 2.6,
  },
  { d: "M25.4 29.4L27.4 22L39.2 9L44.4 13.8L32.6 26.8Z", fill: "danger" },
  { d: "M27.4 22L32.6 26.8", w: 1.8 },
]);

const PATTERN = draw("cast-pattern", [
  { d: "M8.6 15L32.4 14.2L33.4 44L9.4 44.6Z", fill: "paper" },
  {
    d: "M14.6 21L18 25L14.8 28.6L11.4 25ZM26.6 20.6L30 24.6L26.8 28.2L23.4 24.6ZM14.8 33L18.2 37L15 40.6L11.6 37ZM26.8 32.6L30.2 36.6L27 40.2L23.6 36.6Z",
    fill: "plum",
    w: 1.7,
  },
  { d: "M5.4 6L36 5L36.4 15L5.8 16Z", fill: "accent" },
  { d: "M36.2 10L43.4 9.8L43 23.4L38.8 24L39 29", w: 2.8 },
  { d: "M37 29L41.2 28.8L41.6 40.4L37.4 40.6Z", fill: "wood", w: 2 },
]);

/** The thing on a colleague's card, by the card's id. Amr's card has his portrait instead. */
export const CAST_ART: Readonly<Record<string, InkDrawing>> = {
  "AAW-02": POT,
  "AAW-03": RETURNED,
  "AAW-04": CHECKLIST,
  "AAW-05": FULL_WEEK,
  "AAW-06": BILL,
  "AAW-07": REVISED,
  "AAW-08": OLD_BOOK,
  "AAW-09": FOLDED_MAP,
  "AAW-10": CALCULATOR,
  "AAW-11": URGENT,
  "AAW-12": LABEL,
  "AAW-13": FACTORY,
  "AAW-14": WALL,
  "AAW-15": SIGNPOST,
  "AAW-16": AGENDA,
  "AAW-17": SAMPLE,
  "AAW-18": COGS,
  "AAW-19": RULER,
  "AAW-20": CHAIN,
  "AAW-21": QUOTE,
  "AAW-22": TROPHY,
  "AAW-23": THE_DATE,
  "AAW-24": WEB,
  "AAW-25": PLACARD,
  "AAW-26": PATCH,
  "AAW-27": PAUSE,
  "AAW-28": DIE,
  "AAW-29": SIGNATURE,
  "AAW-30": PATTERN,
};

/** The three lines every card has: what somebody wants, does best, and overdoes. */
export const WANTS = draw("cast-wants", [
  {
    d: "M24.2 42Q5.4 29.6 5.6 17.4Q6.6 7.8 15 7.6Q21.4 8 24 15Q27 7.8 33.8 7.4Q42 8 42.2 17Q42 29.4 24.2 42Z",
    fill: "danger",
  },
  { d: "M11.6 18.4Q11.8 13.6 15.8 13", w: 2.4 },
]);

export const BEST = draw("cast-best", [
  {
    d: "M16 28L10.4 44L17 41L20.6 45L25 31ZM31.6 28L37.4 43.6L31 41L27.4 44.8L23 31Z",
    fill: "accent2",
    w: 2.2,
  },
  { d: ring(24, 18.4, 14.4, 14), fill: "warning", fillD: disc(24, 18.4, 14.4, 14) },
  { d: "M17.6 18.8L22.4 23.8L31 13.4", w: 3.4 },
]);

export const TOO_FAR = draw("cast-too-far", [
  { d: "M33.6 20.4Q44 18.4 42.6 27.4Q41 34.6 32.6 34", w: 3 },
  { d: "M8 16L34.4 15.2L31.6 39L11 39.6Z", fill: "paper" },
  { d: "M8 16Q10 7.6 21 7.4Q32 7.4 34.4 15.2Q21 18.6 8 16Z", fill: "accent2", w: 2.2 },
  {
    d: "M12 16.4L12.4 27.6Q14.6 31.4 16.6 27.4L16.6 16.6ZM23.4 16.4L23.6 22.4Q25.6 25.6 27.4 22L27.4 16Z",
    fill: "accent2",
    w: 1.8,
  },
  { d: "M4 43.8Q14 41 24 43Q32 44.4 40.4 42.6", tone: "accent2", w: 3.6 },
]);
