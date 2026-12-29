/**
 * Which scene of the page's own (acts.ts) for now: what the visitor just did, or the hour
 * and what's on the page when nobody does anything. The better ones oftener, none of the
 * last few, and one that has been on in this tab hardly ever again.
 *
 * Pure: the page, the hour, the dice and what he remembers are passed in.
 */

import type { FriendId } from "../company/scripts";
import { PAGE_ACTS, amrIn, type Occasion, type PageAct } from "./acts";
import { bringsItsOwn, partsFor } from "./plan";
import type { PageView } from "./spots";

export interface Asking {
  /** What happened; none is the time that passes. */
  on?: Occasion;
  view: PageView;
  hour: number;
  /** The last things he did, outings among them (outingKey). */
  recent: readonly string[];
  /** What has been on in this tab. */
  seen: ReadonlySet<string>;
  /** The friends who have come to see him before. */
  met: readonly string[];
  /** Friends who are on the page already, on home's stage (lib/agent/mascot/on-stage.ts). */
  here?: readonly string[];
  /** A finger's page: him and one other at most. */
  phone?: boolean;
}

/** How an outing is remembered among the last things he did. */
export const outingKey = (act: Pick<PageAct, "code">): string => `page:${act.code}`;

/** Two happenings that are as good as each other for a scene. */
const ALSO: Partial<Record<Occasion, readonly Occasion[]>> = {
  presses: ["press"],
  "toggle-on": ["press"],
  "toggle-off": ["press"],
  save: ["done"],
  tick: ["done"],
  "drop-wrong": ["error"],
  good: ["done", "fixed"],
  loaded: ["found"],
  import: ["added", "new"],
  added: ["new"],
  invite: ["message"],
  search: ["found"],
  "slide-end": ["slide"],
  "menu-open": ["tooltip"],
  copy: ["drag"],
  error: ["drop-wrong", "chart-gap"],
};

/** What a page has on it that a scene is about, though nothing happened: a timer runs, a list is long. */
const ABOUT: Partial<Record<Occasion, (view: PageView) => boolean>> = {
  timer: (v) => v.parts.some((p) => p.kind === "timer"),
  "timer-last": (v) => v.parts.some((p) => p.kind === "timer"),
  chart: (v) => v.parts.some((p) => p.kind === "chart"),
  growing: (v) => v.parts.some((p) => p.kind === "progress" || p.kind === "chart"),
  loading: (v) => v.parts.some((p) => p.kind === "progress"),
  full: (v) => v.parts.filter((p) => p.kind === "card").length > 7,
  "empty-tool": (v) => v.parts.filter((p) => p.kind === "card").length < 2,
};

/** Whether the hour is one a scene waits for. */
function hourly(on: Occasion, hour: number): boolean {
  if (on === "noon") return hour >= 12 && hour < 14;
  if (on === "evening") return hour >= 18 || hour < 5;
  return on === "night" && (hour >= 22 || hour < 5);
}

const WEIGHT = { hour: 2.5, about: 2, usual: 1, seen: 0.12, stranger: 0.6, crowd: 0.7 } as const;

/** How likely a scene is now; 0 is not at all. */
export function weightOf(act: PageAct, now: Asking): number {
  if (now.recent.includes(outingKey(act))) return 0;
  if (now.phone && act.who.length > 2) return 0;
  if (act.who.some((id) => now.here?.includes(id))) return 0;
  let w = 0;
  if (now.on) {
    if (act.on.includes(now.on)) w = 1;
    else if (ALSO[now.on]?.some((o) => act.on.includes(o))) w = 0.4;
  } else {
    if (act.on.some((o) => o === "idle" || o === "long")) w = WEIGHT.usual;
    if (act.on.some((o) => hourly(o, now.hour))) w = WEIGHT.hour;
    else if (act.on.some((o) => ABOUT[o]?.(now.view))) w = Math.max(w, WEIGHT.about);
  }
  if (!w) return 0;
  const friends = act.who.filter((id): id is FriendId => id !== "amr");
  if (friends.some((id) => !now.met.includes(id))) w *= WEIGHT.stranger;
  if (friends.length > 1) w *= WEIGHT.crowd;
  if (now.seen.has(act.code)) w *= WEIGHT.seen;
  return w * (0.4 + act.score * 0.3);
}

/**
 * The scenes for now, one after the other, in an order the dice made: the first there turns
 * out to be room for is the one. An answer to something pressed is a friend's oftener than
 * his, since he has to fly there first.
 */
export function chosen(now: Asking, random: () => number = Math.random): PageAct[] {
  return PAGE_ACTS.map((act) => {
    let w = weightOf(act, now);
    if (w && now.on && amrIn(act)) w *= 0.6;
    if (w && !bringsItsOwn(act) && !partsFor(act, now.view).size) w = 0;
    // The largest of random^(1/w) first: a draw without putting back.
    return { act, at: w ? Math.pow(random(), 1 / w) : -1 };
  })
    .filter((c) => c.at >= 0)
    .sort((a, b) => b.at - a.at)
    .map((c) => c.act);
}
