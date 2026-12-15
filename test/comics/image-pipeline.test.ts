import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_SECONDS,
  COVER_HEIGHT,
  COVER_WIDTH,
  CREDIT_TEXT,
  FULL_WIDTH,
  SHARE_HEIGHT,
  SHARE_WIDTH,
  SMALL_WIDTH,
  calmestCorner,
  composeShare,
  convertPanel,
  creditBox,
  creditFontSize,
  encodeCanvas,
  luminanceVariance,
  processComposedShare,
  processPanelImage,
  rectsOverlap,
  scaledSize,
  sendToStorage,
  shareCrop,
  shareLayout,
  type Rect,
} from "@/lib/comics/image-pipeline";
import { CREDIT_CORNERS, DEFAULT_CREDIT_CORNER } from "@/lib/comics/story-input";

function blobOf(type: string) {
  return new Blob(["x"], { type });
}

type Region = { x: number; y: number; width: number; height: number };
/** RGBA for a region of a canvas of this size, as getImageData would read it. */
type Pixels = (region: Region, canvas: { width: number; height: number }) => Uint8ClampedArray;

/**
 * Canvases in jsdom can't draw. This records what the pipeline asked of them,
 * and answers toBlob with whatever `returns` says, the way a browser might.
 * getImageData answers with `pixels`, when given.
 */
function fakeCanvases(returns: (requested: string) => string | null, pixels?: Pixels) {
  const made: {
    canvas: HTMLCanvasElement;
    sizes: { width: number; height: number }[];
    requested: string[];
    texts: { text: string; x: number; y: number }[];
    rects: number[][];
    fills: string[];
    draws: unknown[][];
    reads: Region[];
  }[] = [];
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    if (tag !== "canvas") return real(tag);
    const record: (typeof made)[number] = {
      canvas: null as unknown as HTMLCanvasElement,
      sizes: [],
      requested: [],
      texts: [],
      rects: [],
      fills: [],
      draws: [],
      reads: [],
    };
    let width = 0;
    let height = 0;
    const ctx = {
      imageSmoothingQuality: "low",
      font: "",
      textBaseline: "",
      textAlign: "",
      set fillStyle(value: string) {
        record.fills.push(value);
      },
      drawImage: (...args: unknown[]) => record.draws.push(args),
      measureText: (text: string) => ({ width: text.length * 7 }),
      fillRect: (...args: number[]) => record.rects.push(args),
      fillText: (text: string, x: number, y: number) => record.texts.push({ text, x, y }),
      getImageData: (x: number, y: number, w: number, h: number) => {
        if (!pixels) throw new Error("This test reads no pixels.");
        const region = { x, y, width: w, height: h };
        record.reads.push(region);
        return { data: pixels(region, { width, height }) };
      },
    };
    const canvas = {
      get width() {
        return width;
      },
      set width(value: number) {
        width = value;
        record.sizes.push({ width, height });
      },
      get height() {
        return height;
      },
      set height(value: number) {
        height = value;
        record.sizes.push({ width, height });
      },
      getContext: () => ctx,
      toBlob: (done: (blob: Blob | null) => void, type: string) => {
        record.requested.push(type);
        const answer = returns(type);
        done(answer === null ? null : blobOf(answer));
      },
    };
    record.canvas = canvas as unknown as HTMLCanvasElement;
    made.push(record);
    return canvas as unknown as HTMLCanvasElement;
  }) as typeof document.createElement);
  return made;
}

let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };

beforeEach(() => {
  bitmap = { width: 2816, height: 2816, close: vi.fn() };
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => bitmap)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("sizes", () => {
  it("scales down, keeping the shape", () => {
    expect(scaledSize({ width: 1536, height: 1024 }, 768)).toEqual({ width: 768, height: 512 });
  });

  it("never upscales", () => {
    expect(scaledSize({ width: 500, height: 400 }, 768)).toEqual({ width: 500, height: 400 });
  });

  it("crops the share image to 1200 x 630, nearer the top on a tall panel", () => {
    const square = shareCrop({ width: 2816, height: 2816 });
    expect(square.width).toBe(2816);
    expect(square.width / square.height).toBeCloseTo(SHARE_WIDTH / SHARE_HEIGHT, 2);
    expect(square.y).toBeLessThan((2816 - square.height) / 2);
    expect(square.y + square.height).toBeLessThanOrEqual(2816);

    const wide = shareCrop({ width: 4000, height: 1000 });
    expect(wide.height).toBe(1000);
    expect(wide.y).toBe(0);
    expect(wide.x + wide.width).toBeLessThanOrEqual(4000);
  });
});

describe("the credit", () => {
  it("is the agreed wording", () => {
    expect(CREDIT_TEXT).toBe("© Amr Elharony · agile.amrelharony.com/comics");
  });

  it("is big enough to read at 768 px, and scales with the image", () => {
    expect(creditFontSize(768)).toBeGreaterThanOrEqual(14);
    expect(creditFontSize(1536)).toBeGreaterThanOrEqual(creditFontSize(768) * 2);
  });

  it.each(CREDIT_CORNERS)("stays wholly inside the image at %s", (corner) => {
    const canvas = { width: 768, height: 512 };
    const box = creditBox(canvas, 340, 15, corner);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(768);
    expect(box.y + box.height).toBeLessThanOrEqual(512);
    expect(box.x > 384).toBe(corner.endsWith("right"));
    expect(box.y > 256).toBe(corner.startsWith("bottom"));
  });

  it("can't overflow an image too narrow for it", () => {
    const box = creditBox({ width: 200, height: 200 }, 340, 12, "bottom-right");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(200);
  });
});

describe("encoding", () => {
  it("keeps WebP when the browser really makes it", async () => {
    fakeCanvases((type) => type);
    const canvas = document.createElement("canvas");
    const blob = await encodeCanvas(canvas);
    expect(blob.type).toBe("image/webp");
  });

  it("falls back to JPEG when toBlob quietly returns a PNG, as iOS Safari does", async () => {
    const made = fakeCanvases((type) => (type === "image/webp" ? "image/png" : type));
    const canvas = document.createElement("canvas");
    const blob = await encodeCanvas(canvas);
    expect(blob.type).toBe("image/jpeg");
    expect(made[0].requested).toEqual(["image/webp", "image/jpeg"]);
  });

  it("falls back to JPEG when toBlob returns nothing", async () => {
    fakeCanvases((type) => (type === "image/webp" ? null : type));
    expect((await encodeCanvas(document.createElement("canvas"))).type).toBe("image/jpeg");
  });

  it("fails rather than uploading a type the bucket would refuse", async () => {
    fakeCanvases(() => "image/png");
    await expect(encodeCanvas(document.createElement("canvas"))).rejects.toThrow();
  });
});

describe("converting one picture", () => {
  it("makes the two widths and writes the credit into each", async () => {
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      withShare: false,
    });
    expect(out.width).toBe(FULL_WIDTH);
    expect(out.height).toBe(FULL_WIDTH);
    expect(out.share).toBeNull();
    expect(made).toHaveLength(2);
    expect(made[0].texts[0].text).toBe(CREDIT_TEXT);
    expect(made[1].texts[0].text).toBe(CREDIT_TEXT);
    expect(made[0].sizes.at(-3)).toMatchObject({ width: FULL_WIDTH });
    expect(made[1].sizes.at(-3)).toMatchObject({ width: SMALL_WIDTH });
  });

  it("makes a credited JPEG share image only when asked", async () => {
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), {
      corner: "top-left",
      withShare: true,
    });
    expect(out.share?.type).toBe("image/jpeg");
    expect(made).toHaveLength(3);
    expect(made[2].requested).toEqual(["image/jpeg"]);
    expect(made[2].texts[0].text).toBe(CREDIT_TEXT);
  });

  it("puts the share image's credit in its own corner when given one", async () => {
    const made = fakeCanvases((type) => type);
    await convertPanel(blobOf("image/png"), {
      corner: "top-left",
      withShare: true,
      shareCorner: "bottom-right",
    });
    // The panel's two widths keep the panel's corner.
    expect(made[0].texts[0].x).toBeLessThan(FULL_WIDTH / 2);
    expect(made[1].texts[0].x).toBeLessThan(SMALL_WIDTH / 2);
    expect(made[0].texts[0].y).toBeLessThan(FULL_WIDTH / 2);
    // The 1200 x 630 share image, its own.
    expect(made[2].texts[0].x).toBeGreaterThan(600);
    expect(made[2].texts[0].y).toBeGreaterThan(315);
  });

  it("puts the share image's credit in the panel's corner otherwise", async () => {
    const made = fakeCanvases((type) => type);
    await convertPanel(blobOf("image/png"), { corner: "top-left", withShare: true });
    expect(made[2].texts[0].x).toBeLessThan(600);
    expect(made[2].texts[0].y).toBeLessThan(315);
  });

  it("releases the bitmap and shrinks every canvas to nothing", async () => {
    const made = fakeCanvases((type) => type);
    await convertPanel(blobOf("image/png"), { corner: "bottom-right", withShare: true });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    for (const record of made) expect(record.sizes.at(-1)).toEqual({ width: 0, height: 0 });
  });

  it("still releases everything when encoding fails", async () => {
    const made = fakeCanvases(() => null);
    await expect(
      convertPanel(blobOf("image/png"), { corner: "bottom-right", withShare: false })
    ).rejects.toThrow();
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(made[0].sizes.at(-1)).toEqual({ width: 0, height: 0 });
  });
});

describe("uploading", () => {
  it("sets a year's cache: the default of an hour would defeat it", async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const blob = blobOf("image/webp");
    const from = vi.fn(() => ({ uploadToSignedUrl: upload }));
    await sendToStorage({ from }, "a.webp", "tok", blob);
    expect(from).toHaveBeenCalledWith("comic-panels");
    expect(upload).toHaveBeenCalledWith("a.webp", "tok", blob, {
      cacheControl: CACHE_SECONDS,
      contentType: "image/webp",
      upsert: false,
    });
    expect(CACHE_SECONDS).toBe("31536000");
  });

  it("surfaces Storage's refusal instead of carrying on", async () => {
    const from = () => ({ uploadToSignedUrl: async () => ({ error: { message: "too big" } }) });
    await expect(sendToStorage({ from }, "a.webp", "tok", blobOf("image/webp"))).rejects.toThrow(
      "too big"
    );
  });

  it("sends the two versions and the share image, and never the original", async () => {
    fakeCanvases((type) => type);
    const original = new Blob(["original"], { type: "image/png" });
    const sent: Blob[] = [];
    let n = 0;
    const steps: string[] = [];
    const art = await processPanelImage(original, {
      corner: "bottom-right",
      withShare: true,
      onStep: (step) => steps.push(step),
      uploader: {
        signedUpload: async (type) => ({ path: `f${(n += 1)}.${type}`, token: "t" }),
        send: async (_path, _token, blob) => {
          sent.push(blob);
        },
      },
    });
    expect(sent).toHaveLength(3);
    expect(sent).not.toContain(original);
    expect(art.pathFull).toBe("f1.image/webp");
    expect(art.pathSmall).toBe("f2.image/webp");
    expect(art.sharePath).toBe("f3.image/jpeg");
    expect(steps).toEqual(["converting", "uploading"]);
  });

  it("reports a failed upload so that one picture can be retried", async () => {
    fakeCanvases((type) => type);
    await expect(
      processPanelImage(blobOf("image/png"), {
        corner: "bottom-right",
        withShare: false,
        uploader: {
          signedUpload: async () => ({ path: "p", token: "t" }),
          send: async () => {
            throw new Error("offline");
          },
        },
      })
    ).rejects.toThrow("offline");
  });

  it("sends a picture no wider than the small size once, as both sizes", async () => {
    bitmap = { width: 620, height: 652, close: vi.fn() };
    fakeCanvases((type) => type);
    const sent: Blob[] = [];
    let n = 0;
    const art = await processPanelImage(blobOf("image/png"), {
      corner: "top-right",
      withShare: false,
      uploader: {
        signedUpload: async () => ({ path: `f${(n += 1)}.webp`, token: "t" }),
        send: async (_path, _token, blob) => {
          sent.push(blob);
        },
      },
    });
    expect(sent).toHaveLength(1);
    expect(art).toEqual({
      pathFull: "f1.webp",
      pathSmall: "f1.webp",
      sharePath: null,
      width: 620,
      height: 652,
      creditCorner: "top-right",
    });
  });
});

/** Every pixel the same grey. */
const flat = (count: number, grey = 200) => new Uint8ClampedArray(count * 4).fill(grey);

/** Alternate black and white pixels: as busy as art gets. */
function busy(count: number) {
  const data = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i += 1) data.fill(i % 2 ? 255 : 0, i * 4, i * 4 + 4);
  return data;
}

/** Flat wherever `calm` says, busy elsewhere, judged by the region's middle. */
function artCalmAt(calm: (cx: number, cy: number) => boolean): Pixels {
  return (region, canvas) => {
    const cx = (region.x + region.width / 2) / canvas.width;
    const cy = (region.y + region.height / 2) / canvas.height;
    const count = region.width * region.height;
    return calm(cx, cy) ? flat(count, 40) : busy(count);
  };
}

describe("the calmest corner", () => {
  it("scores brightness variance: flat colour nothing, however dark, and busy art high", () => {
    expect(luminanceVariance(flat(50, 255))).toBe(0);
    expect(luminanceVariance(flat(50, 10))).toBe(0);
    expect(luminanceVariance(busy(50))).toBe((255 * 255) / 4);
    expect(luminanceVariance(new Uint8ClampedArray(0))).toBe(0);
    // Green counts for more than blue, as the eye sees it.
    const green = new Uint8ClampedArray([0, 255, 0, 255, 0, 0, 0, 255]);
    const blue = new Uint8ClampedArray([0, 0, 255, 255, 0, 0, 0, 255]);
    expect(luminanceVariance(green)).toBeGreaterThan(luminanceVariance(blue));
  });

  it("picks the corner with the lowest score", () => {
    const scores = { "bottom-right": 90, "bottom-left": 12, "top-right": 40, "top-left": 13 };
    expect(calmestCorner((corner) => scores[corner])).toBe("bottom-left");
  });

  it("keeps the usual corner on a tie, and when every corner is the same", () => {
    expect(DEFAULT_CREDIT_CORNER).toBe("bottom-right");
    const tie = { "bottom-right": 5, "bottom-left": 5, "top-right": 9, "top-left": 9 };
    expect(calmestCorner((corner) => tie[corner])).toBe("bottom-right");
    expect(calmestCorner(() => 0)).toBe("bottom-right");
    // Two others tie below it: the first listed of them.
    const below = { "bottom-right": 5, "bottom-left": 9, "top-right": 1, "top-left": 1 };
    expect(calmestCorner((corner) => below[corner])).toBe("top-right");
  });

  it("measures each corner on the art before the credit goes on it", async () => {
    bitmap = { width: 620, height: 652, close: vi.fn() };
    const made = fakeCanvases(
      (type) => type,
      artCalmAt((cx, cy) => cx < 0.5 && cy < 0.5)
    );
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      autoCorner: true,
      withShare: false,
    });
    expect(out.corner).toBe("top-left");
    expect(made).toHaveLength(1);
    // Four regions read, each the credit's own box at this size, then the credit drawn there.
    expect(made[0].reads).toHaveLength(4);
    const fontSize = creditFontSize(620);
    const box = creditBox(
      { width: 620, height: 652 },
      CREDIT_TEXT.length * 7,
      fontSize,
      "top-left"
    );
    expect(made[0].reads).toContainEqual({
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    });
    expect(made[0].texts).toHaveLength(1);
    expect(made[0].texts[0].x).toBeLessThan(310);
    expect(made[0].texts[0].y).toBeLessThan(326);
  });

  it("keeps the same corner on both sizes of a wide picture", async () => {
    bitmap = { width: 2000, height: 1000, close: vi.fn() };
    const made = fakeCanvases(
      (type) => type,
      artCalmAt((cx, cy) => cx > 0.5 && cy < 0.5)
    );
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      autoCorner: true,
      withShare: false,
    });
    expect(out.corner).toBe("top-right");
    expect(made).toHaveLength(2);
    // Picked once, on the first size, and kept.
    expect(made[0].reads).toHaveLength(4);
    expect(made[1].reads).toHaveLength(0);
    expect(made[1].texts[0].x).toBeGreaterThan(SMALL_WIDTH / 2);
    expect(made[1].texts[0].y).toBeLessThan(192);
  });

  it("stays in the usual corner when the art is the same everywhere", async () => {
    bitmap = { width: 620, height: 652, close: vi.fn() };
    fakeCanvases(
      (type) => type,
      (region) => flat(region.width * region.height)
    );
    const out = await convertPanel(blobOf("image/png"), {
      corner: "top-left",
      autoCorner: true,
      withShare: false,
    });
    expect(out.corner).toBe(DEFAULT_CREDIT_CORNER);
  });

  it("reads no pixels unless asked to pick, and reports the corner it was given", async () => {
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), { corner: "top-left", withShare: true });
    expect(out.corner).toBe("top-left");
    expect(made.every((record) => record.reads.length === 0)).toBe(true);
  });
});

describe("sizes of a panel", () => {
  it("makes one version at its own size for a panel no wider than the small size", async () => {
    bitmap = { width: 620, height: 652, close: vi.fn() };
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      withShare: false,
    });
    expect(made).toHaveLength(1);
    expect(made[0].sizes[1]).toEqual({ width: 620, height: 652 });
    expect(out.small).toBe(out.full);
    expect(out).toMatchObject({ width: 620, height: 652 });
    expect(made[0].sizes.at(-1)).toEqual({ width: 0, height: 0 });
  });

  it("makes exactly 768 px wide once, too", async () => {
    bitmap = { width: SMALL_WIDTH, height: 400, close: vi.fn() };
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      withShare: false,
    });
    expect(made).toHaveLength(1);
    expect(out.small).toBe(out.full);
  });

  it("makes two from anything wider: its own size up to 1536, and 768", async () => {
    bitmap = { width: 1000, height: 500, close: vi.fn() };
    const made = fakeCanvases((type) => type);
    const out = await convertPanel(blobOf("image/png"), {
      corner: "bottom-right",
      withShare: false,
    });
    expect(made).toHaveLength(2);
    expect(made[0].sizes[1]).toEqual({ width: 1000, height: 500 });
    expect(made[1].sizes[1]).toEqual({ width: SMALL_WIDTH, height: 384 });
    expect(out.small).not.toBe(out.full);
  });
});

/**
 * Strip geometry exactly as real part folders from aaw-editions.py have it:
 * 2 x 2 strips (AAW-976, AAW-992, AAW-1634), two panels side by side
 * (AAW-1017) and one panel (AAW-1188).
 */
const STRIPS: Record<string, { crop: Rect; boxes: Rect[] }> = {
  "AAW-976": {
    crop: { x: 6, y: 0, width: 1242, height: 652 },
    boxes: [
      { x: 0, y: 0, width: 622, height: 652 },
      { x: 633, y: 0, width: 621, height: 652 },
      { x: 0, y: 661, width: 622, height: 593 },
      { x: 633, y: 661, width: 621, height: 593 },
    ],
  },
  "AAW-992": {
    crop: { x: 34, y: 0, width: 1187, height: 623 },
    boxes: [
      { x: 0, y: 0, width: 623, height: 623 },
      { x: 632, y: 0, width: 622, height: 623 },
      { x: 0, y: 631, width: 623, height: 623 },
      { x: 632, y: 631, width: 622, height: 623 },
    ],
  },
  "AAW-1634": {
    crop: { x: 40, y: 0, width: 1175, height: 617 },
    boxes: [
      { x: 0, y: 0, width: 618, height: 617 },
      { x: 638, y: 0, width: 616, height: 617 },
      { x: 0, y: 637, width: 618, height: 617 },
      { x: 638, y: 637, width: 616, height: 617 },
    ],
  },
  "AAW-1017": {
    crop: { x: 0, y: 82, width: 1448, height: 760 },
    boxes: [
      { x: 0, y: 0, width: 717, height: 1086 },
      { x: 732, y: 0, width: 716, height: 1086 },
    ],
  },
  "AAW-1188": {
    crop: { x: 0, y: 16, width: 1672, height: 878 },
    boxes: [{ x: 0, y: 0, width: 1672, height: 941 }],
  },
};
const GRIDS = ["AAW-976", "AAW-992", "AAW-1634"];
const SHARE = { width: SHARE_WIDTH, height: SHARE_HEIGHT };
const COVER = { width: COVER_WIDTH, height: COVER_HEIGHT };

describe("the layout of a composed share image", () => {
  it("counts only shared area as overlap: edges that touch don't", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsOverlap(a, { x: 9, y: 9, width: 5, height: 5 })).toBe(true);
    expect(rectsOverlap(a, { x: 10, y: 0, width: 5, height: 5 })).toBe(false);
    expect(rectsOverlap(a, { x: 0, y: 10, width: 5, height: 5 })).toBe(false);
  });

  it("places a 2 x 2 strip's top row at one scale, set by the width", () => {
    const { crop, boxes } = STRIPS["AAW-976"];
    const placed = shareLayout(boxes, crop, SHARE);
    const s = SHARE_WIDTH / crop.width;
    expect(placed.map((p) => p.index)).toEqual([0, 1]);
    expect(placed[0].x).toBeCloseTo(-6 * s, 6);
    expect(placed[0].y).toBe(0);
    expect(placed[0].width).toBeCloseTo(622 * s, 6);
    expect(placed[0].height).toBeCloseTo(652 * s, 6);
    expect(placed[1].x).toBeCloseTo((633 - 6) * s, 6);
    // Its gutter stays: 11 strip pixels between the two panels.
    expect(placed[1].x - (placed[0].x + placed[0].width)).toBeCloseTo(11 * s, 6);
    // And the panels' shape: no stretching.
    expect(placed[1].width / placed[1].height).toBeCloseTo(621 / 652, 9);
  });

  it.each(GRIDS)("never crosses %s's row gutter, at either size", (id) => {
    const { crop, boxes } = STRIPS[id];
    for (const size of [SHARE, COVER]) {
      const placed = shareLayout(boxes, crop, size);
      expect(placed.map((p) => p.index)).toEqual([0, 1]);
      const s = size.width / crop.width;
      // The crop ends where the top row does, so the gutter under it is off the image...
      expect(crop.y + crop.height).toBeLessThanOrEqual(
        Math.min(boxes[0].y + boxes[0].height, boxes[1].y + boxes[1].height)
      );
      expect((Math.min(boxes[2].y, boxes[3].y) - crop.y) * s).toBeGreaterThanOrEqual(size.height);
      // ...and the top row fills the image's height, leaving no white band below it.
      for (const p of placed) expect(p.y + p.height).toBeGreaterThanOrEqual(size.height - 1);
    }
  });

  it("places both of a two-panel strip's panels, cut top and bottom", () => {
    const { crop, boxes } = STRIPS["AAW-1017"];
    const placed = shareLayout(boxes, crop, SHARE);
    const s = SHARE_WIDTH / crop.width;
    expect(placed.map((p) => p.index)).toEqual([0, 1]);
    expect(placed[0].y).toBeCloseTo(-82 * s, 6);
    expect(placed[0].y + placed[0].height).toBeGreaterThan(SHARE_HEIGHT);
    expect(placed[1].x + placed[1].width).toBeCloseTo(SHARE_WIDTH, 6);
  });

  it("places a single panel across the whole image", () => {
    const { crop, boxes } = STRIPS["AAW-1188"];
    for (const size of [SHARE, COVER]) {
      const [only, ...rest] = shareLayout(boxes, crop, size);
      expect(rest).toEqual([]);
      expect(only.x).toBe(0);
      expect(only.width).toBeCloseTo(size.width, 6);
      expect(only.y).toBeLessThan(0);
      expect(only.y + only.height).toBeGreaterThan(size.height);
    }
  });

  it("is the same composition on the cover, only smaller", () => {
    const { crop, boxes } = STRIPS["AAW-976"];
    const share = shareLayout(boxes, crop, SHARE);
    const cover = shareLayout(boxes, crop, COVER);
    const k = COVER_WIDTH / SHARE_WIDTH;
    cover.forEach((p, i) => {
      expect(p.index).toBe(share[i].index);
      expect(p.x).toBeCloseTo(share[i].x * k, 6);
      expect(p.width).toBeCloseTo(share[i].width * k, 6);
    });
    expect(COVER_WIDTH / COVER_HEIGHT).toBeCloseTo(SHARE_WIDTH / SHARE_HEIGHT, 2);
  });
});

describe("composing a share image and cover", () => {
  let bitmaps: { file: Blob; close: ReturnType<typeof vi.fn> }[];

  beforeEach(() => {
    bitmaps = [];
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async (file: Blob) => {
        const decoded = { file, width: 620, height: 620, close: vi.fn() };
        bitmaps.push(decoded);
        return decoded;
      })
    );
  });

  const strip = (id: string) =>
    STRIPS[id].boxes.map((box, i) => ({ file: new Blob([`panel ${i + 1}`]), box }));

  it("draws the crop's panels on white at 1200 x 630 and 768 x 403, credited", async () => {
    const made = fakeCanvases((type) => type);
    const panels = strip("AAW-976");
    const out = await composeShare(panels, STRIPS["AAW-976"].crop, { corner: "bottom-left" });
    expect(out.corner).toBe("bottom-left");
    expect(out.share.type).toBe("image/jpeg");
    expect(out.cover.type).toBe("image/webp");

    // Only the top row is decoded, one picture at a time, and each is let go.
    expect(bitmaps.map((b) => b.file)).toEqual([panels[0].file, panels[1].file]);
    for (const b of bitmaps) expect(b.close).toHaveBeenCalledTimes(1);

    expect(made).toHaveLength(2);
    const [share, cover] = made;
    expect(share.sizes[1]).toEqual(SHARE);
    expect(cover.sizes[1]).toEqual(COVER);
    expect(share.requested).toEqual(["image/jpeg"]);
    expect(cover.requested).toEqual(["image/webp"]);
    for (const [record, size] of [
      [share, SHARE],
      [cover, COVER],
    ] as const) {
      // White first, under everything.
      expect(record.fills[0]).toBe("#ffffff");
      expect(record.rects[0]).toEqual([0, 0, size.width, size.height]);
      const expected = shareLayout(STRIPS["AAW-976"].boxes, STRIPS["AAW-976"].crop, size);
      expect(record.draws).toEqual(
        expected.map((p) => [bitmaps[p.index], p.x, p.y, p.width, p.height])
      );
      expect(record.texts).toHaveLength(1);
      expect(record.texts[0].text).toBe(CREDIT_TEXT);
      expect(record.texts[0].x).toBeLessThan(size.width / 2);
      expect(record.texts[0].y).toBeGreaterThan(size.height / 2);
      expect(record.sizes.at(-1)).toEqual({ width: 0, height: 0 });
    }
  });

  it("puts both credits in the share image's calmest corner when asked", async () => {
    const made = fakeCanvases(
      (type) => type,
      artCalmAt((cx, cy) => cx > 0.5 && cy < 0.5)
    );
    const out = await composeShare(strip("AAW-1188"), STRIPS["AAW-1188"].crop, {
      corner: "bottom-right",
      autoCorner: true,
    });
    expect(out.corner).toBe("top-right");
    expect(made[0].reads).toHaveLength(4);
    expect(made[1].reads).toHaveLength(0);
    for (const [record, size] of [
      [made[0], SHARE],
      [made[1], COVER],
    ] as const) {
      expect(record.texts[0].x).toBeGreaterThan(size.width / 2);
      expect(record.texts[0].y).toBeLessThan(size.height / 2);
    }
  });

  it("still lets everything go when encoding fails", async () => {
    const made = fakeCanvases(() => null);
    await expect(
      composeShare(strip("AAW-1017"), STRIPS["AAW-1017"].crop, { corner: "bottom-right" })
    ).rejects.toThrow();
    expect(bitmaps).toHaveLength(2);
    for (const b of bitmaps) expect(b.close).toHaveBeenCalledTimes(1);
    for (const record of made) expect(record.sizes.at(-1)).toEqual({ width: 0, height: 0 });
  });

  it("refuses a crop that holds no panel, decoding nothing", async () => {
    fakeCanvases((type) => type);
    await expect(
      composeShare(
        strip("AAW-976"),
        { x: 2000, y: 0, width: 120, height: 63 },
        {
          corner: "bottom-right",
        }
      )
    ).rejects.toThrow();
    expect(bitmaps).toEqual([]);
  });

  it("uploads the share image, then the cover", async () => {
    fakeCanvases((type) => type);
    const sent: string[] = [];
    let n = 0;
    const steps: string[] = [];
    const out = await processComposedShare(strip("AAW-992"), STRIPS["AAW-992"].crop, {
      corner: "bottom-right",
      onStep: (step) => steps.push(step),
      uploader: {
        signedUpload: async (type) => ({ path: `f${(n += 1)}.${type}`, token: "t" }),
        send: async (_path, _token, blob) => {
          sent.push(blob.type);
        },
      },
    });
    expect(sent).toEqual(["image/jpeg", "image/webp"]);
    expect(out).toEqual({
      sharePath: "f1.image/jpeg",
      coverPath: "f2.image/webp",
      corner: "bottom-right",
    });
    expect(steps).toEqual(["converting", "uploading"]);
  });
});
