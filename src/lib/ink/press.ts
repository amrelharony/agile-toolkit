import { mulberry32, r1 } from "./rng";
import type { InkStroke } from "./types";

/**
 * Pen pressure: turns a drawing's centrelines into the shape a real nib leaves,
 * which starts fine, swells under the hand and lifts off thin (DNA-SPEC §9).
 *
 * The drawings stay what they are, centrelines with a width, so every one of
 * them gains the line at once and none has to be redrawn. `InkArt` clips a wide
 * stroke along the centreline to this shape, so the line still inks itself in.
 *
 * Pure and seeded: the server and the browser work out the same outline.
 */

type Point = [number, number];

interface Line {
  points: Point[];
  closed: boolean;
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, A: 7, Z: 0 };

/**
 * Curves and arcs are cut into equal steps, so sums of them land exactly on a
 * limit, and browsers differ in the last bit of hypot, sin and atan2. Without this slack
 * that bit would decide whether a point is kept, and the server's outline and
 * the browser's would not be the same path.
 */
const SLACK = 1e-6;

// Built from strings because the project's TypeScript target rejects the sticky
// flag in a literal; every browser the site supports has it.
const NUMBER = new RegExp("[\\s,]*(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e-?\\d+)?)", "iy");
const FLAG = new RegExp("[\\s,]*([01])", "y");

/** The numbers after a command. Arc flags may be run together ("0 01 5"), so they are read one digit at a time. */
function readArgs(text: string, command: string): number[] {
  const out: number[] = [];
  let at = 0;
  while (at < text.length) {
    const slot = out.length % 7;
    const pattern = command === "A" && (slot === 3 || slot === 4) ? FLAG : NUMBER;
    pattern.lastIndex = at;
    const hit = pattern.exec(text);
    if (!hit) break;
    out.push(Number(hit[1]));
    at = pattern.lastIndex;
  }
  return out;
}

/** An SVG arc as points: endpoint to centre form, per the SVG spec's appendix. */
function arcPoints(from: Point, args: number[], step: number): Point[] {
  const [rxIn, ryIn, tilt, large, sweep, x2, y2] = args;
  const [x1, y1] = from;
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const phi = (tilt * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const px = cos * dx + sin * dy;
  const py = -sin * dx + cos * dy;
  const over = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (over > 1) {
    rx *= Math.sqrt(over);
    ry *= Math.sqrt(over);
  }
  const den = rx * rx * py * py + ry * ry * px * px;
  const k =
    (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / (den || 1)));
  const cxp = (k * rx * py) / ry;
  const cyp = (-k * ry * px) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const a1 = Math.atan2((py - cyp) / ry, (px - cxp) / rx);
  let sweepBy = Math.atan2((-py - cyp) / ry, (-px - cxp) / rx) - a1;
  if (sweep && sweepBy < 0) sweepBy += Math.PI * 2;
  if (!sweep && sweepBy > 0) sweepBy -= Math.PI * 2;
  const n = Math.max(2, Math.ceil((Math.abs(sweepBy) * Math.max(rx, ry)) / step - SLACK));
  const out: Point[] = [];
  for (let i = 1; i <= n; i++) {
    const a = a1 + (sweepBy * i) / n;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    out.push([cx + ex * cos - ey * sin, cy + ex * sin + ey * cos]);
  }
  return out;
}

/** Path data as polylines, one per pen-down, sampled about every `step` units. */
export function flatten(d: string, step = 1.5): Line[] {
  const lines: Line[] = [];
  let line: Line | null = null;
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let control: Point | null = null;
  let last = "";
  const put = (p: Point) => {
    if (!line) {
      line = { points: [at], closed: false };
      lines.push(line);
    }
    line.points.push(p);
    at = p;
  };
  const curve = (fn: (t: number) => Point, reach: number) => {
    const n = Math.max(2, Math.ceil(reach / step - SLACK));
    for (let i = 1; i <= n; i++) put(fn(i / n));
  };
  for (const [, letter, body] of Array.from(d.matchAll(/([a-z])([^a-z]*)/gi))) {
    const command = letter.toUpperCase();
    const size = ARGS[command];
    if (size === undefined) throw new Error(`press: unknown path command ${letter}`);
    const relative = letter !== command;
    if (command === "Z") {
      if (line) {
        (line as Line).closed = true;
        at = start;
      }
      line = null;
      last = command;
      continue;
    }
    const args = readArgs(body, command);
    for (let i = 0; i + size <= args.length; i += size) {
      const a = args.slice(i, i + size);
      const [ox, oy] = relative ? at : [0, 0];
      const from = at;
      if (command === "M" && i === 0) {
        at = [a[0] + ox, a[1] + oy];
        start = at;
        line = { points: [at], closed: false };
        lines.push(line);
      } else if (command === "M" || command === "L") {
        put([a[0] + ox, a[1] + oy]);
      } else if (command === "H") {
        put([a[0] + ox, from[1]]);
      } else if (command === "V") {
        put([from[0], a[0] + oy]);
      } else if (command === "A") {
        for (const p of arcPoints(from, [...a.slice(0, 5), a[5] + ox, a[6] + oy], step)) put(p);
      } else {
        const smooth = command === "T" || command === "S";
        const quad = command === "Q" || command === "T";
        const kin = quad ? "QT" : "CS";
        const p = a.map((v, j) => v + (j % 2 ? oy : ox));
        const c1: Point = smooth
          ? control && kin.includes(last)
            ? [2 * from[0] - control[0], 2 * from[1] - control[1]]
            : from
          : [p[0], p[1]];
        const end: Point = [p[p.length - 2], p[p.length - 1]];
        if (quad) {
          const reach =
            Math.hypot(c1[0] - from[0], c1[1] - from[1]) +
            Math.hypot(end[0] - c1[0], end[1] - c1[1]);
          curve((t) => {
            const u = 1 - t;
            return [
              u * u * from[0] + 2 * u * t * c1[0] + t * t * end[0],
              u * u * from[1] + 2 * u * t * c1[1] + t * t * end[1],
            ];
          }, reach);
          control = c1;
        } else {
          const c2: Point = [p[p.length - 4], p[p.length - 3]];
          const reach =
            Math.hypot(c1[0] - from[0], c1[1] - from[1]) +
            Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) +
            Math.hypot(end[0] - c2[0], end[1] - c2[1]);
          curve((t) => {
            const u = 1 - t;
            const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
            return [
              k0 * from[0] + k1 * c1[0] + k2 * c2[0] + k3 * end[0],
              k0 * from[1] + k1 * c1[1] + k2 * c2[1] + k3 * end[1],
            ];
          }, reach);
          control = c2;
        }
      }
      last = command;
    }
  }
  return lines;
}

/** Points along a polyline, with a corner always kept, so a square stays square. */
interface Sample {
  x: number;
  y: number;
  /** Distance from the start of the line. */
  s: number;
  /** Direction of travel. */
  nx: number;
  ny: number;
}

const CORNER = Math.cos((38 * Math.PI) / 180);
/** Turning this far since the last kept point keeps another, so a tight curve stays round. */
const BEND = (24 * Math.PI) / 180;

function resample(line: Line, gap: number): { samples: Sample[]; length: number } {
  const pts = line.points.filter(
    (p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.01
  );
  if (line.closed && pts.length > 2) {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) pts.push([a[0], a[1]]);
  }
  const samples: Sample[] = [];
  let s = 0;
  let sinceKept = Infinity;
  let bend = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const before = i > 0 ? pts[i - 1] : null;
    const after = i < pts.length - 1 ? pts[i + 1] : null;
    const seg = before ? Math.hypot(p[0] - before[0], p[1] - before[1]) : 0;
    const din: Point | null = before ? [(p[0] - before[0]) / seg, (p[1] - before[1]) / seg] : null;
    const reach = after ? Math.hypot(after[0] - p[0], after[1] - p[1]) : 0;
    const dout: Point | null = after
      ? [(after[0] - p[0]) / reach, (after[1] - p[1]) / reach]
      : null;
    // A long straight run still needs points along it, for the swell to show.
    if (before && din && seg > gap * 3 + SLACK) {
      const n = Math.round(seg / (gap * 2.4) + SLACK);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        samples.push({
          x: before[0] + (p[0] - before[0]) * t,
          y: before[1] + (p[1] - before[1]) * t,
          s: s + seg * t,
          nx: din[0],
          ny: din[1],
        });
      }
      sinceKept = gap;
    }
    s += seg;
    sinceKept += seg;
    const along = din && dout ? din[0] * dout[0] + din[1] * dout[1] : 1;
    const corner = along < CORNER;
    bend += Math.acos(Math.max(-1, Math.min(1, along)));
    if (corner && din && dout) {
      samples.push({ x: p[0], y: p[1], s, nx: din[0], ny: din[1] });
      samples.push({ x: p[0], y: p[1], s, nx: dout[0], ny: dout[1] });
      sinceKept = 0;
      bend = 0;
    } else if (!before || !after || sinceKept >= gap - SLACK || bend >= BEND - SLACK) {
      const d = din && dout ? [din[0] + dout[0], din[1] + dout[1]] : (dout ?? din ?? [1, 0]);
      const m = Math.hypot(d[0], d[1]) || 1;
      samples.push({ x: p[0], y: p[1], s, nx: d[0] / m, ny: d[1] / m });
      sinceKept = 0;
      bend = 0;
    }
  }
  return { samples, length: s };
}

/** Short number for path data: one decimal, no leading zero, and a sign only when it needs one. */
function rel(n: number): string {
  return r1(n).replace(/^(-?)0\./, "$1.");
}
function pair(x: number, y: number): string {
  const b = rel(y);
  return `${rel(x)}${b.startsWith("-") ? "" : " "}${b}`;
}

/**
 * A smooth closed outline through `points`, as one quadratic and then `t`
 * commands, which need only an end point each. The browser mirrors the control
 * point for every `t`, so rounding would add up along the shape: each end point
 * is worked out from the control the browser really has, and the error stays at
 * one rounding step.
 */
function smoothOutline(points: Point[]): string {
  const n = points.length;
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Off the half: coordinates are written in tenths, so halves of them are common.
  const round = (v: number) => Math.round(v * 10 + SLACK) / 10;
  const first = mid(points[n - 1], points[0]);
  let pen: Point = [round(first[0]), round(first[1])];
  let control: Point = [round(points[0][0]), round(points[0][1])];
  let out = `M${pair(pen[0], pen[1])}`;
  for (let i = 0; i < n; i++) {
    const next = points[(i + 1) % n];
    const end = mid(control, next);
    const to: Point = [round(end[0]), round(end[1])];
    const step = pair(to[0] - pen[0], to[1] - pen[1]);
    out += i === 0 ? `Q${pair(control[0], control[1])} ${pair(to[0], to[1])}` : `t${step}`;
    control = [2 * to[0] - control[0], 2 * to[1] - control[1]];
    pen = to;
  }
  return `${out}Z`;
}

function runLength(points: Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return sum;
}

/** Rich art lays a flat shadow under each sheet of paper, except one that is cut off at an edge. */
export function castsShadow(stroke: InkStroke): boolean {
  return stroke.fill === "paper" && !stroke.cut;
}

export interface PressOptions {
  /** The pen's width in viewBox units. */
  width: number;
  /** Makes one stroke's wavering differ from the next one's. */
  seed?: number;
}

/**
 * The outline a pen of `width` leaves along `d`. Lines start at about half
 * pressure, swell a little past the pen's width and lift off thin; closed
 * shapes only waver, since the pen never leaves the paper. A dot stays round.
 */
export function pressPath(d: string, { width, seed = 1 }: PressOptions): string {
  const rand = mulberry32(seed);
  let out = "";
  for (const line of flatten(d, Math.min(1.5, width * 0.5))) {
    // A short line still needs points between its ends, which are its two thin
    // places: without them a dash or a clock hand would come out a hairline.
    const gap = Math.max(5, width * 2.6);
    const { samples, length } = resample(
      line,
      line.closed ? gap : Math.min(gap, runLength(line.points) / 8)
    );
    if (samples.length < 2 || length < width * 0.9) {
      const [x, y] = line.points[0];
      const r = width * 0.56;
      out += `M${pair(x - r, y)}a${rel(r)} ${rel(r)} 0 1 0 ${rel(2 * r)} 0a${rel(r)} ${rel(r)} 0 1 0 ${rel(-2 * r)} 0Z`;
      continue;
    }
    const phase = rand() * Math.PI * 2;
    const wave = 44 + rand() * 40;
    const inLen = Math.min(length * 0.34, width * 5);
    const outLen = Math.min(length * 0.42, width * 8);
    // A quick dash is put down and lifted in one go, so it tapers less.
    const taper = Math.min(1, length / (width * 12));
    const half = (s: number) => {
      const waver = 1 + 0.1 * Math.sin(phase + (s / wave) * Math.PI * 2);
      if (line.closed) return (width / 2) * waver;
      const a = Math.min(1, s / inLen);
      const b = Math.min(1, (length - s) / outLen);
      const ease = (t: number) => t * (2 - t);
      const swell = 1 + 0.16 * Math.sin(Math.PI * Math.min(1, s / length));
      const start = 1 - 0.48 * taper * (1 - ease(a));
      const lift = 1 - 0.66 * taper * (1 - ease(b));
      return (width / 2) * waver * swell * start * lift;
    };
    const left: Point[] = [];
    const right: Point[] = [];
    for (const p of samples) {
      const h = half(p.s);
      left.push([p.x - p.ny * h, p.y + p.nx * h]);
      right.push([p.x + p.ny * h, p.y - p.nx * h]);
    }
    if (line.closed) {
      // Two rings: the outer edge, and the inner one wound the other way.
      out += smoothOutline(left) + smoothOutline(right.reverse());
      continue;
    }
    // The nib's own round ends, one point past each end of the line.
    const [a, z] = [samples[0], samples[samples.length - 1]];
    const tip = (p: Sample, sign: 1 | -1): Point => {
      const h = half(p.s) * 1.3 * sign;
      return [p.x + p.nx * h, p.y + p.ny * h];
    };
    out += smoothOutline([tip(a, -1), ...left, tip(z, 1), ...right.reverse()]);
  }
  return out;
}
