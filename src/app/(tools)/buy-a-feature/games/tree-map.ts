import type { ProductGame, ProductTreeLeaf, TreeRing } from "@/lib/stores/workspace-types";
import { r1 } from "@/lib/ink/rng";
import type { Point } from "@/lib/ink/draft";

/**
 * Where everything of a feature tree stands in its picture, worked out from the
 * game: a limb for each branch, the rings round the top of the trunk, and each
 * idea on its own branch at its own ring. What holds the product up hangs on the
 * roots, what it does today is nailed to the trunk, and what was taken off lies
 * on the ground. No drawing here: `tree-drawing.tsx` inks it.
 */

/** How far out a ring runs: a share of the way to the crown's outermost one. */
export const RING_AT = { near: 0.52, later: 0.77, someday: 1 } as const;
type CrownRing = keyof typeof RING_AT;
export const CROWN_RINGS = Object.keys(RING_AT) as CrownRing[];
const tenth = (v: number) => Math.round(v * 10) / 10;
const inCrown = (ring: TreeRing): ring is CrownRing => ring in RING_AT;

/** An idea in the picture; `n` is its number in the game's list, on its card too. */
export interface TreeMark {
  id: string;
  n: number;
  ring: TreeRing;
  x: number;
  y: number;
  /** Degrees it is turned by; its number stays upright. */
  turn: number;
  /** Where its stalk starts, for an idea on a limb. */
  from?: Point;
}

export interface TreePlan {
  w: number;
  h: number;
  /** The top of the trunk, where the limbs start and the rings have their middle. */
  top: Point;
  ground: number;
  /** The outermost ring's reach, across and up. */
  reach: Point;
  /** The limbs, a closed shape each, thick to thin. */
  limbs: string[];
  trunk: string;
  roots: string[];
  /** Half the trunk's width where ideas are nailed to it. */
  girth: number;
  marks: TreeMark[];
  /** Ideas a place has no room for: how many, said where the last one would be. */
  more: { x: number; y: number; n: number }[];
  /** The branches' names on their plates, cut to the room they have. */
  plates: { id: string; x: number; y: number; w: number; text: string; tip: Point }[];
}

/** About how wide 12 px of semibold type runs, in px. Wide scripts take a full square a character. */
export function wordWidth(text: string): number {
  let w = 0;
  for (const c of text)
    w += (c.codePointAt(0) ?? 0) > 0x2e7f ? 12.4 : /[ijl.,' ]/.test(c) ? 3.6 : 7;
  return w;
}

/** The words, cut with an ellipsis where they run wider than `max` px. */
export function cutToWidth(text: string, max: number): string {
  if (wordWidth(text) <= max) return text;
  let out = "";
  for (const c of text) {
    if (wordWidth(`${out}${c}…`) > max) break;
    out += c;
  }
  return `${out.trimEnd()}…`;
}

export const PLATE_H = 20;

/** A tapering shape along the bend from `a` over `c` to `b`: a limb, a root. */
function taper(a: Point, c: Point, b: Point, from: number, to: number): string {
  const side = (p: Point, q: Point, half: number): Point => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(-(q[1] - p[1]) / len) * half, ((q[0] - p[0]) / len) * half];
  };
  const [n0, n1, n2] = [side(a, c, from), side(a, b, (from + to) / 2), side(c, b, to)];
  const at = (p: Point, n: Point, k: 1 | -1) => `${r1(p[0] + n[0] * k)} ${r1(p[1] + n[1] * k)}`;
  return (
    `M${at(a, n0, 1)}Q${at(c, n1, 1)} ${at(b, n2, 1)}` +
    `L${at(b, n2, -1)}Q${at(c, n1, -1)} ${at(a, n0, -1)}Z`
  );
}

/** A place on the bend `taper` follows, `t` from 0 to 1. */
const onBend = (a: Point, c: Point, b: Point, t: number): Point => {
  const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
  return [a[0] * p + c[0] * q + b[0] * r, a[1] * p + c[1] * q + b[1] * r];
};

/** The places of `n` side by side round a middle: beside the limb, not on it. */
const acrossLimb = (i: number, pairs: number): number =>
  pairs === 0 ? 0 : (i % 2 ? 1 : -1) * (0.62 + Math.floor(i / 2) * 1.04);

/** The ideas of each place in the board's order. */
function byPlace(game: Pick<ProductGame, "branches" | "leaves">) {
  const branches = game.branches ?? [];
  const rowOf = new Map(branches.map((b, i) => [b.id, i]));
  const places = new Map<
    string,
    { ring: TreeRing; branch: number; leaves: [number, ProductTreeLeaf][] }
  >();
  (game.leaves ?? []).forEach((leaf, i) => {
    if (leaf.col === null) return;
    const ring = leaf.col as TreeRing;
    const branch = inCrown(ring) && typeof leaf.row === "string" ? (rowOf.get(leaf.row) ?? 0) : 0;
    const key = `${ring}/${branch}`;
    const place = places.get(key) ?? { ring, branch, leaves: [] };
    place.leaves.push([i + 1, leaf]);
    places.set(key, place);
  });
  const row = (l: ProductTreeLeaf) => (typeof l.row === "string" ? (rowOf.get(l.row) ?? 0) : 0);
  for (const p of Array.from(places.values())) {
    p.leaves.sort(([, a], [, b]) => row(a) - row(b) || a.order - b.order);
  }
  return Array.from(places.values());
}

export function treePlan(game: Pick<ProductGame, "branches" | "leaves">, width: number): TreePlan {
  const w = Math.max(280, Math.min(780, Math.round(width)));
  const small = w < 560;
  const branches = game.branches ?? [];
  const count = Math.max(1, branches.length);
  const [size, girth, trunkH] = small ? [25, 27, 98] : [30, 32, 104];
  const reach: Point = [w / 2 - (small ? 36 : 104), small ? 222 : 252];
  // Room over the crown for the names, more where they have to stand on each other.
  const over = small && count > 4 ? 76 : 50;
  const top: Point = [w / 2, over + reach[1]];
  const ground = top[1] + trunkH;
  const h = ground + 78;

  const angle = (i: number) => Math.PI - ((i + 1) * Math.PI) / (count + 1);
  const out = (a: number, share: number): Point => [
    top[0] + Math.cos(a) * reach[0] * share,
    top[1] - Math.sin(a) * reach[1] * share,
  ];

  /* ── Wood ───────────────────────────────────────────────────── */

  // Side by side they fill the trunk's top, so one limb is the trunk going on.
  const thick = Math.max(small ? 7 : 8, (girth * 0.96) / count);
  const bends = Array.from({ length: count }, (_, i): [Point, Point, Point] => {
    const a = angle(i);
    const [mx, my] = out(a, 0.45);
    return [
      [top[0] + (((i + 0.5) / count) * 2 - 1) * (girth - thick * 0.9), top[1] + 6],
      [mx, my - 16 * Math.abs(Math.cos(a))],
      out(a, 1.1),
    ];
  });
  const limbs = bends.map(([a, c, b]) => taper(a, c, b, thick, 1.6));
  /** Where a limb crosses the ring that lies `share` of the way out. */
  const crossing = (i: number, share: number): Point => {
    const far = (p: Point) => Math.hypot((p[0] - top[0]) / reach[0], (p[1] - top[1]) / reach[1]);
    let [lo, hi] = [0, 1];
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (far(onBend(...bends[i], mid)) < share) lo = mid;
      else hi = mid;
    }
    return onBend(...bends[i], hi);
  };
  const [cx, cy] = top;
  const flare = girth * 1.75;
  const trunk =
    `M${r1(cx - girth * 0.95)} ${r1(cy - 2)}` +
    `Q${r1(cx - girth * 0.86)} ${r1(cy + trunkH * 0.55)} ${r1(cx - flare)} ${r1(ground + 3)}` +
    `Q${r1(cx)} ${r1(ground + 9)} ${r1(cx + flare)} ${r1(ground + 2)}` +
    `Q${r1(cx + girth * 0.9)} ${r1(cy + trunkH * 0.55)} ${r1(cx + girth)} ${r1(cy - 2)}` +
    `Q${r1(cx)} ${r1(cy - 13)} ${r1(cx - girth * 0.95)} ${r1(cy - 2)}Z`;
  const wide = small ? 1 : 1.25;
  const rootEnds: [Point, Point, Point][] = [
    [
      [-1, 0],
      [-1.9 * wide, 14],
      [-3.9 * wide, 30],
    ],
    [
      [-0.5, 0],
      [-0.9 * wide, 26],
      [-1.75 * wide, 60],
    ],
    [
      [0.5, 0],
      [0.8 * wide, 28],
      [1.65 * wide, 62],
    ],
    [
      [1, 0],
      [1.9 * wide, 12],
      [3.9 * wide, 28],
    ],
  ];
  const under = ([x, y]: Point): Point => [cx + x * girth, ground + y];
  const roots = rootEnds.map(([a, c, b]) => taper(under(a), under(c), under(b), 8, 1.4));

  /* ── Ideas ──────────────────────────────────────────────────── */

  const marks: TreeMark[] = [];
  const more: TreePlan["more"] = [];
  /** Fills the spots in order; where there are more ideas than spots, the last says how many. */
  const fill = (
    leaves: readonly [number, ProductTreeLeaf][],
    ring: TreeRing,
    spots: readonly { x: number; y: number; turn: number; from?: Point }[]
  ) => {
    const fits = leaves.length <= spots.length ? leaves.length : spots.length - 1;
    leaves.slice(0, fits).forEach(([n, l], i) => marks.push({ id: l.id, n, ring, ...spots[i] }));
    if (fits < leaves.length) {
      const { x, y } = spots[fits];
      more.push({ x, y, n: leaves.length - fits });
    }
  };

  for (const { ring, branch, leaves } of byPlace(game)) {
    if (inCrown(ring)) {
      const share = RING_AT[ring];
      const [px, py] = crossing(branch, share);
      const R = Math.hypot(px - cx, py - cy);
      const u: Point = [(px - cx) / R, (py - cy) / R];
      const half = (R * Math.PI) / (count + 1) / 2;
      const pairs = Math.max(0, Math.floor((half / size + 0.42) / 1.04));
      const before =
        ring === "near" ? 0.24 : share - (ring === "later" ? RING_AT.near : RING_AT.later);
      const rows = Math.max(1, Math.floor((before * (R / share)) / (size * 0.84)));
      const across = Math.max(1, pairs * 2);
      const from = crossing(branch, share - (small ? 0.09 : 0.07));
      const spots = Array.from({ length: rows * across }, (_, k) => {
        const side = acrossLimb(k % across, pairs) * size;
        const back = Math.floor(k / across) * size * 0.84;
        const x = px - u[0] * back - u[1] * side;
        const y = py - u[1] * back + u[0] * side;
        const turn = pairs === 0 ? 0 : (Math.atan2(y - from[1], x - from[0]) * 180) / Math.PI;
        return { x: tenth(x), y: tenth(y), turn: Math.round(turn), from };
      });
      fill(leaves, ring, spots);
    } else if (ring === "trunk") {
      const one = leaves.length <= 3;
      const spots = Array.from({ length: one ? 3 : 8 }, (_, k) => ({
        x: tenth(cx + (one ? 0 : (k % 2 ? 0.5 : -0.5) * (girth - 1))),
        y: tenth(cy + 13 + (one ? k * 27 : Math.floor(k / 2) * 22)),
        turn: k % 2 ? 3 : -4,
      }));
      fill(leaves, ring, spots);
    } else if (ring === "roots") {
      // The two deep roots first, then the two that run out under the ground.
      const spots = [
        [-1.45, 48],
        [1.35, 50],
        [-3.1, 27],
        [3.1, 25],
        [-0.8, 27],
        [0.75, 28],
        [-3.95, 32],
        [3.95, 30],
      ].map(([x, y]) => ({ x: tenth(cx + x * girth * wide), y: tenth(ground + y), turn: 0 }));
      fill(leaves, ring, spots);
    } else {
      const free = cx - flare - 30;
      const each = Math.max(1, Math.floor(free / 33));
      const spots = Array.from({ length: each * 2 }, (_, k) => {
        const i = k % each;
        const x = k < each ? 20 + i * 33 : cx + flare + 28 + i * 33;
        return { x: tenth(x), y: tenth(ground - 7 - (i % 2) * 3), turn: i % 2 ? 172 : 14 };
      });
      fill(leaves, ring, spots);
    }
  }

  /* ── Names ──────────────────────────────────────────────────── */

  const taken: { x: number; y: number; w: number; h: number }[] = marks.map((m) => ({
    x: m.x,
    y: m.y,
    w: size,
    h: size,
  }));
  const plates = branches
    .map((b, i) => {
      const a = angle(i);
      const text = cutToWidth(b.label, small ? (count > 4 ? 66 : 88) : 150);
      const pw = Math.ceil(wordWidth(text)) + 14;
      const [x, y] = out(a, small ? 1.18 : 1.2);
      return {
        id: b.id,
        x: Math.max(pw / 2 + 2, Math.min(w - pw / 2 - 2, x)),
        y,
        w: pw,
        text,
        tip: out(a, 1.1),
      };
    })
    // From the ground up: a name that has no room moves over the ones below it.
    .sort((p, q) => q.y - p.y)
    .map((p) => {
      const hits = (y: number) =>
        taken.some(
          (t) =>
            Math.abs(t.x - p.x) * 2 < t.w + p.w + 6 && Math.abs(t.y - y) * 2 < t.h + PLATE_H + 4
        );
      let y = p.y;
      while (y > PLATE_H / 2 + 3 && hits(y)) y -= 3;
      const plate = { ...p, x: tenth(p.x), y: tenth(Math.max(PLATE_H / 2 + 2, y)) };
      taken.push({ x: plate.x, y: plate.y, w: plate.w, h: PLATE_H });
      return plate;
    });

  return { w, h, top, ground, reach, limbs, trunk, roots, girth, marks, more, plates };
}

/** The dashed line of a ring, from one side of the trunk's top to the other. */
export function ringLine(plan: Pick<TreePlan, "top" | "reach">, ring: CrownRing): string {
  const [x, y] = plan.top;
  const [rx, ry] = [plan.reach[0] * RING_AT[ring], plan.reach[1] * RING_AT[ring]];
  return `M${r1(x - rx)} ${r1(y)}A${r1(rx)} ${r1(ry)} 0 0 1 ${r1(x + rx)} ${r1(y)}`;
}
