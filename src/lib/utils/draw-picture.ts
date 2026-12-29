/**
 * What Firefox and Safari need from html-to-image, for every picture the site
 * draws (tools' Export PNG, the Canvas, the kudos card). Doesn't import the
 * library: a page can carry this without it.
 */

/** Safari, and every browser on an iPhone or iPad: they all run WebKit. */
export function isWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Android/.test(ua);
}

/**
 * The library asks each `@font-face` rule for `style.fontFamily`. Firefox
 * before 150 has the name only under `getPropertyValue("font-family")`, so the
 * library threw and no picture was drawn there. An element's own style isn't touched:
 * its `fontFamily` comes before this one.
 */
function nameFontFaces(): void {
  if (typeof CSSStyleDeclaration === "undefined") return;
  const proto = CSSStyleDeclaration.prototype;
  if ("fontFamily" in proto) return;
  Object.defineProperty(proto, "fontFamily", {
    configurable: true,
    get(this: CSSStyleDeclaration) {
      return this.getPropertyValue("font-family");
    },
  });
}

/**
 * Style properties that change nothing in a still picture: custom ones (every
 * value is worked out already), a second name for a side or size that is there
 * by its first, what moves, scrolls, prints or listens, and what only a part
 * of an SVG has (the library copies those parts as they stand).
 */
const NOT_IN_A_PICTURE = new RegExp(
  [
    "^--",
    "-(block|inline)(-|$)",
    "^(block|inline)-",
    "^border-(start|end)-",
    "^(anchor|animation|break|contain-intrinsic|container|font-synthesis|glyph|hyphenate|mask-border|math|offset|overscroll|position|ruby|scroll|scrollbar|shape|text-box|text-emphasis|timeline|transition|view)-",
    "^(caret-color|cursor|orphans|perspective(-origin)?|pointer-events|print-color-adjust|quotes|resize|speak-as|touch-action|widows|will-change)$",
    "^(alignment-baseline|baseline-shift|buffered-rendering|clip-rule|color-interpolation.*|cx|cy|flood-.*|lighting-color|marker-.*|r|rx|ry|stop-.*|transform-box|vector-effect|x|y)$",
    // These have no other name there, such as the space between a table's cells.
    "^-webkit-(?!backdrop-filter|border-(horizontal|vertical)-spacing|box-(orient|decoration-break)|line-clamp|mask-position|text-(fill|stroke))",
  ].join("|")
);

let pictureStyles: string[] | undefined;

/** What a class, or a theme's variable, can paint a part of an SVG with. */
const SVG_PAINT = [
  "color",
  "display",
  "fill",
  "fill-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "opacity",
  "stop-color",
  "stroke",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "stroke-width",
  "visibility",
];
const PAINTED = ["[class]", "[fill*=var]", "[stroke*=var]", "[style*=var]"]
  .map((part) => `svg ${part}`)
  .join();

/**
 * Writes the paint of every SVG part that takes it from a class or a theme's
 * variable onto the part itself, and returns the way back. The library copies
 * the parts of an SVG as they stand, without their stylesheet, so a box or a
 * line coloured by a class (the dependency map, the hand-inked drawings) came
 * out solid black.
 */
function paintSvgParts(root: HTMLElement): () => void {
  const parts = Array.from(root.querySelectorAll<SVGElement>(PAINTED), (part) => {
    const computed = getComputedStyle(part);
    return {
      part,
      style: part.getAttribute("style"),
      written: null as string | null,
      paint: SVG_PAINT.map((name) => ({
        name,
        value: computed.getPropertyValue(name),
        before: part.style.getPropertyValue(name),
      })).filter(({ value }) => value !== ""),
    };
  });
  // Every part read before any is written: a read after a write lays the page out again.
  for (const p of parts) {
    for (const paint of p.paint) {
      p.part.style.setProperty(paint.name, paint.value);
      // As the browser writes it, to know it again.
      paint.value = p.part.style.getPropertyValue(paint.name);
    }
    p.written = p.part.getAttribute("style");
  }
  return () => {
    for (const { part, style, written, paint } of parts) {
      if (part.getAttribute("style") === written) {
        if (style === null) part.removeAttribute("style");
        else part.setAttribute("style", style);
        continue;
      }
      // The page changed it meanwhile (someone else's work on the board): that stays.
      for (const { name, value, before } of paint) {
        if (part.style.getPropertyValue(name) !== value) continue;
        if (before) part.style.setProperty(name, before);
        else part.style.removeProperty(name);
      }
    }
  };
}

/** The parts of html-to-image a picture is drawn with. */
type Library = Pick<typeof import("html-to-image"), "getFontEmbedCSS" | "toCanvas" | "toSvg">;
/** What html-to-image is told: only what the site tells it. */
export interface PictureLook {
  backgroundColor: string;
  pixelRatio: number;
  /** Clear negative margins on the cloned export root without moving the live page. */
  style?: Pick<CSSStyleDeclaration, "margin">;
  cacheBust?: boolean;
  imagePlaceholder?: string;
  onImageErrorHandler?: OnErrorEventHandler;
  filter?: (node: HTMLElement) => boolean;
}

/**
 * What the library's copy gets wrong. A table with its name above it: the
 * browser counts that name in the table's height, the copy gives the rows that
 * height, and the last row was cut off. The rows have their own heights. And a
 * box's width is rounded, so one whose content just fitted grew scrollbars.
 */
const SET_RIGHT =
  "table{height:auto!important}*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none}";

/** The longest a canvas may be on a side, as in the library. */
const LONGEST = 16_384;
/** How long until the second drawing: see `drawnTwice`. */
const AGAIN_MS = 150;

/**
 * The SVG at `address` with each image inside it to be decoded as it is drawn.
 * Left to itself, WebKit draws the picture first, without a photo that takes
 * it a moment to decode.
 */
function decodedWhenDrawn(address: string): string {
  return address.replace(/%3Cimg%20.*?%3E/g, (tag) =>
    tag.replace(/%20decoding%3D%22\w*%22/, "").replace("%3Cimg", "%3Cimg%20decoding%3D%22sync%22")
  );
}

function loadImage(address: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The picture can't be drawn"));
    image.src = address;
  });
}

/**
 * The SVG at `address` drawn twice on one canvas: a background picture can't be
 * told to be decoded in time, and the first drawing is what starts it.
 */
async function drawnTwice(
  address: string,
  { pixelRatio, backgroundColor }: PictureLook
): Promise<HTMLCanvasElement> {
  const image = await loadImage(decodedWhenDrawn(address));
  const canvas = document.createElement("canvas");
  const scale = Math.min(pixelRatio, LONGEST / Math.max(1, image.width, image.height));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The picture can't be drawn");
  const draw = () => {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  };
  draw();
  await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
  draw();
  return canvas;
}

/**
 * `node` drawn on a canvas with html-to-image, looking as `picture` says.
 *
 * In WebKit the library writes each part's few hundred styles one by one, each
 * dearer than the last, and a larger tool ran into the export's time limit:
 * only those a picture shows are copied there. The images inside are why it is
 * drawn here, not by the library.
 */
export async function drawPicture(
  node: HTMLElement,
  { getFontEmbedCSS, toCanvas, toSvg }: Library,
  picture: PictureLook
): Promise<HTMLCanvasElement> {
  nameFontFaces();
  const undo = paintSvgParts(node);
  try {
    // The one stylesheet that goes with the copy: its fonts, and now this too.
    const look = {
      ...picture,
      fontEmbedCSS: `${await getFontEmbedCSS(node, picture)}${SET_RIGHT}`,
    };
    if (!isWebKit()) return await toCanvas(node, look);
    pictureStyles ??= Array.from(getComputedStyle(document.documentElement)).filter(
      (name) => !NOT_IN_A_PICTURE.test(name)
    );
    const options = { ...look, includeStyleProperties: pictureStyles };
    return await drawnTwice(await toSvg(node, options), look);
  } finally {
    undo();
  }
}
