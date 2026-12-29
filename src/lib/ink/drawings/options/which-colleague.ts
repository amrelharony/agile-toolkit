import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Which Colleague Are You?: one thing for each question, the phone that goes
 * round, and the talk at the end (DNA-SPEC §9). By question id: the questions
 * are for readers of the book, and this file can be fetched by anybody.
 */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

const FULL_TRAY = draw("which-full-tray", [
  {
    d: "M14 26.4L34.4 25.6L34.8 31L14.2 31.6ZM12.4 20.8L33 20L33.4 25.8L12.8 26.6Z",
    fill: "paper",
    w: 2,
  },
  { d: "M15.6 4.4L31.6 3.8L32 14.4L16 15Z", fill: "accent2" },
  { d: "M23.6 4.2L23.9 9.2", w: 2.2 },
  { d: "M9.4 5.8L10 11.6M38 5.4L38.4 11.2", tone: "sub", w: 2 },
  {
    d: "M4.4 27.4L10.4 27.2Q11 34 17 33.8L31 33.4Q37 33 37.4 26.4L43.6 26.2L42.4 43L5.8 44Z",
    fill: "wood",
  },
]);

const LATE_CHANGE = draw("which-late-change", [
  { d: "M5.4 10.4L33.4 9L34.8 43L6.8 44.2Z", fill: "paper" },
  { d: "M11 18.4L20 18M11.4 26L20 25.6M11.8 33.6L28 33", w: 2.4 },
  { d: "M24.4 4.6L43.4 7L41 26.4L22 24Z", fill: "paper" },
  { d: "M24.4 4.6L43.4 7L41 26.4L22 24Z", fill: "warning", w: 1 },
  { d: "M32.8 10.4L31.4 20.4M27.4 14.8L36.8 16", tone: "danger", w: 3.2 },
]);

const WAITING = draw("which-waiting", [
  { d: "M10.4 5L37.6 4.2M10.4 43.8L38 43", w: 4.2 },
  {
    d: "M13.4 6.4L34.8 5.8Q35 16 26.4 23.6Q35.4 31 35.6 41.6L13.4 42.2Q13.2 31.4 21.8 24Q13.4 16.6 13.4 6.4Z",
    fill: "paper",
  },
  { d: "M17 13.6L31.4 13.2Q29.4 18.6 24.2 22.4Q19 18.8 17 13.6Z", fill: "warning", w: 1.4 },
  { d: "M16.4 41Q18 34.4 24.4 33.6Q31 34 32.8 40.4Z", fill: "warning", w: 1.4 },
  { d: "M24.2 24L24.4 31", tone: "warning", w: 2.2 },
]);

const GONE_WRONG = draw("which-gone-wrong", [
  { d: "M4.4 8.4L43 7.2L43.8 33.6L5.2 34.8Z", fill: "accent2" },
  { d: "M9 12.6L38.6 11.6L39.2 29.6L9.6 30.6Z", fill: "paper", w: 2 },
  { d: "M26.4 11.8L20.4 19.4L26.8 21.4L21.4 30.2", tone: "danger", w: 3.2 },
  { d: "M20 34.8L18.6 42M29 34.4L30.6 41.6M13.4 42.8L36 42", w: 2.6 },
]);

const BIG_PLAN = draw("which-big-plan", [
  { d: "M9 9.6L38.6 8.8L39.2 38.2L9.6 39Z", fill: "accent2" },
  {
    d: "M16 16.4L25.4 16L25.8 24.4L16.4 24.8ZM25.8 20.2L32.4 20L32.8 31.6L20.6 32L20.4 25",
    w: 2.2,
  },
  { d: "M4.4 8.4Q7.6 4.6 10.8 8.2L11.4 40.2Q8 44 5 40.4Z", fill: "paper" },
  { d: "M36.4 7.6Q39.8 4 43 7.4L43.6 39.4Q40.4 43 37 39.6Z", fill: "paper" },
]);

const UNSEEN = draw("which-unseen", [
  {
    d: "M24 4.4L29.4 15L41 16.6L32.6 24.8L34.6 36.4L24.2 31L13.8 36.6L15.6 25L7 17L18.6 15.2Z",
    fill: "warning",
  },
  {
    d: "M4.4 27.4Q14 24.4 24 27.4Q34 30.4 43.4 27L43.8 42.6Q34 45 24 42.8Q14 40.8 5 43.4Z",
    fill: "paper",
  },
  {
    d: "M4.4 27.4Q14 24.4 24 27.4Q34 30.4 43.4 27L43.8 42.6Q34 45 24 42.8Q14 40.8 5 43.4Z",
    fill: "accent3",
    w: 1,
  },
  { d: "M13.4 32.4L13.8 39.4M24.2 33L24.4 40M34.6 32.6L34.8 39.6", tone: "sub", w: 2 },
]);

const ODD_REPORT = draw("which-odd-report", [
  { d: "M5.4 5.4L33.6 4.4L34.8 41.6L6.6 42.8Z", fill: "paper" },
  { d: "M11.6 36.4L11.4 28.4M18 36.2L17.8 22", tone: "accent2", w: 4.4 },
  { d: "M10.6 11.6L27.6 11M10.8 17L18 16.8", w: 2.2 },
  { d: ring(31, 24.4, 9.4, 9.2), fill: "paper", fillD: disc(31, 24.4, 9.4, 9.2), w: 1 },
  { d: ring(31, 24.4, 9.4, 9.2), fill: "warning", fillD: disc(31, 24.4, 9.4, 9.2), w: 3 },
  { d: "M37.8 31.6L44 39.4", w: 5 },
  { d: "M28.2 22.2Q28.6 19.4 31.2 19.4Q34.2 19.8 33.6 22.6Q33 24.4 31 25.2", w: 2.3 },
  { d: dot(31, 29), w: 3 },
]);

const AT_THE_DOOR = draw("which-at-the-door", [
  { d: "M8 4.8L36.4 3.8L37 43.6L8.4 44.2Z", fill: "wood" },
  { d: "M12.4 8.8L29.6 6.4L30.2 45L12.8 43.4Z", fill: "success" },
  { d: "M16.6 14L25.8 13L26 22.4L16.8 22.8Z", fill: "paper", w: 1.9 },
  { d: dot(26, 28.6), w: 4.2 },
  { d: "M40.4 16.4L44.4 14.4M41 22.4L45 22.4M40.4 28.4L44.2 30.4", w: 2.5 },
]);

const ON_THE_LIST = draw("which-on-the-list", [
  { d: "M14.4 4.8L43 3.8L44 43L15.4 44Z", fill: "paper" },
  { d: ring(21, 12.6, 2.4) + ring(21.2, 20.6, 2.4) + ring(21.6, 38.2, 2.4), w: 1.9 },
  { d: "M27 12.4L37.6 12M27.2 20.4L37.8 20M27.6 38L38.2 37.6", w: 2.2 },
  { d: "M16 25.4L44.2 24.4L44.4 33L16.2 34Z", fill: "warning", w: 2.4 },
  { d: "M24.4 29.6L38 29.2", w: 2.4 },
  { d: "M4.6 43Q2.4 30 11.6 29.6", tone: "danger", w: 2.8 },
  { d: "M7.6 24.8L12.6 29.6L8.4 34.8", tone: "danger", w: 2.8 },
]);

const RUN_DOWN = draw("which-run-down", [
  { d: "M4.4 14.4L38.4 13.4L39.2 34.4L5.2 35.6Z", fill: "paper" },
  { d: "M39 19.4L43.6 19.2L43.8 28.6L39.2 28.8Z", fill: "paper", w: 2.2 },
  { d: "M8.4 18.4L13.4 18.2L13.8 31L8.8 31.2Z", fill: "danger", w: 1.8 },
  { d: "M18.6 18L19 31M26 17.8L26.4 30.8M33 17.6L33.4 30.6", tone: "sub", w: 1.7 },
  { d: "M20 6.4Q22 3.8 24.2 6.2Q26.4 8.6 28.6 6", tone: "sub", w: 2 },
]);

/** The picture beside a question, by the question's id. */
export const QUESTION_ART: Readonly<Record<string, InkDrawing>> = {
  q1: FULL_TRAY,
  q2: LATE_CHANGE,
  q3: WAITING,
  q4: GONE_WRONG,
  q5: BIG_PLAN,
  q6: UNSEEN,
  q7: ODD_REPORT,
  q8: AT_THE_DOOR,
  q9: ON_THE_LIST,
  q10: RUN_DOWN,
};

/** One phone, handed round. */
export const PASS_ROUND = draw("which-pass-round", [
  { d: "M16.4 11.4L31.4 10.8L32.4 37.4L17.4 38Z", fill: "accent2" },
  { d: "M19.8 15L28.2 14.7L28.8 30.6L20.4 30.9Z", fill: "paper", w: 1.8 },
  { d: "M23.6 34.4L25.8 34.3", w: 2.4 },
  {
    d: "M37 10.6Q45.4 18 42.6 29.4Q41 35 36.8 38.4M43 37.8L36.4 38.8L36.6 32.4",
    tone: "danger",
    w: 2.8,
  },
  {
    d: "M11.4 38Q3 30.4 5.6 19.4Q7.2 13.6 11.4 10.4M5.2 10.8L11.8 9.8L11.4 16.4",
    tone: "danger",
    w: 2.8,
  },
]);

/** Two people's words, one over the other. */
export const TALK = draw("which-talk", [
  { d: "M4 5.4L30.4 4.4L31 22.6L14.8 23.2L8.6 29.4L9 23.4L4.6 23.6Z", fill: "accent" },
  { d: "M10 11.4L24.6 10.8M10.2 17L19.6 16.6", w: 2.3 },
  { d: "M18.4 21.4L43.6 20.4L44.4 37.4L39.8 37.6L40.4 43.4L33.6 37.8L19 38.4Z", fill: "warning" },
  { d: dot(26, 29.8) + dot(31.6, 29.6) + dot(37.2, 29.4), w: 4 },
]);
