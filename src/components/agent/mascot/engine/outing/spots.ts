/**
 * What of the page Amr could sit on, hang from or hide behind right now: the parts of it
 * that are on the screen (its buttons, cards, fields, sliders …) and the places that are
 * taken: words, pictures, controls. A figure may stand in front of blank paper only, so
 * what the visitor reads and presses stays free.
 *
 * The page is read once for each outing, in one go, when nobody is doing anything; the
 * geometry (place.ts) then works on these plain boxes alone.
 */

import { CONTROL_SELECTOR, shownControl } from "../../mascot-nudge";

/** A box of the screen, px. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What a part of the page is to him. */
export type PartKind =
  | "button"
  | "primary"
  | "round"
  | "plus"
  | "disabled"
  | "star"
  | "card"
  | "header"
  | "dialog"
  | "toast"
  | "field"
  | "textarea"
  | "search"
  | "select"
  | "tabs"
  | "chips"
  | "toggle"
  | "checkbox"
  | "slider"
  | "progress"
  | "timer"
  | "chart"
  | "table"
  | "foldout"
  | "tooltip"
  | "badge"
  | "link"
  | "image"
  | "sidebar"
  | "bottom";

export interface Part {
  kind: PartKind;
  rect: Rect;
  /** Pinned to the screen: it stays while the page scrolls. */
  fixed: boolean;
  el: Element | null;
}

/** What a figure would cover, and how much that matters. */
export interface Taken extends Rect {
  /** The control this is, or is part of, where it is one. */
  of?: Element | null;
}

export interface PageView {
  w: number;
  h: number;
  /** Where the page itself starts: right of the app's rail, below the header. */
  left: number;
  top: number;
  parts: Part[];
  taken: Taken[];
}

const MEDIA = "img,svg,canvas,video,iframe,picture,[role='img'],[data-plot]";
/** What opens over the page and leaves the rest of it to be used: a menu, a popover, a hint. */
const POPPER = "[data-radix-popper-content-wrapper]";
/** Never part of the page: himself, his friends, his panel, his bubble. */
const HIS =
  "[data-amr-button],[data-amr-stage],[data-amr-outing],[data-agent-sheet-root],[data-amr-bubble]";
/** Wider than this, a box of the page's is one he can stand on. */
const CARD_MIN = { w: 110, h: 30 } as const;
/** Smaller than this it's a round button to him, whatever its shape. */
const ROUND_MAX = 58;

export const rectOf = (r: DOMRect | Rect): Rect => ({
  left: r.left,
  top: r.top,
  right: r.right,
  bottom: r.bottom,
});
export const widthOf = (r: Rect): number => r.right - r.left;
export const heightOf = (r: Rect): number => r.bottom - r.top;
export const touches = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const words = (el: Element): string =>
  `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""} ${el.textContent ?? ""}`
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

/** Drawn by themselves; every other control is only one to him with a line or a colour round it. */
const DRAWN = new Set<PartKind>(["checkbox", "toggle", "slider"]);

/** What a control is to him. */
export function kindOfControl(el: Element, r: Rect): PartKind {
  const role = el.getAttribute("role");
  const tag = el.tagName;
  const said = words(el);
  if (role === "switch") return "toggle";
  if (role === "checkbox" || (tag === "INPUT" && (el as HTMLInputElement).type === "checkbox"))
    return "checkbox";
  if (role === "slider" || (tag === "INPUT" && (el as HTMLInputElement).type === "range"))
    return "slider";
  if (role === "tab" || role === "radio") return "tabs";
  if (tag === "TEXTAREA") return "textarea";
  if (tag === "SELECT" || role === "combobox" || el.getAttribute("aria-haspopup") === "listbox")
    return "select";
  if (tag === "INPUT") {
    const input = el as HTMLInputElement;
    return input.type === "search" || /search|find/i.test(`${input.placeholder} ${said}`)
      ? "search"
      : "field";
  }
  if (tag === "SUMMARY" || (el.hasAttribute("aria-expanded") && widthOf(r) > 240)) return "foldout";
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true")
    return "disabled";
  if (/\bfavou?rites?\b/i.test(said)) return "star";
  if (/^search\b/i.test(said)) return "search";
  if (widthOf(r) <= ROUND_MAX && heightOf(r) <= ROUND_MAX)
    return /^(\+|add|zoom in|increase|more)\b/i.test(said) ? "plus" : "round";
  const variant = el.getAttribute("data-variant");
  if (variant === "default" || variant === "primary" || variant === "destructive") return "primary";
  return "button";
}

/** No colour at all (black is one: only a fourth number of 0 is none). */
const clear = (c: string): boolean =>
  c === "" || c === "transparent" || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0%?\s*\)$/.test(c);

/** Whether a box is drawn there: a line round it, a ground of its own, a shadow. */
function drawn(style: CSSStyleDeclaration): boolean {
  if (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none")
    if (!clear(style.borderTopColor)) return true;
  if (style.boxShadow !== "none" && style.boxShadow !== "") return true;
  return !clear(style.backgroundColor);
}

/** A foldout's top is often drawn by the box it's in: the same edge, on the same place. */
function framed(el: Element, r: Rect): boolean {
  const box = el.parentElement;
  if (!box) return false;
  const b = box.getBoundingClientRect();
  const same = [b.left - r.left, b.top - r.top, b.right - r.right].every((d) => Math.abs(d) < 3);
  return same && drawn(getComputedStyle(box));
}

const WRITTEN = "textarea,input:not([type]),".concat(
  ["text", "search", "email", "url", "tel", "password", "number", "date", "time"]
    .map((type) => `input[type='${type}']`)
    .join()
);
/** What a field says, or where its first letter goes: no words of the page's, and to be read all the same. */
function writing(el: Element, r: Rect): Rect | null {
  if (!el.matches(WRITTEN)) return null;
  const field = el as HTMLInputElement | HTMLTextAreaElement;
  const s = getComputedStyle(field);
  const px = (v: string) => parseFloat(v) || 0;
  const size = px(s.fontSize) || 16;
  const line = px(s.lineHeight) || size * 1.4;
  const [left, right] = [r.left + px(s.paddingLeft), r.right - px(s.paddingRight)];
  const long = (words: string) => Math.max(24, words.length * size * 0.56);
  const rows = (field.value || field.placeholder || "").split("\n");
  const wide = Math.max(...rows.map(long));
  const whole = s.direction === "rtl" || /^(center|right|end)$/.test(s.textAlign);
  const end = whole ? right : Math.min(right, left + wide);
  if (field.tagName === "INPUT") {
    const mid = (r.top + r.bottom) / 2;
    return { left, right: end, top: mid - line / 2, bottom: mid + line / 2 };
  }
  const deep = rows.reduce((n, l) => n + Math.ceil(long(l) / Math.max(1, right - left)), 0);
  const top = r.top + px(s.paddingTop);
  return { left, right: end, top, bottom: Math.min(r.bottom, top + deep * line) };
}

/** Whether an element, or anything it's in, is pinned to the screen. */
export function isFixed(el: Element | null): boolean {
  for (let at = el; at && at !== document.body; at = at.parentElement) {
    const p = getComputedStyle(at).position;
    if (p === "fixed" || p === "sticky") return true;
  }
  return false;
}

/** Whether what's seen at a point is this element or something in it. */
function seenAt(el: Element, x: number, y: number): boolean {
  if (!document.elementsFromPoint || getComputedStyle(el).pointerEvents === "none") return true;
  const on = document.elementsFromPoint(x, y).find((e) => !e.closest(HIS));
  return !!on && el.contains(on);
}

/** What there is to see of what's inside an element: not what a box it's in cuts off (a closed
 *  foldout's words, a list scrolled on). Worked out once for each element. */
function looking(screen: Rect): (el: Element | null) => Rect {
  const known = new Map<Element, Rect>();
  const through = (el: Element | null): Rect => {
    if (!el || el === document.body || el === document.documentElement) return screen;
    let r = known.get(el);
    if (r) return r;
    const s = getComputedStyle(el);
    r = s.position === "fixed" ? screen : through(el.parentElement);
    const shut = el.parentElement?.matches("details:not([open])") && el.tagName !== "SUMMARY";
    if (shut || s.opacity === "0") r = NOTHING;
    else if (cuts(s.overflowX) || cuts(s.overflowY))
      r = shared(r, rectOf(el.getBoundingClientRect()));
    known.set(el, r);
    return r;
  };
  return through;
}
const NOTHING: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
const cuts = (overflow: string): boolean => /^(hidden|clip|auto|scroll)$/.test(overflow);
const shared = (a: Rect, b: Rect): Rect => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});
const isSeen = (r: Rect): boolean => widthOf(r) > 1 && heightOf(r) > 1;

/** The words on the screen, line by line. */
function textBoxes(root: Element, through: (el: Element | null) => Rect, out: Taken[]): void {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const seen = new Map<Element, boolean>();
  let n = 0;
  for (let node = walk.nextNode(); node && n < 6000; node = walk.nextNode(), n++) {
    const parent = node.parentElement;
    if (!parent || !node.nodeValue?.trim()) continue;
    let on = seen.get(parent);
    if (on === undefined) {
      const r = rectOf(parent.getBoundingClientRect());
      on = isSeen(r) && isSeen(shared(r, through(parent))) && !parent.closest(HIS);
      if (on) on = getComputedStyle(parent).visibility !== "hidden";
      seen.set(parent, on);
    }
    if (!on) continue;
    const view = through(parent);
    range.selectNodeContents(node);
    const of = parent.closest(CONTROL_SELECTOR);
    for (const box of Array.from(range.getClientRects())) {
      const r = shared(rectOf(box), view);
      if (isSeen(r)) out.push({ ...r, of });
    }
  }
}

/** The dialog that's open over the page, if one is; the uppermost of several. */
export const openDialog = (doc: Document = document): Element | undefined =>
  Array.from(doc.querySelectorAll("[role='dialog'],[role='alertdialog']"))
    .filter(
      (el) =>
        !el.closest(`${HIS},${POPPER}`) &&
        el.getAttribute("data-state") !== "closed" &&
        widthOf(rectOf(el.getBoundingClientRect())) > 160
    )
    .pop();

/** Read the page: what's on the screen of it, and what of that is taken. */
export function readPage(doc: Document = document): PageView {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const screen: Rect = { left: 0, top: 0, right: w, bottom: h };
  const main = doc.querySelector("main") ?? doc.body;
  const taken: Taken[] = [];
  const parts: Part[] = [];
  let [left, top] = [0, 0];

  // The bars that stay: the header he can hang from, the rail beside the page.
  doc.querySelectorAll("header, [role='banner'], aside, nav").forEach((el) => {
    if (main.contains(el) || el.closest(HIS)) return;
    const r = rectOf(el.getBoundingClientRect());
    if (widthOf(r) < 8 || heightOf(r) < 8 || !touches(r, screen) || !isFixed(el)) return;
    taken.push(r);
    if (widthOf(r) > w * 0.6 && r.top <= 4 && heightOf(r) < h * 0.4) {
      if (r.bottom > top) {
        top = r.bottom;
        parts.push({ kind: "header", rect: r, fixed: true, el });
      }
    } else if (heightOf(r) > h * 0.6 && r.left <= 4 && widthOf(r) < w * 0.4) {
      left = Math.max(left, r.right);
    }
  });
  if (left > 0)
    parts.push({
      kind: "sidebar",
      rect: { left: 0, top, right: left, bottom: h },
      fixed: true,
      el: null,
    });

  // An open dialog is the whole page while it's there: the last one, over the others.
  const dialog = openDialog(doc);
  const root = dialog ?? main;
  // What may be used is in there; what mustn't be covered is wherever it stands on the screen.
  const poppers = Array.from(doc.querySelectorAll(POPPER)).filter((el) => !el.closest(HIS));
  const everything = [dialog ?? doc.querySelector(".toolkit-shell") ?? doc.body, ...poppers];
  const all = (selector: string) =>
    everything.flatMap((el) => Array.from(el.querySelectorAll(selector)));
  if (dialog)
    parts.push({
      kind: "dialog",
      rect: rectOf(dialog.getBoundingClientRect()),
      fixed: true,
      el: dialog,
    });

  doc.querySelectorAll("[data-sonner-toast]").forEach((el) => {
    const r = rectOf(el.getBoundingClientRect());
    if (!touches(r, screen) || widthOf(r) < 80) return;
    parts.push({ kind: "toast", rect: r, fixed: true, el });
    taken.push(r);
  });

  poppers.forEach((wrap) => {
    const el = wrap.firstElementChild ?? wrap;
    const r = rectOf(el.getBoundingClientRect());
    if (!touches(r, screen) || widthOf(r) < 8) return;
    taken.push(r);
    if (el.getAttribute("role") === "dialog" && widthOf(r) > 160)
      parts.push({ kind: "dialog", rect: r, fixed: true, el });
  });

  const fixed = new Map<Element, boolean>();
  const pinned = (el: Element): boolean => {
    let is = fixed.get(el);
    if (is === undefined) fixed.set(el, (is = !!dialog || isFixed(el)));
    return is;
  };
  const through = looking(screen);
  const visible = (el: Element, r: Rect): boolean => {
    if (widthOf(r) < 4 || heightOf(r) < 4 || !touches(r, screen)) return false;
    if (!isSeen(shared(r, through(el)))) return false;
    return getComputedStyle(el).visibility !== "hidden";
  };
  /** Nothing but the screen's own end cuts it off: its edges are where they seem to be. */
  const entire = (el: Element, r: Rect): boolean => {
    const [all, some] = [shared(r, screen), shared(r, through(el.parentElement))];
    return sameBox(all, some);
  };
  /** The box that's in the way: all of it, or what a box it's in leaves of it. */
  const leftOf = (el: Element, r: Rect): Rect => (entire(el, r) ? r : shared(r, through(el)));

  all(CONTROL_SELECTOR).forEach((control) => {
    if (control.closest(HIS)) return;
    // A colour or a pill to choose from is its label; the box to tick isn't to be seen.
    const el = shownControl(control);
    const r = rectOf(el.getBoundingClientRect());
    if (!visible(el, r)) return;
    taken.push({ ...leftOf(el, r), of: control });
    const words = writing(el, r);
    if (words) taken.push({ ...shared(words, leftOf(el, r)), of: el });
    if (el !== control || !root.contains(el) || !entire(el, r)) return;
    const s = getComputedStyle(el);
    const kind = kindOfControl(el, r);
    // Words and nothing round them, a link or a card's name that can be pressed: no edge to use.
    const edge = drawn(s) || (kind === "foldout" && framed(el, r));
    if (!edge && (el.tagName === "A" || !DRAWN.has(kind))) {
      if (widthOf(r) > 60 && heightOf(r) < 34 && !words)
        parts.push({ kind: "link", rect: r, fixed: pinned(el), el });
      return;
    }
    // A card that is a link as a whole is a card to him.
    const big = widthOf(r) > 150 && heightOf(r) > 70 && !["textarea", "slider"].includes(kind);
    parts.push({ kind: big ? "card" : kind, rect: r, fixed: pinned(el), el });
  });

  root.querySelectorAll("[role='progressbar'],progress,[role='meter']").forEach((el) => {
    const r = rectOf(el.getBoundingClientRect());
    if (!visible(el, r) || widthOf(r) < 60) return;
    taken.push(leftOf(el, r));
    if (entire(el, r)) parts.push({ kind: "progress", rect: r, fixed: pinned(el), el });
  });
  root.querySelectorAll("[role='timer']").forEach((el) => {
    const r = rectOf(el.getBoundingClientRect());
    if (visible(el, r) && entire(el, r))
      parts.push({ kind: "timer", rect: r, fixed: pinned(el), el });
  });
  root.querySelectorAll("[role='tooltip']").forEach((el) => {
    const r = rectOf(el.getBoundingClientRect());
    if (visible(el, r)) parts.push({ kind: "tooltip", rect: r, fixed: true, el });
  });

  all(MEDIA).forEach((el) => {
    if (el.closest(HIS) || el.parentElement?.closest("svg")) return;
    const r = rectOf(el.getBoundingClientRect());
    if (!visible(el, r) || (widthOf(r) > w * 0.95 && heightOf(r) > h * 0.95)) return;
    taken.push({ ...leftOf(el, r), of: el.closest(CONTROL_SELECTOR) });
    if (widthOf(r) < 120 || heightOf(r) < 80 || !root.contains(el) || !entire(el, r)) return;
    const chart =
      el.tagName === "CANVAS" ||
      el.hasAttribute("data-plot") ||
      (el.tagName === "svg" && !!el.querySelector("path,rect,line"));
    parts.push({ kind: chart ? "chart" : "image", rect: r, fixed: pinned(el), el });
  });

  // The boxes the page is made of: cards, bars, tables.
  let looked = 0;
  root
    .querySelectorAll("section,article,aside,div,ul,ol,li,form,fieldset,table,details,figure")
    .forEach((el) => {
      if (looked > 1500 || el.closest(HIS)) return;
      const r = rectOf(el.getBoundingClientRect());
      if (widthOf(r) < CARD_MIN.w || heightOf(r) < CARD_MIN.h || !touches(r, screen)) return;
      looked++;
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || !drawn(s)) return;
      if (!isSeen(shared(r, through(el))) || !entire(el, r)) return;
      // As wide as the page with no line round it, it's the page's own ground.
      if (widthOf(r) > w - left - 4 && parseFloat(s.borderLeftWidth) === 0) return;
      if (parts.some((p) => p.el !== el && sameBox(p.rect, r))) return;
      const role = el.getAttribute("role");
      parts.push({
        kind:
          role === "tablist" || role === "radiogroup"
            ? "tabs"
            : el.tagName === "TABLE"
              ? "table"
              : "card",
        rect: r,
        fixed: pinned(el),
        el,
      });
    });

  everything.forEach((el) => textBoxes(el, through, taken));
  if (dialog)
    return {
      w,
      h,
      left: 0,
      top: 0,
      parts: parts.filter(
        (p) => p.kind === "toast" || p.kind === "dialog" || dialog.contains(p.el)
      ),
      taken,
    };
  parts.push({
    kind: "bottom",
    rect: { left, top: h, right: w, bottom: h + 40 },
    fixed: true,
    el: null,
  });
  return { w, h, left, top, parts, taken };
}

const sameBox = (a: Rect, b: Rect): boolean =>
  Math.abs(a.left - b.left) < 3 &&
  Math.abs(a.top - b.top) < 3 &&
  Math.abs(a.right - b.right) < 3 &&
  Math.abs(a.bottom - b.bottom) < 3;

/** Whether a part of the page is still where it was, and still to be seen there. */
export function stillThere(part: Part, x: number, y: number): boolean {
  if (!part.el) return true;
  if (!part.el.isConnected) return false;
  const r = part.el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  return seenAt(part.el, x, y);
}
