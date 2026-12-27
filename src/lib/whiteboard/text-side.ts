import { plainLines } from "./plain-lines";

/**
 * Text whose first letter is Arabic, Hebrew or another script written from
 * the right. Built from a string, as the compile target takes no `u` literal.
 */
const FROM_THE_RIGHT = new RegExp(
  "^\\P{L}*(?=\\p{L})[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFC]",
  "u"
);

/**
 * The side a text box's words start on when nobody picked one: its first
 * letter says, as it does to the browser (`unicode-bidi: plaintext`,
 * globals.css).
 */
export function textSide(content: string): "left" | "right" {
  return FROM_THE_RIGHT.test(plainLines(content).join(" ")) ? "right" : "left";
}
