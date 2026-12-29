"use client";

/**
 * Amr and his friends out on the page: he flies to a button by balloon and sits down on it,
 * the cat pushes a card's corner off by accident, the hippo looks over the edge of a form.
 * What plays and where is planned from the page as it is that moment (engine/outing/plan.ts),
 * and runs as a clockwork (outing.ts); this layer reads the page, draws the pictures, lets
 * the part they're on give under them, and has them back as soon as they'd be in the way.
 *
 * It takes no clicks: whatever is under a figure is still the page's. A scene stands in
 * front of blank paper only, and it's over at a key press, a long scroll, another page, or
 * when the part it's on goes. Amr's own button stays where it is all the while: a tap there
 * opens his panel, and he's back for it at once.
 *
 * It's code and pictures of its own, loaded the first time somebody goes out
 * (engine/outing/gate.ts). Drawn by hand, picture by picture; React only holds the layer.
 * Screen readers aren't told: nothing here is information.
 */

import { useEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { APP_RAIL_EVENT } from "@/lib/layout/amr-sheet";
import { did, friendsMet, recentlyDid } from "@/lib/agent/mascot/mind";
import { friendsOnStage } from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { IDLE_BREATH } from "./engine/album-clips";
import { puppetHost, takePuppet } from "./engine/company/puppet";
import { companyWelcome, noteVisit } from "./engine/company/gate";
import { ACT_BY_CODE, type Occasion, type PageAct } from "./engine/outing/acts";
import { chosen, outingKey } from "./engine/outing/choose";
import {
  callOuting,
  mountOuting,
  noteMissed,
  noteOuting,
  type OutingCall,
} from "./engine/outing/gate";
import {
  createOuting,
  type Outing,
  type Picture,
  type Place,
  type Stop,
} from "./engine/outing/outing";
import { planOuting, type PlanContext, type Planned } from "./engine/outing/plan";
import { onCell, shapeFor } from "./engine/outing/reel";
import { inFront, touching } from "./engine/outing/place";
import {
  PAGE_COLUMNS,
  PAGE_SCALE,
  PAGE_SHEETS,
  type PageSheet,
  type PageSheetId,
} from "./engine/outing/sheets";
import {
  readPage,
  rectOf,
  stillThere,
  type PageView,
  type Part,
  type Rect,
} from "./engine/outing/spots";
import { FIGURE_BOTTOM, SHEET } from "./engine/figure-metrics";
import { DECODE_WAIT_MS } from "./engine/packs";
import styles from "./mascot-outing.module.css";

/** Where the middle of his feet is in his box, in units. */
const FEET_X = 97.4;
/** What happens to the page as a whole: there's no part of it to be near. */
const EVERYWHERE: ReadonlySet<Occasion> = new Set<Occasion>(["scroll", "scroll-fast"]);
/** Sent for this long ago and still not all here: the moment has passed. */
const LOAD_MS = { answer: 2600, idle: 12_000, asked: 30_000 } as const;
/** He's where he'll stay, his panel shut and his dock left, once he hasn't moved for this long. */
const SETTLED_MS = 120;
/** Scrolled this share of the screen on, the visitor is reading elsewhere. */
const SCROLLED = 0.7;
/** The part they're on is looked at again this often. */
const LOOK_MS = 240;
/** Moved this far in one go, px, the page has been laid out anew. */
const JUMPED = 160;
/** Looking for a scene that fits may take so long, ms, in one go (reading the page not counted). */
const SEARCH_MS = 45;
/** For who asked, a perch to end a flight on may be looked for a little longer. */
const ASKED_SEARCH_MS = 150;
/** The page moving on while they get ready, a place is looked for anew so many times. */
const TRIES = 4;
/** A press has done what it does to the page by then. */
const SETTLE_MS = 420;
/** The page has come to rest after a scroll by then. */
const RESTED_MS = 180;
/** An answer to something stays this near to it, px. */
const NEAR_PX = 340;
/** A finger's or a cursor's own room, px. */
const CURSOR = 18;
/** What of the page may give under them. */
const GIVES = new Set<Part["kind"]>([
  ...([
    "button",
    "primary",
    "round",
    "plus",
    "disabled",
    "star",
    "card",
    "field",
    "textarea",
  ] as const),
  ...([
    "search",
    "select",
    "chips",
    "toggle",
    "checkbox",
    "slider",
    "foldout",
    "image",
    "chart",
  ] as const),
]);
/** Taller than this it isn't moved by anybody. */
const GIVES_MAX = 420;

/** The page's sheets, fetched once each. */
const images = new Map<PageSheetId, { img: HTMLImageElement; ok: boolean; failed: boolean }>();
function fetched(sheet: PageSheetId): boolean {
  let entry = images.get(sheet);
  if (!entry || entry.failed) {
    const next = { img: new Image(), ok: false, failed: false };
    next.img.decoding = "async";
    next.img.onload = () => {
      const done = () => {
        next.ok = true;
      };
      if (typeof next.img.decode !== "function") return done();
      // In a tab nobody looks at, decode() may not settle: it's in all the same.
      setTimeout(done, DECODE_WAIT_MS);
      next.img.decode().then(done, done);
    };
    next.img.onerror = () => {
      next.failed = true;
    };
    next.img.src = PAGE_SHEETS[sheet].src;
    images.set(sheet, next);
    entry = next;
  }
  return entry.ok;
}
const broken = (sheet: PageSheetId): boolean => images.get(sheet)?.failed === true;

/** His own figure, while he's out. */
const AWAY = { f: IDLE_BREATH.still, x: 0, hidden: true } as const;

/** What has been on in this tab. */
const seen = new Set<string>();

/** Somebody who's going out once their pictures are in. */
interface Sent {
  call: OutingCall;
  at: number;
  planned: Planned | null;
  /** Where the page was scrolled to as that was planned. */
  scroll: number;
  /** So often a place has been looked for, and what turned out not to be to be had. */
  tries: number;
  not: Element[];
}

/** The outing that's on. */
interface Out {
  planned: Planned;
  asked: boolean;
  run: Outing;
  /** The layer is pinned to the screen, or scrolls with the page. */
  fixed: boolean;
  /** Where the part was as they set off, on the layer. */
  base: Rect | null;
  /** How far it has moved since. */
  moved: { x: number; y: number };
  /** Where the page was scrolled to as they set off. */
  scroll: number;
  looked: number;
  /** What was open over the page as they set off. */
  over: number;
}

/** What the part does under them: driven picture by picture, so that they go down with it. */
interface Giving {
  how: string;
  anim: Animation | null;
  level: number;
  to: 0 | 1;
  dx: number;
  dy: number;
}

export default function MascotOuting({
  buttonRef,
  width,
}: {
  /** His button: he sets off from wherever it stands. */
  buttonRef: RefObject<HTMLElement | null>;
  /** How wide his box is drawn, px. */
  width: number;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const path = usePathname();
  const latest = useRef({ width });
  latest.current = { width };
  const goRef = useRef<(how: "soon" | "fade" | "now") => void>(() => {});

  useEffect(() => {
    const [layer, inner] = [layerRef.current, innerRef.current];
    if (!layer || !inner) return;
    let raf = 0;
    let coming: Sent | null = null;
    let out: Out | null = null;
    let stood: { x: number; y: number; since: number } | null = null;
    let release: (() => void) | null = null;
    let giving: Giving | null = null;
    let cursor: { x: number; y: number } | null = null;
    /** When the page was scrolled last. */
    let scrolled = -Infinity;
    /** Pictures since he set off in which his own figure should have been hidden and wasn't. */
    let pulled = 0;
    const nodes = new Map<string, HTMLElement>();
    const painted = new Map<HTMLElement, string>();

    /** His soles on the screen, and px a unit there. */
    const corner = (): Place | null => {
      const button = buttonRef.current;
      if (!button) return null;
      const b = button.getBoundingClientRect();
      // On a page he isn't shown on (a full-screen board), nobody goes out either.
      if (!b.width) return null;
      const off = parseFloat(button.style.translate) || 0;
      const scale = latest.current.width / SHEET.cellW;
      return { x: b.left - off + FEET_X * scale, y: b.top + FIGURE_BOTTOM * scale, scale };
    };
    /** The same on the layer, which may have scrolled away under him. */
    const home = (): Place => {
      const at = corner() ?? { x: window.innerWidth - 60, y: window.innerHeight, scale: 0.6875 };
      const o = inner.getBoundingClientRect();
      return { ...at, x: at.x - o.left, y: at.y - o.top };
    };

    // Drawing.
    const node = (key: string, className: string): HTMLElement => {
      let el = nodes.get(key);
      if (!el) {
        el = document.createElement("div");
        el.className = className;
        nodes.set(key, el);
        inner.appendChild(el);
      }
      return el;
    };
    const drop = (key: string) => {
      const el = nodes.get(key);
      if (!el) return;
      painted.delete(el);
      el.remove();
      nodes.delete(key);
    };
    const setStyle = (el: HTMLElement, css: string) => {
      if (painted.get(el) === css) return;
      painted.set(el, css);
      el.style.cssText = css;
    };

    const paint = (p: Picture, dx: number, dy: number) => {
      const sheet = PAGE_SHEETS[p.code] as PageSheet;
      const px = p.k / PAGE_SCALE;
      const [w, h] = [sheet.w * px, sheet.h * px];
      const [x, y] = [p.x + dx, p.y + dy];
      const [col, row] = [(p.slot - 1) % PAGE_COLUMNS, Math.floor((p.slot - 1) / PAGE_COLUMNS)];
      let css =
        `width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;` +
        `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      if (p.squash)
        css +=
          ` scale(${p.squash.x.toFixed(3)},${p.squash.y.toFixed(3)});` +
          `transform-origin:${(p.squash.at.x - p.x).toFixed(1)}px ${(p.squash.at.y - p.y).toFixed(1)}px;`;
      else css += ";";
      css +=
        `background-image:url(${sheet.src});` +
        `background-size:${(w * PAGE_COLUMNS).toFixed(2)}px ${(h * 2).toFixed(2)}px;` +
        `background-position:${(-col * w).toFixed(2)}px ${(-row * h).toFixed(2)}px;`;
      if (p.clip) {
        const { side, at } = p.clip;
        const cut = (v: number) => `${Math.max(0, v).toFixed(1)}px`;
        const [t, r, b, l] = [
          side === "above" ? cut(at + dy - y) : "0",
          side === "right" ? cut(x + w - at - dx) : "0",
          side === "below" ? cut(y + h - at - dy) : "0",
          side === "left" ? cut(at + dx - x) : "0",
        ];
        css += `clip-path:inset(${t} ${r} ${b} ${l});`;
      }
      if (p.opacity !== undefined && p.opacity < 1)
        css += `opacity:${Math.max(0, p.opacity).toFixed(2)};`;
      const el = node(p.key, styles.figure);
      setStyle(el, css);
      el.dataset.amrSlot = `${p.code}.${p.slot}`;
      extras(p, x, y);
    };

    /** What the site adds to a drawing: a rope on up to the edge, pins for its ends. */
    const extras = (p: Picture, x: number, y: number) => {
      const act = ACT_BY_CODE.get(p.code);
      const sheet = PAGE_SHEETS[p.code] as PageSheet;
      const at = (cx: number, cy: number) => {
        const [ux, uy] = onCell(sheet, cx, cy);
        return [x + ux * p.k, y + uy * p.k];
      };
      const leg = out?.planned.plan.legs.find((l) => l.kind === "stop" && l.reel.act === act);
      if (act?.thread && leg?.kind === "stop") {
        const [colour, wide, col] = act.thread;
        const [tx, ty] = at(col, act.hold ?? 0);
        const top = leg.at.y;
        const w = wide * sheet.u * p.k;
        setStyle(
          node("thread", styles.thread),
          `width:${w.toFixed(1)}px;height:${Math.max(0, ty - top + 1).toFixed(1)}px;background:${colour};` +
            `transform:translate(${(tx - w / 2).toFixed(1)}px,${top.toFixed(1)}px);`
        );
      } else drop("thread");
      for (let i = 0; i < 2; i++) {
        const pin = act?.pins?.[i];
        if (!pin || p.slot < pin[2] || p.slot > pin[3]) drop(`pin${i}`);
        else {
          const [px, py] = at(pin[0], pin[1]);
          setStyle(
            node(`pin${i}`, styles.pin),
            `transform:translate(${(px - 4.5).toFixed(1)}px,${(py - 4.5).toFixed(1)}px);`
          );
        }
      }
    };

    // The page's part, giving under them.
    const letGo = () => {
      giving?.anim?.cancel();
      giving = null;
    };
    const give = (o: Out, act: readonly [number, string, number] | null, at: Place) => {
      const el = o.planned.part?.el;
      const how = act ? `${act[1]} ${act[2]}` : "";
      if (giving && giving.how !== how && giving.to === 1) giving.to = 0;
      if (
        act &&
        el &&
        !reducedMotion &&
        (!giving || giving.how !== how) &&
        gives(o.planned.part!)
      ) {
        letGo();
        giving = giveWay(el, act[1], act[2], at, how);
      }
      if (!giving) return { x: 0, y: 0 };
      giving.level += (giving.to - giving.level) * 0.34;
      if (giving.to === 0 && giving.level < 0.03) {
        letGo();
        return { x: 0, y: 0 };
      }
      if (giving.anim?.playState === "paused") giving.anim.currentTime = giving.level * 1000;
      return { x: giving.dx * giving.level, y: giving.dy * giving.level };
    };

    /** The layer over the whole of what they may cross: the screen they set off on, and the one they come home to. */
    const spread = (o: Out) => {
      if (o.fixed) {
        inner.style.transform = `translate(${o.moved.x}px, ${o.moved.y}px)`;
        return;
      }
      const gone = window.scrollY - o.scroll;
      const top = Math.min(0, gone);
      layer.style.top = `${o.scroll + top}px`;
      layer.style.height = `${window.innerHeight + Math.abs(gone)}px`;
      inner.style.transform = `translate(${o.moved.x}px, ${o.moved.y - top}px)`;
    };

    /** He's himself again, in his corner. */
    const letHimBe = () => {
      release?.();
      release = null;
    };
    const clear = () => {
      letGo();
      nodes.forEach((el) => el.remove());
      nodes.clear();
      painted.clear();
      layer.style.cssText = "display:none";
      inner.style.cssText = "";
      delete layer.dataset.amrOuting;
    };
    const finish = () => {
      if (out) {
        noteOuting(false);
        noteVisit();
      }
      out = null;
      letHimBe();
      clear();
    };

    /** Where the part is, on the layer as it was when they set off. */
    const whereIs = (part: Part, o: Pick<Out, "fixed" | "scroll">): Rect | null => {
      if (!part.el) return null;
      const r = rectOf(part.el.getBoundingClientRect());
      const down = o.fixed ? 0 : window.scrollY - o.scroll;
      return { left: r.left, right: r.right, top: r.top + down, bottom: r.bottom + down };
    };

    /** What's open over the page: dialogs, menus, lists. */
    const openOver = () =>
      document.querySelectorAll(
        "[role='dialog']:not([data-state='closed']),[role='alertdialog']:not([data-state='closed']),[role='menu'],[role='listbox']"
      ).length;

    const begin = (planned: Planned, call: OutingCall, now: number) => {
      clear();
      const { act, part, plan, prop } = planned;
      // A part of their own lies on the page as one of its own would.
      const fixed = part ? part.fixed : !prop;
      const o: Out = {
        planned,
        asked: !!call.asked,
        run: createOuting(plan, { home }, now),
        fixed,
        base: null,
        moved: { x: 0, y: 0 },
        scroll: window.scrollY,
        looked: now,
        over: openOver(),
      };
      o.base = part ? whereIs(part, o) : null;
      // Pinned at both ends: a phone's address bar comes and goes.
      const where = fixed ? "fixed;bottom:0" : `absolute;height:${window.innerHeight}px`;
      layer.style.cssText = `position:${where};z-index:${prop ? ON_THE_CARDS : layerFor(part)};`;
      out = o;
      spread(o);
      layer.dataset.amrOuting = act.code;
      if (prop) {
        const el = node("prop", styles.prop);
        el.dataset.look = prop.look;
        const { left, top, right, bottom } = prop.rect;
        setStyle(
          el,
          `width:${right - left}px;height:${bottom - top}px;transform:translate(${left}px,${top}px);`
        );
      }
      pulled = 0;
      noteOuting(true);
      if (!call.asked) noteVisit();
      did(outingKey(act));
      planned.sheets.forEach((s) => seen.add(s));
      seen.add(act.code);
    };

    /** Whether the part they're on is still there for them, and moved along with if it has moved. */
    const follow = (o: Out, now: number) => {
      const { part } = o.planned;
      if (!part?.el || now - o.looked < LOOK_MS) return;
      o.looked = now;
      const at = whereIs(part, o);
      if (!part.el.isConnected || !at || !o.base || at.right - at.left < 1) return go("fade");
      // Something has opened over the dialog they're on: it would open behind them.
      if (part.kind === "dialog" || part.el.closest("[role='dialog'],[role='alertdialog']"))
        if (openOver() > o.over) return go("fade");
      // What it does under them isn't the page moving.
      if (giving && (!giving.dy || giving.how.startsWith("tilt"))) return;
      const by = giving ? giving.dy * giving.level : 0;
      const x = at.left - o.base.left;
      // What they hang from is its lower edge.
      const under = o.planned.act.use === "under" || o.planned.act.use === "beside";
      const y = (under ? at.bottom - o.base.bottom : at.top - o.base.top) - by;
      if (Math.abs(x - o.moved.x) > JUMPED || Math.abs(y - o.moved.y) > JUMPED) return go("fade");
      if (Math.abs(x - o.moved.x) < 0.5 && Math.abs(y - o.moved.y) < 0.5) return;
      o.moved = { x, y };
      spread(o);
      // Scrolled out of the box it's in: nobody sits on what isn't to be seen.
      const stop = stopOf(o.planned);
      if (stop) {
        const r = part.el.getBoundingClientRect();
        const spot = { ...stop.at, x: stop.at.x + x, y: stop.at.y + y };
        if (!o.fixed) spot.y -= window.scrollY - o.scroll;
        const p = touching(shapeFor(stop.reel, stop.rounds), spot, { ...part, rect: rectOf(r) });
        const onScreen = p.y > 0 && p.y < window.innerHeight && p.x > 0 && p.x < window.innerWidth;
        if (onScreen && !stillThere(part, p.x, p.y)) go("fade");
      }
    };

    const tick = (now: number) => {
      raf = 0;
      receive(now);
      if (out) {
        follow(out, now);
        const o = out as Out | null;
        if (o) show(o, now);
      }
      if (coming || out) raf = requestAnimationFrame(tick);
    };
    const show = (o: Out, now: number) => {
      const f = o.run.frame(now);
      const leg = o.planned.plan.legs[Math.min(f.leg, o.planned.plan.legs.length - 1)];
      const off = give(o, f.part, leg.kind === "stop" ? leg.at : { x: 0, y: 0, scale: 1 });
      const keys = new Set(f.pictures.map((p) => p.key));
      f.pictures.forEach((p) => paint(p, off.x, off.y));
      nodes.forEach((_, key) => {
        if (key !== "prop" && !keys.has(key) && !(keys.size && /^(thread|pin)/.test(key)))
          drop(key);
      });
      if (!f.away) letHimBe();
      // Something of his own has him after all (a tap, a cheer): one of him is enough.
      if (f.away && puppetHost()?.showing() === false) {
        if (++pulled > 12) return finish();
      } else pulled = 0;
      if (f.done) finish();
    };
    const run = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    /** He's back where he stands, and stays there: his panel closed, nobody carrying him. */
    const settled = (now: number): boolean => {
      const at = corner();
      const { panel, drag } = useMascotStore.getState();
      if (!at || panel !== null || drag) {
        stood = null;
        return false;
      }
      if (!stood || Math.abs(stood.x - at.x) > 0.5 || Math.abs(stood.y - at.y) > 0.5)
        stood = { x: at.x, y: at.y, since: now };
      return now - stood.since >= SETTLED_MS;
    };

    /** The page, and what has to stay free on it besides. */
    const context = (call: OutingCall, view: PageView): PlanContext | null => {
      const at = corner();
      if (!at) return null;
      const avoid: Rect[] = [];
      if (cursor)
        avoid.push({
          left: cursor.x - CURSOR,
          right: cursor.x + CURSOR,
          top: cursor.y - CURSOR,
          bottom: cursor.y + CURSOR,
        });
      return {
        view,
        home: at,
        random: Math.random,
        avoid,
        asked: call.asked,
        quick: !!call.on && !call.asked,
        still: reducedMotion,
        recent: recentlyDid()
          .slice(-6)
          .map((s) => s.replace("page:", "")),
      };
    };
    /** His own corner, for a scene he only watches. */
    const hisPlace = (at: Place): Rect => ({
      left: at.x - 56 * at.scale,
      right: at.x + 56 * at.scale,
      top: at.y - 186 * at.scale,
      bottom: at.y,
    });

    /** Make a plan of an act for the page as it is, if there's room. */
    const planFor = (act: PageAct, ctx: PlanContext): Planned | null =>
      planOuting(
        act,
        act.who.includes("amr")
          ? ctx
          : { ...ctx, avoid: [...(ctx.avoid ?? []), hisPlace(ctx.home)] }
      );

    /** An act for the page as it is: on what it's about or near it, where it's about something. */
    const fit = (call: OutingCall, act: PageAct, ctx: PlanContext): Planned | null => {
      if (!call.on || call.asked || EVERYWHERE.has(call.on)) return planFor(act, ctx);
      const el = call.el?.isConnected ? call.el : null;
      const only = el ? ctx.view.parts.find((p) => p.el === el) : undefined;
      const there = only && planFor(act, { ...ctx, only });
      if (there) return there;
      const near = nearOf(call);
      // What belongs to the thing itself makes no sense anywhere else.
      const planned = near && planFor(act, { ...ctx, near });
      if (!planned) return null;
      const stop = planned.plan.legs.find((l) => l.kind === "stop");
      const far = stop?.kind === "stop" ? Math.hypot(stop.at.x - near.x, stop.at.y - near.y) : 0;
      return far < NEAR_PX ? planned : null;
    };
    const nearOf = (call: OutingCall): { x: number; y: number } | null => {
      const r = call.el?.isConnected ? call.el.getBoundingClientRect() : null;
      return r ? { x: r.left + r.width / 2, y: r.top } : (call.at ?? cursor);
    };

    /** Something for now that there's room for. */
    const search = (call: OutingCall): Planned | null => {
      if (call.on && !EVERYWHERE.has(call.on) && !nearOf(call)) return null;
      const view = readPage();
      const ctx = context(call, view);
      if (!ctx) return null;
      const list = chosen({
        on: call.on,
        view,
        hour: new Date().getHours(),
        recent: recentlyDid(),
        seen,
        met: friendsMet(),
        here: friendsOnStage(),
        phone: view.w < 640,
      });
      const from = performance.now();
      const late = () => performance.now() - from > SEARCH_MS;
      for (const act of list) {
        if (late()) break;
        const planned = fit(call, act, { ...ctx, late });
        if (planned) return planned;
      }
      return null;
    };

    const plannedFor = (call: OutingCall): Planned | null => {
      if (!call.scene) return search(call);
      const act = ACT_BY_CODE.get(call.scene as PageSheetId);
      const ctx = act && context(call, readPage());
      const from = performance.now();
      const late = () => performance.now() - from > ASKED_SEARCH_MS;
      return ctx ? planFor(act, { ...ctx, late }) : null;
    };

    /** The scene itself, of a plan: what it plays on its part. */
    const stopOf = ({ plan }: Planned): Stop | undefined =>
      plan.legs.filter((l): l is Stop => l.kind === "stop").pop();

    /** Whether a plan still holds: its part where it was, and to be seen where they'd touch it. */
    const holds = (planned: Planned, at: Rect | null): boolean => {
      const { part } = planned;
      if (!part?.el) return true;
      if (!at || !part.el.isConnected) return false;
      const r = part.rect;
      if (Math.abs(at.left - r.left) > 1.5 || Math.abs(at.top - r.top) > 1.5) return false;
      const stop = stopOf(planned);
      if (!stop) return true;
      const p = touching(shapeFor(stop.reel, stop.rounds), stop.at, part);
      return stillThere(part, p.x, p.y);
    };
    /** Whether they'd stand in front of something at a place: the part's now, or where it was planned. */
    const inTheWay = (planned: Planned, at: Place): boolean => {
      const { part } = planned;
      const stop = stopOf(planned);
      if (!part || !stop) return false;
      const rect = part.el ? rectOf(part.el.getBoundingClientRect()) : part.rect;
      return inFront(shapeFor(stop.reel, stop.rounds), { ...part, rect }, at, readPage());
    };
    /** It doesn't: the same scene, where there's room for it now, and not on what let them down. */
    const anew = (sent: Sent, planned: Planned): Planned | null => {
      const { call } = sent;
      if (planned.part?.el) sent.not.push(planned.part.el);
      sent.tries += 1;
      const page = readPage();
      const given = sent.tries >= TRIES ? [] : page.parts;
      const view = { ...page, parts: given.filter((p) => !p.el || !sent.not.includes(p.el)) };
      const ctx = context(call, view);
      return ctx && fit(call, planned.act, ctx);
    };

    /** Whether his own figure is ours to hide: he's got nothing else on. */
    const hidden = (): boolean => {
      const m = useMascotStore.getState();
      if (m.acting || m.reactionQueue.length) return false;
      release ??= takePuppet(() => (out || reducedMotion ? AWAY : { ...AWAY, hidden: false }));
      return reducedMotion || puppetHost()?.showing() === true;
    };

    /** What they'll do, for the page as it's scrolled now; the pictures for it are sent for. */
    const prepare = (sent: Sent, planned: Planned | null) => {
      planned?.sheets.forEach(fetched);
      sent.planned = planned;
      sent.scroll = window.scrollY;
    };

    /** Somebody's sent for: off they go once their pictures are here, if the page is as it was. */
    const receive = (now: number) => {
      if (!coming) return;
      const { call, at } = coming;
      const { asked } = call;
      const wait = asked ? LOAD_MS.asked : call.on ? LOAD_MS.answer : LOAD_MS.idle;
      const m = useMascotStore.getState();
      const lost = () => {
        coming = null;
        letHimBe();
        if (asked) return m.playNow("shrug");
        if (call.on) noteMissed();
        call.otherwise?.();
      };
      if (now - at > wait) return lost();
      // He isn't on this page at all.
      if (!corner()) return lost();
      if (asked && !settled(now)) return;
      if (!coming.planned) prepare(coming, plannedFor(call));
      const { planned } = coming;
      if (!planned || planned.sheets.some(broken)) return lost();
      if (!planned.sheets.map(fetched).every(Boolean)) return;
      if (m.drag || m.talking || m.panel !== null) return asked ? undefined : lost();
      // He sets off once he has finished what he's doing.
      if (planned.plan.away && !hidden()) return;
      const part = planned.part;
      const gone = Math.abs(window.scrollY - coming.scroll) > 1;
      // The place for a card of their own was found before the visitor scrolled on.
      if (gone && planned.prop && asked)
        return now - scrolled < RESTED_MS ? undefined : prepare(coming, plannedFor(call));
      // What's pinned hasn't moved, but what's behind them there has.
      const spot = gone && part?.fixed && stopOf(planned)?.at;
      if (
        !holds(planned, part ? whereIs(part, { fixed: true, scroll: 0 }) : null) ||
        (spot && inTheWay(planned, spot))
      ) {
        // The page has changed since, or something is over it there.
        prepare(coming, anew(coming, planned));
        if (!coming.planned) lost();
        return;
      }
      // A card of their own goes where there's nothing: where that is now.
      const sure = planned.prop && !asked ? anew(coming, planned) : planned;
      if (!sure) return lost();
      coming = null;
      if (!sure.plan.away) letHimBe();
      begin(sure, call, now);
    };

    const call = (request: OutingCall): boolean => {
      stood = null;
      // The first call is older than this layer: the mouse hasn't moved under it yet.
      cursor ??= request.mouse ?? null;
      if (out || coming) {
        if (!request.asked) return false;
        // The visitor wants to see something else: whoever's out makes way.
        finish();
        coming = null;
      }
      if (!request.asked && !companyWelcome(reducedMotion)) return false;
      if (!useMascotStore.getState().ready) return false;
      if (request.scene && !ACT_BY_CODE.has(request.scene as PageSheetId)) return false;
      if (!request.asked && !corner()) return false;
      const planned = request.asked ? null : plannedFor(request);
      if (!request.asked && !planned) return false;
      if (request.asked) fetched(request.scene as PageSheetId);
      coming = {
        call: request,
        at: performance.now(),
        planned: null,
        scroll: 0,
        tries: 0,
        not: [],
      };
      prepare(coming, planned);
      run();
      return true;
    };

    const go = (how: "soon" | "fade" | "now") => {
      // Somebody the visitor asked for, not in sight yet, still comes.
      if (coming && (!coming.call.asked || how === "now")) {
        coming = null;
        if (!out) letHimBe();
      }
      if (!out) return;
      out.run.leave(performance.now(), how);
      if (out.run.over()) finish();
    };
    goRef.current = go;

    const onMove = (e: PointerEvent) => {
      cursor = e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
      go("soon");
    };
    const onScroll = (e: Event) => {
      scrolled = performance.now();
      if (!out) return;
      const { target } = e;
      // Something inside the page scrolled, with what they're on in it.
      if (
        target instanceof Element &&
        out.planned.part?.el &&
        target.contains(out.planned.part.el)
      ) {
        out.looked = 0;
        return lookBehind(RESTED_MS);
      }
      // What's pinned may not be yet, or not any more: a sticky card on its way.
      if (out.fixed) out.looked = 0;
      else spread(out);
      if (Math.abs(window.scrollY - out.scroll) > window.innerHeight * SCROLLED) go("fade");
      // They stay where they are, and other words have come up behind them.
      else if (out.fixed) lookBehind(RESTED_MS);
    };
    /** Something may have come where they are, in a while: then they're in its way. */
    let looking: ReturnType<typeof setTimeout> | undefined;
    const lookBehind = (ms: number) => {
      clearTimeout(looking);
      looking = setTimeout(() => {
        const stop = out && stopOf(out.planned);
        if (!out || !stop || out.planned.part?.el?.isConnected === false) return;
        const down = out.fixed ? 0 : window.scrollY - out.scroll;
        const at = {
          x: stop.at.x + out.moved.x,
          y: stop.at.y + out.moved.y - down,
          scale: stop.at.scale,
        };
        if (inTheWay(out.planned, at)) go("soon");
      }, ms);
    };
    const onPress = () => {
      if (out?.planned.prop) go("soon");
      else if (out) lookBehind(SETTLE_MS);
    };
    /** The rail opens over whoever is on its edge, or shuts and leaves them in the air. */
    const onRail = () => {
      if (out?.planned.part?.kind === "sidebar") go("fade");
      if (coming?.planned?.part?.kind === "sidebar") coming.planned = null;
    };
    const onHide = () => {
      if (document.hidden) go("now");
    };
    /** The page is shown to a room now: nobody asked for them there. */
    const shown = new MutationObserver(() => {
      if (document.documentElement.dataset.presenting !== undefined) go("now");
    });
    shown.observe(document.documentElement, { attributeFilter: ["data-presenting"] });
    let wide = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== wide) go("now");
      else if (out?.planned.part?.kind === "bottom") go("fade");
      else if (out) spread(out);
      wide = window.innerWidth;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("keydown", onKey, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("click", onPress, { passive: true, capture: true });
    document.addEventListener(APP_RAIL_EVENT, onRail);
    document.addEventListener("visibilitychange", onHide);
    const offStore = useMascotStore.subscribe((s, prev) => {
      if (!out && !coming) return;
      if (s.panel !== prev.panel && s.panel !== null) return go("now");
      if (s.drag && !prev.drag) return go("now");
      if ((s.talking && !prev.talking) || (s.awaiting && !prev.awaiting)) return go("now");
      const quiet = (h: readonly string[]) => h.some((x) => x.startsWith("scene:"));
      if (quiet(s.holds) && !quiet(prev.holds)) go("now");
    });
    // Focus or Quiet, just asked for: that's for whoever came by themselves.
    const offPrefs = useNotificationPrefsStore.subscribe(() => {
      const theirs = out ? !out.asked : coming && !coming.call.asked;
      if (theirs && !companyWelcome(reducedMotion)) go("soon");
    });

    clear();
    const unmount = mountOuting({ call, out: () => !!out || !!coming, back: () => go("now") });
    return () => {
      unmount();
      const sent = coming?.call.asked ? coming.call : null;
      if (sent) callOuting(sent);
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
      document.removeEventListener("click", onPress, { capture: true });
      document.removeEventListener(APP_RAIL_EVENT, onRail);
      clearTimeout(looking);
      shown.disconnect();
      document.removeEventListener("visibilitychange", onHide);
      offStore();
      offPrefs();
      goRef.current = () => {};
      coming = null;
      finish();
    };
  }, [buttonRef, reducedMotion]);

  // Another page: whatever they were on is gone.
  const firstPath = useRef(path);
  useEffect(() => {
    if (firstPath.current === path) return;
    firstPath.current = path;
    goRef.current("now");
  }, [path]);

  return createPortal(
    <div ref={layerRef} aria-hidden="true" className={styles.layer} style={{ display: "none" }}>
      <div ref={innerRef} className={styles.inner} />
    </div>,
    document.body
  );
}

/** Over what the page is made of, and under its header. */
const ON_THE_CARDS = 50;
/** Over the part they're on, and under whatever is over that. */
function layerFor(part: Part | null): number {
  if (part?.kind === "toast") {
    // The messages rise over a dialog while one is open.
    const list = part.el?.closest("[data-sonner-toaster]");
    return (parseInt(list ? getComputedStyle(list).zIndex : "") || 990) + 1;
  }
  if (part && (part.kind === "dialog" || part.el?.closest("[role='dialog'],[role='alertdialog']")))
    return 1001;
  if (part?.kind === "header" || !part) return 101;
  return ON_THE_CARDS;
}

/** Whether a part of the page can be moved a little without anything else noticing. */
const gives = (part: Part): boolean =>
  !!part.el && !part.fixed && GIVES.has(part.kind) && part.rect.bottom - part.rect.top < GIVES_MAX;

/** The part's own small move, as an animation on top of whatever it does itself. */
function giveWay(el: Element, how: string, by: number, at: Place, name: string): Giving {
  const add = { composite: "add" as const, fill: "both" as const };
  const none = { how: name, level: 0, to: 1 as const, dx: 0, dy: 0 };
  if (typeof el.animate !== "function") return { ...none, anim: null };
  const hold = (frames: Keyframe[]): Animation => {
    const anim = el.animate(frames, { duration: 1000, ...add });
    anim.pause();
    return anim;
  };
  switch (how) {
    case "sink":
    case "press":
    case "lift": {
      const dy = how === "lift" ? -by : by;
      return {
        ...none,
        dy,
        anim: hold([{ transform: "translateY(0px)" }, { transform: `translateY(${dy}px)` }]),
      };
    }
    case "tilt": {
      const r = el.getBoundingClientRect();
      // On a wide card a degree is a lot: its ends never go further than a few px.
      const deg =
        Math.sign(by) *
        Math.min(Math.abs(by), (Math.atan(7 / Math.max(1, r.width / 2)) * 180) / Math.PI);
      const dy = Math.tan((deg * Math.PI) / 180) * (at.x - (r.left + r.width / 2));
      return {
        ...none,
        dy,
        anim: hold([{ transform: "rotate(0deg)" }, { transform: `rotate(${deg.toFixed(2)}deg)` }]),
      };
    }
    case "shake": {
      const frames = [0, by, 0, -by, 0].map((x) => ({ transform: `translateX(${x}px)` }));
      return {
        ...none,
        anim: el.animate(frames, { duration: 130, iterations: Infinity, composite: "add" }),
      };
    }
    default: {
      const frames = [{ filter: "brightness(1)" }, { filter: "brightness(1.1)" }];
      return { ...none, anim: hold(frames) };
    }
  }
}
