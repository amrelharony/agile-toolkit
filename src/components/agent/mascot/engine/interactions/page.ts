/**
 * What Amr notices on the page (docs/mascot/AMR-ART-BRIEF.md, Appendix A): a fast
 * scroll blows him about, reaching the end of the page he points back up, he
 * watches the visitor type (desktop), copying text gets a thumbs-up, a sent form
 * a fist pump (unless it answers for itself, OWN_OUTCOME), going offline and back
 * a sad face and a cheer, coming back after a while a wave, and the pointer
 * leaving the window a game of peekaboo.
 *
 * None of these were asked for, so each goes through the director's restraint.
 * The detectors are pure and exported for tests; installPageSenses wires them up.
 */

import type { MascotHold, MascotReaction } from "@/lib/agent/mascot/store";

export interface PageHooks {
  act(r: MascotReaction): void;
  hold(h: MascotHold, on: boolean): void;
  allow(name: string, cooldownMs?: number, urgent?: boolean): boolean;
  /** Phones step aside for the keyboard, so he doesn't watch typing there. */
  isPhone(): boolean;
  /** The assistant panel is open. */
  isOpen(): boolean;
  /** Where he's parked: he points up at the end of the page only from the bottom. */
  parkedTop(): boolean;
  reducedMotion: boolean;
  /** Whether an answer that's only drawn is in (engine/drawn-ready.ts). Asking fetches it. */
  ready?(r: MascotReaction): boolean;
  /** They've left the tab: fetch what he'd be caught at when they come back. */
  gone?(): void;
  /** They're back after a while: true when he and his friends are caught at something. */
  back?(): boolean;
  /** Whether he's been caught dancing today already. */
  caughtToday?(): boolean;
  /** He's just been caught at it. */
  caught?(): void;
  now?: () => number;
}

/** Faster than this (px/s) is a fast scroll. */
export const WIND_SPEED = 2500;
/** The wind dies down after this long without a fast scroll. */
const WIND_HOLD_MS = 350;
/** Typing: he keeps watching for this long after the last keystroke. */
const WATCH_HOLD_MS = 2500;
/** Away this long, he waves when the visitor comes back. */
export const AWAY_MS = 2 * 60_000;
/** The pointer has to stay out this long before he hides his eyes. */
const PEEK_DELAY_MS = 350;

/** Tracks scroll speed (px/s), smoothed so one jumpy event isn't a gust. */
export function createScrollSpeed() {
  let lastY: number | null = null;
  let lastT = 0;
  let speed = 0;
  return {
    sample(y: number, t: number): number {
      if (lastY === null || t - lastT > 1000) {
        lastY = y;
        lastT = t;
        speed = 0;
        return 0;
      }
      const dt = Math.max(t - lastT, 8);
      const v = (Math.abs(y - lastY) / dt) * 1000;
      speed = speed * 0.5 + v * 0.5;
      lastY = y;
      lastT = t;
      return speed;
    },
  };
}

/** True when the page is long enough to scroll and the visitor is at its end. */
export function atPageEnd(scrollY: number, viewH: number, docH: number): boolean {
  return docH > viewH * 1.6 && scrollY + viewH >= docH - 8;
}

function isField(t: EventTarget | null): t is HTMLElement {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName !== "INPUT") return false;
  const type = (el as HTMLInputElement).type;
  return !["checkbox", "radio", "button", "submit", "range", "color", "file"].includes(type);
}

const inPanel = (t: EventTarget | null) =>
  !!(t as HTMLElement | null)?.closest?.("[data-agent-sheet-root]");

/**
 * A form whose outcome Amr answers himself, once the server has said (the
 * guestbook's note taken in): its submit gets no fist pump before that.
 */
export const OWN_OUTCOME = "[data-mascot-outcome]";
const answersItself = (t: EventTarget | null) =>
  !!(t as HTMLElement | null)?.closest?.(OWN_OUTCOME);

export function installPageSenses(hooks: PageHooks): () => void {
  const now = hooks.now ?? (() => Date.now());
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: ReturnType<typeof setTimeout> | undefined) => {
    if (id === undefined) return;
    clearTimeout(id);
    timers.delete(id);
  };

  // Fast scroll → wind, until it settles. The end of a long page → point back up.
  const scroll = createScrollSpeed();
  let windOn = false;
  let windTimer: ReturnType<typeof setTimeout> | undefined;
  let endedOn: string | null = null;
  let scrolledDown = false;
  let lastScrollY = typeof window === "undefined" ? 0 : window.scrollY;
  // The page rushing down past him blows one way, up the other.
  let gust: "wind" | "windUp" = "wind";
  const windOff = () => {
    windOn = false;
    hooks.hold(gust, false);
  };
  const onScroll = () => {
    const y = window.scrollY;
    if (y > lastScrollY) scrolledDown = true;
    const way = y < lastScrollY ? "windUp" : "wind";
    lastScrollY = y;
    const v = scroll.sample(y, now());
    if (!hooks.reducedMotion) {
      if (!windOn && v > WIND_SPEED && hooks.allow("wind", 20_000)) {
        windOn = true;
        gust = way;
        hooks.hold(gust, true);
      } else if (windOn && way !== gust) {
        hooks.hold(gust, false);
        gust = way;
        hooks.hold(gust, true);
      }
      if (windOn && v > WIND_SPEED / 2) {
        cancel(windTimer);
        windTimer = later(windOff, WIND_HOLD_MS);
      }
    }
    const path = window.location.pathname;
    if (
      scrolledDown &&
      endedOn !== path &&
      !hooks.parkedTop() &&
      atPageEnd(y, window.innerHeight, document.documentElement.scrollHeight)
    ) {
      endedOn = path;
      if (hooks.allow("pointUp", 2 * 60_000)) later(() => hooks.act("pointUp"), 400);
    }
  };

  // Watch the action, never read what was typed. A typing glance on a phone
  // stays short so it does not compete with the keyboard or the answer.
  let undone = false;
  let watching = false;
  let watchTimer: ReturnType<typeof setTimeout> | undefined;
  const watchOff = () => {
    if (!watching) return;
    watching = false;
    hooks.hold("watching", false);
  };
  const onInput = (e: Event) => {
    const el = e.target;
    if (
      !(el instanceof HTMLElement) ||
      hooks.reducedMotion ||
      el.matches('input[type="password"], [autocomplete="one-time-code"]')
    )
      return;
    if (inPanel(el)) {
      if (isField(el) && hooks.allow("listening", 20_000)) hooks.act("attentive");
      return;
    }
    if (el.matches('input[type="checkbox"], input[type="radio"], select')) {
      if (hooks.allow("weigh", 25_000)) hooks.act("weigh");
      return;
    }
    if (el.matches('input[type="range"]')) {
      if (hooks.allow("consider", 25_000)) hooks.act("consider");
      return;
    }
    if (!isField(el)) return;
    // Only the kind of edit matters. Never inspect text or clipboard data.
    const edit = (e as InputEvent).inputType;
    const response =
      edit === "historyUndo"
        ? "rethink"
        : edit === "insertFromPaste" || edit === "historyRedo"
          ? "reread"
          : el.matches('input[type="search"], [role="searchbox"]')
            ? "scan"
            : null;
    if (response) {
      if (hooks.allow(response, 30_000)) {
        cancel(watchTimer);
        watchOff();
        // Taking something back: a moonwalk, every other time, once that's in.
        undone = response === "rethink" ? !undone : undone;
        const moonwalk = response === "rethink" && !undone && hooks.ready?.("scene:a215");
        hooks.act(moonwalk ? "scene:a215" : response);
      }
      return;
    }
    if (hooks.isPhone()) {
      if (hooks.allow("attentive", 25_000)) hooks.act("attentive");
      return;
    }
    if (!watching && hooks.allow("watching", 45_000)) {
      watching = true;
      hooks.hold("watching", true);
    }
    if (watching) {
      cancel(watchTimer);
      watchTimer = later(watchOff, WATCH_HOLD_MS);
    }
  };
  const onFocusOut = (e: FocusEvent) => {
    if (isField(e.target)) {
      cancel(watchTimer);
      watchOff();
    }
  };

  const onToggle = (e: Event) => {
    const el = e.target;
    if (hooks.reducedMotion || !(el instanceof HTMLDetailsElement) || !el.open || inPanel(el))
      return;
    // A deliberate expansion of a tool category or explanation.
    if (
      el.querySelector(":scope > summary") === document.activeElement &&
      hooks.allow("unfold", 30_000)
    )
      hooks.act("unfold");
  };
  const onCopy = () => {
    if (hooks.allow("thumbsUp", 30_000)) hooks.act("thumbsUp");
  };
  const onInvalid = (e: Event) => {
    if (hooks.reducedMotion || !isField(e.target) || inPanel(e.target) || answersItself(e.target))
      return;
    if (hooks.allow("fieldNeedsAttention", 30_000, true)) hooks.act("concerned");
  };
  const onSubmit = (e: Event) => {
    if (inPanel(e.target) || answersItself(e.target)) return;
    if (hooks.allow("yes", 15_000)) hooks.act("yes");
  };
  const onOffline = () => {
    if (hooks.allow("downcast", 10_000, true)) hooks.act("offline");
  };
  const onOnline = () => {
    if (hooks.allow("online", 10_000, true)) hooks.act("online");
  };

  // Back after a while → a wave.
  let hiddenAt: number | null = null;
  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = now();
      hooks.gone?.();
      return;
    }
    if (hiddenAt !== null && now() - hiddenAt > AWAY_MS && hooks.allow("wave", 60_000, true)) {
      hiddenAt = null;
      if (hooks.back?.()) return;
      // Once a day they catch him dancing while they were gone.
      const caught = hooks.ready?.("caughtDancing") && hooks.caughtToday?.() === false;
      if (caught) hooks.caught?.();
      hooks.act(caught ? "caughtDancing" : "wave");
    }
    hiddenAt = null;
  };

  // The pointer leaves the window and comes back → peekaboo (desktop).
  let peekTimer: ReturnType<typeof setTimeout> | undefined;
  let hiding = false;
  const onLeave = (e: MouseEvent) => {
    if (e.relatedTarget || hooks.isPhone() || hooks.isOpen()) return;
    cancel(peekTimer);
    peekTimer = later(() => {
      if (hooks.allow("peekaboo", 45_000)) {
        hiding = true;
        hooks.hold("peekHide", true);
      }
    }, PEEK_DELAY_MS);
  };
  const onEnter = () => {
    cancel(peekTimer);
    peekTimer = undefined;
    if (!hiding) return;
    hiding = false;
    hooks.hold("peekHide", false);
    hooks.act("peekFound");
  };

  const root = document.documentElement;
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("input", onInput, true);
  document.addEventListener("toggle", onToggle, true);
  document.addEventListener("invalid", onInvalid, true);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("copy", onCopy);
  document.addEventListener("submit", onSubmit, true);
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisibility);
  root.addEventListener("mouseleave", onLeave);
  root.addEventListener("mouseenter", onEnter);

  return () => {
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("toggle", onToggle, true);
    document.removeEventListener("invalid", onInvalid, true);
    document.removeEventListener("focusout", onFocusOut);
    document.removeEventListener("copy", onCopy);
    document.removeEventListener("submit", onSubmit, true);
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisibility);
    root.removeEventListener("mouseleave", onLeave);
    root.removeEventListener("mouseenter", onEnter);
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
    if (windOn) hooks.hold(gust, false);
    if (watching) hooks.hold("watching", false);
    if (hiding) hooks.hold("peekHide", false);
  };
}
