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
 * The library asks each `@font-face` rule for `style.fontFamily`. Firefox has
 * the name only under `getPropertyValue("font-family")`, so the library threw
 * and no picture was ever drawn there. An element's own style isn't touched:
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
    "^-webkit-(?!box-(orient|decoration-break)|line-clamp|text-(fill|stroke))",
  ].join("|")
);

let pictureStyles: string[] | undefined;

/**
 * `draw` with html-to-image, `node` being what it draws. Give it `options` with
 * the rest.
 *
 * In WebKit the library writes each part's few hundred styles one by one, each
 * dearer than the last, and a larger tool ran into the export's time limit:
 * only those a picture shows are copied there. It also draws the picture before
 * the images inside are decoded, and leaves them out the first time; the
 * second drawing has them.
 */
export async function drawPicture<T>(
  node: HTMLElement,
  draw: (options: { includeStyleProperties?: string[] }) => Promise<T>
): Promise<T> {
  nameFontFaces();
  if (!isWebKit()) return draw({});
  pictureStyles ??= Array.from(getComputedStyle(document.documentElement)).filter(
    (name) => !NOT_IN_A_PICTURE.test(name)
  );
  const options = { includeStyleProperties: pictureStyles };
  if (node.querySelector("img, image")) await draw(options);
  return draw(options);
}
