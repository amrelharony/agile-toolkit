import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The formats a retro can take: on the picker, and over a retro's own actions. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const THREE_SIGNS = draw("three-signs", [
  { d: "M9.4 24L9.6 43.4M24.2 20L24.4 43.6M38.8 24L38.6 43.4", w: 2.6 },
  { d: "M3 44Q24 45.6 45 43.8", tone: "sub", w: 1.6 },
  { d: ring(9.6, 19.6, 6.6, 6.6, -2.2, 0.3), fill: "moss" },
  { d: "M7.4 16L13.2 19.6L7.6 23.2Z", fill: "paper", w: 1.4 },
  { d: "M20.6 3.6L28 3.4L33 8.6L33.2 15.8L28 21L20.4 21.2L15.4 16L15.6 8.8Z", fill: "danger" },
  { d: "M18.8 10.2L29.8 10L29.8 14.4L18.8 14.6Z", fill: "paper", w: 1.4 },
  { d: ring(38.6, 19.6, 6.4, 6.6, -2.2, 0.3), fill: "accent" },
  {
    d: "M41.6 21.4Q40.2 23.6 37.8 23Q35 21.6 35.8 18.6Q37.6 15.8 40.8 17M41.6 14.4L41.4 17.8L38 17.6",
    w: 1.6,
  },
]);

export const FOUR_NOTES = draw("four-notes", [
  { d: "M4 4.6L21.6 3.8L22.2 21.4L4.6 22Z", fill: "moss" },
  { d: "M26 3.6L43.6 4.6L43 22.2L25.6 21.4Z", fill: "accent" },
  { d: "M4.4 25.8L21.8 26.2L21.4 44L3.8 43.6Z", fill: "warning" },
  { d: "M26.2 26L43.8 25.4L44.2 43.2L26.6 44Z", fill: "accent3" },
  {
    d: "M13 18Q6.8 13.8 7.4 10.2Q9.4 7 13 10.6Q16.4 6.6 18.6 10Q19 13.8 13 18Z",
    fill: "danger",
    w: 1.6,
  },
  {
    d: "M34.4 10.8Q31.6 8.4 28.6 9L28.4 16.8Q31.8 16.2 34.4 18.4Q37.4 16.2 40.6 17L40.6 9.2Q37 8.6 34.4 10.8ZM34.4 10.8L34.4 18.4",
    fill: "paper",
    w: 1.6,
  },
  {
    d: "M8.8 32L8.6 34.6M8.8 38L9.6 39.8L11.6 39.8M15 39.6L16.8 39.4L17 37.4M17.2 34L17 31.4M14.6 30L12 30",
    w: 1.9,
  },
  {
    d: "M35.2 28.8L37 32.8L41.4 33.2L38 36L39 40.4L35.2 38L31.4 40.4L32.4 36L29 33.2L33.4 32.8Z",
    fill: "warning",
    w: 1.6,
  },
]);

export const SAILBOAT = draw("sailboat", [
  { d: "M32 29.4Q36.4 22.4 44.8 23.6L44.8 30Z", fill: "warning", w: 1.8 },
  { d: "M39.6 23.6Q38.8 18 41 13.6", w: 2.4 },
  {
    d: "M41 13.4Q36.8 9.4 32.8 14Q37 13 41 13.4ZM41 13.4Q43.4 9.8 45 10.8Q43.8 12.6 41 13.4ZM41 13.4Q37.4 15.2 36.8 18.8Q39.2 15.6 41 13.4Z",
    fill: "moss",
    w: 1.6,
  },
  { d: "M18.8 31L18.4 3.6", w: 2.6 },
  { d: "M20.8 5.4Q31.6 14 30.6 27.2L21 27.6Z", fill: "paper" },
  { d: "M16.2 9.6Q7.6 17.6 6.6 27.4L16.4 27.6Z", fill: "accent2" },
  { d: "M4.4 31L32.8 30.4Q31.4 38.6 26.4 39.6L12 39.8Q6.4 39 4.4 31Z", fill: "danger" },
  { d: "M33.8 40L36.6 32.6L39.4 35L41.4 33.4L44.6 40Z", fill: "wood", w: 1.8 },
  {
    d: "M3 39Q7.6 35.8 12.4 38.6Q17.8 41.8 23.2 38.6Q28.4 35.6 33.6 38.6Q39.4 41.6 45 38L45 45L3 45Z",
    fill: "info",
  },
]);

export const THREE_FACES = draw("three-faces", [
  { d: ring(13, 14.4, 10.2, 10, -2.2, 0.3), fill: "danger" },
  { d: "M6.8 9.8L11.4 12.2M18.8 9.6L14.8 12.2M8.8 19.6Q13 16 17.2 19.4", w: 2 },
  { d: ring(35.2, 14.6, 10, 10, -1.8, 0.3), fill: "info" },
  { d: `${dot(32, 13)}${dot(38.8, 13)}`, w: 2.8 },
  { d: "M31.4 20Q35.2 16.8 39.2 19.8", w: 2 },
  { d: ring(24, 33.6, 11.2, 11, -2.4, 0.3), fill: "moss" },
  { d: "M17.2 31.4Q19.4 28 21.6 31.2M26.4 31.2Q28.6 27.8 31 31.2", w: 2 },
  { d: "M17.8 35Q24 35.8 30.4 34.8Q29.4 41 24 41Q19 41 17.8 35Z", fill: "paper", w: 1.8 },
]);

/** The work as a board: a card stays, one gets better, one joins, one falls off. */
export const FOUR_MOVES = draw("four-moves", [
  { d: "M8.6 9.4L38.4 8.2L39.6 36.4L9.8 37.6Z", fill: "paper" },
  { d: "M13 13.8L24.6 13.4L25 24.4L13.4 24.8Z", fill: "accent" },
  { d: "M15.8 19.2L18.4 22L22.4 16", w: 2 },
  { d: "M23.4 27.8L35 27.4L35.4 34L23.6 34.6Z", fill: "warning", w: 1.8 },
  { d: "M29.4 32.6L29.2 21.4M26 24L29.2 20.8L32.6 23.8", w: 2 },
  { d: "M31 3.4L44.6 4.4L43.8 17L30.2 16Z", fill: "moss" },
  { d: "M37.4 6.6L37 13.6M33.6 10L41 10.4", w: 2.2 },
  { d: "M4.4 30.6L16.4 33.8L13 45L3.2 42.4Z", fill: "danger" },
  { d: "M7 35.4L12.2 41.4M12.6 35.8L6.6 40.6", w: 2.2 },
]);

export const STARFISH = draw("starfish", [
  {
    d: "M20.6 5.4Q24 1.6 27 5.4Q28 12.4 31.4 16.6Q37.6 15.4 42.6 15.6Q46.2 17.6 43.8 21Q38.4 24.6 35.4 29.4Q38.4 35 39.2 40.4Q38.6 44.6 34.4 43.4Q29 38.8 24 37.6Q18.8 39 13.6 43.4Q9.6 44.4 9 40.2Q9.8 34.8 12.8 29.4Q9.6 24.4 4.4 20.8Q2.2 17.2 5.6 15.4Q10.8 15.4 16.8 16.6Q19.8 12.4 20.6 5.4Z",
    fill: "wood",
  },
  {
    d: `${dot(24, 9)}${dot(24, 15)}${dot(38.4, 19.2)}${dot(32.4, 21.6)}${dot(34.4, 38.4)}${dot(30, 32.6)}${dot(13.6, 38.4)}${dot(18, 32.6)}${dot(9.8, 19)}${dot(15.8, 21.4)}`,
    w: 2.8,
  },
  { d: ring(24, 25, 3.4, 3.4, -2.2, 0.3), fill: "warning", w: 1.8 },
]);

export const CUP_AND_CARDS = draw("cup-and-cards", [
  { d: "M22.6 5L43.4 3.8L44.4 21.4L23.8 22.8Z", fill: "accent2" },
  { d: "M18.4 8.8L39.2 10.4L37.8 27.6L17.2 26Z", fill: "warning" },
  { d: "M27.4 16.4L34.6 17", tone: "sub", w: 1.8 },
  { d: "M27.6 29Q36.4 27.4 36.2 33.4Q35.4 39.2 26.4 38.6", w: 3.2 },
  {
    d: "M4 24.6L28 24.2Q28.2 33.8 25.8 38.8Q23.8 42 19.6 42.2L12.8 42.2Q8.6 42 6.6 38.8Q3.8 33.8 4 24.6Z",
    fill: "paper",
  },
  { d: ring(16, 24.6, 12, 3.2, -2.6, 0.3), fill: "wood" },
  { d: "M10.6 18Q8.4 15.4 10.6 13Q12.4 11 11 9.4", tone: "sub", w: 2 },
  { d: "M3.2 44.6Q16.4 46 30 44.4", w: 2.6 },
]);

/** The year as one line, with a card for each of its quarters. */
export const YEAR_LINE = draw("year-line", [
  { d: "M8.4 24.4L8.4 18M18.8 24.2L19 30M29 24.2L28.8 18M39 24L39.2 30", w: 1.8 },
  { d: "M3.2 24.6L45 23.8", w: 3 },
  { d: "M3.4 4.6L13.8 4.2L14 17.8L3.6 18.2Z", fill: "accent" },
  { d: "M13.8 30.2L24.2 30L24.4 43.6L14 44Z", fill: "moss" },
  { d: "M23.8 4.4L34.2 4.6L34 18.2L23.6 18Z", fill: "warning" },
  { d: "M34.2 30L44.6 30.4L44.2 44L33.8 43.6Z", fill: "accent3" },
  {
    d: `${ring(8.4, 24.4, 2.4)}${ring(18.8, 24.2, 2.4)}${ring(29, 24.2, 2.4)}${ring(39, 24, 2.4)}`,
    fill: "paper",
    w: 1.8,
  },
]);

/** Six cells under a string of pennants. */
export const PENNANT_GRID = draw("pennant-grid", [
  { d: "M4 17.4L44 16.8L44.4 44L4.4 44.4Z", fill: "paper" },
  { d: "M17.4 17.2L30.6 17L31 44.2L17.6 44.2Z", fill: "accent" },
  { d: "M4.2 30.8L44.2 30.4", w: 2 },
  {
    d: "M7.4 24.4L9.8 26.8L14 21.4M21 24L23.4 26.4L27.6 21M34.4 23.8L36.8 26.2L41 20.8",
    tone: "success",
    w: 2.4,
  },
  {
    d: "M8.2 34.8L13.4 40M13.4 34.6L8.4 40.2M21.8 34.6L27 39.8M27 34.4L22 40M35.2 34.4L40.4 39.6M40.4 34.2L35.4 39.8",
    tone: "danger",
    w: 2.2,
  },
  { d: "M7.6 6.6L14.8 8.6L10.2 14.4Z", fill: "danger", w: 1.8 },
  { d: "M20 9.4L28 9.4L24 15.4Z", fill: "warning", w: 1.8 },
  { d: "M33.2 8.6L40.4 6.4L37.8 14.4Z", fill: "accent3", w: 1.8 },
  { d: "M3 4.4Q24 14.2 45 4" },
]);

/** A strip of paper under the needle. */
export const NEEDLE = draw("needle", [
  { d: "M3.2 14.4L38.6 13.6L38.8 42.6L3.4 43.4Z", fill: "paper" },
  { d: "M7 18L33 17.4M7.2 39.6L33.2 39", tone: "sub", w: 1.4 },
  {
    d: "M4 29.4L8.4 29.2L11.4 20.6L15.6 37.8L19.4 24.4L22.4 32.6L25 27.4L29 28.6",
    tone: "danger",
    w: 2.6,
  },
  { d: "M29.2 28.8L40.6 9.8", w: 3 },
  { d: ring(40.6, 8.4, 4.4, 4.4, -2.2, 0.3), fill: "accent2" },
]);

/** An empty board, and the pencil that will name its columns. */
export const OWN_COLUMNS = draw("own-columns", [
  { d: "M4 6.4L43.8 5.4L44.2 38.4L4.6 39.4Z", fill: "paper" },
  { d: "M4.2 15L43.8 14.2" },
  {
    d: "M17 6.4L17.2 9M17.2 18L17.2 21.6M17.4 26L17.4 29.6M17.4 34L17.6 37.4M30.6 6L30.6 8.8M30.8 17.8L30.8 21.4M30.8 25.6L31 28",
    tone: "sub",
    w: 2,
  },
  { d: "M20.4 37.4L37.4 20.4L43.2 26L26.4 43L18.6 45Z", fill: "warning" },
  { d: "M20.4 37.4L26.4 43M33.8 24L39.6 29.6", w: 1.8 },
]);

/** Three teams, and what all of them share. */
export const SHARED_GROUND = draw("shared-ground", [
  { d: ring(16.6, 17, 12.6, 12.4, -2.4, 0.3), fill: "accent" },
  { d: ring(31.6, 17.2, 12.6, 12.4, -1.2, 0.3), fill: "warning" },
  { d: ring(24, 31, 12.8, 12.6, 0.8, 0.3), fill: "plum" },
  {
    d: "M24 14.6L26 19.6L31.2 19.8L27 23L28.6 28L24 25L19.6 28L21 23L17 19.8L22.2 19.6Z",
    fill: "paper",
    w: 1.8,
  },
]);
