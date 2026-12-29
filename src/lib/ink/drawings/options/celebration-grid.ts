import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The six cells of the Celebration Grid: a mistake, an experiment, a practice, and how each went. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What somebody slipped on: a skin lying on its three flaps, their tips turned up. */
export const BANANA_SKIN = draw("banana-skin", [
  { d: "M2.4 44.8Q24 46.2 45.6 44.6", tone: "sub", w: 1.6 },
  {
    d: "M20.8 5L26.8 4L28.4 12.6Q41.6 15.4 45.8 33.6Q46.2 38.6 42 38.4Q38.4 28.6 31.6 25.2Q33.2 34.6 32 41.2Q28 45 23.2 42.2Q18.6 34.6 18 25.8Q10.6 29.6 7.2 38.8Q2.6 39.4 2.6 34.6Q6.4 17 20.2 13.4Z",
    fill: "warning",
  },
  {
    d: "M7.2 38.8Q2.6 39.4 2.6 34.6Q6.8 34 7.2 38.8ZM42 38.4Q46.2 38.6 45.8 33.6Q41.2 33.4 42 38.4ZM32 41.2Q28 45 23.2 42.2Q27.4 36.6 32 41.2Z",
    fill: "paper",
    w: 1.6,
  },
  { d: "M22.6 14.6Q20 19.4 18 25.8M27.6 14Q30.6 18.8 31.6 25.2M24.8 19Q26.8 27 27 35", w: 1.6 },
  { d: "M21 6.4L26.8 5.4", w: 3 },
]);

export const CLOVER = draw("clover", [
  { d: "M23.4 21Q26.6 35.4 38.4 44", w: 3.2 },
  {
    d: "M23 20.4Q11.8 21 9 15Q7.4 8.8 13.4 8Q16 3 20.6 7Q23.8 10.6 23 20.4ZM23 20.4Q23.4 10.4 26.8 6.8Q32.2 3.4 34 8.4Q39.8 9.8 37.6 15.6Q34.2 21.4 23 20.4ZM23 20.4Q34.4 20.4 37.2 26Q38.8 32.2 32.6 33Q29.8 37.6 25.4 33.8Q22.4 30 23 20.4ZM23 20.4Q22.8 30.4 19 33.8Q13.6 37 12 31.8Q6.2 30.4 8.6 24.8Q12 19.6 23 20.4Z",
    fill: "moss",
  },
  {
    d: "M21.4 18.8L16.4 13.8M24.6 18.8L29.6 13.8M24.6 22.2L29.6 27.2M21.4 22.2L16.4 27.2",
    tone: "sub",
    w: 1.4,
  },
]);

const FLASK =
  "M19.4 6L28.8 5.8L29 17L41 38.2Q42.8 43.2 37.8 43.8L10.4 44Q5.2 43.6 7.2 38.4L19.6 17.2Z";
const LIP: InkStroke = { d: "M16.4 5.6L31.8 5.2", w: 3.2 };

export const FLASK_WORKED = draw("flask-worked", [
  { d: FLASK, fill: "paper" },
  {
    d: "M14.2 26.6Q19 24.6 24 26.4Q29.4 28.2 34.4 26.2L41 38.2Q42.8 43.2 37.8 43.8L10.4 44Q5.2 43.6 7.2 38.4Z",
    fill: "accent",
  },
  LIP,
  { d: "M17 34.6Q20 36.2 22.2 39.6Q25.4 33.4 31 30.4", w: 3.2 },
  { d: `${ring(24.6, 20.6, 1.8)}${ring(23.2, 13, 1.4)}`, w: 1.6 },
]);

export const FLASK_CRACKED = draw("flask-cracked", [
  { d: FLASK, fill: "paper" },
  {
    d: "M10 34.6Q17 33.2 24 34.6Q31 36 38.8 34.4L41 38.2Q42.8 43.2 37.8 43.8L10.4 44Q5.2 43.6 7.2 38.4Z",
    fill: "accent3",
  },
  LIP,
  {
    d: "M27.6 16.6L21.4 22.4L28 27.4L22.4 33L27.4 38.6M21.4 22.4L17.2 23.6M28 27.4L32.4 26.4",
    w: 2.2,
  },
  { d: "M36.6 44.6Q40 39.4 43.6 43.4Q45 45.4 41.4 45Z", fill: "accent3", w: 1.6 },
]);

export const LIST_KEPT = draw("list-kept", [
  { d: "M8.6 6.6L38.6 5.4L40 42.8L9.8 43.8Z", fill: "paper" },
  { d: "M17.6 4L30 3.6L30.2 9.2L17.8 9.6Z", fill: "wood", w: 1.8 },
  {
    d: "M13.4 17L15.8 19.8L20 14M13.6 26L16 28.8L20.2 23M13.8 35L16.2 37.8L20.4 32",
    tone: "success",
    w: 2.8,
  },
  { d: "M24.4 17.4L33.6 17M24.6 26.4L34 26M24.8 35.4L32.4 35", tone: "sub", w: 2 },
]);

export const LIST_TORN = draw("list-torn", [
  {
    d: "M12.2 33.6L18.6 28.4L24.4 32.2L30.4 25.6L35.4 29.4L42.6 25.2L44.4 42L13.8 45Z",
    fill: "paper",
  },
  { d: "M21 37.4L35.6 35.8", tone: "sub", w: 2 },
  {
    d: "M5.8 6.2L36 3.6L37.8 18.8L31 22.8L26.2 18.6L20 25L14.2 21.4L7.6 27.2Z",
    fill: "paper",
  },
  { d: "M11.4 11L16.6 16M16.4 10.4L11.8 16.4", tone: "danger", w: 2.8 },
  { d: "M21 12.6L30.6 11.8", tone: "sub", w: 2 },
]);
