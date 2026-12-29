/**
 * The pictures an opening is drawn from, fetched once each: the friends' stage sheets and
 * Amr's own packs, at the size this screen can use, and how one frame of either is put on
 * the canvas. Units are the stage's (play.ts).
 */

import { MASCOT_BOX } from "@/components/agent/mascot/amr-geometry";
import { ARRIVALS, TRAVEL } from "@/components/agent/mascot/engine/album-clips";
import type { StagePicture } from "@/components/agent/mascot/engine/company/actor";
import { SHARP_BY, SHARP_SHEETS } from "@/components/agent/mascot/engine/company/sharp-sheets";
import {
  STAGE_COLUMNS,
  STAGE_SCALE,
  STAGE_SHEETS,
  type StageId,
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
import type { AmrPicture } from "./play";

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

export interface Art {
  /** Have these fetched: "ready" once all are in, "failed" once one can't be. */
  want(sheets: readonly StageId[], packs: readonly PackId[]): "ready" | "loading" | "failed";
  /** Both say whether they had the picture to draw. */
  drawFigure(ctx: CanvasRenderingContext2D, p: StagePicture, floor: number): boolean;
  drawAmr(ctx: CanvasRenderingContext2D, p: AmrPicture, floor: number): boolean;
}

/** `density`: how many of the screen's own px a unit is drawn with. */
export function createArt(density: number): Art {
  Array.from(pictures).forEach(([src, { state }]) => state === "failed" && pictures.delete(src));
  const sharpSheets = density > STAGE_SCALE * BLOWN_UP;
  const sharpPacks = density > BLOWN_UP;
  const sheetSrc = (id: StageId) => (sharpSheets ? SHARP_SHEETS[id] : STAGE_SHEETS[id]).src;
  const packSrc = (id: PackId) => (sharpPacks ? PACKS[id].src2x : PACKS[id].src);

  return {
    want(sheets, packs) {
      const all = [...sheets.map(sheetSrc), ...packs.map(packSrc)].map((s) => fetchPicture(s));
      if (all.some((p) => p.state === "failed")) return "failed";
      return all.every((p) => p.state === "ready") ? "ready" : "loading";
    },
    drawFigure(ctx, p, floor) {
      const pic = pictures.get(sheetSrc(p.sheet));
      if (pic?.state !== "ready") return false;
      const { w, h } = sharpSheets ? SHARP_SHEETS[p.sheet] : STAGE_SHEETS[p.sheet];
      const px = STAGE_SCALE * (sharpSheets ? SHARP_BY : 1);
      const [dw, dh] = [(w / px) * p.k, (h / px) * p.k];
      const [col, row] = [(p.slot - 1) % STAGE_COLUMNS, Math.floor((p.slot - 1) / STAGE_COLUMNS)];
      ctx.save();
      ctx.globalAlpha = p.opacity;
      ctx.translate(p.x, floor - p.y);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(pic.img, col * w, row * h, w, h, -p.at[0] * p.k, -p.at[1] * p.k, dw, dh);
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
