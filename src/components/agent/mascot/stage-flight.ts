/**
 * Amr's way between his corner and the stage at the top of home
 * (lib/agent/mascot/on-stage.ts): his button carries him, from the very place and size he
 * has at one end to those at the other, under his umbrella. There is one of him, so the
 * stage's own picture of him goes in the frame his button's takes over, and the other way
 * round.
 *
 * Both hand back what takes him off his way again (mascot-assistant.tsx, `stopTravel`: a
 * hand on him, an arrow key), or null when he can't be shown on it (less motion is asked
 * for, the sheet isn't in): he's simply there then, as he is after any move.
 */

import {
  amrOnStage,
  type StageExit,
  type StageFlight,
  type StageSpot,
} from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { drawnReady } from "./engine/drawn-ready";
import { FIGURE_BOTTOM, SHEET } from "./engine/figure-metrics";
import { holdUmbrella } from "./umbrella";

const FLOATS = "scene:travel.down" as const;
const TOUCHES_DOWN = "scene:arrive.down" as const;
/** The middle of his feet in his box, as shares of it (his packs are drawn round x 97.4). */
const FEET = { x: 97.4 / SHEET.cellW, y: FIGURE_BOTTOM / SHEET.cellH } as const;
const ORIGIN = `${(FEET.x * 100).toFixed(2)}% ${(FEET.y * 100).toFixed(2)}%`;
/** How fast he floats, px/s, and between how short and how long he takes. */
const SPEED = 470;
const SHORTEST_MS = 900;
const LONGEST_MS = 2300;
/** Down from the stage he rises over its frame first, px. */
const HOP = 46;
/** His sheet has this long to come in while the stage still shows him. */
const SHEET_WAIT_MS = 700;
const FRAMES = 24;

const canFly = (el: HTMLElement | null): el is HTMLElement =>
  !!el &&
  typeof el.animate === "function" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Where his box puts his feet, and how big it draws him. */
function standsAt(el: HTMLElement): StageSpot {
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width * FEET.x,
    y: r.top + r.height * FEET.y,
    unit: r.width / SHEET.cellW,
  };
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** The way from `away` to his corner, as his button's own offsets; `up` runs it backwards. */
function path(away: StageSpot, home: StageSpot, up: boolean): Keyframe[] {
  const [dx, dy] = [away.x - home.x, away.y - home.y];
  const k = away.unit / home.unit;
  const frames = Array.from({ length: FRAMES + 1 }, (_, i) => {
    const t = i / FRAMES;
    // Up over the frame, then down; across at his own pace, swaying as an umbrella does.
    const down = t < 0.16 ? 0 : ease((t - 0.16) / 0.84);
    const hop = HOP * Math.sin(Math.PI * Math.min(1, t / 0.42));
    const sway = 9 * Math.sin(t * Math.PI * 3) * (1 - t);
    const size = 1 + (k - 1) * (1 - ease(Math.min(1, t / 0.7)));
    return {
      translate: `${(dx * (1 - ease(t)) + sway).toFixed(1)}px ${(dy * (1 - down) - hop).toFixed(1)}px`,
      scale: size.toFixed(4),
      transformOrigin: ORIGIN,
    };
  });
  return up ? frames.reverse() : frames;
}

const takes = (a: StageSpot, b: StageSpot) =>
  Math.min(LONGEST_MS, Math.max(SHORTEST_MS, (Math.hypot(a.x - b.x, a.y - b.y) / SPEED) * 1000));

/**
 * Off the stage: his button picks him up there and brings him to its corner. `home` once
 * he's there, whatever brought him.
 */
export function comeDown(
  el: HTMLElement | null,
  exit: StageExit,
  home: () => void
): (() => void) | null {
  if (!canFly(el)) {
    exit.gone();
    home();
    return null;
  }
  const mascot = useMascotStore.getState;
  let anim: Animation | null = null;
  let fold: ReturnType<typeof holdUmbrella> | null = null;
  let timer = 0;
  let over = false;
  let taken = false;
  /** The stage's own picture of him goes. */
  const take = () => {
    if (taken) return;
    taken = true;
    el.style.removeProperty("opacity");
    exit.gone();
  };
  // Until his button has the sheet the stage has him, and nobody stands in the corner.
  el.style.opacity = "0";
  const end = (landed: boolean) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    take();
    fold?.(landed ? "folded" : "now");
    mascot().setHold(FLOATS, false);
    if (landed) mascot().playNow(TOUCHES_DOWN);
    anim?.cancel();
    home();
  };
  const since = performance.now();
  const go = () => {
    const ready = [drawnReady(FLOATS), drawnReady(TOUCHES_DOWN)];
    const waited = performance.now() - since;
    if (ready.includes(false) && waited < SHEET_WAIT_MS) {
      timer = window.setTimeout(go, 50);
      return;
    }
    const from = exit.spot();
    if (!from || ready.includes(false)) return end(false);
    const to = standsAt(el);
    const duration = takes(from, to);
    mascot().setHold(FLOATS, true);
    fold = holdUmbrella(el);
    anim = el.animate(path(from, to, false), { duration, easing: "linear" });
    anim.onfinish = () => end(true);
    anim.oncancel = () => end(false);
    // A background tab can stall the animation; he arrives regardless.
    timer = window.setTimeout(() => end(false), duration + 400);
    // One frame of both rather than one of neither.
    requestAnimationFrame(take);
  };
  go();
  return () => end(false);
}

/**
 * Up to the stage from his corner. `done` says whether he got there: the stage takes him
 * then, and his button's figure goes. Turned back on his way he floats down again.
 */
export function goUp(
  el: HTMLElement | null,
  spot: StageSpot,
  done: (there: boolean) => void
): StageFlight | null {
  if (!canFly(el) || !drawnReady(FLOATS)) return null;
  const mascot = useMascotStore.getState;
  const home = standsAt(el);
  const duration = takes(spot, home);
  mascot().setHold(FLOATS, true);
  const fold = holdUmbrella(el);
  const anim = el.animate(path(spot, home, true), { duration, easing: "linear", fill: "forwards" });
  const since = performance.now();
  let over = false;
  let turned = false;
  const end = (how: "there" | "home" | "caught") => {
    if (over) return;
    over = true;
    clearTimeout(late);
    fold(how === "home" ? "folded" : "now");
    // Before the stage takes him: his figure goes then, and nobody is left to put this down.
    mascot().setHold(FLOATS, false);
    done(how === "there");
    if (how === "home") mascot().playNow(TOUCHES_DOWN);
    // The stage has him, or he's back where he belongs.
    if (how !== "there" || !amrOnStage()) anim.cancel();
  };
  const arrive = () => end(turned ? "home" : "there");
  anim.onfinish = arrive;
  anim.oncancel = () => end("caught");
  // A background tab can stall the animation; he arrives regardless.
  let late = window.setTimeout(arrive, duration + 400);
  return {
    back() {
      if (over || turned) return;
      turned = true;
      clearTimeout(late);
      late = window.setTimeout(arrive, performance.now() - since + 400);
      anim.reverse();
    },
    stop() {
      end("caught");
      anim.cancel();
    },
  };
}
