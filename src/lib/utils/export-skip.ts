/**
 * What a PNG export (lib/utils/export's exportToPNG) leaves out of its
 * picture. Its own module, so a component can mark its controls without
 * loading html-to-image.
 */

/**
 * Marks a control inside a PNG export's target that the picture leaves out
 * (a part's Edit and Delete, a form, Amr's draft card): spread it on the
 * element, `<div {...EXPORT_SKIP}>`. Everything under it goes too.
 */
export const EXPORT_SKIP = { "data-export-skip": "" } as const;

/** What a closed section holds, its title aside. */
const isShut = (el: Element) =>
  el.parentElement?.tagName === "DETAILS" &&
  !el.parentElement.hasAttribute("open") &&
  el.tagName !== "SUMMARY";

/**
 * html-to-image's filter: false for an element marked with EXPORT_SKIP and for
 * what a closed section holds (Firefox drew it over the rest of the picture),
 * true for the rest.
 */
export function keepInExport(node: Node): boolean {
  return !(node instanceof Element && (node.hasAttribute("data-export-skip") || isShut(node)));
}

/** A 1×1 transparent GIF, drawn in place of a picture html-to-image couldn't fetch. */
export const BLANK_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
