/**
 * Turning the owner's picture into what the site serves, in the browser. The
 * original never leaves the device: only the 768 and 1536 px versions go up,
 * each with the credit drawn into it. A picture no wider than 768 px goes up
 * once, at its own size, and serves as both.
 *
 * A weekly edition's share image and cover card are composed from its strip
 * instead (composeShare): the panels its share crop touches, each drawn where
 * the strip has it, on white where the strip has gutters.
 *
 * The math is in pure functions (shareLayout, luminanceVariance, calmestCorner,
 * creditBox); the canvas parts only follow them, since a test has no canvas.
 *
 * Phones run out of canvas memory long before they run out of anything else, so
 * this handles one image at a time, releases the decoded bitmap as soon as it's
 * done, and shrinks each canvas to nothing, which is what actually gives the
 * memory back on iOS.
 *
 * Images go straight to Storage on a signed URL, since Vercel caps a request
 * body at about 4.5 MB.
 */

import { COVER_HEIGHT, COVER_WIDTH } from "./images";
import { COPYRIGHT_NOTICE } from "./rights";
import { CREDIT_CORNERS, DEFAULT_CREDIT_CORNER, type CreditCorner } from "./story-input";

export const SMALL_WIDTH = 768;
export const FULL_WIDTH = 1536;
export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;
/**
 * The cover card (cover_path): the share image's crop at card size. Defined in
 * ./images, where the pages read it without this file's canvas code.
 */
export { COVER_HEIGHT, COVER_WIDTH };
export const WEBP_QUALITY = 0.78;
export const JPEG_QUALITY = 0.82;
/** A year. The Storage default of an hour would defeat the long cache on this art. */
export const CACHE_SECONDS = "31536000";
export const BUCKET = "comic-panels";

export const CREDIT_TEXT = `${COPYRIGHT_NOTICE} · agile.amrelharony.com/comics`;

export interface Size {
  width: number;
  height: number;
}

/** A rectangle from the top left corner: a strip's panel box, or a crop. */
export interface Rect extends Size {
  x: number;
  y: number;
}

/** The size at `target` wide, keeping the shape. Never larger than the source. */
export function scaledSize(source: Size, target: number): Size {
  const width = Math.min(source.width, target);
  return { width, height: Math.max(1, Math.round((source.height * width) / source.width)) };
}

export function creditFontSize(canvasWidth: number): number {
  return Math.max(12, Math.round(canvasWidth * 0.02));
}

export interface CreditBox {
  x: number;
  y: number;
  width: number;
  height: number;
  textX: number;
  /** For textBaseline "middle". */
  textY: number;
}

/** Where the credit and its backing go, always wholly inside the image. */
export function creditBox(
  canvas: Size,
  textWidth: number,
  fontSize: number,
  corner: CreditCorner
): CreditBox {
  const margin = Math.round(fontSize * 0.5);
  const pad = Math.round(fontSize * 0.4);
  const width = Math.min(canvas.width - margin * 2, Math.ceil(textWidth) + pad * 2);
  const height = Math.round(fontSize * 1.5);
  const x = corner.endsWith("right") ? canvas.width - margin - width : margin;
  const y = corner.startsWith("bottom") ? canvas.height - margin - height : margin;
  return { x, y, width, height, textX: x + pad, textY: y + height / 2 };
}

/**
 * The source rectangle for the 1200 x 630 share image. Taken from nearer the
 * top than the bottom, since the comic's balloons sit high in the frame.
 */
export function shareCrop(source: Size): Rect {
  const ratio = SHARE_WIDTH / SHARE_HEIGHT;
  if (source.width / source.height > ratio) {
    const width = Math.round(source.height * ratio);
    return { x: Math.round((source.width - width) / 2), y: 0, width, height: source.height };
  }
  const height = Math.round(source.width / ratio);
  return { x: 0, y: Math.round((source.height - height) * 0.25), width: source.width, height };
}

/** Whether two rectangles share any area. Edges that only touch don't. */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Where one of a strip's panels is drawn on a composed image. */
export interface Placement extends Rect {
  /** The panel's place in the list of boxes. */
  index: number;
}

/**
 * Where each of a strip's panels lands on an image of `size` cut from the strip
 * at `crop`. One scale, set by the width, so nothing is stretched. A panel the
 * crop doesn't touch is left out, so it's never decoded; whatever of a panel
 * lies outside the crop falls off the canvas's edges. The script's crop for a
 * 2 x 2 strip lies inside its top row, so the row gutter is never on it.
 */
export function shareLayout(boxes: readonly Rect[], crop: Rect, size: Size): Placement[] {
  const scale = size.width / crop.width;
  return boxes.flatMap((box, index) =>
    rectsOverlap(box, crop)
      ? [
          {
            index,
            x: (box.x - crop.x) * scale,
            y: (box.y - crop.y) * scale,
            width: box.width * scale,
            height: box.height * scale,
          },
        ]
      : []
  );
}

/**
 * How much the brightness varies over RGBA pixels: the variance of Rec. 709
 * luma, 0 to 255. Flat colour scores 0 however dark it is; line art and
 * lettering score high. Luma is taken in whole steps, so the sums stay exact
 * and two flat patches tie exactly.
 */
export function luminanceVariance(rgba: ArrayLike<number>): number {
  const n = Math.floor(rgba.length / 4);
  if (n === 0) return 0;
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < n * 4; i += 4) {
    const luma = (54 * rgba[i] + 183 * rgba[i + 1] + 19 * rgba[i + 2]) >> 8;
    sum += luma;
    squares += luma * luma;
  }
  return (n * squares - sum * sum) / (n * n);
}

/**
 * The corner whose credit would cover the calmest art: the lowest score from
 * `variance`, which measures one corner's credit box (luminanceVariance of its
 * pixels). A tie keeps DEFAULT_CREDIT_CORNER, then the corner listed first.
 */
export function calmestCorner(variance: (corner: CreditCorner) => number): CreditCorner {
  let best: CreditCorner = DEFAULT_CREDIT_CORNER;
  let lowest = variance(best);
  for (const corner of CREDIT_CORNERS) {
    if (corner === DEFAULT_CREDIT_CORNER) continue;
    const score = variance(corner);
    if (score < lowest) {
      best = corner;
      lowest = score;
    }
  }
  return best;
}

/** The credit's box on this canvas, with the context's font set to draw it. */
function creditGeometry(
  ctx: CanvasRenderingContext2D,
  canvas: Size,
  corner: CreditCorner
): CreditBox {
  const fontSize = creditFontSize(canvas.width);
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  return creditBox(canvas, ctx.measureText(CREDIT_TEXT).width, fontSize, corner);
}

/** Measured on the art as drawn, before the credit goes on it. */
function pickCorner(ctx: CanvasRenderingContext2D, canvas: Size): CreditCorner {
  return calmestCorner((corner) => {
    const box = creditGeometry(ctx, canvas, corner);
    return luminanceVariance(ctx.getImageData(box.x, box.y, box.width, box.height).data);
  });
}

function drawCredit(ctx: CanvasRenderingContext2D, canvas: Size, corner: CreditCorner) {
  const box = creditGeometry(ctx, canvas, corner);
  // Semi-opaque rather than solid, so it sits on the art instead of cutting a
  // hole in it, and dark on pale so it's readable whatever is underneath.
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.fillRect(box.x, box.y, box.width, box.height);
  ctx.fillStyle = "#1a1a1a";
  ctx.fillText(CREDIT_TEXT, box.textX, box.textY, box.width - (box.textX - box.x) * 2);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * WebP where the browser can really produce it. iOS Safari doesn't refuse: it
 * quietly hands back a PNG, many times the size and a type the bucket won't
 * take, so the blob's type gets checked rather than trusted.
 */
export async function encodeCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp", WEBP_QUALITY);
  if (webp?.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg", JPEG_QUALITY);
  if (jpeg?.type === "image/jpeg") return jpeg;
  throw new Error("This browser couldn't encode the image.");
}

async function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const jpeg = await toBlob(canvas, "image/jpeg", JPEG_QUALITY);
  if (jpeg?.type === "image/jpeg") return jpeg;
  throw new Error("This browser couldn't encode the share image.");
}

function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

function openCanvas(size: Size): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    release(canvas);
    throw new Error("This browser couldn't open a canvas.");
  }
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

export interface ConvertedPanel {
  full: Blob;
  /** The very same blob as full for a picture no wider than SMALL_WIDTH: one file serves both. */
  small: Blob;
  /** Only when asked for: a story has one, cropped from its first panel. */
  share: Blob | null;
  width: number;
  height: number;
  /** Where the credit went: options.corner, or with autoCorner the calmest corner. */
  corner: CreditCorner;
}

/**
 * Decode one picture and produce everything the site needs from it. The share
 * image is cropped from the middle of the panel, so the panel's credit corner can
 * land somewhere else on it: shareCorner, when given, is the share image's own.
 * With autoCorner the credit goes in the calmest corner instead of `corner`,
 * picked on the first size made and kept for the other.
 */
export async function convertPanel(
  file: Blob,
  options: {
    corner: CreditCorner;
    autoCorner?: boolean;
    withShare: boolean;
    shareCorner?: CreditCorner;
  }
): Promise<ConvertedPanel> {
  const bitmap = await createImageBitmap(file);
  try {
    const source: Size = { width: bitmap.width, height: bitmap.height };
    /** Null: the calmest corner of what's drawn. */
    const render = async (
      size: Size,
      encode: (c: HTMLCanvasElement) => Promise<Blob>,
      at: CreditCorner | null,
      crop?: Rect
    ) => {
      const { canvas, ctx } = openCanvas(size);
      try {
        if (crop) {
          ctx.drawImage(
            bitmap,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            0,
            0,
            size.width,
            size.height
          );
        } else {
          ctx.drawImage(bitmap, 0, 0, size.width, size.height);
        }
        const corner = at ?? pickCorner(ctx, size);
        drawCredit(ctx, size, corner);
        return { blob: await encode(canvas), corner };
      } finally {
        release(canvas);
      }
    };
    const fullSize = scaledSize(source, FULL_WIDTH);
    const full = await render(fullSize, encodeCanvas, options.autoCorner ? null : options.corner);
    const corner = full.corner;
    // No wider than the small size: the small version would be this same picture.
    const small =
      source.width <= SMALL_WIDTH
        ? full.blob
        : (await render(scaledSize(source, SMALL_WIDTH), encodeCanvas, corner)).blob;
    const share = options.withShare
      ? (
          await render(
            { width: SHARE_WIDTH, height: SHARE_HEIGHT },
            encodeJpeg,
            options.shareCorner ?? (options.autoCorner ? null : corner),
            shareCrop(source)
          )
        ).blob
      : null;
    return {
      full: full.blob,
      small,
      share,
      width: fullSize.width,
      height: fullSize.height,
      corner,
    };
  } finally {
    bitmap.close();
  }
}

/** One of a strip's panels: its picture, and where the strip has it. */
export interface StripPanel {
  file: Blob;
  box: Rect;
}

export interface ComposedShare {
  /** 1200 x 630 JPEG. */
  share: Blob;
  /** 768 x 403, WebP where the browser can make it. */
  cover: Blob;
  /** Where the credit went on both. */
  corner: CreditCorner;
}

/**
 * The share image and the cover card, composed from a strip's panels as the
 * strip lays them out (shareLayout) inside `crop`, in strip pixels. Both are
 * drawn at once, one decoded picture at a time, and both get the credit: in
 * `corner`, or with autoCorner in the share image's calmest corner, used on
 * the cover too.
 */
export async function composeShare(
  panels: readonly StripPanel[],
  crop: Rect,
  options: { corner: CreditCorner; autoCorner?: boolean }
): Promise<ComposedShare> {
  const sizes: Size[] = [
    { width: SHARE_WIDTH, height: SHARE_HEIGHT },
    { width: COVER_WIDTH, height: COVER_HEIGHT },
  ];
  const boxes = panels.map((panel) => panel.box);
  const layouts = sizes.map((size) => shareLayout(boxes, crop, size));
  if (layouts[0].length === 0) throw new Error("The share crop holds none of the strip's panels.");
  const opened: HTMLCanvasElement[] = [];
  try {
    const targets = sizes.map((size) => {
      const target = openCanvas(size);
      opened.push(target.canvas);
      // The strip's gutters are white, and so is anything the panels leave.
      target.ctx.fillStyle = "#ffffff";
      target.ctx.fillRect(0, 0, size.width, size.height);
      return target;
    });
    for (const { index } of layouts[0]) {
      const bitmap = await createImageBitmap(panels[index].file);
      try {
        targets.forEach(({ ctx }, k) => {
          const at = layouts[k].find((placed) => placed.index === index);
          if (at) ctx.drawImage(bitmap, at.x, at.y, at.width, at.height);
        });
      } finally {
        bitmap.close();
      }
    }
    const [share, cover] = targets;
    const corner = options.autoCorner ? pickCorner(share.ctx, sizes[0]) : options.corner;
    drawCredit(share.ctx, sizes[0], corner);
    const shareBlob = await encodeJpeg(share.canvas);
    release(share.canvas);
    drawCredit(cover.ctx, sizes[1], corner);
    const coverBlob = await encodeCanvas(cover.canvas);
    return { share: shareBlob, cover: coverBlob, corner };
  } finally {
    opened.forEach(release);
  }
}

/** The two steps that need a network, passed in so they can be retried and tested. */
export interface ArtUploader {
  /** Ask the owner route for a signed URL. */
  signedUpload(contentType: string): Promise<{ path: string; token: string }>;
  /** Send one blob to Storage on that URL. */
  send(path: string, token: string, blob: Blob): Promise<void>;
}

/** What supabase-js needs for an upload. */
export interface SignedUploadStorage {
  from(bucket: string): {
    uploadToSignedUrl(
      path: string,
      token: string,
      body: Blob,
      options: { cacheControl: string; contentType: string; upsert: boolean }
    ): PromiseLike<{ error: { message: string } | null }>;
  };
}

export async function sendToStorage(
  storage: SignedUploadStorage,
  path: string,
  token: string,
  blob: Blob
): Promise<void> {
  const { error } = await storage.from(BUCKET).uploadToSignedUrl(path, token, blob, {
    cacheControl: CACHE_SECONDS,
    contentType: blob.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
}

async function uploadOne(uploader: ArtUploader, blob: Blob): Promise<string> {
  const { path, token } = await uploader.signedUpload(blob.type);
  await uploader.send(path, token, blob);
  return path;
}

export interface UploadedArt {
  pathFull: string;
  /** The same path as pathFull for a picture no wider than SMALL_WIDTH. */
  pathSmall: string;
  sharePath: string | null;
  width: number;
  height: number;
  /** Where the credit was drawn, to be saved as the panel's creditCorner. */
  creditCorner: CreditCorner;
}

export type ArtStep = "converting" | "uploading";

/** One picture, start to finish. Throws on failure, and a retry starts it again. */
export async function processPanelImage(
  file: Blob,
  options: {
    corner: CreditCorner;
    autoCorner?: boolean;
    withShare: boolean;
    shareCorner?: CreditCorner;
    uploader: ArtUploader;
    onStep?: (step: ArtStep) => void;
  }
): Promise<UploadedArt> {
  options.onStep?.("converting");
  const converted = await convertPanel(file, options);
  options.onStep?.("uploading");
  const pathFull = await uploadOne(options.uploader, converted.full);
  const pathSmall =
    converted.small === converted.full
      ? pathFull
      : await uploadOne(options.uploader, converted.small);
  const sharePath = converted.share ? await uploadOne(options.uploader, converted.share) : null;
  return {
    pathFull,
    pathSmall,
    sharePath,
    width: converted.width,
    height: converted.height,
    creditCorner: converted.corner,
  };
}

export interface UploadedShare {
  sharePath: string;
  coverPath: string;
  corner: CreditCorner;
}

/** A strip's share image and cover, composed and uploaded. Throws on failure; a retry starts again. */
export async function processComposedShare(
  panels: readonly StripPanel[],
  crop: Rect,
  options: {
    corner: CreditCorner;
    autoCorner?: boolean;
    uploader: ArtUploader;
    onStep?: (step: ArtStep) => void;
  }
): Promise<UploadedShare> {
  options.onStep?.("converting");
  const composed = await composeShare(panels, crop, options);
  options.onStep?.("uploading");
  const sharePath = await uploadOne(options.uploader, composed.share);
  const coverPath = await uploadOne(options.uploader, composed.cover);
  return { sharePath, coverPath, corner: composed.corner };
}
