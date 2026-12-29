import { ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The decks to vote with, and the letter a round without a meeting travels in. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** A card seen flat, turned round its own middle; one corner a little off square. */
function card(cx: number, cy: number, w: number, h: number, degrees: number): string {
  const a = (degrees * Math.PI) / 180;
  const at = (x: number, y: number) =>
    `${r1(cx + x * Math.cos(a) - y * Math.sin(a))} ${r1(cy + x * Math.sin(a) + y * Math.cos(a))}`;
  const [x, y] = [w / 2, h / 2];
  return `M${at(-x, -y + 0.4)}L${at(x, -y)}L${at(x - 0.3, y)}L${at(-x + 0.3, y - 0.3)}Z`;
}

/** Fibonacci: a hand of number cards. */
export const NUMBER_CARDS = draw("number-cards", [
  { d: card(13.6, 25.6, 17, 25, -17), fill: "accent2" },
  { d: card(34.4, 25.6, 17, 25, 17), fill: "accent" },
  { d: card(24, 25.4, 20, 30, 0), fill: "paper" },
  { d: "M29 17.8L21.4 18L20.8 25Q29.4 22.8 29.2 29Q28.6 34.6 20 32.8", w: 3 },
]);

/** T-Shirt: a shirt pegged on the line. */
export const SHIRT_ON_LINE = draw("shirt-on-line", [
  { d: "M3.4 9.4Q24 16.6 44.6 8.8", tone: "sub", w: 1.8 },
  {
    d: "M16.4 13.2Q24 21.4 31.6 13L42.6 19.8L38.4 28.6L33.6 26.2L34.2 43L13.8 43.2L14.4 26.2L9.6 28.8L5.4 20Z",
    fill: "accent",
  },
  { d: "M14.4 26.2L14.8 22.4M33.6 26.2L33.2 22.4", w: 1.8 },
  { d: "M15.8 8L16.4 16.2M32.2 7.8L31.6 16", tone: "wood", w: 3.6 },
]);

/** Custom: a blank card, and the pencil to write its value with. */
export const BLANK_CARD = draw("blank-card", [
  { d: "M7.4 6.6L30 6L30.6 42L8 42.4Z", fill: "paper" },
  { d: "M12.6 12.2Q14.4 11.4 16 12.2", tone: "sub", w: 1.8 },
  { d: "M13 34.2Q15.6 30.8 17.4 33.4Q18.6 35 21 32.6", w: 2.2 },
  { d: "M22.6 24.6L37.8 7.8L43.6 12.8L28.4 29.8Z", fill: "paper" },
  { d: "M22.6 24.6L37.8 7.8L43.6 12.8L28.4 29.8Z", fill: "warning" },
  { d: "M34.4 11.6L40.2 16.6", w: 1.8 },
  { d: "M22.6 24.6L20.8 32.4L28.4 29.8Z", fill: "wood" },
]);

/** A round without a meeting, as it goes out: an open envelope with the cards in it. */
export const CARDS_IN_ENVELOPE = draw("cards-in-envelope", [
  { d: "M5 23.4L24.2 7L43 23Z", fill: "accent2" },
  { d: card(17.4, 20, 13, 22, -9), fill: "paper" },
  { d: card(30, 19.6, 13, 22, 8), fill: "paper" },
  { d: "M16 14.6L18.4 12.8L19.4 20", w: 2.4 },
  { d: "M28.4 13.4Q32.6 11.4 32 15Q31.4 17.4 28.8 19.8L33.4 20.2", w: 2.2 },
  { d: "M5 23.4L24.2 34.6L43 23L43.4 43L5.4 43.4Z", fill: "accent" },
  { d: "M5.4 43.4L19.4 31.8M43.4 43L29.2 31.6", w: 1.8 },
]);

/** The same letter closed: an answer on its way back. */
export const SEALED_ENVELOPE = draw("sealed-envelope", [
  { d: "M4.6 11.6L43.2 11L43.6 38.4L5 39Z", fill: "accent2" },
  { d: "M5 39L19.6 25.4M43.6 38.4L29 25", w: 1.8 },
  { d: "M4.6 11.6L24.2 28.4L43.2 11", w: 2.4 },
  { d: ring(24.2, 27, 5, 5, -2.2, 0.3), fill: "danger" },
]);
