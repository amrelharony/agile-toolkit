import { nib } from "@/lib/ink/draft";

/**
 * 1 to 4 in pen, on a 48-unit square with their middle at (24, 39). For numbers a
 * picture repeats: a digit in the page's text would be read out a second time.
 */
export const PEN_DIGITS = [
  "M20.6 35.8L24.8 32.6L24.6 46",
  "M19.6 35.8Q20.6 32.4 24.4 32.6Q28.6 33 28 36.6Q27.2 39.8 19.4 46L29 45.8",
  "M20 34Q22.2 32 25 32.6Q28.6 33.6 27.6 36.6Q26.4 38.8 23.2 38.8Q28.4 38.8 28.8 42Q28.4 46 24 46.2Q20.6 46.2 19.2 44",
  "M27 46.2L26.8 32.4L18.8 42L30 41.8",
].map((d, i) => nib(d, 2.8, i + 2));
