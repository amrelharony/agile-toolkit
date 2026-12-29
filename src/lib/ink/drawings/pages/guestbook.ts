import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

export const guestbookArt: InkDrawing = {
  name: "guestbook",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 46, cy: 54, rx: 40, ry: 32, seed: 321, tone: "moss" }],
  strokes: [
    { d: "M5 26L46 31L88 24L90 72L48 81L6 75Z", fill: "moss" },
    { d: "M9 22Q29 16 47 29L48 76Q31 65 9 70Z", fill: "paper" },
    { d: "M47 29Q64 17 86 21L86 68Q67 65 48 76Z", fill: "paper" },
    {
      d: "M15 32Q25 30 40 36M15 44Q29 41 40 48M15 57Q25 54 40 60M54 38Q62 34 77 33M54 54Q65 49 79 50",
      tone: "sub",
      w: 1.4,
    },
    {
      d: "M17 40Q23 30 23 38T30 37L35 41M17 52Q20 43 24 50T35 51M54 46Q61 33 59 44T69 42L72 45",
      tone: "accent",
      w: 2,
    },
    { d: "M52 65Q59 52 59 61T67 60", w: 1.8 },
    { d: "M67 57L85 26L92 31L74 61Z", fill: "wood", w: 2 },
    { d: "M67 57L66 65L74 61ZM82 32L89 36", fill: "paper", w: 1.7 },
  ],
};
