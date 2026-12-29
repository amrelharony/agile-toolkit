import { dot, ring } from "../../pen";
import { r1 } from "../../rng";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";
import { person, star } from "../people";

/**
 * The workshop formats, each as what the people in it do: how they group, what
 * goes from hand to hand, what stands on the wall.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const ONE_TWO_FOUR_ALL = draw("one-two-four-all", [
  { d: ring(11.8, 12, 6.2, 6.2, -2.2, 0.3), fill: "accent2" },
  {
    d: `${ring(29.6, 12.2, 4.6, 4.6, -2.2, 0.3)}${ring(40.4, 11.8, 4.6, 4.6, -1.8, 0.3)}`,
    fill: "wood",
  },
  {
    d: `${ring(7.4, 30.6, 3.9, 3.9, -2.2, 0.3)}${ring(16.6, 30.2, 3.9, 3.9, -1.6, 0.3)}${ring(7.6, 40, 3.9, 3.9, -2, 0.3)}${ring(16.8, 39.8, 3.9, 3.9, -2.4, 0.3)}`,
    fill: "plum",
    w: 2,
  },
  { d: ring(35, 34.4, 10.2, 10, -2.1, 0.24), fill: "moss" },
  {
    d: `${dot(35, 28.4)}${dot(29.6, 31.6)}${dot(40.2, 31.4)}${dot(35, 34.6)}${dot(29.6, 37.6)}${dot(40.4, 37.4)}${dot(35, 40.6)}`,
    w: 3.4,
  },
]);

const IMPROMPTU = draw("next-partner", [
  ...person(12.4, 19.6, 1.12, "accent2"),
  ...person(35.6, 19.6, 1.12, "wood"),
  { d: "M13 9.6Q23.6 2.4 34 8.4M29.2 4.4L34.4 8.8L28.4 11.6", w: 2.4 },
  { d: "M35 41.4Q24.4 46.8 14 42M18.8 45.6L13.6 41.6L19.6 38.8", w: 2.4 },
]);

const NINE_WHYS = draw("why-again", [
  {
    d: "M18.6 4.6L40 4.2Q44.4 4.4 44.4 8.8L44.2 20Q44 24 40 24.2L18.8 24.4Q14.4 24 14.4 19.8L14.2 9Q14.4 4.8 18.6 4.6Z",
    fill: "paper",
  },
  {
    d: "M13.6 11L35.2 10.6Q39.6 10.8 39.6 15.2L39.4 26.6Q39.2 30.6 35.2 30.8L13.8 31Q9.4 30.6 9.4 26.4L9.2 15.4Q9.4 11.2 13.6 11Z",
    fill: "plum",
  },
  {
    d: "M8.4 17.6L30.4 17.2Q34.8 17.4 34.8 21.8L34.6 33.2Q34.4 37.2 30.4 37.4L17.6 37.6L9.4 44.6L10.2 37.4L8.6 37.4Q4.2 37.2 4.2 33L4 21.8Q4.2 17.8 8.4 17.6Z",
    fill: "accent3",
  },
  {
    d: "M15 23.6Q15.4 20.6 19.4 20.4Q24.2 20.8 23.8 24.2Q23.2 26.4 20.6 27.4Q19.4 28 19.4 29.4",
    w: 2.6,
  },
  { d: dot(19.4, 33.4), w: 3.6 },
]);

const WISE_CROWDS = draw("talked-about", [
  ...person(8.6, 9.6, 0.82, "accent2", 2),
  ...person(24, 8.6, 0.82, "plum", 2),
  ...person(39.4, 9.6, 0.82, "accent2", 2),
  { d: "M9.4 26.8L13.8 30.4M38.6 26.8L34.2 30.4M24 23L24 25.6", tone: "sub", w: 2 },
  ...person(24, 33, 0.98, "wood", 2.4, "warning"),
]);

const TWENTY_FIVE_TEN = draw("card-with-25", [
  { d: "M12.8 7.6L35.4 6.4L36.4 40.8L13.6 42Z", fill: "warning" },
  { d: "M17.6 13.4L30.6 12.8", tone: "sub", w: 2 },
  { d: "M16.6 23.4Q17 19.4 20.2 19.4Q24 19.8 22.8 23.8Q21.4 27.4 16.8 32.4L24 32", w: 2.6 },
  { d: "M33 18.8L28 19.2L27.6 24.6Q32.8 23.2 33.2 27.8Q32.8 32.4 27 31.8", w: 2.6 },
  { d: "M8.4 35Q3 25 7.4 14.6M3.2 17.6L7.8 13.6L10.8 18.8", w: 2.3 },
  { d: "M40 12.8Q45.4 23 41 33.4M37.8 29.4L40.6 34.4L45.2 30.4", w: 2.3 },
]);

/** A chair from the side; `right` says which way whoever sits on it looks. */
function chair(x: number, right: boolean, paint: InkTone): InkStroke[] {
  const at = (dx: number) => r1(right ? x + dx : x + 11.4 - dx);
  return [
    { d: `M${at(1.4)} 33L${at(0.8)} 44M${at(10)} 33L${at(10.8)} 44`, w: 2.3 },
    { d: `M${at(0.2)} 15L${at(3.8)} 14.8L${at(4.2)} 29.4L${at(0.6)} 29.6Z`, fill: paint, w: 2 },
    { d: `M${at(0.4)} 28.8L${at(11.2)} 28.6L${at(11.2)} 33.2L${at(0.4)} 33.4Z`, fill: paint, w: 2 },
  ];
}

const TROIKA = draw("one-chair-turned", [
  ...chair(3.4, false, "warning"),
  ...chair(19.2, true, "accent2"),
  ...chair(33.6, false, "accent2"),
  {
    d: "M27.8 3.8Q33 2.8 38 3.8Q40.4 7.2 38 10.6Q35.4 11.4 33 11.2L29.6 14.8L29.6 11Q25.2 9.6 27.8 3.8Z",
    fill: "paper",
    w: 2,
  },
]);

const WINFY = draw("answered-requests", [
  { d: "M7.4 4.6L40 3.8L41 43.4L8 44.2Z", fill: "paper" },
  { d: "M7.8 17.8L40.4 17.2M8 31L40.6 30.4", tone: "sub", w: 1.6 },
  { d: "M12.4 10.8L15.2 14L20.4 7.2", tone: "success", w: 3.2 },
  { d: "M13 21.4L19.4 27.6M19.6 21.2L12.8 27.8", tone: "danger", w: 3.2 },
  { d: "M12 38.4Q14.2 34.4 16.4 37.2Q18.6 40 20.8 36", tone: "warning", w: 3.2 },
  { d: "M26 11L35.6 10.6M26 24.4L34 24.2M26 37.6L36 37.2", w: 2.4 },
]);

const DAD = draw("the-one-who-manages", [
  ...person(7.6, 12, 0.86, "paper", 2),
  ...person(40, 11.4, 0.86, "paper", 2),
  { d: "M33.6 34.6L36.6 31.6L45 40.2Q45 43.6 41.4 44.4Z", fill: "wood" },
  { d: ring(23.6, 23.4, 14.6, 14.4, -2.2, 0.3), fill: "paper", w: 2.8 },
  {
    d: "M14.6 31.6Q16.4 24.4 23.6 24.2Q31 24.4 32.6 31.6Q29 35.4 23.6 35.4Q18 35.2 14.6 31.6Z",
    fill: "success",
    w: 2,
  },
  { d: ring(23.6, 18.4, 5, 5, -2.2, 0.3), fill: "success", w: 2 },
]);

const ECOCYCLE = draw("ecocycle", [
  { d: "M24 24C16.4 6.6 3.2 8.6 3.4 24C3.2 39.4 16.4 41.4 24 24Z", fill: "moss", w: 2.8 },
  { d: "M24 24C31.6 6.6 44.8 8.6 44.6 24C44.8 39.4 31.6 41.4 24 24Z", fill: "wood", w: 2.8 },
  { d: "M12.6 32.6Q13 27 12.8 22", w: 2 },
  {
    d: "M12.8 27Q7.2 26.8 6.8 20.6Q12.4 21.2 12.8 27ZM12.8 22.4Q13 16.4 18.6 16Q18.6 21.8 12.8 22.4Z",
    fill: "success",
    w: 1.8,
  },
  { d: "M32 29.4Q31 19.8 41 18Q41.8 28.6 32 29.4Z", fill: "warning", w: 1.8 },
  { d: "M29.6 32.6L37.4 22.6", w: 1.8 },
  { d: "M27.4 12.4L33.4 11.8L32 17.6", w: 2.4 },
]);

const CAFE = draw("talk-over-coffee", [
  {
    d: "M7 4.6Q14 3.4 20.6 4.6Q23.2 9.4 20.4 14.2L14.2 14.8L10.4 19.2L10.6 14.6L7 14.2Q3.4 9.6 7 4.6Z",
    fill: "paper",
    w: 2,
  },
  {
    d: "M27.4 5.8Q35 4.6 42 5.8Q45 10.6 41.8 15.6L35.8 16L31.8 20.2L31.8 16L27.4 15.6Q24 10.8 27.4 5.8Z",
    fill: "warning",
    w: 2,
  },
  { d: "M34.4 27Q43.6 25.6 42 31.8Q40 36.4 32.6 35.4", w: 2.4 },
  {
    d: "M9.4 24L35 23.6L33.4 35.4Q32.4 40.2 27.6 40.4L17 40.6Q12 40.4 11 35.6Z",
    fill: "accent2",
  },
  { d: "M4 44.4Q22 45.8 40.6 44", w: 2.8 },
]);

const TRIZ = draw("worst-case-chart", [
  { d: "M12 36.6L7.6 45M36 36.4L40.4 44.8M24 37L24.2 43", w: 2.4 },
  { d: "M6 4.6L42 3.8L42.6 36.4L6.4 37.2Z", fill: "paper" },
  {
    d: "M17.2 12.6L14 6.2L21 8.8ZM30.6 12.4L34 5.8L27 8.8Z",
    fill: "danger",
    w: 1.9,
  },
  { d: ring(24, 16, 8.4, 7.8, -2.2, 0.3), fill: "danger" },
  { d: `${dot(20.8, 14.4)}${dot(27, 14.4)}`, w: 2.8 },
  { d: "M19.6 18Q24 22.2 28.4 17.8", w: 2 },
  { d: "M12.4 30.4L36 29.8", w: 2.4 },
  { d: "M19.6 26.8L28.8 33.6M28.6 26.6L20 33.8", tone: "danger", w: 2.8 },
]);

/** Eight in a round, two kinds of paint by turns. */
const SEATS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  const a = -Math.PI / 2 + (Math.PI * i) / 4;
  return ring(24 + Math.cos(a) * 16.6, 24 + Math.sin(a) * 16.4, 4, 4, -2.2 + i * 0.2, 0.3);
});

const OPEN_SPACE = draw("everybody-round", [
  { d: SEATS.filter((_, i) => i % 2 === 0).join(""), fill: "accent2", w: 2 },
  { d: SEATS.filter((_, i) => i % 2 === 1).join(""), fill: "wood", w: 2 },
  { d: "M17.6 20L26 18.4L27.8 27L19.2 28.6Z", fill: "warning", w: 1.9 },
  { d: "M20.4 23.2L24.6 22.4", w: 1.7 },
  { d: "M27.4 30.2L32.4 24.4", w: 2.8 },
]);

const FIFTEEN_PERCENT = draw("fifteen-percent", [
  // The slice is 54 degrees of the circle: fifteen in a hundred.
  { d: "M22 26.4L36.2 16.1A17.6 17.6 0 1 1 22 8.8Z", fill: "paper" },
  { d: "M26 21.4L26 3.8A17.6 17.6 0 0 1 40.2 11.1Z", fill: "success" },
]);

const MIN_SPECS = draw("cut-the-list", [
  { d: "M5.6 4L31.4 3.4L31.8 22.4L6 23Z", fill: "paper" },
  { d: "M9.4 9L11.4 11.2L14.8 7M9.4 17L11.4 19.2L14.8 15", tone: "success", w: 2.5 },
  { d: "M18.8 9.4L27.4 9.2M18.8 17.4L26 17.2", w: 2.4 },
  { d: "M4.4 30L29.8 33.4L28.4 45L3.4 42.4Z", fill: "paper", tone: "sub", w: 1.9 },
  { d: "M8.6 34.8L24.4 36.8M8 39L18.6 40.4", tone: "sub", w: 1.8 },
  { d: "M14 24.6L37.6 31.6M14 31.4L37.4 22.2", w: 3 },
  {
    d: `${ring(40.6, 19.6, 4.2, 4.2, -2.2, 0.3)}${ring(40.8, 34.2, 4.2, 4.2, -2, 0.3)}`,
    w: 2.6,
  },
]);

const WHAT_SO_WHAT = draw("seen-meant-done", [
  { d: "M17.6 17.6L19 19M30.6 31L32 32.4", w: 2.6 },
  { d: ring(11.8, 11.6, 8.6, 8.4, -2.2, 0.3), fill: "info" },
  { d: ring(24.2, 25, 7.8, 7.8, -2, 0.3), fill: "warning" },
  { d: ring(36.4, 37, 8, 7.8, -2.4, 0.3), fill: "success" },
  { d: "M6.8 11.8Q11.8 6.6 16.8 11.6Q11.8 16.6 6.8 11.8Z", fill: "paper", w: 1.8 },
  { d: dot(11.8, 11.6), w: 4 },
  { d: "M21.8 23.4Q22 20.8 24.4 20.8Q27.2 21.2 26.6 23.6Q26 25.2 24.4 25.8L24.3 27", w: 2 },
  { d: dot(24.3, 29.6), w: 2.6 },
  { d: "M32 37.4L40.4 36.8M37.4 33.4L41 36.8L37.8 40.4", w: 2.3 },
]);

const WICKED = draw("pulled-both-ways", [
  { d: "M12.6 28.2Q24 30.4 35.4 28.2", w: 3 },
  { d: "M9.4 24.6L6.2 34L3.6 44M6.4 34L12.4 43.6M8.8 26.2L14.8 28.6", w: 2.7 },
  { d: "M38.6 24.6L41.8 34L44.4 44M41.6 34L35.6 43.6M39.2 26.2L33.2 28.6", w: 2.7 },
  { d: ring(8.6, 19, 4.6, 4.7, -2.2, 0.3), fill: "accent2" },
  { d: ring(39.4, 19, 4.6, 4.7, -1.8, 0.3), fill: "wood" },
  { d: ring(24, 29.4, 3.4, 3.2, -2.2, 0.3), fill: "danger", w: 2 },
  { d: "M18.8 9.2Q19.4 3.8 24.4 4Q30 4.4 29.2 9.6Q28.4 12.8 25 14Q23.8 14.6 23.8 16.6", w: 3 },
  { d: dot(23.8, 21.6), w: 4 },
]);

const CRITICAL = draw("four-futures", [
  { d: "M24 20.4L24 3.8A16.6 16.6 0 0 1 40.6 20.4Z", fill: "accent2" },
  { d: "M24 20.4L40.6 20.4A16.6 16.6 0 0 1 24 37Z", fill: "wood" },
  { d: "M24 20.4L24 37A16.6 16.6 0 0 1 7.4 20.4Z", fill: "moss" },
  { d: "M24 20.4L7.4 20.4A16.6 16.6 0 0 1 24 3.8Z", fill: "plum" },
  { d: "M13 36.4Q24 40.4 35 36.2L38.4 44.2L9.4 44.6Z", fill: "paper" },
  { d: "M12.8 14Q14.6 10.4 17.8 8.6", tone: "paper", w: 2.2 },
]);

const APPRECIATIVE = draw("tell-what-worked", [
  { d: "M7.6 27.4L14.4 27.2L13 44L9.4 44.2Z", fill: "accent2" },
  { d: ring(11, 21.4, 6.8, 7, -2.2, 0.3), fill: "sub" },
  { d: "M4.6 22.4Q11 24.4 17.4 22", w: 1.8 },
  {
    d: "M20.6 4.6Q31 3.2 41.4 4.6Q45 5.2 44.8 9L44.4 25.4Q44 28.8 40.4 29L29.6 29.2L21 35L22 29Q19.6 28.4 19.4 25.4L18 8.6Q18 5 20.6 4.6Z",
    fill: "paper",
  },
  { d: star(31.8, 16.8, 8.8, 3.9), fill: "warning", w: 2 },
]);

const HEARD_SEEN = draw("ear-eye-heart", [
  { d: "M2.8 13.4Q12.4 3.6 22.4 13Q12.6 22.6 2.8 13.4Z", fill: "paper" },
  { d: ring(12.6, 13.2, 3.8, 3.8, -2.2, 0.3), fill: "accent2", w: 2 },
  { d: dot(12.6, 13.2), w: 3 },
  {
    d: "M28.6 13.2Q27.2 3.8 35.6 3.2Q44.6 3.6 44.2 12.2Q43.8 16.6 40.4 19.2Q38.6 20.8 38.4 23.2Q37.6 26.8 34 26.4Q30.6 25.6 31 21.8Q31 18.8 29.4 16.4Z",
    fill: "plum",
  },
  { d: "M32.8 11.6Q32.8 7.4 36.4 7.2Q40.4 7.6 39.8 11.6Q39 14.4 36 16Q34.6 17 35 19.4", w: 1.8 },
  {
    d: "M20.4 45Q6 36.6 7 29.6Q8.6 23.6 14.4 24.8Q18.6 25.8 20.4 29.6Q22.2 25.4 26.6 24.4Q32.6 24.2 33.6 29.8Q34 36.8 20.4 45Z",
    fill: "danger",
  },
]);

const PURPOSE_TO_PRACTICE = draw("down-five-steps", [
  { d: "M7.6 15L7.4 3.6", w: 2.4 },
  { d: "M7.6 4.2Q13 5.4 18.4 8Q13 10.6 7.6 11.6Z", fill: "danger" },
  { d: "M3.4 15L11.6 14.8L11.6 44L3.4 44.2Z", fill: "accent2", w: 2 },
  { d: "M11.6 21L19.8 20.8L19.8 44L11.6 44Z", fill: "accent3", w: 2 },
  { d: "M19.8 27L28 26.8L28 44L19.8 44Z", fill: "plum", w: 2 },
  { d: "M28 32.8L36.4 32.6L36.4 44L28 44Z", fill: "wood", w: 2 },
  { d: "M36.4 38.4L44.6 38.2L44.6 44L36.4 44Z", fill: "moss", w: 2 },
]);

const STAR = draw("star-of-four", [
  { d: star(24, 24, 20.6, 8.2, 4), fill: "warning" },
  {
    d: `${ring(9.6, 9.8, 4.6, 4.6, -2.2, 0.3)}${ring(38.4, 38.2, 4.6, 4.6, -2, 0.3)}`,
    fill: "accent2",
    w: 2,
  },
  {
    d: `${ring(38.4, 9.8, 4.6, 4.6, -1.8, 0.3)}${ring(9.6, 38.2, 4.6, 4.6, -2.4, 0.3)}`,
    fill: "plum",
    w: 2,
  },
]);

const WEBBING = draw("who-knows-whom", [
  { d: "M23 24L9 9.4M23 24L36.8 8M23 24L40.4 30M23 24L24.6 41M23 24L7.4 33.4", w: 2.1 },
  { d: "M36.8 8L40.4 30M7.4 33.4L24.6 41", tone: "sub", w: 1.8 },
  { d: ring(23, 24, 7, 7, -2.2, 0.3), fill: "accent2" },
  {
    d: `${ring(8.8, 9.2, 4.8, 4.8, -2.2, 0.3)}${ring(37, 8.2, 4.8, 4.8, -2, 0.3)}${ring(7.6, 34, 4.6, 4.6, -1.8, 0.3)}`,
    fill: "wood",
    w: 2,
  },
  {
    d: `${ring(40.2, 30.4, 4.6, 4.6, -2.2, 0.3)}${ring(24.8, 40.6, 4.4, 4.4, -2, 0.3)}`,
    fill: "paper",
    w: 2,
  },
]);

const LIGHTNING_JAM = draw("quick-votes", [
  { d: "M3.8 7L31.4 4.6L34 34.6L6.4 37Z", fill: "info" },
  { d: "M10 13.4L22 12.4M10.6 19.4L17.8 18.8", w: 2.2 },
  { d: `${dot(11.6, 30.2)}${dot(18, 29.6)}`, tone: "danger", w: 5.2 },
  { d: "M36.4 9.4L21.6 28.4L30.2 28L26 45L44.8 22.4L35 22.8Z", fill: "warning" },
]);

const HOW_NOW_WOW = draw("three-boxes", [
  { d: "M27.2 5.6L43.6 5L43.8 20.8L27.4 21.2Z", fill: "warning", w: 2 },
  { d: "M9.4 24.4L24.6 24L24.8 39L9.6 39.4Z", fill: "info", w: 2 },
  { d: "M27.4 24L43.8 23.6L44 38.8L27.6 39Z", fill: "success", w: 2 },
  { d: star(35.8, 31.8, 6, 2.6), fill: "paper", w: 1.6 },
  { d: "M5 3.8L4.8 43.4L45 43", w: 2.6 },
]);

const SPARRING = draw("boxing-glove", [
  { d: "M17.4 35.4L37.8 35L38.6 43.6L17.6 44.2Z", fill: "paper" },
  {
    d: "M17.6 35.6L17.2 27.6Q14.6 5.4 28 4.2Q42.6 4.2 43.6 17.4Q43.8 27.6 38 35.2Z",
    fill: "danger",
  },
  {
    d: "M17.4 29.8Q6.4 29.4 5.4 21.4Q5.6 14.4 12.4 15.4Q18.6 16.8 24.6 22.4",
    fill: "danger",
  },
  { d: "M30.6 9.2Q36.6 9.4 38.4 14.6", tone: "paper", w: 2.4 },
]);

const FORCE_FIELD = draw("pushed-from-both-sides", [
  { d: "M21.4 4.4L26.8 4.2L27.2 43.6L21.2 43.8Z", fill: "wood" },
  {
    d: "M3 11.6L11.4 11.4L11.2 7L19 14.4L11.6 21.6L11.4 17.4L3.2 17.6Z",
    fill: "success",
    w: 2,
  },
  {
    d: "M8 32L13.2 31.8L13 28.4L19 33.8L13.4 39.2L13.2 36.2L8.2 36.4Z",
    fill: "success",
    w: 2,
  },
  {
    d: "M40.6 12.4L35 12.4L35.2 9L29.4 14.4L35 19.6L35 16.6L40.6 16.6Z",
    fill: "danger",
    w: 2,
  },
  {
    d: "M45 30.6L37 30.6L37.2 26.2L29.4 33.6L36.8 40.8L37 36.6L45 36.6Z",
    fill: "danger",
    w: 2,
  },
  { d: "M10 44.4Q24 45.6 38 44.2", tone: "sub", w: 1.6 },
]);

/** Every format's drawing, by its id in the catalog. */
export const STRUCTURE_ART: Readonly<Record<string, InkDrawing>> = {
  "ls-1-2-4-all": ONE_TWO_FOUR_ALL,
  "ls-impromptu": IMPROMPTU,
  "ls-9-whys": NINE_WHYS,
  "ls-wise-crowds": WISE_CROWDS,
  "ls-25-10": TWENTY_FIVE_TEN,
  "ls-troika": TROIKA,
  "ls-winfy": WINFY,
  "ls-dad": DAD,
  "ls-ecocycle": ECOCYCLE,
  "ls-cafe": CAFE,
  "ls-triz": TRIZ,
  "ls-open-space": OPEN_SPACE,
  "ls-15-percent": FIFTEEN_PERCENT,
  "ls-min-specs": MIN_SPECS,
  "ls-what-so-what": WHAT_SO_WHAT,
  "ls-wicked-questions": WICKED,
  "ls-critical-uncertainties": CRITICAL,
  "ls-appreciative-interviews": APPRECIATIVE,
  "ls-heard-seen-respected": HEARD_SEEN,
  "ls-purpose-to-practice": PURPOSE_TO_PRACTICE,
  "ls-star": STAR,
  "ls-social-network-webbing": WEBBING,
  "ws-lightning-decision-jam": LIGHTNING_JAM,
  "ws-how-now-wow": HOW_NOW_WOW,
  "ws-sparring": SPARRING,
  "ws-force-field": FORCE_FIELD,
};
