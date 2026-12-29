/**
 * The pictures an opening is drawn from, fetched once each: the friends' stage sheets and
 * Amr's own packs, at the size this screen can use, the films drawn for the panel, which
 * come in one size, and how one frame of any of them is put on the canvas, a puff of cloud
 * among them. Units are the stage's (play.ts).
 */

import { MASCOT_BOX } from "@/components/agent/mascot/amr-geometry";
import { ARRIVALS, TRAVEL } from "@/components/agent/mascot/engine/album-clips";
import { SHARP_BY, SHARP_SHEETS } from "@/components/agent/mascot/engine/company/sharp-sheets";
import {
  STAGE_COLUMNS,
  STAGE_SCALE,
  STAGE_SHEETS,
} from "@/components/agent/mascot/engine/company/stage-sheets";
import { FIGURE_BOTTOM } from "@/components/agent/mascot/engine/figure-metrics";
import { wantsSharp } from "@/components/agent/mascot/engine/packs";
import { clipPacks } from "@/components/agent/mascot/engine/sprite-poses";
import { MASCOT_SPRITE_URL } from "@/components/agent/mascot/mascot-asset";
import {
  FRAMES,
  PACKS,
  PACK_CELL,
  PACK_COLUMNS,
  type PackId,
} from "@/components/agent/mascot/mascot-packs";
import { paintUmbrella } from "@/components/agent/mascot/umbrella";
import { FILM_SHEETS, type FilmId } from "./film-sheets";
import type { AmrPicture, PlayPicture, PuffPicture } from "./play";
import type { SheetId } from "./scenes";

/** Blown up by more than this, a picture is worth its larger copy. */
const BLOWN_UP = 1.2;
/** One dropped request isn't a picture that can't be fetched: it's asked for once more. */
const AGAIN_MS = 1000;
/** In a tab nobody looks at decode() may not settle: it's in all the same. */
const DECODE_WAIT_MS = 1000;
/** Where the middle of his feet is in a pack's cell. */
const FEET_X = 97.4;

/** The pictures of him with his fists round a pole: how far open his umbrella is in them. */
const UMBRELLA_OPEN: Readonly<Record<string, number>> = {
  "a153.4": 1,
  "a153.5": 1,
  "a153.6": 0.45,
};

interface Picture {
  img: HTMLImageElement;
  state: "loading" | "ready" | "failed";
}
const pictures = new Map<string, Picture>();

/** One that couldn't be fetched stays so until the next show tries again (createArt). */
function fetchPicture(src: string): Picture {
  const had = pictures.get(src);
  if (had) return had;
  const next: Picture = { img: new Image(), state: "loading" };
  const load = (last: boolean) => {
    const img = (next.img = new Image());
    img.decoding = "async";
    img.onload = () => {
      const done = () => {
        next.state = "ready";
      };
      if (typeof img.decode !== "function") return done();
      setTimeout(done, DECODE_WAIT_MS);
      img.decode().then(done, done);
    };
    img.onerror = () => {
      if (last) next.state = "failed";
      else setTimeout(() => load(true), AGAIN_MS);
    };
    img.src = src;
  };
  load(false);
  pictures.set(src, next);
  return next;
}

const isFilm = (id: SheetId): id is FilmId => id in FILM_SHEETS;

/** One ball of a cloud: where, how big, when in its going it's gone, and which way it's lit. */
type Ball = readonly [x: number, y: number, r: number, gone: number, turn: number];
/** A number between 0 and 1 that is the same every time. */
const chance = (n: number) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1;

/** The balls a cloud is made of: a heap over all that's in its box, no two clouds the same. */
function ballsOf([from, to, high]: PuffPicture["at"]): Ball[] {
  const r = Math.max(11, Math.min(23, Math.min(to - from, high) * 0.27));
  const across = Math.max(2, Math.round((to - from) / (r * 0.85)));
  const balls: Ball[] = [];
  for (let i = 0; i <= across; i++) {
    const u = i / across;
    // Highest in the middle, and rounder than the box at its corners.
    const top = high * (0.74 + 0.34 * Math.sin(Math.PI * u)) - r * 0.5;
    const up = Math.max(1, Math.round(top / (r * 0.85)));
    for (let j = 0; j <= up; j++) {
      const n = from + i * 7.3 + j * 31.7;
      const [a, b, c, d] = [chance(n), chance(n + 0.3), chance(n + 0.6), chance(n + 0.9)];
      const x = from + (to - from) * u + (a - 0.5) * r * 0.5;
      const y = r * 0.3 + ((top - r * 0.3) * j) / up + (b - 0.5) * r * 0.4;
      balls.push([x, y, r * (1 + c * 0.4), 0.5 + d * 0.5, a + b]);
    }
  }
  return balls;
}

/** The comic's own ink and paper, on whatever theme: the figures don't change with it either. */
const INK = "#1b1b1b";
const PAPER = "#ffffff";
const SHADE = "#dfe5ea";

/** A puff of cloud, `floor` units down: ball by ball it grows, and shrinks as it drifts off. */
export function paintPuff(ctx: CanvasRenderingContext2D, puff: PuffPicture, floor: number): void {
  const { at, grown } = puff;
  const middle = (at[0] + at[1]) / 2;
  const going = Math.max(0, grown - 1);
  const balls = ballsOf(at).flatMap(([x, y, r, gone, turn]) => {
    const size = grown < 1 ? 1 - (1 - grown) ** 2 : 1 - (going / gone) ** 3;
    if (size <= 0.05) return [];
    const out = going * 24;
    const near = grown < 1 ? 0.55 + 0.45 * size : 1;
    const left = middle + (x - middle) * near + Math.sign(x - middle) * out;
    return [[left, floor - y * near - out, r * size, turn] as const];
  });
  const fill = (color: string, more: number, dx = 0, dy = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, y, r] of balls) {
      ctx.moveTo(x + r + more + dx, y + dy);
      ctx.arc(x + dx, y + dy, Math.max(0, r + more), 0, Math.PI * 2);
    }
    ctx.fill();
  };
  ctx.save();
  fill(INK, 1.7);
  fill(PAPER, 0);
  // Here and there the round of one in front of the others, as a pen would hint at it.
  ctx.strokeStyle = SHADE;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  for (const [x, y, r, turn] of balls) {
    if (turn < 0.8) continue;
    const from = Math.PI * (0.95 + turn * 0.12);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r - 3), from, from + Math.PI * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

export interface Art {
  /** Have these fetched: "ready" once all are in, "failed" once one can't be. */
  want(sheets: readonly SheetId[], packs: readonly PackId[]): "ready" | "loading" | "failed";
  /** Both say whether they had the picture to draw. */
  drawFigure(ctx: CanvasRenderingContext2D, p: PlayPicture, floor: number): boolean;
  drawAmr(ctx: CanvasRenderingContext2D, p: AmrPicture, floor: number): boolean;
}

/** `density`: how many of the screen's own px a unit is drawn with. */
export function createArt(density: number): Art {
  Array.from(pictures).forEach(([src, { state }]) => state === "failed" && pictures.delete(src));
  const sharpSheets = density > STAGE_SCALE * BLOWN_UP;
  const sharpPacks = density > BLOWN_UP;
  const sheetOf = (id: SheetId): { src: string; w: number; h: number; px: number } => {
    if (isFilm(id)) return FILM_SHEETS[id];
    const px = STAGE_SCALE * (sharpSheets ? SHARP_BY : 1);
    return { ...(sharpSheets ? SHARP_SHEETS[id] : STAGE_SHEETS[id]), px };
  };
  const sheetSrc = (id: SheetId) => sheetOf(id).src;
  const packSrc = (id: PackId) => (sharpPacks ? PACKS[id].src2x : PACKS[id].src);

  return {
    want(sheets, packs) {
      const all = [...sheets.map(sheetSrc), ...packs.map(packSrc)].map((s) => fetchPicture(s));
      if (all.some((p) => p.state === "failed")) return "failed";
      return all.every((p) => p.state === "ready") ? "ready" : "loading";
    },
    drawFigure(ctx, p, floor) {
      const { src, w, h, px } = sheetOf(p.sheet);
      const pic = pictures.get(src);
      if (pic?.state !== "ready") return false;
      const [x0, y0] = [Math.max(0, p.crop?.[0] ?? 0), Math.max(0, p.crop?.[1] ?? 0)];
      const cw = Math.min(w / px, p.crop?.[2] ?? Infinity) - x0;
      const ch = Math.min(h / px, p.crop?.[3] ?? Infinity) - y0;
      if (cw <= 0 || ch <= 0) return true;
      const [col, row] = [(p.slot - 1) % STAGE_COLUMNS, Math.floor((p.slot - 1) / STAGE_COLUMNS)];
      ctx.save();
      ctx.globalAlpha = p.opacity;
      ctx.translate(p.x, floor - p.y);
      if (p.flip) ctx.scale(-1, 1);
      const [sx, sy] = [col * w + x0 * px, row * h + y0 * px];
      const [dx, dy] = [(x0 - p.at[0]) * p.k, (y0 - p.at[1]) * p.k];
      ctx.drawImage(pic.img, sx, sy, cw * px, ch * px, dx, dy, cw * p.k, ch * p.k);
      ctx.restore();
      return true;
    },
    drawAmr(ctx, p, floor) {
      const frame = FRAMES[p.f as keyof typeof FRAMES] as readonly [PackId, number] | undefined;
      const pic = frame && pictures.get(packSrc(frame[0]));
      if (!frame || pic?.state !== "ready") return false;
      const px = sharpPacks ? 2 : 1;
      const { w, h, headroom } = PACK_CELL;
      const [col, row] = [frame[1] % PACK_COLUMNS, Math.floor(frame[1] / PACK_COLUMNS)];
      ctx.save();
      ctx.globalAlpha = p.opacity;
      ctx.translate(p.x, floor - p.y);
      ctx.scale(p.k, p.k);
      ctx.translate(-FEET_X, -(FIGURE_BOTTOM + headroom));
      const open = UMBRELLA_OPEN[p.f];
      if (open) paintUmbrella(ctx, open);
      ctx.drawImage(pic.img, col * w * px, row * h * px, w * px, h * px, 0, 0, w, h);
      ctx.restore();
      return true;
    },
  };
}

/** What his figure in the corner draws his way down from, at the size it will ask for. */
export function fetchForCorner(): void {
  const sharp = wantsSharp(MASCOT_BOX.w, window.devicePixelRatio);
  fetchPicture(MASCOT_SPRITE_URL);
  const packs = new Set([TRAVEL.down, ARRIVALS.down].flatMap(clipPacks));
  packs.forEach((id) => fetchPicture(sharp ? PACKS[id].src2x : PACKS[id].src));
}
