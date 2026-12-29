import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * People working on one board: what a dot vote covers, what a guest may do
 * there, writing that nobody else can read yet, and speaking a note.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
  // Notes lie on boards here, and a board's lines don't show through a note.
  opaque: true,
});

// ── What a dot vote covers ──────────────────────────────────────────────

/** Two notes with a loop thrown round them. */
const SELECTION = draw("vote-selection", [
  { d: "M9.6 14.2L23 12.8L24.2 26.2L10.8 27.6Z", fill: "warning" },
  { d: "M13 18.4L19.6 17.7M13.4 22.4L17 22", w: 1.6 },
  { d: "M25.8 21.6L39 23.2L37.4 36.4L24.2 34.8Z", fill: "accent2" },
  { d: "M29 26.2L35.4 27M28.6 30.2L32 30.6", w: 1.6 },
  {
    d: "M14.6 5.6Q28 1.6 38.6 6.6Q46.4 15 44.4 28.2Q41 42.6 25 44.2Q8.4 43.6 4 29.4Q1.8 13 11.6 7.2Q15.4 5 19.6 6.4",
    tone: "accent",
    w: 2.6,
  },
]);

/** A frame with its name on a tab, and the notes it holds. */
const FRAMES = draw("vote-frames", [
  { d: "M4.8 13.4L5 4.8L22.8 4.4L23 13Z", fill: "accent" },
  { d: "M9 9.2L18.4 8.8", w: 1.8 },
  {
    d: "M3.8 13.2Q24 12.2 44.4 12.8Q45 28 44.2 43Q24 44.2 4.2 43.4Q3.2 28 3.8 13.2Z",
    fill: "paper",
  },
  { d: "M9 19L20.6 18.2L21.4 29.6L9.8 30.4Z", fill: "warning" },
  { d: "M26.4 18.6L38 19.4L37.2 31L25.6 30.2Z", fill: "danger" },
  { d: "M17.6 33.4L28.4 33L28.6 40.2L17.8 40.6Z", fill: "accent2" },
]);

/** A board on its legs, notes all over it. */
const BOARD = draw("vote-board", [
  { d: "M14 38.6L10.2 45M34.2 38.4L38 45" },
  { d: "M3.6 5.2Q24 3.8 44.6 4.6Q45.2 21 44.2 38.2Q24 39.4 4 38.6Q2.8 21 3.6 5.2Z", fill: "paper" },
  { d: "M8 9.6L16.6 9L17.2 17.6L8.6 18.2Z", fill: "warning" },
  { d: "M20.4 9L29 9.6L28.4 18.2L19.8 17.6Z", fill: "accent2" },
  { d: "M32 9.4L40.6 8.8L41.2 17.4L32.6 18Z", fill: "danger" },
  { d: "M8.6 23.4L17.2 24L16.6 32.6L8 32Z", fill: "accent" },
  { d: "M20 24L28.6 23.4L29.2 32L20.6 32.6Z", fill: "warning" },
  { d: "M32.6 23.4L41.2 24L40.6 32.6L32 32Z", fill: "accent3" },
]);

export const VOTE_SCOPE_ART = { selection: SELECTION, frames: FRAMES, board: BOARD } as const;

// ── What a guest may do on a board ──────────────────────────────────────

/** The pen on a note. */
const EDITOR = draw("guest-editor", [
  { d: "M4.6 9.4L32 7.4L34 38L6.6 40Z", fill: "warning" },
  { d: "M10.6 17L26.6 15.8M11.2 23.8L21.6 23", w: 1.8 },
  { d: "M21.4 35.6L36.6 13.4L43.8 18.4L28.6 40.6Z", fill: "accent" },
  { d: "M21.4 35.6L20 44.4L28.6 40.6Z", fill: "paper" },
  { d: "M33.4 18L40.6 23", w: 1.8 },
  { d: dot(21.6, 42.4), w: 3.2 },
]);

/** A word put to a note, its tail on it. */
const COMMENTER = draw("guest-commenter", [
  { d: "M13.6 18.4L42.4 20L40.8 44.4L12 42.8Z", fill: "info" },
  { d: "M26.6 34.6L36 35.1M20.4 38.8L31.4 39.4", w: 1.8 },
  {
    d: "M4.4 13.4Q5 3.8 19 3.4Q34 3.6 34.4 13Q33.8 22.6 22.2 23L16.6 31.4Q16.2 26.2 14.4 22.4Q4.8 20.8 4.4 13.4Z",
    fill: "warning",
  },
  { d: `${dot(12.4, 13.2)}${dot(19.2, 13)}${dot(26, 12.8)}`, w: 4 },
]);

/** Two eyes over a board's edge. */
const VIEWER = draw("guest-viewer", [
  { d: ring(15.4, 15.4, 8, 10.4, -2.2, 0.3), fill: "paper" },
  { d: ring(32.8, 15.2, 8, 10.4, -1.8, 0.3), fill: "paper" },
  { d: `${dot(17.4, 17.6)}${dot(34.6, 17.4)}`, w: 7 },
  {
    d: "M3.4 23.4Q24 22 44.8 22.8Q45.2 34 44.4 44Q24 45 3.8 44.2Q2.8 34 3.4 23.4Z",
    fill: "accent",
  },
  { d: "M9.6 28.6L18.6 28L19.2 37L10.2 37.6Z", fill: "warning" },
  { d: "M24 28.4L33 29L32.4 38L23.4 37.4Z", fill: "paper" },
  { d: "M37 29.6L40.6 29.4M36.8 34.6L40.4 34.4", w: 1.8 },
]);

export const GUEST_ROLE_ART = { editor: EDITOR, commenter: COMMENTER, viewer: VIEWER } as const;

// ── Private writing, and a note that is spoken ──────────────────────────

/** A note written behind a folded card, whose eye is shut. */
export const PRIVATE_NOTE = draw("private-note", [
  { d: "M12.4 4.6L34 3.4L35.2 27L13.6 28.2Z", fill: "warning" },
  { d: "M17.6 10.2L29.6 9.5M17.9 15.2L25.6 14.8", w: 1.8 },
  { d: "M33.4 22.6L40.6 8.4L45 10.6L37.8 24.8Z", fill: "accent" },
  { d: "M3.4 20.4L21.8 24.4L21.4 45L3.8 39.6Z", fill: "accent3" },
  { d: "M21.8 24.4L44.6 19.8L44.2 39.2L21.4 45Z", fill: "accent2" },
  { d: "M27 31.2Q33 36.6 39.4 29" },
  { d: "M28.8 34.6L27 37M33.4 35.4L33.6 38.2M37.8 33.2L39.8 35.2", w: 1.8 },
]);

/** A microphone; the sound that reaches it is drawn beside it, as it comes. */
export const MICROPHONE = draw("microphone", [
  {
    d: "M16.4 9.8Q16.6 3.6 24 3.4Q31.6 3.6 31.6 9.8L31.4 21.6Q31.2 28.2 24 28.4Q16.8 28.2 16.6 21.6Z",
    fill: "danger",
  },
  { d: "M17 12.4L25 12M17 18.4L25 18", w: 2 },
  { d: "M10.4 20.4Q10.6 35 24 35.2Q37.6 35 37.6 20.2" },
  { d: "M24 35.4L24.2 43.8M15 44.4L33.4 43.8" },
]);
