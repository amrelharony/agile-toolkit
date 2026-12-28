/**
 * What the visitor does on the page that Amr and his friends have something to say to:
 * a button pressed three times, a box ticked, a slider let go of, a list deleted. Heard
 * from the document, so no tool has to know about it, and told to whoever listens with
 * the part of the page it happened on.
 *
 * Nothing here looks at the page's words except a control's own name, and nothing is kept.
 */

import { CONTROL_SELECTOR } from "../../mascot-nudge";
import type { Occasion } from "./acts";

export interface Point {
  x: number;
  y: number;
}

export interface OccasionHooks {
  /**
   * Something happened: `el` is the part it happened on. What was pressed may be gone by
   * then, so `where` says where it was, and where the mouse is.
   */
  on(
    occasion: Occasion,
    el: Element | null,
    where: { at: Point | null; mouse: Point | null }
  ): void;
  /** Whether anybody would come at all, asked before anything is looked at. */
  open(): boolean;
}

/** What he and his friends are made of isn't the page. */
const HIS =
  "[data-amr-button],[data-amr-stage],[data-amr-outing],[data-agent-sheet-root],[data-amr-bubble]";
/** So many presses of one button in so short a time are impatience. */
const PRESSES = { n: 3, ms: 1600 } as const;
/** The page has done what a press asked of it by then. */
const SETTLE_MS = 420;
/** The cursor has rested on a button for so long without pressing it. */
const HOVER_MS = 1400;
/** This many screens in one go, and it's a race. */
const FAST = { screens: 2.2, ms: 900 } as const;
const SCROLL_ENDS_MS = 260;

/** What a control's name says it does, the first that fits. */
const SAYS: ReadonlyArray<readonly [RegExp, Occasion]> = [
  [/\b(copy|duplicate)\b/i, "copy"],
  [/\b(delete|remove|discard)\b/i, "delete"],
  [/\barchive\b/i, "archive"],
  [/\b(clear|reset|start over)\b/i, "clear"],
  [/\bfavou?rites?\b/i, "favorite"],
  [/\b(share|invite)\b/i, "invite"],
  [/\bimport\b/i, "import"],
  [/\b(save|download|export)\b/i, "save"],
  [/\bcompare\b/i, "compare"],
  [/\b(sample|example|demo)\b/i, "demo"],
  [/\b(add|new|create)\b/i, "added"],
  [/^(close|dismiss|cancel)\b/i, "close"],
  [/\b(undo|fix|restore)\b/i, "fixed"],
];

/** A control's own name, short. */
const nameOf = (el: Element): string =>
  (el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "")
    .trim()
    .slice(0, 60);

/** What a press on this control was, as far as can be told before it's done anything. */
export function occasionOf(el: Element): Occasion {
  const role = el.getAttribute("role");
  if (role === "tab" || role === "radio") return "tab";
  if (role === "switch")
    return el.getAttribute("aria-checked") === "true" ? "toggle-off" : "toggle-on";
  if (el.hasAttribute("aria-haspopup") && el.getAttribute("aria-haspopup") !== "dialog")
    return el.getAttribute("aria-expanded") === "true" ? "menu-close" : "menu-open";
  if (el.hasAttribute("aria-expanded") || el.tagName === "SUMMARY") {
    const open =
      el.tagName === "SUMMARY"
        ? (el.parentElement as HTMLDetailsElement | null)?.open
        : el.getAttribute("aria-expanded") === "true";
    return open ? "close" : "open";
  }
  const name = nameOf(el);
  return SAYS.find(([re]) => re.test(name))?.[1] ?? "press";
}

const isCheckbox = (el: Element): boolean =>
  el.getAttribute("role") === "checkbox" || (el as HTMLInputElement).type === "checkbox";
const isSlider = (el: Element): boolean =>
  el.getAttribute("role") === "slider" || (el as HTMLInputElement).type === "range";

/** The knob of the site's own slider that's pressed, on itself or on its track. */
function knobOf(target: EventTarget | null): Element | null {
  let el = target instanceof Element ? target : null;
  if (el?.closest("[role='slider']")) return el.closest("[role='slider']");
  // The track and the filled part of it are marked like the whole slider, and hold no knob.
  const WHOLE = "span[data-orientation]";
  for (el = el?.closest(WHOLE) ?? null; el; el = el.parentElement?.closest(WHOLE) ?? null) {
    const knob = el.querySelector("[role='slider']");
    if (knob) return knob;
  }
  return null;
}
/** What only follows from a field left empty: the browser takes the visitor there. */
const FOLLOWS: ReadonlySet<Occasion> = new Set<Occasion>(["focus", "search", "private"]);

/** Whether a link leads off this page: whoever came out to it would be left behind. */
function leaves(el: Element): boolean {
  const link = el.closest<HTMLAnchorElement>("a[href]");
  if (!link) return false;
  if (link.target && link.target !== "_self") return true;
  const here = window.location;
  return (
    link.origin !== here.origin || link.pathname !== here.pathname || link.search !== here.search
  );
}

/** Listen. Returns the end of it. */
export function installOccasions(hooks: OccasionHooks): () => void {
  let settle: ReturnType<typeof setTimeout> | undefined;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let scrolled: ReturnType<typeof setTimeout> | undefined;
  let run: { from: number; at: number } | null = null;
  let presses: { el: Element; at: number[] } | null = null;
  /** Something is held down: a row on its way, a slider. */
  let held = false;
  let over: Element | null = null;
  let slid = false;
  /** The site's own slider tells nobody: what it stood at when it was taken hold of. */
  let knob: { el: Element; at: string | null } | null = null;
  let next: Occasion | null = null;
  let mouse: Point | null = null;
  /** Where the last thing was that something happened on: it may be gone when it's told. */
  let at: Point | null = null;

  const follow = (e: PointerEvent) => {
    mouse = e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : null;
  };
  const tell = (occasion: Occasion, el: Element | null) => hooks.on(occasion, el, { at, mouse });
  const control = (target: EventTarget | null): Element | null => {
    const el = target instanceof Element ? target.closest(CONTROL_SELECTOR) : null;
    return el && !el.closest(HIS) ? el : null;
  };
  const count = (selector: string): number => document.querySelectorAll(selector).length;
  const TOAST = "[data-sonner-toast]";
  const DIALOG = "[role='dialog'][data-state='open'],[role='alertdialog'][data-state='open']";
  /** What was up when it was pressed; the rest came of it. */
  let before = { toasts: 0, dialogs: 0, path: "" };

  /** Once the page has settled: what came of it counts for more than the press itself. */
  const later = (occasion: Occasion, el: Element | null) => {
    if (settle !== undefined && next === "box-empty" && FOLLOWS.has(occasion)) return;
    next = occasion;
    const r = el?.getBoundingClientRect();
    at = r ? { x: r.left + r.width / 2, y: r.top } : null;
    // A field that takes the focus as its dialog opens is still the press that opened it.
    if (settle === undefined)
      before = { toasts: count(TOAST), dialogs: count(DIALOG), path: location.pathname };
    clearTimeout(settle);
    settle = setTimeout(() => {
      settle = undefined;
      if (location.pathname !== before.path) return;
      const dialogs = count(DIALOG) - before.dialogs;
      if (dialogs < 0) return tell("dialog-close", null);
      if (dialogs > 0) return tell("open", Array.from(document.querySelectorAll(DIALOG)).pop()!);
      if (count(TOAST) > before.toasts) {
        const last = Array.from(document.querySelectorAll(TOAST)).pop()!;
        const type = last.getAttribute("data-type");
        const said =
          type === "error"
            ? "error"
            : occasion === "press"
              ? type === "success"
                ? "good"
                : "message"
              : occasion;
        return tell(said, said === occasion && el?.isConnected ? el : last);
      }
      // What was pressed is gone, with whatever was on it.
      tell(occasion, el?.isConnected ? el : null);
    }, SETTLE_MS);
  };

  const onClick = (e: Event) => {
    clearTimeout(rest);
    if (!hooks.open()) return;
    const el = control(e.target);
    if (!el || isSlider(el) || leaves(el)) return;
    // Greyed out and still to be pressed: nothing comes of it.
    const off = el.closest("[aria-disabled='true']");
    if (off) return later("disabled", off);
    if (isCheckbox(el)) {
      const on = el.getAttribute("aria-checked") ?? String((el as HTMLInputElement).checked);
      // A native box has changed by now, one of the site's own hasn't.
      const ticked = el.tagName === "INPUT" ? on === "true" : on !== "true";
      return later(ticked ? "tick" : "press", el);
    }
    const now = e.timeStamp;
    if (presses?.el !== el) presses = { el, at: [] };
    presses.at = [...presses.at.filter((t) => now - t < PRESSES.ms), now];
    later(presses.at.length >= PRESSES.n ? "presses" : occasionOf(el), el);
  };
  const onUp = () => {
    held = false;
    const was = knob;
    knob = null;
    if (was?.el.isConnected && was.el.getAttribute("aria-valuenow") !== was.at && hooks.open())
      later("slide-end", was.el);
  };
  const onDown = (e: PointerEvent) => {
    clearTimeout(rest);
    follow(e);
    held = true;
    const el = knobOf(e.target);
    knob = el && { el, at: el.getAttribute("aria-valuenow") };
    const off =
      e.target instanceof Element
        ? e.target.closest("button:disabled,[aria-disabled='true']")
        : null;
    if (off && !off.closest(HIS) && hooks.open()) later("disabled", off);
  };
  const onInput = (e: Event) => {
    if (e.target instanceof Element && isSlider(e.target)) slid = true;
  };
  const onChange = (e: Event) => {
    if (!slid || !(e.target instanceof Element) || !isSlider(e.target)) return;
    slid = false;
    if (hooks.open()) later("slide-end", e.target);
  };
  const onInvalid = (e: Event) => {
    if (hooks.open()) later("box-empty", e.target as Element);
  };
  const onFocus = (e: FocusEvent) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || el.closest(HIS))
      return;
    if (!hooks.open()) return;
    if (el.type === "password") return later("private", el);
    if (el.type === "search" || /search|find/i.test(el.placeholder)) return later("search", el);
    if (el.type === "text" || el.tagName === "TEXTAREA") later("focus", el);
  };
  const onOver = (e: PointerEvent) => {
    follow(e);
    if (e.pointerType !== "mouse") return;
    const el = control(e.target);
    if (el === over) return;
    over = el;
    clearTimeout(rest);
    if (!el || e.buttons) return;
    rest = setTimeout(() => {
      if (over === el && el.isConnected && hooks.open()) tell("hover", el);
    }, HOVER_MS);
  };
  const onScroll = () => {
    clearTimeout(rest);
    const now = performance.now();
    run ??= { from: window.scrollY, at: now };
    clearTimeout(scrolled);
    scrolled = setTimeout(() => {
      const [far, ms] = [
        Math.abs(window.scrollY - run!.from),
        performance.now() - run!.at - SCROLL_ENDS_MS,
      ];
      run = null;
      if (far < window.innerHeight * 0.8 || held || !hooks.open()) return;
      const fast =
        far > window.innerHeight * FAST.screens &&
        far / ms > (window.innerHeight * FAST.screens) / FAST.ms;
      at = null;
      tell(fast ? "scroll-fast" : "scroll", null);
    }, SCROLL_ENDS_MS);
  };

  document.addEventListener("click", onClick, true);
  document.addEventListener("pointerdown", onDown, { capture: true, passive: true });
  document.addEventListener("pointerup", onUp, { capture: true, passive: true });
  document.addEventListener("pointercancel", onUp, { capture: true, passive: true });
  document.addEventListener("input", onInput, true);
  document.addEventListener("change", onChange, true);
  document.addEventListener("invalid", onInvalid, true);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("pointerover", onOver, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    [settle, rest, scrolled].forEach(clearTimeout);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("pointerup", onUp, true);
    document.removeEventListener("pointercancel", onUp, true);
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("change", onChange, true);
    document.removeEventListener("invalid", onInvalid, true);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("pointerover", onOver);
    window.removeEventListener("scroll", onScroll);
  };
}
