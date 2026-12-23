/**
 * Pictures from a file: the camera, the photo picker, a drop, a paste.
 *
 * Any picture this browser can open goes on the board, at any size: a phone
 * camera's photo is 3 to 12 MB, and is made smaller first. What the board
 * keeps is under IMAGE_KEEP_BYTES, for two limits: a browser's storage
 * takes about 5 million characters for all boards together, and a live
 * room's message 256 KB on Supabase's free plan (a bigger one is dropped,
 * and teammates never see the picture).
 *
 * A picture is only ever kept as one of KEPT_TYPES or drawn anew here, so
 * nothing with a script in it (an SVG, a page renamed .png) gets on.
 */

import { aabbIntersect, inflate, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardImage } from "@/lib/stores/workspace-types";

/** Most bytes a picture is kept at. As text, a third more: 227,000 characters. */
export const IMAGE_KEEP_BYTES = 170_000;
/** Most bytes for one that moves (a GIF): drawing it anew would stop it. */
export const IMAGE_MAX_BYTES = 2.5 * 1024 * 1024;

/** Longest side, in board units, of a picture put on a board with room for it. */
export const IMAGE_EDGE = 400;

/** What a picture may be kept as, as it came. */
const KEPT_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);

/** What to try, in turn, until the picture is small enough: longest side in pixels, then quality. */
export const SHRINK_STEPS: readonly (readonly [edge: number, quality: number])[] = [
  [1600, 0.8],
  [1600, 0.65],
  [1280, 0.65],
  [1024, 0.65],
  [800, 0.6],
  [640, 0.5],
];

export interface ImageImportResult {
  /** A data URL. */
  src: string;
  /** Its size on the board: its shape, IMAGE_EDGE at most. */
  w: number;
  h: number;
  /** The file's name. */
  alt: string;
  bytes: number;
}

export type ImageImport = { ok: true; image: ImageImportResult } | { ok: false; err: string };

/** `w` by `h` with its longest side at most `edge`. */
export function fitEdge(w: number, h: number, edge: number): { w: number; h: number } {
  const scale = Math.min(1, edge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Whether a GIF's bytes hold more than one frame. */
export function gifMoves(bytes: Uint8Array): boolean {
  let frames = 0;
  // Each frame of a moving one has its own graphic control block.
  for (let i = 0; i + 2 < bytes.length; i++) {
    if (bytes[i] !== 0x21 || bytes[i + 1] !== 0xf9 || bytes[i + 2] !== 0x04) continue;
    if (++frames > 1) return true;
  }
  return false;
}

/** The first of `steps` that comes out at most `max` bytes, else the last. */
export async function firstToFit(
  encode: (edge: number, quality: number) => Promise<Blob | null>,
  max: number = IMAGE_KEEP_BYTES,
  steps: readonly (readonly [number, number])[] = SHRINK_STEPS
): Promise<Blob | null> {
  let last: Blob | null = null;
  for (const [edge, quality] of steps) {
    const blob = await encode(edge, quality);
    if (blob) last = blob;
    if (blob && blob.size <= max) break;
  }
  return last;
}

export function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

/** The picture as this browser reads it (a photo turned the way it was taken), or null. */
function open(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** `canvas` as a picture: WebP, or JPEG on white where a browser makes none (Safari). */
export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp?.type === "image/webp") return webp;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return toBlob(canvas, "image/jpeg", quality);
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Draws `img` at `edge` and encodes it. */
async function draw(img: HTMLImageElement, edge: number, quality: number): Promise<Blob | null> {
  const { w, h } = fitEdge(img.naturalWidth, img.naturalHeight, edge);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  try {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return await encodeCanvas(canvas, quality);
  } finally {
    // What gives a phone its memory back.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Reads one file for the board, made smaller when it's over IMAGE_KEEP_BYTES. */
export async function fileToImage(file: File | Blob, name = "image"): Promise<ImageImport> {
  if (file.size === 0) return { ok: false, err: "The file is empty." };
  // Some phones' pickers give no type; whether it opens decides.
  if (file.type && !file.type.startsWith("image/")) {
    return { ok: false, err: `"${file.type}" is not a picture.` };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await open(url);
    if (!img) return { ok: false, err: "This browser can't open the picture." };
    let kept: Blob | null = null;
    if (KEPT_TYPES.has(file.type)) {
      if (file.size <= IMAGE_KEEP_BYTES) kept = file;
      else if (file.type === "image/gif" && file.size <= IMAGE_MAX_BYTES) {
        if (gifMoves(new Uint8Array(await file.arrayBuffer()))) kept = file;
      }
    }
    kept ??= await firstToFit((edge, quality) => draw(img, edge, quality));
    if (!kept) return { ok: false, err: "The picture couldn't be made smaller." };
    const { w, h } = fitEdge(img.naturalWidth, img.naturalHeight, IMAGE_EDGE);
    return {
      ok: true,
      image: {
        src: await readDataUrl(kept),
        w: Math.max(20, w),
        h: Math.max(20, h),
        alt: name,
        bytes: kept.size,
      },
    };
  } catch (err) {
    return { ok: false, err: err instanceof Error ? err.message : "The picture couldn't be read." };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Space between pictures added together, and round them. */
const GAP = 16;

interface Size {
  w: number;
  h: number;
}

/** `sizes` in rows of `columns`, from 0,0, each row's pictures on its middle line. */
function inRows(sizes: readonly Size[], columns: number, scale: number) {
  const places: Rect[] = [];
  let y = 0;
  let wide = 0;
  const rows: Size[][] = [];
  for (let i = 0; i < sizes.length; i += columns) {
    rows.push(
      sizes.slice(i, i + columns).map((s) => ({
        w: Math.max(20, Math.round(s.w * scale)),
        h: Math.max(20, Math.round(s.h * scale)),
      }))
    );
  }
  const widths = rows.map((r) => r.reduce((sum, s) => sum + s.w, GAP * (r.length - 1)));
  wide = Math.max(...widths);
  rows.forEach((row, i) => {
    const tall = Math.max(...row.map((s) => s.h));
    let x = (wide - widths[i]) / 2;
    for (const s of row) {
      places.push({ x, y: y + (tall - s.h) / 2, ...s });
      x += s.w + GAP;
    }
    y += tall + GAP;
  });
  return { places, w: wide, h: y - GAP };
}

/** The place nearest the middle of `view` where `box` covers none of `others`, or null. */
function clearPlace(box: Size, view: Rect, others: readonly Rect[]): Vec2 | null {
  const near = others.filter((o) => aabbIntersect(o, view));
  const room = inflate(view, -GAP);
  const home = { x: view.x + (view.w - box.w) / 2, y: view.y + (view.h - box.h) / 2 };
  let best: Vec2 | null = null;
  let away = Infinity;
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const x = room.x + (Math.max(0, room.w - box.w) * i) / steps;
      const y = room.y + (Math.max(0, room.h - box.h) * j) / steps;
      const d = Math.hypot(x - home.x, y - home.y);
      if (d >= away) continue;
      if (near.some((o) => aabbIntersect(o, inflate({ x, y, ...box }, GAP / 2)))) continue;
      best = { x, y };
      away = d;
    }
  }
  return best;
}

/**
 * Where pictures added together go: in rows, all of them in `view` (the
 * part of the board nothing covers). Around `at` when they were dropped
 * there, else clear of what is on the board (`others`), smaller if that
 * takes it, or under what fills the view when there's no room in it: the
 * caller brings them into view.
 */
export function layOutImages(
  sizes: readonly Size[],
  view: Rect,
  at: Vec2 | null,
  others: readonly Rect[]
): Rect[] {
  if (sizes.length === 0) return [];
  // The columns that let the pictures be largest.
  let columns = 1;
  let scale = 0;
  for (let c = 1; c <= sizes.length; c++) {
    const full = inRows(sizes, c, 1);
    const gaps = Math.ceil(sizes.length / c) - 1;
    const fit = Math.min(
      1,
      Math.max(40, view.w * 0.8 - GAP * (c - 1)) / (full.w - GAP * (c - 1)),
      Math.max(40, view.h * 0.8 - GAP * gaps) / (full.h - GAP * gaps)
    );
    if (fit > scale + 0.001) [columns, scale] = [c, fit];
  }
  const put = (rows: ReturnType<typeof inRows>, from: Vec2) =>
    rows.places.map((p) => ({ ...p, x: Math.round(from.x + p.x), y: Math.round(from.y + p.y) }));
  const rows = inRows(sizes, columns, scale);
  if (at) return put(rows, { x: at.x - rows.w / 2, y: at.y - rows.h / 2 });
  for (const less of [1, 0.75, 0.55]) {
    const smaller = less === 1 ? rows : inRows(sizes, columns, scale * less);
    const from = clearPlace(smaller, view, others);
    if (from) return put(smaller, from);
  }
  // Straight down from the view's middle, past the last thing in the way.
  const x = view.x + (view.w - rows.w) / 2;
  const inColumn = others.filter((o) => o.x < x + rows.w + GAP && o.x + o.w > x - GAP);
  const y = inColumn
    .map((o) => o.y + o.h + GAP)
    .filter((top) => top > view.y)
    .sort((a, b) => a - b)
    .find((top) => !inColumn.some((o) => aabbIntersect(o, { x, y: top, w: rows.w, h: rows.h })));
  return put(rows, { x, y: y ?? view.y + (view.h - rows.h) / 2 });
}

/** The picture as an object at `at`. The caller fills in boardId, id and z. */
export function imageToObject(
  image: ImageImportResult,
  at: Rect
): Omit<WhiteboardImage, "id" | "boardId" | "z"> {
  const now = new Date().toISOString();
  return {
    type: "image",
    ...at,
    src: image.src,
    alt: image.alt,
    fit: "contain",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Whether this browser's storage has room for `chars` more: tried, as no
 * browser says. True where storage is blocked, as the board is then in
 * memory only, which the site says itself.
 */
export function storageHasRoom(chars: number): boolean {
  const key = "agile-toolkit:room-check";
  try {
    if (localStorage.length === 0) return true;
    localStorage.setItem(key, "x".repeat(chars));
    return true;
  } catch (err) {
    return err instanceof DOMException && err.name === "SecurityError";
  } finally {
    try {
      localStorage.removeItem(key);
    } catch {
      // Blocked: nothing was written.
    }
  }
}

/** Extract every image File from a DataTransfer / ClipboardData. */
export function extractImageFiles(
  items: DataTransferItemList | null,
  files: FileList | null
): File[] {
  const out: File[] = [];
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  if (out.length === 0 && files) {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.type.startsWith("image/")) out.push(f);
    }
  }
  return out;
}
