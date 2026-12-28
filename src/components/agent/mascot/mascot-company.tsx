"use client";

/**
 * The stage Amr's friends come out on: a layer over the page, just behind him, on which
 * one visit at a time is drawn (engine/company/visit.ts says what's on it and when). He
 * stays the button's own sprite; while a picture with both of them in it is up, his steps
 * out of the way (engine/company/puppet.ts).
 *
 * The layer never takes a click: only a friend's own figure does, while it stands there
 * and nothing of the page's is under it. It can be patted, picked up and dropped. They
 * leave when the visitor types, scrolls on, goes to another page or opens his panel.
 *
 * It's code and pictures of its own, loaded the first time somebody is let in
 * (engine/company/gate.ts). Drawn by hand, picture by picture, like his clip layer; React
 * only holds the layer. Screen readers aren't told: nothing here is information.
 */

import { useEffect, useRef, type RefObject } from "react";
import { usePathname } from "next/navigation";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { did, friendsMet, meet, recentlyDid } from "@/lib/agent/mascot/mind";
import { friendsOnStage } from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { APP_RAIL_EVENT, APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { playMascotSound } from "./engine/audio/mascot-audio";
import type { Actor, StagePicture } from "./engine/company/actor";
import { acquaintances, chooseAct, visitKey } from "./engine/company/choose";
import { callCompany, mountCompany, noteVisit, type CompanyCall } from "./engine/company/gate";
import { puppetHost, takePuppet, type PuppetFrame } from "./engine/company/puppet";
import {
  ACTS,
  CROWDS,
  ROPE,
  TREAT,
  friendOf,
  type Act,
  type CrowdName,
  type FriendId,
} from "./engine/company/scripts";
import {
  STAGE_COLUMNS,
  STAGE_SCALE,
  STAGE_SHEETS,
  type StageId,
} from "./engine/company/stage-sheets";
import {
  createVisit,
  packsFor,
  placeAct,
  sheetsFor,
  standsOf,
  type Visit,
  type VisitPlan,
} from "./engine/company/visit";
import { FIGURE_BOTTOM, SHEET } from "./engine/figure-metrics";
import { DECODE_WAIT_MS } from "./engine/packs";
import { controlsUnder } from "./mascot-nudge";
import styles from "./mascot-company.module.css";

/** Where the middle of his feet is in his box, in units. */
const FEET_X = 97.4;
/** Sent for this long ago and still not all here: the moment has passed. */
const LOAD_MS = 15_000;
/** Sent for by name, they're worth a longer wait; then he owns up that nobody made it. */
const ASKED_MS = 30_000;
/** A friend looks up when the cursor is this close to it, px. */
const NEAR_PX = 56;
/** A press that moves this far, px, picks it up. */
const LIFT_PX = 6;
/** Scrolled this share of the screen on, the visitor is reading elsewhere. */
const SCROLLED = 0.7;
/** How long it takes the stage to clear when everybody has to go at once. */
const CLEAR_MS = 160;
/** No more scrolling for this long: what's under a friend is looked at again. */
const SCROLL_ENDS_MS = 200;
/** The rope is in the visitor's hand while the cursor has moved this lately. */
const PULLING_MS = 4000;
/** He's where he'll stay, his panel shut and his dock left, once he hasn't moved for this long. */
const SETTLED_MS = 120;
/** Longer than he takes to slide out of the way of something of the page's (useStepAside). */
const RISING_MS = 700;

const isCrowd = (name: string): name is CrowdName => name in CROWDS;
const actNamed = (scene: string): Act | undefined =>
  isCrowd(scene) ? CROWDS[scene] : ACTS.get(scene as StageId);

/** His corner, as a visit starts: everything on the stage is counted from here. */
interface Home {
  /** Px a unit. */
  scale: number;
  /** His feet, from the layer's left; the floor, from its bottom. */
  x: number;
  floor: number;
  width: number;
}

/** Somebody sent for and not here yet: when that was, and what was asked. */
interface Sent {
  act: Act;
  at: number;
  asked: boolean;
  call: CompanyCall;
}

/** One of them is in home's opening panel, and nobody is on the page twice. */
const isOnHome = (act: Act): boolean =>
  standsOf(act).cast.some(([id]) => friendsOnStage().includes(id));

/** The stage sheets, fetched once each. */
const images = new Map<StageId, { img: HTMLImageElement; ok: boolean; failed: boolean }>();
function fetched(sheet: StageId): boolean {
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
    next.img.src = STAGE_SHEETS[sheet].src;
    images.set(sheet, next);
    entry = next;
  }
  return entry.ok;
}
const broken = (sheet: StageId): boolean => images.get(sheet)?.failed === true;

export default function MascotCompany({
  buttonRef,
  width,
}: {
  /** His button: they come to wherever it stands. */
  buttonRef: RefObject<HTMLElement | null>;
  /** How wide his box is drawn, px. */
  width: number;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const path = usePathname();
  const latest = useRef({ width });
  latest.current = { width };
  const goRef = useRef<(how: "walk" | "hurry" | "now") => void>(() => {});

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let raf = 0;
    let coming: Sent | null = null;
    /** Where he stood when last looked at, while somebody's on the way, and since when. */
    let stood: { x: number; floor: number; since: number } | null = null;
    let visit: Visit | null = null;
    /** What the visitor asked for, while they're here for it. */
    let asking: Sent | null = null;
    /** He's sliding up or down till about then. */
    let rising = 0;
    let napping = false;
    let home: Home | null = null;
    let release: (() => void) | null = null;
    let amr: PuppetFrame | null = null;
    let clearing: ReturnType<typeof setTimeout> | undefined;
    /** Whether a hand can take hold of a friend where it stands: nothing of the page's is under it. */
    const free = new Map<FriendId, { x: number; scrolls: number; ok: boolean }>();
    let scrolls = 0;
    let scrolledFrom = 0;
    let cursor: { x: number; y: number; at: number } | null = null;
    let held: { id: FriendId; pointer: number; x: number; y: number; lifted: boolean } | null =
      null;
    const nodes = new Map<string, HTMLElement>();
    const painted = new Map<HTMLElement, string>();

    /** Where he stands now, however far a walk has taken him from it. */
    const measure = (): { home: Home; side: "left" | "right"; right: number } | null => {
      const button = buttonRef.current;
      if (!button) return null;
      const b = button.getBoundingClientRect();
      const s = stage.getBoundingClientRect();
      const off = parseFloat(button.style.translate) || 0;
      const scale = latest.current.width / SHEET.cellW;
      const x = b.left - off - s.left + FEET_X * scale;
      return {
        home: { scale, x, floor: s.bottom - (b.top + FIGURE_BOTTOM * scale), width: s.width },
        side: useMascotStore.getState().placed.side,
        right: s.width - x,
      };
    };

    /** Whether nothing of the page's is in a box of the screen. */
    const nothingUnder = (box: Parameters<typeof controlsUnder>[0]): boolean =>
      controlsUnder(box, {
        elementsFromPoint: (x, y) => document.elementsFromPoint(x, y),
        ignore: (el) => !!buttonRef.current?.contains(el) || stage.contains(el),
      }).length === 0;

    /** Whether nothing of the page's is where they'd stand. */
    const isFree = (plan: VisitPlan, at: Home): boolean => {
      const placed = placeAct(plan.act, plan.room, plan.side);
      if (!placed || !document.elementsFromPoint) return false;
      const s = stage.getBoundingClientRect();
      const { w, tall } = STAGE_SHEETS[plan.act.code];
      const box = {
        left: s.left + at.x + placed.from * at.scale,
        width: (w / STAGE_SCALE) * at.scale,
        height: Math.min(tall, 150) * at.scale,
        top: s.bottom - at.floor - Math.min(tall, 150) * at.scale,
      };
      const n = Math.max(1, Math.round(box.width / 60));
      return Array.from({ length: n }, (_, i) => i).every((i) =>
        nothingUnder({ ...box, left: box.left + (box.width * i) / n, width: box.width / n })
      );
    };

    /**
     * Whether a hand can take hold of this friend: always while it's in one, never on its way
     * somewhere, and else only where it doesn't stand on something of the page's.
     */
    const touchable = (actor: Actor, h: Home): boolean => {
      const mode = actor.mode();
      if (mode === "carried") return true;
      if (mode === "away" || mode === "walking" || mode === "falling") return false;
      const x = actor.x();
      const known = free.get(actor.id);
      if (known && known.x === x && known.scrolls === scrolls) return known.ok;
      const { left, right, bottom, tall } = boxOf(actor, h);
      const ok =
        !document.elementsFromPoint ||
        nothingUnder({ left, width: right - left, top: bottom - tall, height: tall });
      free.set(actor.id, { x, scrolls, ok });
      return ok;
    };

    const node = (key: string, className: string): HTMLElement => {
      let el = nodes.get(key);
      if (!el) {
        el = document.createElement("div");
        el.className = className;
        el.dataset.amrGuest = key;
        nodes.set(key, el);
        stage.appendChild(el);
      }
      return el;
    };
    const setStyle = (el: HTMLElement, css: string) => {
      if (painted.get(el) === css) return;
      painted.set(el, css);
      el.style.cssText = css;
    };

    /** One picture, its `at` where it belongs. */
    const paint = (p: StagePicture, h: Home) => {
      const sheet = STAGE_SHEETS[p.sheet];
      const px = (h.scale / STAGE_SCALE) * p.k;
      const [w, tall] = [sheet.w * px, sheet.h * px];
      const across = p.at[0] * h.scale * p.k;
      const left = h.x + p.x * h.scale - (p.flip ? w - across : across);
      const bottom = h.floor + p.y * h.scale - (tall - p.at[1] * h.scale * p.k);
      const el = node(p.key, styles.guest);
      const [col, row] = [(p.slot - 1) % STAGE_COLUMNS, Math.floor((p.slot - 1) / STAGE_COLUMNS)];
      setStyle(
        el,
        `width:${w.toFixed(2)}px;height:${tall.toFixed(2)}px;` +
          `transform:translate(${left.toFixed(1)}px,${(-bottom).toFixed(1)}px)${p.flip ? " scaleX(-1)" : ""};` +
          `background-image:url(${sheet.src});` +
          `background-size:${(w * STAGE_COLUMNS).toFixed(2)}px ${(tall * 2).toFixed(2)}px;` +
          `background-position:${(-col * w).toFixed(2)}px ${(-row * tall).toFixed(2)}px;` +
          (p.opacity < 1 ? `opacity:${p.opacity.toFixed(2)};` : "")
      );
      el.dataset.amrSlot = `${p.sheet}.${p.slot}`;
    };

    /** The part of a friend a finger or a cursor can take hold of. */
    const grip = (id: FriendId, p: StagePicture, h: Home) => {
      const el = nodes.get(id);
      const actor = visit?.actor(id);
      if (!el || !actor) return;
      let hit = el.firstElementChild as HTMLElement | null;
      if (!hit) {
        hit = document.createElement("span");
        hit.className = styles.guestHit;
        hit.addEventListener("pointerdown", (e) => onGrip(e, id));
        hit.addEventListener("pointermove", onDrag);
        hit.addEventListener("pointerup", onLetGo);
        hit.addEventListener("pointercancel", onLetGo);
        el.appendChild(hit);
      }
      const sheet = STAGE_SHEETS[p.sheet] as { x: Readonly<Record<string, number>>; floor: number };
      const scale = h.scale * p.k;
      const tall = friendOf(id).tall * 177 * scale;
      const mid = (sheet.x[id] ?? 0) * scale;
      setStyle(
        hit,
        `left:${(mid - tall * 0.34).toFixed(1)}px;width:${(tall * 0.68).toFixed(1)}px;` +
          `top:${(sheet.floor * scale - tall).toFixed(1)}px;height:${tall.toFixed(1)}px;` +
          `pointer-events:${touchable(actor, h) ? "auto" : "none"};`
      );
    };

    /** What a crowd holds on to and its sheet doesn't draw (scripts.ts ROPE, TREAT). */
    const paintExtras = (p: StagePicture | undefined, h: Home, now: number) => {
      const drop = (key: string) => {
        nodes.get(key)?.remove();
        nodes.delete(key);
      };
      const at = (x: number, y: number) => ({
        x: h.x + ((p?.x ?? 0) + x) * h.scale,
        y: h.floor + ((p ? STAGE_SHEETS[p.sheet].floor : 0) - y) * h.scale,
      });
      const end = p?.sheet === ROPE.sheet ? ROPE.ends[p.slot - 1] : undefined;
      if (end && !reducedMotion) {
        const from = at(end[0], end[1]);
        const s = stage.getBoundingClientRect();
        const hand =
          cursor && now - cursor.at < PULLING_MS && cursor.x - s.left < from.x - 24
            ? { x: cursor.x - s.left, y: s.bottom - cursor.y }
            : { x: -20, y: from.y + 6 };
        const [dx, dy] = [hand.x - from.x, hand.y - from.y];
        setStyle(
          node("rope", styles.guestRope),
          `width:${Math.hypot(dx, dy).toFixed(1)}px;` +
            `transform:translate(${from.x.toFixed(1)}px,${(-from.y).toFixed(1)}px) rotate(${Math.atan2(-dy, dx).toFixed(4)}rad);`
        );
      } else drop("rope");
      if (p?.sheet === TREAT.sheet && p.slot <= TREAT.until) {
        const spot = at(TREAT.at[0], TREAT.at[1]);
        const size = 22 * h.scale;
        setStyle(
          node("treat", styles.guestTreat),
          `width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;` +
            `transform:translate(${(spot.x - size / 2).toFixed(1)}px,${(size / 2 - spot.y).toFixed(1)}px);`
        );
      } else drop("treat");
    };

    const strings = (next: PuppetFrame | null) => {
      amr = next;
      if (next && !release) release = takePuppet(() => amr);
      else if (!next && release) {
        release();
        release = null;
      }
    };

    /** The stage is empty again. */
    const clear = () => {
      strings(null);
      nodes.forEach((el) => el.remove());
      nodes.clear();
      painted.clear();
      free.clear();
      stage.style.zIndex = "";
      stage.style.opacity = "";
      delete stage.dataset.amrCompany;
    };
    const finish = () => {
      if (visit) noteVisit();
      visit = null;
      asking = null;
      napping = false;
      held = null;
      strings(null);
      if (nodes.size) {
        stage.style.opacity = "0";
        clearTimeout(clearing);
        clearing = setTimeout(clear, CLEAR_MS);
      } else clear();
    };

    const begin = (plan: VisitPlan, asked: boolean, now: number) => {
      const at = measure();
      const sent = coming;
      coming = null;
      if (!at) return;
      clearTimeout(clearing);
      clear();
      home = at.home;
      // Nobody asked, and there's something of the page's where they'd stand.
      if (!asked && !isFree(plan, home)) return noteVisit();
      visit = createVisit(
        plan,
        {
          ready: (packs) => puppetHost()?.ready(packs) ?? false,
          showing: () => puppetHost()?.showing() ?? false,
          wave: () => {
            const m = useMascotStore.getState();
            if (!m.reactionQueue.length && !m.holds.length) m.queueReaction("wave");
          },
        },
        now
      );
      if (!visit) return;
      asking = asked ? sent : null;
      rising = 0;
      scrolledFrom = window.scrollY;
      // Asked for by daylight it's a visit like the others: nothing of his own cuts in.
      napping = plan.act.loop !== undefined && !asked;
      stage.dataset.amrCompany = plan.act.code;
      noteVisit();
      did(visitKey(plan.act));
      visit.cast.forEach((id) => meet(id));
    };

    /** Everything is in, and he's got nothing else on. */
    const canBegin = (plan: VisitPlan, asked: boolean): boolean => {
      const sheets = sheetsFor(plan).map(fetched).every(Boolean);
      const packs = puppetHost()?.ready(packsFor(plan)) ?? false;
      const m = useMascotStore.getState();
      return (
        sheets &&
        packs &&
        // Asked for, they set off at once and wait beside him till he's done. What's already
        // going on when it shows has him in it from the start, so that waits for him first.
        ((asked && !plan.sudden && !plan.still) || (!m.acting && !m.reactionQueue.length)) &&
        !m.drag &&
        !m.talking &&
        m.panel === null
      );
    };

    /** He's back where he stands, and stays there: his panel closed, nobody carrying him. */
    const settled = (now: number): boolean => {
      const at = measure();
      const { panel, drag } = useMascotStore.getState();
      if (!at || panel !== null || drag) {
        stood = null;
        return false;
      }
      const { x, floor } = at.home;
      if (!stood || Math.abs(stood.x - x) > 0.5 || Math.abs(stood.floor - floor) > 0.5)
        stood = { x, floor, since: now };
      return now - stood.since >= SETTLED_MS;
    };

    /** Somebody's on the way: in they come once everything is here, if there's room where he is. */
    const receive = (now: number) => {
      if (!coming) return;
      const { act, at, asked } = coming;
      const m = useMascotStore.getState();
      // They were coming to sit down by him asleep, and he's up.
      if (act.loop && !asked && !m.holds.includes("sleeping")) {
        coming = null;
        return;
      }
      const sheets = sheetsFor({ act, still: reducedMotion });
      let lost = Date.now() - at > (asked ? ASKED_MS : LOAD_MS) || sheets.some(broken);
      // Asked for from his panel, he may still be on his way back from his place in it.
      if (!lost && (!asked || settled(now))) {
        // Where he stands now, not where he stood when they were sent for.
        const plan = m.placed.edge === "top" ? null : planFor(act, asked);
        if (!plan) lost = true;
        else if (canBegin(plan, asked)) return begin(plan, asked, now);
      }
      if (!lost) return;
      coming = null;
      if (asked) m.playNow("shrug");
    };

    const tick = (now: number) => {
      raf = 0;
      receive(now);
      if (visit && home) {
        if (now < rising) stepUp();
        if (cursor && visit.phase() === "stay") look(cursor.x, cursor.y, now);
        const { pictures, amr: his, done } = visit.frame(now);
        const keys = new Set(pictures.map((p) => p.key));
        nodes.forEach((el, key) => {
          if (keys.has(key) || key === "rope" || key === "treat") return;
          el.remove();
          nodes.delete(key);
          // Gone from under the hand that had it: the next one can be taken.
          if (held?.id === key) held = null;
        });
        for (const p of pictures) {
          paint(p, home);
          if (p.key !== "act") grip(p.key as FriendId, p, home);
        }
        paintExtras(
          pictures.find((p) => p.key === "act"),
          home,
          now
        );
        // In the visitor's hand it's in front of everything of his.
        stage.style.zIndex = pictures.some((p) => p.front) ? "51" : "";
        strings(his);
        if (done) finish();
      }
      if (coming || visit) raf = requestAnimationFrame(tick);
    };
    const run = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    /** He's sliding up or down out of the way of something of the page's: they go with him. */
    const stepUp = () => {
      const at = measure();
      if (!at || !home || at.home.floor === home.floor) return;
      home = { ...home, floor: at.home.floor };
      free.clear();
    };
    /** Asked for, and nobody's in sight yet. */
    const onTheirWay = (): boolean => (visit ? !!asking && !nodes.size : !!coming?.asked);
    /** Asked for and not with him yet, they're sent for again when he goes to another corner. */
    const comeRound = (): boolean => {
      if (!visit) return !!coming?.asked;
      const sent = visit.phase() === "enter" ? asking : null;
      if (!sent) return false;
      finish();
      coming = { ...sent, at: Date.now() };
      stood = null;
      run();
      return true;
    };

    const planFor = (act: Act, asked: boolean): VisitPlan | null => {
      const at = measure();
      if (!at) return null;
      const { home: h, side, right } = at;
      const plan: VisitPlan = {
        act,
        side,
        room: { left: h.x / h.scale, right: right / h.scale },
        meeting: standsOf(act).cast.some(([id]) => !friendsMet().includes(id)),
        sudden: act === CROWDS.busy || act === CROWDS.nap,
        still: reducedMotion,
        ...(asked ? { stay: 14_000 } : {}),
      };
      return placeAct(act, plan.room, side) ? plan : null;
    };

    const call = (request: CompanyCall): boolean => {
      const { scene, asked = false } = request;
      stood = null;
      if (visit || coming) {
        if (!asked) return false;
        // The visitor wants to see something else: whoever's there makes way.
        visit?.leave(performance.now(), "now");
        finish();
        coming = null;
      }
      if (!asked && reducedMotion) return false;
      const m = useMascotStore.getState();
      if (!m.ready) return false;
      // They need a floor under them: hanging from the header he has none. Asked for, they're
      // sent for first and it's looked at again as they come: he may still be in his panel.
      if (!asked && m.placed.edge === "top") return false;
      let act: Act | null | undefined = scene ? actNamed(scene) : null;
      if (scene && act && !asked) {
        if (!acquaintances(act, friendsMet())) return false;
        if (isOnHome(act)) return false;
      }
      if (!scene) {
        const at = measure();
        if (!at) return false;
        const hour = new Date().getHours();
        act = chooseAct({
          path: window.location.pathname,
          evening: hour >= 18 || hour < 5,
          met: friendsMet(),
          recent: recentlyDid(),
          here: friendsOnStage(),
          room: { left: at.home.x / at.home.scale, right: at.right / at.home.scale },
          side: at.side,
        });
      }
      const at = measure();
      if (!act || !at) return false;
      const plan = asked ? null : planFor(act, false);
      if (!asked && !(plan && isFree(plan, at.home))) return false;
      sheetsFor({ act, still: reducedMotion }).forEach(fetched);
      coming = { act, at: Date.now(), asked, call: request };
      run();
      return true;
    };

    const go = (how: "walk" | "hurry" | "now") => {
      // Somebody the visitor asked for, not in sight yet, still comes: to where he is by then.
      if (how !== "now" && onTheirWay() && comeRound()) return;
      coming = null;
      if (!visit) return;
      visit.leave(performance.now(), how);
      if (visit.phase() === "done") finish();
    };
    goRef.current = go;

    // The visitor's hand on a friend.
    const boxOf = (actor: Actor, h: Home) => {
      const s = stage.getBoundingClientRect();
      const tall = friendOf(actor.id).tall * 177 * h.scale;
      const x = s.left + h.x + actor.x() * h.scale;
      return { left: x - tall * 0.34, right: x + tall * 0.34, bottom: s.bottom - h.floor, tall };
    };
    const look = (x: number, y: number, now: number) => {
      visit?.cast.forEach((id) => {
        const actor = visit?.actor(id);
        if (!actor || !home) return;
        const b = boxOf(actor, home);
        const dx = Math.max(b.left - x, 0, x - b.right);
        const dy = Math.max(b.bottom - b.tall - y, 0, y - b.bottom);
        actor.near(Math.hypot(dx, dy) < NEAR_PX && touchable(actor, home), now);
      });
    };
    /** A point of the screen on the stage: units from his feet, and up from the floor. */
    const onStage = (x: number, y: number, h: Home): [number, number] => {
      const s = stage.getBoundingClientRect();
      return [(x - s.left - h.x) / h.scale, (s.bottom - h.floor - y) / h.scale];
    };
    function onGrip(e: PointerEvent, id: FriendId): void {
      if (!visit || held || e.button > 0) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      held = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, lifted: false };
    }
    function onDrag(e: PointerEvent): void {
      if (!held || !home || e.pointerId !== held.pointer) return;
      const actor = visit?.actor(held.id);
      if (!actor) return;
      if (!held.lifted) {
        if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < LIFT_PX) return;
        held.lifted = actor.lift(performance.now());
        if (!held.lifted) return;
        visit?.touched(held.id, "lift", performance.now());
      }
      actor.carry(...onStage(e.clientX, e.clientY, home));
    }
    function onLetGo(e: PointerEvent): void {
      if (!held || e.pointerId !== held.pointer) return;
      const { id, lifted } = held;
      held = null;
      const now = performance.now();
      const actor = visit?.actor(id);
      if (!actor) return;
      if (lifted) {
        actor.drop(now);
        visit?.touched(id, "drop", now);
        playMascotSound("land");
      } else if (e.type === "pointerup" && actor.tap(now)) {
        visit?.touched(id, "tap", now);
        playMascotSound("click");
      }
    }

    const onMove = (e: PointerEvent) => {
      cursor = { x: e.clientX, y: e.clientY, at: performance.now() };
    };
    const onKey = (e: KeyboardEvent) => {
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      // Asked for and not here yet, they still come: the keyboard may be what asked.
      go("hurry");
    };
    let scrolling: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (!visit) return;
      if (Math.abs(window.scrollY - scrolledFrom) > window.innerHeight * SCROLLED) go("hurry");
      // Something else of the page's is under them now.
      clearTimeout(scrolling);
      scrolling = setTimeout(() => {
        scrolls += 1;
      }, SCROLL_ENDS_MS);
    };
    /** The app's rail opened or shut: the stage begins at it, and he hasn't moved. */
    const onRail = () => {
      const at = visit && home ? measure() : null;
      if (!at || !home) return;
      home = { ...home, x: at.home.x, width: at.home.width };
      cancelAnimationFrame(raf);
      tick(performance.now());
    };
    const onHide = () => {
      if (document.hidden) go("now");
    };
    let wide = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== wide) go("now");
      wide = window.innerWidth;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("keydown", onKey, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener(APP_RAIL_EVENT, onRail);
    document.addEventListener("visibilitychange", onHide);
    const offStore = useMascotStore.subscribe((s, prev) => {
      if (!visit && !coming) return;
      if (s.panel !== prev.panel && s.panel !== null) return go("now");
      if (s.drag && !prev.drag) return go("hurry");
      // Somebody the visitor asked for steps up with him, and comes to wherever he goes.
      const [to, from] = [s.placed, prev.placed];
      if (to.side !== from.side || to.edge !== from.edge) {
        if (!comeRound()) return go("hurry");
      } else if (s.lift !== prev.lift) {
        if (!(visit ? asking : coming?.asked)) return go("hurry");
        rising = performance.now() + RISING_MS;
      }
      const quiet = (h: readonly string[]) => h.some((x) => x.startsWith("scene:"));
      if (quiet(s.holds) && !quiet(prev.holds)) go("hurry");
    });

    const unmount = mountCompany({
      call,
      onStage: () => {
        if (coming) return coming.act.loop && !coming.asked ? "nap" : "visit";
        return visit ? (napping ? "nap" : "visit") : null;
      },
      ready: (scene) => {
        const act = actNamed(scene);
        const plan = act && planFor(act, false);
        if (!plan || !acquaintances(plan.act, friendsMet()) || isOnHome(plan.act)) return false;
        const sheets = sheetsFor(plan).map(fetched).every(Boolean);
        return (puppetHost()?.ready(packsFor(plan)) ?? false) && sheets;
      },
    });

    return () => {
      unmount();
      // Somebody on their way still comes, once the stage is up again.
      const sent = coming ?? (onTheirWay() ? asking : null);
      if (sent) callCompany(sent.call);
      cancelAnimationFrame(raf);
      clearTimeout(clearing);
      clearTimeout(scrolling);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener(APP_RAIL_EVENT, onRail);
      document.removeEventListener("visibilitychange", onHide);
      offStore();
      goRef.current = () => {};
      visit = null;
      coming = null;
      clear();
    };
  }, [buttonRef, reducedMotion]);

  // Another page: they walk off while it opens.
  const firstPath = useRef(path);
  useEffect(() => {
    if (firstPath.current === path) return;
    firstPath.current = path;
    goRef.current("hurry");
  }, [path]);

  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      data-amr-stage
      className={styles.stage}
      style={{ left: `var(${APP_RAIL_VAR}, 0px)` }}
    />
  );
}
