import type { PackId } from "../mascot-packs";

// The cosy pack includes the red scarf. These scenes keep their actual
// illustrated poses and props, even when Amr is balancing on a phone.
const WEATHER: ReadonlySet<PackId> = new Set<PackId>([
  "cold",
  "cosy",
  "snow",
  "rain",
  "downpour",
  "storm",
  "wind",
  "grey",
  "dust",
  "heat",
  "scorch",
  "sun",
  "stars",
  "winter",
]);
export function weatherPack(pack: PackId) {
  return WEATHER.has(pack);
}

const clamp = (n: number) => Math.min(1, Math.max(-1, n));
const radians = Math.PI / 180;
export function weatherPosture() {
  let shoulders = 0,
    nod = 0,
    head = 0;
  return {
    advance(roll: number, pitch: number, dt: number) {
      const x = clamp(roll / 24),
        y = clamp(pitch / 24);
      // The face responds first. The scarf, hands and shoulders follow.
      head += (x - head) * (1 - Math.exp(-dt / 0.066));
      shoulders += (x - shoulders) * (1 - Math.exp(-dt / 0.19));
      nod += (y - nod) * (1 - Math.exp(-dt / 0.125));
      return { head, shoulders, nod };
    },
    reset() {
      shoulders = nod = head = 0;
    },
  };
}

type Posture = ReturnType<ReturnType<typeof weatherPosture>["advance"]>;

/** Keep the head and the chest rigid, blending their joint at the collar.
 * Draw the lower body directly from the pack. Standing feet stay planted
 * and a deliberate step, such as a splash, retains its original contact. */
export function drawWeather(
  c: CanvasRenderingContext2D,
  source: HTMLImageElement,
  frame: number,
  pack: PackId,
  p: Posture
) {
  const w = 192,
    h = 224,
    scale = source.naturalWidth / (w * 8);
  const left = (frame % 8) * w,
    top = Math.floor(frame / 8) * h;
  const sx = c.canvas.width / w,
    sy = c.canvas.height / h;
  c.resetTransform();
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  const scoop = pack === "snow" && frame === 2;
  const umbrella = pack === "rain" || pack === "downpour" || pack === "storm";
  const neck = scoop ? 131 : 99;
  const belt = scoop ? 161 : 145;
  const shoulderAngle = -p.shoulders * 2.9 * radians;
  const angle = -p.head * (umbrella ? 6.4 : 9.2) * radians;
  const nod = p.nod * (scoop ? 1.6 : 4);
  const centre = 96;
  const collarX = Math.sin(shoulderAngle) * (belt - neck);
  const collarY = (1 - Math.cos(shoulderAngle)) * (belt - neck) + nod;
  // A short transition at each joint keeps the two sides of a scarf,
  // or a sleeve crossing the waist, connected through the whole bend.
  function band(y: number, size: number, upper: number, lower: number) {
    const r = angle * upper + shoulderAngle * (1 - upper) * lower;
    const sin = Math.sin(r),
      cos = Math.cos(r);
    const x =
      centre +
      upper * (collarX + Math.sin(angle) * (neck - y)) +
      (1 - upper) * lower * Math.sin(shoulderAngle) * (belt - y);
    const v =
      y +
      upper * (collarY + (1 - Math.cos(angle)) * (neck - y)) +
      (1 - upper) *
        lower *
        ((1 - Math.cos(shoulderAngle)) * (belt - y) + (nod * (belt - y)) / (belt - neck));
    c.setTransform(
      sx * cos,
      sy * sin,
      -sx * sin,
      sy * cos,
      sx * (x - centre * cos),
      sy * (v - centre * sin)
    );
    c.drawImage(source, left * scale, (top + y) * scale, w * scale, size * scale, 0, 0, w, size);
  }
  const start = neck - 3,
    end = neck + 15;
  band(0, start + 2, 1, 1);
  for (let y = start; y < end; y += 2) band(y, 4, (end - y) / 18, 1);
  const mid = belt - 9;
  for (let y = end; y < mid; y += 4) band(y, 6, 0, 1);
  for (let y = mid; y < belt + 9; y += 2) band(y, 4, 0, (belt + 9 - y) / 18);
  const floor = belt + 9;
  c.setTransform(sx, 0, 0, sy, 0, 0);
  c.drawImage(
    source,
    left * scale,
    (top + floor) * scale,
    w * scale,
    (h - floor) * scale,
    0,
    floor,
    w,
    h - floor
  );
  c.resetTransform();
}
