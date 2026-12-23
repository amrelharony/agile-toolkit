import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { ResizeHandle } from "../use-canvas-store";

/**
 * Text boxes as tall as their text.
 *
 * A text box draws at least its saved height (`minHeight: h`) and grows
 * past it with its text, but the board read only the saved `h`: the
 * selection's handles, a connector's anchors, snapping, the marquee and
 * the culling of what's off screen all used a box that ended mid-text.
 * Now the box takes its measured height as `h` after a change made here
 * that can move its foot: an edit of its text, a new size, font or
 * weight from the bar, or a resize (its width). A height the resize
 * pulled on purpose stays, as long as it holds the text.
 *
 * Only the person who made the change writes the height, once, after it
 * shows: a change that came from a peer is never measured here, or two
 * screens whose fonts set the text a pixel apart would write it back and
 * forth for ever. So the change's own write asks (`askTextHeight`) for
 * the version it made, and the box answers only while it still shows that
 * version (`takeTextHeightAsk`): a peer's newer version, or an undo, says
 * no. While the text is being typed in nothing is written (the editor
 * scrolls inside the box); its commit asks once. Text boxes this screen
 * lands or rewrites in one go (an AI rewrite, a template, a paste or a
 * duplicate) ask too (`askTextHeights`). A copy (a paste, a duplicate, a
 * template the team saved) only ever grows: it keeps its source's height,
 * room under its text included, unless its text runs past it here. One
 * already on the board that no change made here has touched keeps the
 * height it has: measured as a board opens, before it has caught up with
 * the room, its write could put back a peer's newer text.
 */

/** A height that differs by less than this is the same height (rounding). */
export const TEXT_HEIGHT_STEP = 1;

/** Object fields whose change can move a text box's foot. */
const MOVES_THE_FOOT = [
  "content",
  "fontSize",
  "fontFamily",
  "fontWeight",
  "w",
  "autoWidth",
] as const;

/** Whether `patch` changes something that sets a text box's height. */
export function changesTextHeight(patch: Partial<WhiteboardObject>): boolean {
  return MOVES_THE_FOOT.some((key) => key in patch);
}

/**
 * How a text box takes the height it measures: `fit`, its text's height,
 * growing or shrinking (a change to what it says or how it's set); `grow`,
 * only when its text runs past its height (a copy, which keeps its
 * source's room under the text).
 */
export type TextHeightFit = "fit" | "grow";

/** Text box id → the version a change made here asked for its height at, and how it takes it. */
const asked = new Map<string, { version: number; fit: TextHeightFit }>();

/** A change made here wrote `version` of text box `id`: measure it once that shows. */
export function askTextHeight(id: string, version: number, fit: TextHeightFit = "fit"): void {
  asked.set(id, { version, fit });
}

/**
 * `objects` as a change made here is about to write them (an AI rewrite,
 * a template, a paste): each text box among them measures its height
 * once that version shows, and takes it as `fit` says. Others are passed
 * over.
 */
export function askTextHeights(
  objects: readonly WhiteboardObject[],
  fit: TextHeightFit = "fit"
): void {
  for (const o of objects) if (o.type === "text") askTextHeight(o.id, o.version, fit);
}

/**
 * Whether text box `id`, now showing `version`, should write its measured
 * height, and how it takes it: once, for the version a change made here
 * asked for; null otherwise. Any newer version (a peer's change, an undo)
 * drops the ask unanswered.
 */
export function takeTextHeightAsk(id: string, version: number): TextHeightFit | null {
  const want = asked.get(id);
  if (want === undefined || version < want.version) return null;
  asked.delete(id);
  return version === want.version ? want.fit : null;
}

/**
 * The height a text box `h` tall whose text takes `natural` writes, as
 * `fit` says, or null when it keeps the one it has.
 */
export function measuredTextHeight(h: number, natural: number, fit: TextHeightFit): number | null {
  if (fit === "grow" && natural <= h) return null;
  return Math.abs(natural - h) >= TEXT_HEIGHT_STEP ? natural : null;
}

/**
 * The height `el` (a text box) takes for its text alone, at `width` if
 * given (a resize's, before it shows), else its own: its min-height is
 * lifted for the measure and put back. Null when it isn't laid out (no
 * layout, display none).
 */
export function naturalTextHeight(el: HTMLElement, width?: number): number | null {
  const { minHeight, width: ownWidth } = el.style;
  el.style.minHeight = "0px";
  if (width !== undefined) el.style.width = `${width}px`;
  const h = el.offsetHeight;
  el.style.minHeight = minHeight;
  if (width !== undefined) el.style.width = ownWidth;
  return h > 0 ? h : null;
}

/**
 * A resize's end: the text boxes it resized (`initial`, each one's rect as
 * the resize began) whose `h` changes, as their updates, measured in
 * `root` (the board) at the width the resize left them. A box only made
 * wider or narrower takes its text's height, growing or shrinking. One
 * whose height was pulled keeps that height, room under its text
 * included, unless its text runs past it: then it grows to hold the text,
 * never ending shorter than what it says. A box that isn't drawn or laid
 * out, or is locked, is left as it is. The resize's own step covers these
 * writes: its undo puts the old box back whole.
 *
 * An edge's n or s pulls the height. A corner moves both sides, and a
 * finger widening a box by one (a short text box on touch has only its
 * corners) drifts a few px up or down as it goes: a corner pulls the
 * height only when it went at least half as far up or down as across.
 *
 * `handle` is the one the resize pulled. From the top (n, nw, ne) the
 * foot is what held still, so a box whose top was pulled down into its
 * text grows back up, but never past where its top began: a fitted box
 * ends as it began, as one whose foot was pushed up into it does. A top
 * pulled up stays where the finger left it, and the box grows down.
 */
export function resizedTextHeights(
  objects: readonly WhiteboardObject[],
  initial: Readonly<Record<string, Rect>>,
  handle: ResizeHandle,
  root: ParentNode | null,
  now: string
): WhiteboardObject[] {
  const resized = new Map(Object.entries(initial));
  if (!root || resized.size === 0) return [];
  const drawn = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>('[data-canvas-object-kind="text"]').forEach((el) => {
    const id = el.dataset.canvasObjectId;
    if (id && resized.has(id)) drawn.set(id, el);
  });
  const corner = handle.length === 2;
  const fromTop = handle.includes("n");
  const out: WhiteboardObject[] = [];
  for (const o of objects) {
    const was = resized.get(o.id);
    if (o.type !== "text" || o.locked || !was) continue;
    const el = drawn.get(o.id);
    const natural = el ? naturalTextHeight(el, Math.abs(o.w)) : null;
    if (natural === null) continue;
    const dh = Math.abs(o.h - was.h);
    const pulled = dh >= TEXT_HEIGHT_STEP && (!corner || dh * 2 >= Math.abs(o.w - was.w));
    const h = pulled ? Math.max(o.h, natural) : natural;
    if (Math.abs(h - o.h) < TEXT_HEIGHT_STEP) continue;
    let y = o.y;
    if (pulled && fromTop) {
      // Back at its first height and foot, it's back at its first y
      // exactly, not a float's rounding off it: a resize that changed
      // nothing is seen as one (GestureStep.dropIfUnchanged). Else it
      // grows back up only as far as its top was pulled into the text:
      // never above where the finger left it, nor above where it began
      // unless the finger took it there. A box saved shorter than its
      // text (from before boxes measured it, or a peer's) has its foot
      // mid-text, and growing up from there would lift it past its start.
      const foot = o.y + o.h;
      y =
        h === was.h && Math.abs(foot - (was.y + was.h)) < 1e-6
          ? was.y
          : Math.min(o.y, Math.max(was.y, foot - h));
    }
    out.push({ ...o, y, h, version: o.version + 1, updatedAt: now });
  }
  return out;
}

/** Forget every ask (tests). */
export function resetTextHeightAsksForTest(): void {
  asked.clear();
}
