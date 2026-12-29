/**
 * The three comic intros, and which one a page load plays.
 *
 * | Way in                                               | Intro  | Length |
 * | ---------------------------------------------------- | ------ | ------ |
 * | /comics?ep=NN&src=poster or &src=kudos (a QR on one) | poster | 3 s    |
 * | /comics with no episode (the book's QR, typed)       | book   | 5 s    |
 * | /vip, landing from the book's VIP QR                 | vip    | 9 s    |
 *
 * Each plays once per device, from the first paint. INTRO_BOOT_SCRIPT runs in
 * <head> (app/layout.tsx inlines it beside the theme script), so it decides
 * before anything is drawn: it puts `data-intro="<kind>"` on <html>, and CSS
 * shows that page's overlay and runs its animation. No script has to load first,
 * which matters for someone scanning a poster on a slow phone.
 *
 * The script also handles Skip, Escape, keeping Tab on Skip, and the end of the
 * animation, for every play, including "Replay intro" (lib/comics/play-intro.ts).
 * A safety timer ends the intro if the animation never reports its end (a
 * background tab, a browser that doesn't run it). Reduced motion and Save-Data
 * get no intro at all, and globals.css hides the overlay for them too.
 *
 * Pure strings and constants: safe for the server layout and for the browser.
 */

import { MASCOT_WAVE_URL } from "@/components/agent/mascot/mascot-asset";
import { COVER_INTRO_URL } from "@/lib/book/art";
import { VIP_HINT_COOKIE, VIP_HINT_VALUE, VIP_ROUTE } from "@/lib/vip/constants";
import {
  BOOK_EPISODE_COUNT,
  COMICS_ROUTE,
  EP_PATTERN,
  arrivalSource,
  isBookEp,
  parseEp,
} from "./entry";

export type IntroKind = "poster" | "book" | "vip";

export const INTRO_KINDS: readonly IntroKind[] = ["poster", "book", "vip"];

/** On <html> while an intro plays: its kind. */
export const INTRO_ATTR = "data-intro";
/** On <html>: which play this is, so an old safety timer can't end a replay. */
export const INTRO_RUN_ATTR = "data-intro-run";
/** On an intro's overlay: its kind. CSS shows it only when <html> has the same. */
export const OVERLAY_ATTR = "data-intro-overlay";
/** On the Skip button. */
export const SKIP_ATTR = "data-intro-skip";
/** On whatever started a replay, so focus goes back to it when the intro ends. */
export const RETURN_ATTR = "data-intro-return";

/**
 * Under the `agile-toolkit:` prefix, so "Clear data on this browser" removes it
 * with the rest (lib/utils/clear-local-data), and the intro plays again.
 */
export const INTRO_MARK_PREFIX = "agile-toolkit:comics:intro:";

/** How long each intro runs, its exit included. Each scene's CSS ends by then. */
export const INTRO_SECONDS: Record<IntroKind, number> = { poster: 3, book: 5, vip: 9 };

/** How much later than INTRO_SECONDS the safety timer ends an intro. */
export const INTRO_SAFETY_MARGIN_SECONDS = 3;

export function introMarkKey(kind: IntroKind): string {
  return `${INTRO_MARK_PREFIX}${kind}`;
}

export function introSafetyMs(kind: IntroKind): number {
  return (INTRO_SECONDS[kind] + INTRO_SAFETY_MARGIN_SECONDS) * 1000;
}

/** The same rule as lib/holiday/save-data: Data Saver on, or a 2G connection. */
const SAVES_DATA = `(function(){var c=navigator.connection;return !!c&&(c.saveData===true||/2g/.test(c.effectiveType||""))})()`;
const TOUCH_SCREEN = `window.matchMedia&&window.matchMedia("(pointer: coarse)").matches`;
/**
 * How far a finger travels before it counts as a swipe. Small: a browser that
 * sees a touch move further than its own slop sends no click for it, so a
 * larger number would leave a rolling thumb with neither a tap nor a swipe.
 */
const SWIPE_PX = 10;
/** A finger that comes down this soon after an intro ends was meant for it. */
const AFTER_MS = 400;
const REDUCED_MOTION = `window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches`;

/**
 * What an intro shows and should fetch before the body is read, most urgent
 * first: the book's cover, and Amr waving. The cover's <img> is lazy and Amr is
 * a background, so a visit without the intro never fetches them; this starts
 * them as early as the head, but only when it plays. At high priority: the page
 * asks for some sixty scripts first, and on a slow phone the cover used to
 * arrive two seconds after it had swung open.
 */
export const INTRO_PRELOAD: Partial<Record<IntroKind, readonly string[]>> = {
  poster: [MASCOT_WAVE_URL],
  book: [COVER_INTRO_URL, MASCOT_WAVE_URL],
};

const SAFETY_MS = JSON.stringify({
  poster: introSafetyMs("poster"),
  book: introSafetyMs("book"),
  vip: introSafetyMs("vip"),
});

/**
 * Which intro /comics plays: the book's on the episode list (no valid episode,
 * whatever else the address says), and the poster's on a book episode that a
 * poster or kudos card opened (arrivalSource, which counts an old `b=` poster
 * as one). An episode opened any other way plays nothing. KIND_FOR_ADDRESS is
 * this, as a string for <head>; a test holds the two together.
 */
export function comicsIntroKind(params: URLSearchParams): IntroKind | null {
  const ep = parseEp(params.getAll("ep"));
  if (ep === null) return "book";
  if (!isBookEp(ep)) return null;
  const src = arrivalSource(params);
  return src === "poster" || src === "kudos" ? "poster" : null;
}

/**
 * Which intro this address plays: comicsIntroKind on /comics; /vip is the VIP
 * intro when the hint cookie says this device was unlocked. The server sends
 * the VIP overlay only to an unlocked device, so a forged hint shows nothing.
 */
const KIND_FOR_ADDRESS = `function(){var p=location.pathname,s=location.search;
if(p==="${COMICS_ROUTE}"){var q=new URLSearchParams(s),e=q.getAll("ep"),r=q.getAll("src");
if(!(e.length===1&&/${EP_PATTERN.source}/.test(e[0])))return"book";if(Number(e[0])>${BOOK_EPISODE_COUNT})return null;
if((r.length===1&&(r[0]==="poster"||r[0]==="kudos"))||(r.length===0&&q.has("b")))return"poster";return null}
if(p==="${VIP_ROUTE}"&&s===""){var c="";try{c=document.cookie}catch(x){}
if(c.split(";").some(function(v){return v.trim()==="${VIP_HINT_COOKIE}=${VIP_HINT_VALUE}"}))return"vip"}
return null}`;

/**
 * Blocking script for <head>. Its listeners go on every page, because a replay
 * can follow a client navigation, and they do nothing unless an intro plays.
 *
 * Ending an intro gives focus back to what started a replay (RETURN_ATTR); an
 * arrival has nothing to go back to, so focus is left on the page. A page that
 * loads hidden (a background tab, a prerender) plays nothing and keeps its
 * intro for a visit someone sees. An intro that plays preloads its
 * INTRO_PRELOAD images.
 * Handle Skip and keyboard controls in capture. During hydration a tap on
 * the already visible overlay can be stopped before it bubbles to document.
 * A finger's tap anywhere on the overlay, or a swipe as if to scroll, ends the
 * intro too: Skip is at the top, far from a thumb, and a screen that ignores a
 * finger reads as stuck. It goes by the pointer, not the device, so on a laptop
 * with a touch screen a finger ends it and a mouse doesn't; only a click with no
 * pointer before it goes by the screen. The page an intro uncovers never gets a
 * click that was meant for the intro: not the second tap of two, nor one whose
 * finger came down while it still played. Only a finger's: a key or a screen
 * reader makes a click of no `detail`, which always goes through.
 */
export const INTRO_BOOT_SCRIPT = `(function(){var d=document.documentElement,A="${INTRO_ATTR}",R="${INTRO_RUN_ATTR}";
function on(){return d.getAttribute(A)}
function skip(){var k=on();return k?document.querySelector('[${OVERLAY_ATTR}="'+k+'"] [${SKIP_ATTR}]'):null}
function stop(){if(!on())return;Z=performance.now();var f=document.activeElement;if(f&&f.closest&&f.closest("[${OVERLAY_ATTR}]"))f.blur();d.removeAttribute(A);
var r=document.querySelector("[${RETURN_ATTR}]");if(r){r.removeAttribute("${RETURN_ATTR}");r.focus({preventScroll:true})}}
function over(e){var t=e.target;return !!on()&&!!t&&!!t.closest&&!!t.closest("[${OVERLAY_ATTR}]")}
var P=null,Z=-${AFTER_MS};document.addEventListener("pointerdown",function(e){P=/touch|pen/.test(e.pointerType)?{i:e.pointerId,x:e.clientX,y:e.clientY,o:over(e)||performance.now()-Z<${AFTER_MS}}:null},true);
document.addEventListener("pointerup",function(e){if(P&&P.o&&on()&&P.i===e.pointerId&&Math.abs(e.clientX-P.x)+Math.abs(e.clientY-P.y)>${SWIPE_PX})stop()},true);
document.addEventListener("click",function(e){var t=e.target,p=P;P=null;if(t&&t.closest&&t.closest("[${SKIP_ATTR}]")||over(e)&&(p||${TOUCH_SCREEN}))stop();
else if(p&&p.o&&e.detail&&!on()){e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener("keydown",function(e){if(!on())return;if(e.key==="Escape")stop();else if(e.key==="Tab"){var s=skip();if(s){e.preventDefault();s.focus()}}},true);
document.addEventListener("animationend",function(e){var t=e.target,k=on();if(k&&t&&t.getAttribute&&t.getAttribute("${OVERLAY_ATTR}")===k)stop()});
try{var k=(${KIND_FOR_ADDRESS})();if(!k||document.visibilityState==="hidden"||${REDUCED_MOTION}||${SAVES_DATA})return;
var m="${INTRO_MARK_PREFIX}"+k;if(localStorage.getItem(m))return;localStorage.setItem(m,"1");
d.setAttribute(R,"0");d.setAttribute(A,k);
(${JSON.stringify(INTRO_PRELOAD)}[k]||[]).forEach(function(w){var l=document.createElement("link");l.rel="preload";l.setAttribute("as","image");l.setAttribute("fetchpriority","high");l.href=w;document.head.appendChild(l)});
setTimeout(function(){if(d.getAttribute(R)==="0")stop()},${SAFETY_MS}[k]);
document.addEventListener("DOMContentLoaded",function(){var s=skip();if(s)s.focus({preventScroll:true})})}catch(x){}})()`;
