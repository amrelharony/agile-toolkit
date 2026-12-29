import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { PLANTED_FLAG, person, star } from "../people";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const HOOK = "M19.8 15.6Q20.2 10.8 24.8 11Q30 11.4 29 16.2Q28 19.4 24.8 20.4Q24 21 24 23.4";

/* ---- The six formats ---- */

const ALIGNMENT_MAP = draw("who-does-what-map", [
  { d: "M3.8 7.6L44 6.8L44.4 41L4.2 41.8Z", fill: "paper" },
  { d: "M17.4 8L17.6 41M30.8 7.6L31 40.8", tone: "sub", w: 1.7 },
  { d: "M6.8 12.4L14.6 12.2L14.8 20.4L7 20.6Z", fill: "accent2", w: 2 },
  { d: "M20.6 20.6L28 20.4L28.2 28.6L20.8 28.8Z", fill: "warning", w: 2 },
  { d: "M34 29.4L41.4 29.2L41.6 37.4L34.2 37.6Z", fill: "success", w: 2 },
  { d: "M10.8 21.6Q11.4 25 18.8 25M16.2 22.2L19.6 25L16.4 27.6", w: 1.9 },
  { d: "M24.4 30Q25 33.6 32 33.8M29.6 31L32.8 33.8L29.6 36.4", w: 1.9 },
]);

const PROJECT_POSTER = draw("pinned-poster", [
  { d: "M8.4 6.4L39.8 5.4L40.6 43.4L9 44.2Z", fill: "paper" },
  { d: "M14.4 14.6L34.6 14", w: 3 },
  { d: "M14 20L34.6 19.6L34.8 31.6L14.2 32Z", fill: "accent2", w: 2 },
  { d: "M14.6 31.4L20.8 24.4L25 28.6L28.6 25L34 31.2Z", fill: "moss", w: 1.8 },
  { d: "M14.6 37.8L29.4 37.4", w: 2.2 },
  { d: `${dot(13, 7.4)}${dot(35.6, 6.8)}`, tone: "danger", w: 5.4 },
]);

const TEAM_CANVAS = draw("people-round-a-table", [
  { d: ring(24, 7.8, 4.9, 4.9, -2.2, 0.3), fill: "accent2" },
  { d: ring(40, 23.8, 4.9, 4.9, -2, 0.3), fill: "plum" },
  { d: ring(24.2, 40, 4.9, 4.9, -1.8, 0.3), fill: "moss" },
  { d: ring(8, 24.2, 4.9, 4.9, -2.4, 0.3), fill: "warning" },
  { d: ring(24, 24, 10.6, 10.4, -2.2, 0.24), fill: "wood" },
  { d: "M19.2 20.2L27.6 18.8L28.8 27.4L20.4 28.8Z", fill: "paper", w: 1.8 },
]);

const INCEPTION = draw("fan-of-slides", [
  { d: "M16.6 6.4L44.4 11.4L41.4 30.4L13.4 25.4Z", fill: "wood", w: 2.2 },
  { d: "M10.4 11.2L39.4 12.2L38.8 32.4L9.8 31.4Z", fill: "accent2", w: 2.2 },
  { d: "M4 19.8L34.4 18.6L35.2 40L4.8 41.2Z", fill: "paper" },
  { d: "M9.6 25.6L20.6 25.2", w: 2.8 },
  {
    d: "M10 35.4L16.4 31.6L21.6 33.8L29.2 27M24.8 26.8L29.6 26.6L29.4 31.4",
    tone: "success",
    w: 2.5,
  },
]);

const TRADE_OFFS = draw("four-tracks", [
  { d: "M4 8.8L44 8.4M4.2 19L44 18.6M4 29.2L44 28.8M4.2 39.4L44 39", w: 2.2 },
  { d: "M8.2 4L14 3.8L14.2 13.4L8.4 13.6Z", fill: "accent2", w: 2 },
  { d: "M17.4 14.2L23.2 14L23.4 23.6L17.6 23.8Z", fill: "success", w: 2 },
  { d: "M27.2 24.4L33 24.2L33.2 33.8L27.4 34Z", fill: "warning", w: 2 },
  { d: "M35.8 34.6L41.6 34.4L41.8 44L36 44.2Z", fill: "danger", w: 2 },
]);

const PROBLEM_FRAMING = draw("framed-question", [
  { d: "M4.4 6.6L43.4 5.8L43.8 41.8L4.8 42.6Z", fill: "wood", w: 2.6 },
  { d: "M10.8 12.8L37 12.2L37.4 35.6L11 36.2Z", fill: "paper", w: 2 },
  { d: "M4.8 7L10.8 12.8M43 6.2L37 12.2M43.4 41.4L37.4 35.6M5.2 42.2L11 36.2", w: 1.7 },
  {
    d: "M19.4 19.8Q19.8 15.6 24.2 15.8Q29 16.2 28.2 20.4Q27.2 23.4 24.2 24.2Q23.6 24.8 23.6 27",
    w: 2.8,
  },
  { d: dot(23.6, 31.6), w: 3.8 },
]);

export const FORMAT_ART: Readonly<Record<string, InkDrawing>> = {
  "alignment-map": ALIGNMENT_MAP,
  "project-poster": PROJECT_POSTER,
  "team-canvas": TEAM_CANVAS,
  inception: INCEPTION,
  "trade-offs": TRADE_OFFS,
  "problem-framing": PROBLEM_FRAMING,
};

/* ---- Their sections ---- */

const COMPASS = draw("compass", [
  { d: ring(24, 25.6, 17.6, 17.4, -2.2, 0.24), fill: "paper", w: 2.8 },
  { d: "M20.6 5.2Q24 2.4 27.4 5.2L27 8.6L21 8.6Z", fill: "wood", w: 2 },
  { d: "M32.8 15.6L27.6 29.4L20.4 21.8Z", fill: "danger", w: 2 },
  { d: "M15.2 35.6L20.4 21.8L27.6 29.4Z", fill: "accent2", w: 2 },
]);

const TICKED_LIST = draw("ticked-list", [
  { d: "M7.6 4.8L40 4L40.8 43.4L8.2 44.2Z", fill: "paper" },
  {
    d: "M13 13.2L15.8 16.4L21 9.4M13 24.4L15.8 27.6L21 20.6M13 35.6L15.8 38.8L21 31.8",
    tone: "success",
    w: 3,
  },
  { d: "M26.2 13L35 12.8M26.2 24.2L33.4 24M26.2 35.4L35 35.2", w: 2.4 },
]);

const CARRIES_A_BOX = draw("carries-a-box", [
  { d: "M19 37L16.4 45M27 37L30.4 45", w: 3 },
  { d: "M17.2 24.6Q22.8 21.6 28.6 24.2L28.4 38.2L17 38.4Z", fill: "accent2" },
  { d: "M9 4.4L37.2 3.8L37.6 13.4L9.4 14Z", fill: "wood" },
  { d: "M17.4 26.4L11.2 21.4L13 14M28.4 26.2L35 21.2L33.6 13.8", w: 2.8 },
  { d: ring(23, 19, 4.6, 4.6, -2.2, 0.3), fill: "paper" },
]);

const TOOLBOX = draw("toolbox", [
  { d: "M17 18L17.4 10.4L30.8 10.2L31 17.8", w: 3 },
  { d: "M4.4 18.4L43.6 17.6L44 40.4L4.8 41.2Z", fill: "danger" },
  { d: "M4.6 27.4L43.8 26.8", w: 2.2 },
  { d: "M20.4 23.8L27.8 23.6L28 31L20.6 31.2Z", fill: "warning", w: 2 },
]);

const PEEL = draw("banana-peel", [
  { d: "M4 43.4Q24 45.4 44 43", tone: "sub", w: 1.8 },
  {
    d: "M21.4 11.6Q24.4 9.6 27.2 11.4Q28.6 20.4 33 25.8Q38 30.6 43.4 32.6Q43 37.6 37.6 37.4Q32.4 36.2 28.4 32.4L25.6 41.8Q22.4 43.4 20 40.8L19.6 32Q15.4 36.6 9.8 38Q4.4 38 4.6 33Q11 31.4 15.4 26Q20 20 21.4 11.6Z",
    fill: "warning",
  },
  { d: "M23.8 16Q23 25 19.6 32M25.4 17Q26.4 26 28.4 32.4", w: 1.8 },
  { d: "M22.4 10.8L22.6 5.6L26.4 5.6L26.4 10.6Z", fill: "ink", w: 1.8 },
]);

const TANGLE = draw("tangle", [
  {
    d: "M3.6 38.6Q12 40.4 15 32Q18.4 18 27.6 14.6Q37.4 13.6 36.6 22.8Q34 32 24.6 31.6Q14.4 29.4 16.4 20.6Q20 10.6 30.4 9Q42 9.8 41.6 21.6Q39.6 34.6 28.4 36.6Q17.8 36.8 14.2 28.4Q12 18.4 19.6 13.6",
    tone: "danger",
    w: 3,
  },
  { d: "M28.4 36.6Q34 39.4 44 37.4", tone: "danger", w: 3 },
]);

const ALARM = draw("alarm", [
  { d: "M12.6 38.8L8 44.4M35.6 38.6L40.2 44.2", w: 3 },
  {
    d: "M5.6 15.4Q4.6 6.6 13.6 6.4L16.8 9.6Q10 12.4 8 18ZM42.6 15.2Q43.4 6.4 34.4 6.2L31.2 9.4Q38 12.2 40.2 17.8Z",
    fill: "wood",
    w: 2,
  },
  { d: ring(24, 26, 15.6, 15.4, -2.2, 0.24), fill: "warning", w: 2.8 },
  { d: "M24 16.4L24 26.4L31 30.2", w: 3 },
]);

const SKETCH = draw("sketch", [
  { d: "M4.6 6.6L34.6 5.8L35.4 41.8L5.2 42.6Z", fill: "paper" },
  { d: "M10 14.4L19.4 14.2L19.6 22.4L10.2 22.6Z", fill: "accent2", w: 2 },
  { d: "M20.6 18.4L25.6 18.4L25.6 26M10.4 33.2L21.4 33", w: 2 },
  { d: "M39 14.8L44.4 19.8L28.2 38L21.8 39.8L23.2 33.2Z", fill: "warning" },
  { d: "M35 19.2L40.4 24.2", w: 1.9 },
]);

const RULER_AND_TICK = draw("ruler-and-tick", [
  { d: "M3.8 31.4L31.4 3.8L41.2 13.6L13.6 41.2Z", fill: "warning" },
  { d: "M10 25.4L13.4 28.8M15.6 19.8L20.4 24.6M21.2 14.2L24.6 17.6M26.8 8.6L31.6 13.4", w: 2 },
  { d: "M25.6 36.4L31.8 42.8L44 27.6", tone: "success", w: 4.4 },
]);

const DIE = draw("a-bet", [
  {
    d: "M8.6 13.4L33.6 7.2Q37.4 6.8 38.4 10.4L43.8 33.4Q44.2 37 40.6 38L16 44.2Q12.2 44.4 11.2 41L5.4 18Q5 14.4 8.6 13.4Z",
    fill: "paper",
  },
  {
    d: `${dot(14.6, 20)}${dot(31.6, 15.8)}${dot(24.4, 25.8)}${dot(17.6, 35.4)}${dot(35, 31.2)}`,
    w: 5.4,
  },
  { d: "M4 6.4L7.6 9.4M12.4 3.6L13.4 7.8", tone: "sub", w: 2 },
]);

const LOOKING_GLASS = draw("still-looking", [
  { d: "M31 31.8L34.4 28.6L44.4 39Q44.2 43.6 39.8 43.8Z", fill: "wood" },
  { d: ring(20, 19.8, 15.8, 15.6, -2.2, 0.24), fill: "info", w: 2.8 },
  {
    d: "M15.4 15.4Q15.8 10.8 20.2 11Q25.4 11.4 24.4 16Q23.4 19.4 20.4 20.2Q19.8 20.8 19.8 22.8",
    w: 2.8,
  },
  { d: dot(19.8, 27.6), w: 3.8 },
]);

const THREE_PEOPLE = draw("three-people", [
  ...person(10.8, 19, 1, "accent2"),
  ...person(37.2, 19, 1, "wood"),
  ...person(24, 21.6, 1.34, "plum", 2.4),
]);

const TARGET = draw("target", [
  { d: ring(22, 26.4, 17.6, 17.4, -2.2, 0.24), fill: "danger" },
  { d: ring(22, 26.4, 11, 10.8, -2, 0.26), fill: "paper", w: 2.2 },
  { d: ring(22, 26.4, 4.6, 4.6, -1.8, 0.3), fill: "danger", w: 2 },
  { d: "M22.4 26L36.4 11.6", w: 2.8 },
  { d: "M35.4 12.6L35.8 6.4L41.4 3.6L41.2 7.8L44.8 8.2L41.6 13.4Z", fill: "accent2", w: 2 },
]);

const OWN_STAR = draw("own-star", [
  ...person(17.6, 25.4, 1.24, "accent2", 2.4),
  { d: star(35.6, 13, 9.6, 4.2), fill: "warning", w: 2.2 },
]);

const HEART = draw("heart", [
  {
    d: "M24.2 42.8Q5 30.6 4.8 18Q5.6 7.6 14.6 7.6Q21.4 8.4 24 15Q27 8 33.6 7.2Q43 7.4 43.4 17.4Q43.2 30.4 24.2 42.8Z",
    fill: "plum",
    w: 2.8,
  },
]);

const ASKS = draw("asks", [
  ...person(14.4, 27.6, 1.16, "moss", 2.4),
  {
    d: "M22.4 4.8Q32 3.4 41.4 4.8Q44.8 5.6 44.6 9.2L44 18.4Q43.4 21.4 40.2 21.6L31.6 21.8L23.8 27.6L25 21.8L22.8 21.6Q19.8 21.2 19.6 18.2L19 8.6Q19.2 5.4 22.4 4.8Z",
    fill: "paper",
  },
  { d: `${dot(26, 13.2)}${dot(32, 13)}${dot(38, 12.8)}`, w: 3.8 },
]);

const SIGNED = draw("signed-page", [
  { d: "M6.4 4.6L34.4 4L35.2 43.4L7 44.2Z", fill: "paper" },
  { d: "M12 12.4L28.6 12M12.2 19L28.8 18.6M12.4 25.6L23 25.4", w: 2.2 },
  {
    d: "M12.4 37.4Q15.6 30.6 17.4 35.4Q18.6 39.4 21.4 34.6Q22.6 36.8 26 36.4",
    tone: "accent2",
    w: 2.4,
  },
  { d: "M40.4 14.4L45 17.6L31.8 35.4L26.6 37L27 31.8Z", fill: "danger", w: 2.2 },
]);

const DUMBBELL = draw("dumbbell", [
  { d: "M14 24.4L34 23.8", w: 5 },
  { d: "M9 11L15.6 10.8L15.8 37.6L9.2 37.8Z", fill: "accent2" },
  { d: "M32.4 10.6L39 10.4L39.2 37.2L32.6 37.4Z", fill: "accent2" },
  {
    d: "M4 18.4L9 18.2L9.2 30.4L4.2 30.6ZM39 17.8L44 17.6L44.2 29.8L39.2 30Z",
    fill: "accent2",
    w: 2.2,
  },
]);

const PLASTER = draw("plaster", [
  {
    d: "M6.8 32.4Q3.4 36.2 6.8 40.2Q11 44 15.2 40.8L41.2 15.6Q44.6 11.8 41.2 7.8Q37 4 32.8 7.2Z",
    fill: "wood",
  },
  { d: "M17 22.6L26 13.8L34 22.2L25 31Z", fill: "paper", w: 2 },
  { d: `${dot(22.4, 22.6)}${dot(28.8, 22.2)}${dot(25.6, 18.6)}${dot(25.4, 26)}`, w: 2.6 },
]);

const MEGAPHONE = draw("megaphone", [
  { d: "M14.4 30.4L20 29L23.2 40.6L17.4 42.2Z", fill: "wood", w: 2.2 },
  { d: "M5 21.4L31.6 6.4L38 32L7.6 32.4Q2.6 27.6 5 21.4Z", fill: "accent2" },
  { d: "M31.6 6.4Q39.6 17.4 38 32", w: 2.4 },
  { d: "M41 11.8L45 9M42.6 19.4L45.4 19.2M42 27L45.2 28.6", tone: "sub", w: 2 },
]);

const NEWSPAPER = draw("front-page", [
  { d: "M36.6 12.6L43.8 12.4L44 38.4Q43.4 42.4 39.8 42.2Z", fill: "wood", w: 2.2 },
  { d: "M4.6 6.4L36.8 5.6L37.6 39.4Q38.2 42 40.4 42.2L8.6 42.8Q5 42.4 5 38.6Z", fill: "paper" },
  { d: "M10 13L31.4 12.6", w: 4.2 },
  { d: "M10.4 20.4L20.4 20.2L20.6 30.4L10.6 30.6Z", fill: "accent2", w: 2 },
  { d: "M25.2 21.2L31.8 21M25.2 26.2L31.8 26M10.6 36.2L31.8 35.8", w: 2 },
]);

const IN_THE_BOX = draw("in-the-box", [
  { d: ring(17.4, 14.8, 6.4, 6.4, -2.2, 0.3), fill: "success", w: 2.2 },
  { d: "M25.8 7.6L36.4 9.8L34 22L24 20Z", fill: "accent2", w: 2.2 },
  { d: "M9.8 19L38.4 18.4L37 42.6L11.2 43Z", fill: "wood" },
  { d: "M9.8 19L4 25.4M38.4 18.4L44.2 24.6", w: 2.8 },
]);

const LEFT_OUT = draw("left-out", [
  { d: "M3.8 22.4L25.2 22L24.2 43L4.8 43.4Z", fill: "wood" },
  { d: "M3.8 22.4L25.2 22", w: 3.4 },
  { d: ring(35, 32.6, 9, 8.8, -2.2, 0.28), fill: "paper", w: 2.2 },
  { d: "M30.4 28L39.8 37.2M39.6 27.8L30.2 37.4", tone: "danger", w: 3 },
  { d: "M14.4 14.6Q22 4.4 31.4 16.8M27 16.4L32 17.8L32.6 12.6", tone: "sub", w: 2.2 },
]);

const NOT_SURE = draw("not-sure", [
  { d: "M6.4 16L24 8.4L41.8 15.4L24.4 23.4Z", fill: "warning", w: 2.4 },
  { d: "M6.4 16L24.4 23.4L24.6 44L6.8 35.8Z", fill: "wood", w: 2.4 },
  { d: "M41.8 15.4L24.4 23.4L24.6 44L41.6 35Z", fill: "paper", w: 2.4 },
  { d: "M29.8 28.6Q30.4 24.4 33.4 24.6Q36.6 25 35.6 29Q34.6 31.4 32.8 32.6L32.6 34.6", w: 2.3 },
  { d: dot(32.4, 38), w: 3 },
]);

const HOUSES = draw("next-door", [
  { d: "M4 26.4L4.6 43.6L20 43.4L19.8 26Z", fill: "accent2", w: 2.2 },
  { d: "M2.8 27.2L11.8 16L21 26.8Z", fill: "danger", w: 2.2 },
  { d: "M22 21.4L22.4 43.4L43.4 43L43 21Z", fill: "paper", w: 2.4 },
  { d: "M20 22.4L32.4 7.4L45 21.8Z", fill: "wood", w: 2.4 },
  { d: "M29.6 31.4L36 31.2L36.2 43.2L29.8 43.4Z", fill: "warning", w: 2 },
  { d: "M10 32.4L14.4 32.2L14.4 36.8L10 37Z", fill: "warning", w: 1.8 },
]);

export const STORM = draw("storm-cloud", [
  {
    d: "M12.4 28.4Q4 28 4 20.8Q4.6 14.6 10.6 14.2Q12.4 5.4 21 5.4Q28.6 5.8 31 12.4Q34 10.6 38 12.2Q41.4 14 41 17.2Q44.6 18.8 44.2 23Q43 28.2 37.4 28.4Z",
    fill: "sub",
  },
  {
    d: "M26.4 24.4L18.6 34.8L24.4 34.6L21.6 44.6L33.2 31L26.8 31.2L30 24.2Z",
    fill: "warning",
    w: 2.2,
  },
  { d: "M11.4 33L9 38.4M39 33L36.6 38.4", tone: "accent2", w: 2.6 },
]);

const SHIRT = draw("which-size", [
  {
    d: "M16.4 7.4Q24 12.4 31.8 7.2L43.8 14.6L38.8 23.4L34.8 21.2L35.2 42.6L12.8 43L13 21.4L9.2 23.6L4 14.8Z",
    fill: "info",
  },
  { d: "M27.4 22.6Q22 20.4 20.4 24Q20.4 27 24.2 27.8Q28.4 29 27.8 32.4Q25.6 35.6 20 33.2", w: 2.8 },
]);

const COINS = draw("coins", [
  {
    d: "M4.6 35.6L25.4 35.2L25.6 42.8L4.8 43.2ZM5.4 28L24.8 27.6L25.2 35.2L5.2 35.6ZM4.6 20.4L25 20L25 27.6L5 28Z",
    fill: "warning",
    w: 2.2,
  },
  { d: ring(34.6, 32, 9.8, 9.8, -2.2, 0.28), fill: "paper" },
  { d: "M34.6 26L34.6 32.4L38.6 34.6", w: 2.4 },
  { d: ring(15, 9.8, 5.4, 5.4, -2.2, 0.3), fill: "accent2", w: 2.2 },
]);

const PINNED_WHEN = draw("when-and-where", [
  { d: "M14.6 41.8Q24 45.6 33.8 41.6", tone: "sub", w: 2 },
  {
    d: "M24.2 42.8Q8.6 27.4 8.4 18.4Q9.4 4.4 24 4Q38.8 4.4 39.8 18.2Q39.6 27.4 24.2 42.8Z",
    fill: "danger",
  },
  { d: ring(24, 18.4, 9.2, 9.2, -2.2, 0.28), fill: "paper", w: 2.2 },
  { d: "M24 12.6L24 18.8L28.4 21", w: 2.3 },
]);

const COIN_LOST = draw("money-lost", [
  { d: ring(19.6, 17.6, 13.8, 13.6, -2.2, 0.26), fill: "warning", w: 2.6 },
  { d: ring(19.6, 17.6, 8.6, 8.4, -1.8, 0.28), w: 1.8 },
  { d: "M37.4 13.4L37.8 40.6M30 33.4L38 42L44.6 32.8", tone: "danger", w: 4 },
]);

const EVIDENCE = draw("evidence", [
  { d: "M5 5L34 4.2L34.8 40.8L5.6 41.6Z", fill: "paper" },
  { d: "M11.8 33.6L11.6 24.8M18.4 33.4L18.2 17.8M25 33.2L24.8 11.4", tone: "accent2", w: 5 },
  { d: "M37.4 37.4L44.4 44.4", w: 4.4 },
  { d: ring(30.8, 30.2, 9.4, 9.4, -2.2, 0.28), fill: "info", w: 2.6 },
]);

const NOT_THIS = draw("not-this-one", [
  { d: "M9.6 4.6L38 4L38.8 43.4L10.2 44Z", fill: "paper" },
  { d: "M16 13.2L31.6 12.8M16.2 35L32 34.6", w: 2.2 },
  { d: "M13.6 14.6L34.8 34.8M34.6 14.2L13.8 35", tone: "danger", w: 4.4 },
]);

const SUNNY = draw("good-day", [
  {
    d: "M24 3.4L24 7.6M9.4 9.4L12.4 12.4M38.6 9.2L35.6 12.2M3.6 24L7.8 24M40.2 23.8L44.4 23.6",
    w: 2.8,
  },
  { d: "M10.4 33.6Q8 13 24 12.6Q40.2 13 37.8 33.2Z", fill: "warning", w: 2.6 },
  { d: `${dot(19.4, 22.6)}${dot(28.8, 22.4)}`, w: 3.6 },
  { d: "M18.4 27Q24 31.6 29.8 26.8", w: 2.2 },
  { d: "M3.8 34L44.2 33.4L44.4 43.6L4 44Z", fill: "moss", w: 2.4 },
]);

const ONE_SENTENCE = draw("in-one-sentence", [
  { d: "M4.4 8.4L43.4 7.6L44 39.4L4.8 40.2Z", fill: "paper" },
  {
    d: "M11 21.6Q10.4 14.4 16.6 13.4M20.4 21.4Q19.8 14.2 26 13.2",
    w: 2.2,
  },
  {
    d: "M10.4 17.6L15.8 17.4L16 23L10.6 23.2ZM19.8 17.4L25.2 17.2L25.4 22.8L20 23Z",
    fill: "accent2",
    w: 1.9,
  },
  { d: "M11 32L37.4 31.4M30.6 20.6L37.2 20.4", w: 2.4 },
]);

const ASK_OPEN = draw("how-might-we", [
  {
    d: "M9 5Q24 3 39.4 4.8Q44.2 6 44 11.4L43.4 27Q42.6 31.4 37.8 31.8L22.6 32.4L11.4 43.6L13 32.4L9.4 32.2Q5 31.4 4.6 26.8L4 11.2Q4.4 6 9 5Z",
    fill: "plum",
  },
  { d: HOOK, w: 3 },
  { d: dot(24, 27.6), w: 3.8 },
]);

const NOTE = draw("note", [
  { d: "M6 6.4L41.4 5.4L42.4 31.4L31.4 42.6L7 43.2Z", fill: "warning" },
  { d: "M42.4 31.4L31.2 31.8L31.4 42.6Z", fill: "paper", w: 2.2 },
  { d: "M13.4 15.4L34.4 14.8M13.6 23.4L33 23M13.8 31.4L24.4 31", w: 2.4 },
]);

const WHO = draw("this-person", [
  ...person(24, 19.6, 1.62, "accent2", 2.6),
  { d: "M8.4 6.4L13.6 11M39.8 6.2L34.6 10.8M24 3.4L24 7", tone: "sub", w: 2.2 },
]);

/** A section's picture, by its id (or its format and id); two that mean the same share one. */
export const SECTION_ART: Readonly<Record<string, InkDrawing>> = {
  mission: draw("mission-flag", PLANTED_FLAG),
  objectives: TICKED_LIST,
  commitments: CARRIES_A_BOX,
  resources: TOOLBOX,
  risks: PEEL,
  problem: TANGLE,
  "why-now": ALARM,
  solution: SKETCH,
  measures: RULER_AND_TICK,
  assumptions: DIE,
  questions: LOOKING_GLASS,
  purpose: COMPASS,
  people: THREE_PEOPLE,
  goals: TARGET,
  "personal-goals": OWN_STAR,
  values: HEART,
  needs: ASKS,
  "inception:needs": COINS,
  rules: SIGNED,
  strengths: DUMBBELL,
  weaknesses: PLASTER,
  why: COMPASS,
  pitch: MEGAPHONE,
  headline: NEWSPAPER,
  "in-scope": IN_THE_BOX,
  "out-of-scope": LEFT_OUT,
  unsure: NOT_SURE,
  neighbours: HOUSES,
  worries: STORM,
  size: SHIRT,
  notes: NOTE,
  who: WHO,
  what: TANGLE,
  "when-where": PINNED_WHEN,
  impact: COIN_LOST,
  evidence: EVIDENCE,
  not: NOT_THIS,
  outcome: SUNNY,
  statement: ONE_SENTENCE,
  hmw: ASK_OPEN,
};

export const sectionArt = (format: string, section: string): InkDrawing | undefined =>
  SECTION_ART[`${format}:${section}`] ?? SECTION_ART[section];

/* ---- Trade-offs: what holds firm, what gives; and a worry, covered or not ---- */

export const PADLOCK = draw("padlock", [
  { d: "M14.4 21.6L14.2 14.6Q15 5 24 4.8Q33.2 5 33.8 14.4L33.8 21.4", w: 3.6 },
  { d: "M7.8 21.6L40 21L40.6 43.2L8.2 43.8Z", fill: "accent2", w: 3 },
  { d: "M24 29.4L24.2 36", w: 4 },
]);

export const SPRING = draw("spring", [
  { d: "M9 6.4L39.4 5.8M9 42.8L39.4 42.2", w: 4 },
  { d: "M12 11.6L36.4 14.4L12 19.8L36.4 22.6L12 28L36.4 30.8L12 36.6", w: 3 },
]);

/** Over a worry that something takes away; one that nothing does has the STORM. */
export const UMBRELLA = draw("covered", [
  { d: "M24.4 21L24.6 38.6Q25 43 29 42.4Q32 41.4 31.6 38.4", w: 3 },
  {
    d: "M3.8 23.4Q6 7 24 6.2Q42.4 6.8 44.4 23Q39.6 18.6 34.6 22.8Q29.6 18 24.2 22.6Q18.8 18.2 13.8 23Q8.8 19 3.8 23.4Z",
    fill: "accent2",
    w: 2.8,
  },
]);
