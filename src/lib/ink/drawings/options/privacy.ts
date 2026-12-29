import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The privacy page: each part of the site it answers for, and its two columns. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The tools work in the browser: a window with its lock shut. */
const WINDOW_LOCKED = draw("window-locked", [
  { d: "M4 7L43.6 6.2L44.2 39.6L4.6 40.6Z", fill: "paper" },
  { d: "M4 7L43.6 6.2L43.8 13.8L4.1 14.6Z", fill: "accent", w: 1.8 },
  { d: `${dot(8.6, 10.8)}${dot(13.4, 10.7)}`, w: 2.6 },
  { d: "M18.6 25.4Q18.2 18.8 24 18.8Q29.6 18.8 29.4 25.2", w: 2.6 },
  { d: "M15.6 25.4L32.4 25L32.6 35.6L15.8 36Z", fill: "warning", w: 2 },
  { d: "M24.2 29.4L24.2 31.8", w: 3 },
]);

/** The comic and the printed cards: a page of panels with a heart. */
const COMIC_PAGE = draw("comic-page", [
  { d: "M8.4 4.4L39.8 3.6L40.4 43.6L8.8 44.4Z", fill: "paper" },
  { d: "M13 9L24.4 8.6L23.6 20.6L13.2 21Z", fill: "accent2", w: 1.8 },
  { d: "M28.4 8.6L35.6 8.4L35.8 20.4L27.6 20.6Z", fill: "warning", w: 1.8 },
  {
    d: "M24.4 40.2Q14.8 34 15.2 29.2Q16 24.8 20.4 25.4Q23.4 26 24.6 29Q26 25.6 29.4 25.2Q33.6 25.2 34 29.4Q33.8 34.6 24.4 40.2Z",
    fill: "danger",
    w: 2,
  },
]);

/** The weather Amr asks about: the sun half behind a cloud. */
const SUN_AND_CLOUD = draw("sun-and-cloud", [
  { d: ring(17.4, 17.4, 8.6, 8.6), fill: "warning" },
  { d: "M17.2 2.6L17.2 5.2M6.4 6.6L8.4 8.6M2.6 17.8L5.2 17.6M28 6.4L26.2 8.4", w: 2.4 },
  {
    d: "M13.4 40.2Q5.2 39.8 5.4 33.2Q6 27.4 12.6 27.8Q15 19.8 23.4 20.4Q30.8 21 32.4 27.2Q42.8 25.8 43.6 33.4Q43.6 40 35.4 40.4Z",
    fill: "info",
  },
]);

/** Live rooms: two phones that hear each other. */
const TWO_PHONES = draw("two-phones", [
  { d: "M4.4 14.6L18.6 14L19.2 42L5 42.6Z", fill: "accent" },
  { d: "M29 14.2L43 14.4L43 42.4L29.2 42.2Z", fill: "accent3" },
  { d: "M9.8 38.2L14 38M34 38L38.2 38.2", w: 2.6 },
  { d: "M15.4 9.4Q23.8 1.8 32.6 9.2M19.4 13.2Q23.9 9.2 28.6 13", w: 2.4 },
]);

/** AI with your own key. */
const OWN_KEY = draw("own-key", [
  { d: ring(14.4, 17.2, 10.4, 10.4), fill: "warning" },
  { d: ring(13.4, 16.2, 3.4, 3.4), fill: "paper", w: 2 },
  { d: "M22 24.6L42.4 43.4", w: 3.6 },
  { d: "M35.4 37L39.8 32.2M30.4 32.4L34 28.4", w: 3 },
]);

/** Amr's AI: something said, and an answer on its way. */
const BALLOON_WAITING = draw("balloon-waiting", [
  {
    d: "M9 6.6Q23.6 4.2 39 6.4Q44.4 7.4 44.4 13L44.2 27.4Q44 33.2 38.4 33.6L22.4 34L12.8 43.4L13.6 34Q4.6 34 4.2 27.4L4 13.2Q4 7.4 9 6.6Z",
    fill: "success",
  },
  { d: `${dot(15.2, 20.4)}${dot(24.2, 20)}${dot(33, 20.2)}`, w: 4.2 },
]);

/** The licence form: a page to fill in, signed at the foot. */
const FORM_SIGNED = draw("form-signed", [
  { d: "M8.2 4.2L33.2 3.6L40.4 11L40.2 43.8L8.4 44.4Z", fill: "paper" },
  { d: "M33.2 3.6L33 11.2L40.4 11Z", fill: "plum", w: 1.8 },
  { d: "M14.2 13L26.4 12.6M14.2 19.4L33.8 19M14.2 25.6L30.6 25.2", tone: "sub", w: 1.8 },
  {
    d: "M13.6 37.4Q17.4 29.2 19.4 33.6Q20 39.6 23.6 34.6Q26.2 31.4 27.4 35.2Q29.4 38 35 34.6",
    w: 2.4,
  },
]);

/** The guestbook: an open book and the pen to sign it with. */
const BOOK_AND_PEN = draw("book-and-pen", [
  { d: "M3.4 15.6Q14.4 11.4 23.4 17.4L23.6 42.4Q14.2 37.2 3.6 41Z", fill: "paper" },
  { d: "M23.4 17.4Q32.6 11.6 44.2 15.4L44.4 40.8Q33.2 37.2 23.6 42.4Z", fill: "paper" },
  { d: "M8.4 21.8Q13.4 20 18.4 22M8.4 28Q13.4 26.4 18.4 28.4", tone: "sub", w: 1.7 },
  { d: "M27.8 31.6L30 24L41.4 4.8L46.4 7.8L35 26.8Z", fill: "accent2", w: 2 },
]);

/** The link printed in the book: a bookmark with a square to scan. */
const PRINTED_LINK = draw("printed-link", [
  { d: "M6 6.6L34.6 5.4L42.2 8.4L42 43.4L13.4 44L6.2 40.4Z", fill: "wood" },
  { d: "M13.2 9.6L42.2 8.4L42 43.4L13.4 44Z", fill: "paper", w: 2 },
  { d: "M19.4 16.4L25.4 16.2L25.6 22.2L19.6 22.4ZM30.6 16L36.6 15.8L36.6 21.8L30.8 22Z", w: 2.4 },
  { d: "M19.6 28L25.4 27.8L25.6 33.8L19.6 34Z", w: 2.4 },
  { d: `${dot(31.4, 28.4)}${dot(36, 32)}${dot(31.6, 35)}`, w: 3.2 },
]);

/** An invite to a squad: a letter half out of its envelope. */
const LETTER_OUT = draw("letter-out", [
  { d: "M4.4 20.4L24.2 5.4L43.8 19.8L43.4 43L4.8 43.6Z", fill: "accent3" },
  { d: "M11 9.4L37.4 8.8L37.6 32L11.2 32.4Z", fill: "paper", w: 1.9 },
  { d: "M16.8 15.6L31.4 15.2M16.8 21.2L27.4 21", tone: "sub", w: 1.8 },
  { d: "M4.4 20.4L24 34.4L43.8 19.8L43.4 43L4.8 43.6Z", fill: "accent3" },
]);

/** By the row's id in lib/site/privacy.ts. */
export const PART_ART: Record<string, InkDrawing> = {
  tools: WINDOW_LOCKED,
  "comics-kudos": COMIC_PAGE,
  weather: SUN_AND_CLOUD,
  rooms: TWO_PHONES,
  "own-key": OWN_KEY,
  "amr-ai": BALLOON_WAITING,
  licence: FORM_SIGNED,
  guestbook: BOOK_AND_PEN,
  "book-link": PRINTED_LINK,
  "squad-invite": LETTER_OUT,
};

/** What leaves the browser: a paper plane. */
export const LEAVES = draw("leaves", [
  { d: "M3.4 23.6L44.8 5.2L33.6 41.4L21.4 30.4Z", fill: "paper" },
  { d: "M44.8 5.2L21.4 30.4L20.8 43.2L27 35.4", fill: "accent2" },
  { d: "M4 34.6L11.4 31.8M7.4 42L13.4 38.4", tone: "sub", w: 2 },
]);

/** What is kept: a drawer, pulled out, with papers in it. */
export const KEPT = draw("kept", [
  { d: "M5 5.6L43 4.8L43.4 26L5.2 26.8Z", fill: "wood" },
  {
    d: "M10.6 22.6L11 13.4L28.6 13L28.8 22.4ZM22 22.6L22.4 16.2L37 15.8L37.2 22.4Z",
    fill: "paper",
    w: 1.8,
  },
  { d: "M2.8 23.4L45.2 22.6L43.6 42.8L4.6 43.6Z", fill: "wood" },
  { d: "M19.4 32.4L28.8 32.2", w: 3.6 },
]);
