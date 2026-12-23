/**
 * A cropped picture: which part of it an image object shows.
 *
 * The object's `crop` is that part, as fractions of the whole picture, and
 * the picture's own width over its height. The object's box then has the
 * part's shape, so the whole picture stays there to crop again from, and a
 * client from before crops draws the whole picture in the same box.
 *
 * Crop mode works on two rects on the board, both unturned: the whole
 * picture, and the part of it kept.
 */
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { ImageCrop, WhiteboardImage, WhiteboardObject } from "@/lib/stores/workspace-types";

/** A picture's edges and corners, as a selection's handles are named. */
export type CropEdge = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** The whole picture and the part of it kept, on the board, before any turn. */
export interface CropFrame {
  picture: Rect;
  kept: Rect;
}

/** Fractions come out of divisions: this much past an edge is still on it. */
const EPS = 1e-6;
/** A picture this many times wider than tall, or taller than wide, is no picture. */
const MAX_RATIO = 1000;

/** Whether `o` can be cropped: an unlocked picture. */
export function takesCrop(o: WhiteboardObject): o is WhiteboardImage {
  return o.type === "image" && !o.locked && o.src !== "";
}

const isFraction = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Whether `v`, off the network or a file, is a crop: a part inside the picture. */
export function isImageCrop(v: unknown): v is ImageCrop {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const { x, y, w, h, r } = v as Record<string, unknown>;
  return (
    isFraction(x, 0, 1) &&
    isFraction(y, 0, 1) &&
    isFraction(w, EPS, 1) &&
    isFraction(h, EPS, 1) &&
    x + w <= 1 + EPS &&
    y + h <= 1 + EPS &&
    isFraction(r, 1 / MAX_RATIO, MAX_RATIO)
  );
}

/** The largest rect `ratio` wide for its height inside `box`, in its middle. */
function contained(box: Rect, ratio: number): Rect {
  const w = Math.min(box.w, box.h * ratio);
  const h = w / ratio;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** The smallest one that covers `box`, round its middle. */
function covering(box: Rect, ratio: number): Rect {
  const w = Math.max(box.w, box.h * ratio);
  const h = w / ratio;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Where a cropped picture's part goes in a `w` by `h` box: its shape, as large as fits. */
export function cropWindow(crop: ImageCrop, w: number, h: number): Rect {
  return contained({ x: 0, y: 0, w, h }, (crop.r * crop.w) / crop.h);
}

/**
 * The whole picture and the part kept as `o` shows them now. `ratio` is
 * the loaded picture's own width over its height; a cropped one knows it.
 */
export function cropFrameOf(
  o: Pick<WhiteboardImage, "x" | "y" | "w" | "h" | "fit" | "crop">,
  ratio: number
): CropFrame {
  const box = { x: o.x, y: o.y, w: o.w, h: o.h };
  const { crop } = o;
  if (crop) {
    const kept = contained(box, (crop.r * crop.w) / crop.h);
    const w = kept.w / crop.w;
    const h = kept.h / crop.h;
    return { picture: { x: kept.x - crop.x * w, y: kept.y - crop.y * h, w, h }, kept };
  }
  if (o.fit === "cover") return { picture: covering(box, ratio), kept: box };
  const picture = contained(box, ratio);
  return { picture, kept: picture };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** An edge or a corner of the part kept moved by `by`: never off the picture, never under `min` across. */
export function moveCropEdge(
  { picture, kept }: CropFrame,
  edge: CropEdge,
  by: Vec2,
  min: number
): CropFrame {
  const minW = Math.min(min, picture.w);
  const minH = Math.min(min, picture.h);
  let left = kept.x;
  let top = kept.y;
  let right = kept.x + kept.w;
  let bottom = kept.y + kept.h;
  if (edge.includes("w")) left = clamp(left + by.x, picture.x, Math.max(picture.x, right - minW));
  if (edge.includes("e")) {
    const end = picture.x + picture.w;
    right = clamp(right + by.x, Math.min(end, left + minW), end);
  }
  if (edge.includes("n")) top = clamp(top + by.y, picture.y, Math.max(picture.y, bottom - minH));
  if (edge.includes("s")) {
    const end = picture.y + picture.h;
    bottom = clamp(bottom + by.y, Math.min(end, top + minH), end);
  }
  return { picture, kept: { x: left, y: top, w: right - left, h: bottom - top } };
}

/** The picture moved by `by` behind the part kept, which it goes on filling. */
export function movePicture({ picture, kept }: CropFrame, by: Vec2): CropFrame {
  return {
    picture: {
      ...picture,
      x: clamp(picture.x + by.x, kept.x + kept.w - picture.w, kept.x),
      y: clamp(picture.y + by.y, kept.y + kept.h - picture.h, kept.y),
    },
    kept,
  };
}

/** The whole picture kept: what Reset does. */
export function wholePicture({ picture }: CropFrame): CropFrame {
  return { picture, kept: picture };
}

/** Whether all of the picture is kept. */
export function keepsAll({ picture, kept }: CropFrame): boolean {
  const near = (a: number, b: number, of: number) => Math.abs(a - b) <= of * 1e-4;
  return (
    near(kept.x, picture.x, picture.w) &&
    near(kept.y, picture.y, picture.h) &&
    near(kept.w, picture.w, picture.w) &&
    near(kept.h, picture.h, picture.h)
  );
}

/** Where `p`, a point before the object's turn, is once it's turned `deg` round `centre`. */
function turned(p: Vec2, centre: Vec2, deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  return {
    x: centre.x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: centre.y + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/**
 * What makes `o` show the part kept: its box takes the part's place and
 * shape, and nothing of the picture moves on the board. A turned object
 * turns round its middle, which has moved, so its box is put where that
 * leaves the picture.
 */
export function cropPatch(
  o: Pick<WhiteboardImage, "x" | "y" | "w" | "h" | "rotation">,
  frame: CropFrame,
  ratio: number
): Pick<WhiteboardImage, "x" | "y" | "w" | "h" | "crop" | "fit"> {
  const { picture, kept } = frame;
  const middle = turned(
    { x: kept.x + kept.w / 2, y: kept.y + kept.h / 2 },
    { x: o.x + o.w / 2, y: o.y + o.h / 2 },
    o.rotation ?? 0
  );
  const box = { x: middle.x - kept.w / 2, y: middle.y - kept.h / 2, w: kept.w, h: kept.h };
  if (keepsAll(frame)) return { ...box, fit: "contain", crop: undefined };
  const x = clamp((kept.x - picture.x) / picture.w, 0, 1);
  const y = clamp((kept.y - picture.y) / picture.h, 0, 1);
  return {
    ...box,
    fit: "contain",
    crop: {
      x,
      y,
      w: Math.min(kept.w / picture.w, 1 - x),
      h: Math.min(kept.h / picture.h, 1 - y),
      r: ratio,
    },
  };
}
