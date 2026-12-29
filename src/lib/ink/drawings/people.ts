import { ring } from "../pen";
import { r1 } from "../rng";
import type { InkStroke, InkTone } from "../types";

/** Parts that several sets of pictures share: somebody from the front, a star, a flag on its hill. */

/** The shoulders in their own paint, then the head. `y` is the head's middle. */
export function person(
  x: number,
  y: number,
  size: number,
  paint: InkTone,
  w = 2.2,
  face: InkTone = "paper"
): InkStroke[] {
  const at = (dx: number, dy: number) => `${r1(x + dx * size)} ${r1(y + dy * size)}`;
  return [
    {
      d: `M${at(-7.2, 15)}Q${at(-6.8, 6.2)} ${at(0, 6)}Q${at(7, 6.2)} ${at(7.2, 14.8)}Z`,
      fill: paint,
      w,
    },
    { d: ring(x, y, 4.8 * size, 4.9 * size, -2.2, 0.3), fill: face, w },
  ];
}

/** A star's outline with `points` tips, the first straight up. */
export function star(cx: number, cy: number, out: number, inner: number, points = 5): string {
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / points;
    const r = i % 2 ? inner : out;
    d += `${i ? "L" : "M"}${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  }
  return `${d}Z`;
}

/** A flag standing on top of a hill: there, met, what the work is for. */
export const PLANTED_FLAG: InkStroke[] = [
  { d: "M3 43.8Q11.6 41 16.6 33.2Q23.6 23.8 30.6 33Q36.4 41.4 45.2 43.4Z", fill: "moss" },
  { d: "M23.4 29.4L23 4.2", w: 2.6 },
  { d: "M23.2 5.2Q32.4 7.6 42.4 11Q32.8 14.4 23.4 18.2Z", fill: "success" },
  { d: "M12.8 41.4L15.8 38.6M32.2 39.2L35 41.6", tone: "sub", w: 1.6 },
];
