"use client";

/**
 * What happens in home's opening panel: this visit's opening (pick.ts), played on a
 * canvas between the place's far and near layers (play.ts is the clockwork, art.ts its
 * pictures), with a caption that says who is on and leads to the tool it's about.
 *
 * There is one Amr. While the stage has him his corner shows his name plate; when his
 * part is over, or the visitor scrolls on or asks for him, he steps out of the panel and
 * comes down to his corner (lib/agent/mascot/on-stage.ts, mascot-assistant.tsx). His
 * friend stays in the panel and answers a tap, a cursor and a lift, as it does beside him.
 *
 * It starts by itself, so it can be paused, and it isn't shown at all where the visitor
 * counts bytes; asked for calm (reduced motion, Quiet, Focus, the quiet hours) it's one
 * still picture of the moment. Screen readers get the caption only.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, Pause, Play as PlayIcon, RefreshCw } from "lucide-react";
import Link from "@/components/motion/transition-link";
import { visitKey } from "@/components/agent/mascot/engine/company/choose";
import {
  companyWelcome,
  lineIsOpen,
  noteVisit,
} from "@/components/agent/mascot/engine/company/gate";
import { drawnReady } from "@/components/agent/mascot/engine/drawn-ready";
import { friendOf, type FriendId } from "@/components/agent/mascot/engine/company/scripts";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { did, meet } from "@/lib/agent/mascot/mind";
import {
  amrInCorner,
  amrOnStage,
  callAmrUp,
  letAmrGo,
  noteFriendsOnStage,
  takeAmr,
  type StageFlight,
  type StageSpot,
} from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";
import { getToolById } from "@/lib/constants/tools";
import type { InkScene } from "@/lib/ink/types";
import { isQuietNow } from "@/lib/notify/quiet-now";
import { createArt, fetchForCorner, paintPuff, type Art } from "./art";
import { castNames, openingOf, type Opening } from "./openings";
import { pickOpening, type Keep } from "./pick";
import { loadPlace } from "./places";
import {
  amrIn,
  createPlay,
  entrancesFor,
  ofScene,
  ofSet,
  packsOf,
  sheetsOf,
  type AmrPicture,
  type Entrance,
  type Play,
  type PlayFrame,
  type PlayPicture,
  type PlayPlan,
} from "./play";
import { STAGE, castOf, sceneOf } from "./scenes";
import { __forgetPlayedForTests, notePlayed, playedLately } from "./this-visit";
import styles from "./opening.module.css";

/** How far over the frame a figure may reach, as a share of the panel's height. */
const OVER = 0.16;
/** The room has this long to ink in before anybody sets foot in it. */
const ROOM_FIRST_MS = 650;
/** Its pictures still not here, with somebody looking: the panel stays a drawing of the place. */
const LOAD_MS = 15_000;
/** Nobody came for him from his corner in this long: he walks off by himself. */
const FETCHED_MS = 4500;
/** It begins once this share of the panel shows; scrolled on so far that less does, he comes along. */
const IN_VIEW = 0.35;
/** The site's header, px: what's under it isn't seen. */
const HEADER = 56;
/**
 * When it's over the friend moves about this long by itself (under the five seconds that
 * anything may that can't be paused, WCAG 2.2.2), finishes what it's doing, and keeps still.
 */
const AWAKE_MS = 4000;
/** And this long once the visitor has come near it or touched it. */
const PLAYFUL_MS = 20_000;
/** However busy it looks: under a cursor left lying there it's the same picture for ever. */
const LONGEST_AWAKE_MS = 45_000;
/** A friend looks up when the cursor is this close to it, px. */
const NEAR_PX = 40;
/** A press that moves this far, px, picks it up. */
const LIFT_PX = 6;
/** Dealt and not shown yet: home left before it began doesn't use one up. */
let dealt: Opening | null = null;
const deal = (): Opening => (dealt ??= pickOpening(keep));

/** The pack where this browser can't keep it (blocked, or full): as long as the page lasts. */
let unkept: string | null = null;
const keep: Keep = {
  // Blocked, both throw; pickOpening expects that of the first.
  getItem: (key) => unkept ?? window.localStorage.getItem(key),
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      unkept = null;
    } catch {
      unkept = value;
    }
  },
};

type Mode = "idle" | "playing" | "paused" | "over";

/** On its way: it begins when its place and pictures are in and the panel is looked at. */
interface Coming {
  opening: Opening;
  plan: PlayPlan;
  art: Art;
  /** The place has been drawing itself in since then; 0 while it isn't here. */
  drawing: number;
  /** Somebody has been waiting for the pictures since then. */
  since: number | null;
}

interface Running {
  play: Play;
  plan: PlayPlan;
  art: Art;
  /** What the clock has been stopped for so far. */
  held: number;
}

export function OpeningShow({
  room,
  setPlace,
}: {
  room: InkScene;
  setPlace: (scene: InkScene) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const reducedMotion = usePrefersReducedMotion();
  const [opening, setOpening] = useState<Opening | null>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const api = useRef<{ again: () => void; pause: (on: boolean) => void } | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const hits = hitsRef.current;
    const ctx = canvas?.getContext("2d");
    if (!box || !canvas || !hits || !ctx) return;

    let disposed = false;
    let raf = 0;
    let run: Running | null = null;
    let coming: Coming | null = null;
    /** He's on his way up from his corner. */
    let flight: StageFlight | null = null;
    let stoppedAt: number | null = null;
    let paused = false;
    /** Any of the panel shows, and enough of it. */
    let inView = true;
    let looked = true;
    /** He's on his way to his corner since then; and when it's all over. */
    let leaving = 0;
    let ended = false;
    /** He walks off, since nobody came for him. */
    let walking = false;
    /** Paused as he was stepping out: his friends then keep still at once. */
    let hushed = false;
    /** What it may want later on is on its way. */
    let fetched = false;
    let quietSince = 0;
    let awake = AWAKE_MS;
    let nearby = false;
    let drawn = "";
    /** Each figure as it was last drawn, for one whose next picture isn't in yet. */
    const shown = new Map<string, PlayPicture>();
    let amrShown: AmrPicture | null = null;
    /** Where he is on the stage this very frame. */
    let amrNow: AmrPicture | null = null;
    let size = { w: 0, h: 0, unit: 1, density: 1 };
    const spans = new Map<FriendId, HTMLSpanElement>();
    let held: { id: FriendId; pointer: number; x: number; y: number; lifted: boolean } | null =
      null;

    // ── The stage on the screen ─────────────────────────────────────────────

    const measure = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      const ratio = Math.min(3, window.devicePixelRatio || 1);
      const unit = w / STAGE.w;
      size = { w, h, unit, density: unit * ratio };
      const [cw, ch] = [Math.round(w * ratio), Math.round(h * (1 + OVER) * ratio)];
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        drawn = "";
      }
    };
    /** The stage's floor, from the panel's top, px. */
    const floorPx = () => size.h - (STAGE.h - STAGE.floor) * size.unit;
    /** A place on the stage as viewport px, and how big he is there. */
    const onScreen = (x: number, y: number, k = 1): StageSpot => {
      const r = box.getBoundingClientRect();
      const [left, top] = [r.left + x * size.unit, r.top + floorPx() - y * size.unit];
      return { x: left, y: top, unit: size.unit * k };
    };
    const onStage = (x: number, y: number): [number, number] => {
      const r = box.getBoundingClientRect();
      return [(x - r.left) / size.unit, (r.top + floorPx() - y) / size.unit];
    };

    /** How much of the panel shows; all of it where nothing can be measured. */
    const share = () => {
      const r = box.getBoundingClientRect();
      if (!r.height) return 1;
      const seen = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, HEADER);
      return Math.max(0, seen / r.height);
    };

    const paint = ({ pictures, amr, puffs }: PlayFrame, art: Art) => {
      const key = JSON.stringify([
        amr && [amr.f, Math.round(amr.x * 4), Math.round(amr.y * 4), amr.k, amr.opacity],
        ...pictures.map((p) => [
          p.sheet,
          p.slot,
          Math.round(p.x * 4),
          Math.round(p.y * 4),
          p.flip,
          p.opacity,
          p.crop,
        ]),
        ...puffs.map((p) => [p.at, Math.round(p.grown * 200)]),
      ]);
      if (key === drawn) return;
      drawn = key;
      const px = canvas.width / STAGE.w;
      const top = canvas.height / px - STAGE.h;
      ctx.setTransform(px, 0, 0, px, 0, 0);
      ctx.clearRect(0, 0, STAGE.w, canvas.height / px);
      ctx.imageSmoothingQuality = "high";
      const floor = top + STAGE.floor;
      const inHand = (p: PlayPicture) => p.front;
      // What comes down from above comes into the picture from behind its frame.
      const framed = (from: { y: number }, then: () => void) => {
        ctx.save();
        if (from.y > 0) {
          ctx.beginPath();
          ctx.rect(0, top, STAGE.w, STAGE.h);
          ctx.clip();
        }
        then();
        ctx.restore();
      };
      // One whose picture isn't in yet stays as it was, and is tried again next frame.
      const draw = (p: PlayPicture) => {
        if (art.drawFigure(ctx, p, floor)) return void shown.set(p.key, p);
        const was = shown.get(p.key);
        if (was) art.drawFigure(ctx, { ...was, x: p.x, y: p.y }, floor);
        drawn = "";
      };
      pictures
        .filter((p) => !ofScene(p) && !inHand(p))
        .forEach((p) => (ofSet(p) ? framed(p, () => draw(p)) : draw(p)));
      if (amr)
        framed(amr, () => {
          if (art.drawAmr(ctx, amr, floor)) amrShown = amr;
          else {
            if (amrShown) art.drawAmr(ctx, { ...amr, f: amrShown.f }, floor);
            drawn = "";
          }
        });
      pictures.filter(ofScene).forEach((p) => framed(p, () => draw(p)));
      pictures.filter(inHand).forEach(draw);
      puffs.forEach((p) => paintPuff(ctx, p, floor));
    };
    /** One picture of how it stands, whether or not its clock is going. */
    const once = () => {
      if (!run) return;
      const frame = run.play.frame(clock());
      amrNow = frame.amr;
      paint(frame, run.art);
      placeHits(run.play, frame);
    };

    // ── The visitor's hand on a friend ──────────────────────────────────────

    const boxOf = (id: FriendId, play: Play) => {
      const actor = play.actor(id);
      if (!actor) return null;
      const tall = friendOf(id).tall * 177 * actor.size;
      return { left: actor.x() - tall * 0.34, width: tall * 0.68, tall };
    };
    const placeHits = (play: Play, frame: PlayFrame) => {
      const there = new Set(frame.pictures.map((p) => p.key));
      for (const id of play.cast) {
        const mode = play.actor(id)?.mode();
        const b = boxOf(id, play);
        const free = there.has(id) && b && mode && !["away", "walking", "falling"].includes(mode);
        let span = spans.get(id);
        if (!free) {
          if (held?.id !== id) {
            span?.remove();
            spans.delete(id);
          }
          continue;
        }
        if (!span) {
          span = document.createElement("span");
          span.className = styles.hit;
          span.dataset.openingFriend = id;
          span.addEventListener("pointerdown", (e) => onGrip(e, id));
          span.addEventListener("pointermove", onDrag);
          span.addEventListener("pointerup", onLetGo);
          span.addEventListener("pointercancel", onLetGo);
          spans.set(id, span);
          hits.appendChild(span);
        }
        if (mode === "carried") continue;
        const css =
          `left:${(b.left * size.unit).toFixed(1)}px;width:${(b.width * size.unit).toFixed(1)}px;` +
          `top:${(floorPx() - b.tall * size.unit).toFixed(1)}px;height:${(b.tall * size.unit).toFixed(1)}px`;
        if (span.style.cssText !== css) span.style.cssText = css;
      }
    };
    function onGrip(e: PointerEvent, id: FriendId): void {
      if (!run || held || e.button > 0 || run.play.phase() === "act") return;
      // The page doesn't pick text up, and a friend in hand isn't dragged as a picture.
      if (e.pointerType === "mouse") e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      held = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, lifted: false };
    }
    function onDrag(e: PointerEvent): void {
      if (!held || !run || e.pointerId !== held.pointer) return;
      const actor = run.play.actor(held.id);
      if (!actor) return;
      if (!held.lifted) {
        const [dx, dy] = [Math.abs(e.clientX - held.x), Math.abs(e.clientY - held.y)];
        if (Math.hypot(dx, dy) < LIFT_PX) return;
        // A finger going up or down is about to scroll the page, before the browser says so.
        if (e.pointerType !== "mouse" && dy >= dx) return;
        held.lifted = actor.lift(clock());
        if (!held.lifted) return;
      }
      const [x, y] = onStage(e.clientX, e.clientY);
      actor.carry(Math.max(14, Math.min(STAGE.w - 14, x)), Math.max(0, Math.min(STAGE.h, y)));
      wake();
    }
    function onLetGo(e: PointerEvent): void {
      if (!held || e.pointerId !== held.pointer) return;
      const { id, lifted } = held;
      held = null;
      const actor = run?.play.actor(id);
      if (!actor) return;
      if (lifted) actor.drop(clock());
      else if (e.type === "pointerup") actor.tap(clock());
      wake();
    }
    const onMove = (e: PointerEvent) => {
      if (!run || e.pointerType !== "mouse" || run.play.phase() !== "stay") return;
      const [x, y] = onStage(e.clientX, e.clientY);
      const was = nearby;
      nearby = false;
      for (const id of run.play.cast) {
        const b = boxOf(id, run.play);
        if (!b) continue;
        const dx = Math.max(b.left - x, 0, x - b.left - b.width);
        const dy = Math.max(-y, 0, y - b.tall);
        const near = Math.hypot(dx, dy) * size.unit < NEAR_PX;
        run.play.actor(id)?.near(near, clock());
        nearby ||= near;
      }
      if (nearby || was) wake();
    };
    const onAway = () => {
      run?.play.cast.forEach((id) => run?.play.actor(id)?.near(false, clock()));
      if (nearby) wake();
      nearby = false;
    };

    // ── The clock ───────────────────────────────────────────────────────────

    /** The play's own time: it stands still while the play does. */
    const clock = (): number => (stoppedAt ?? performance.now()) - (run?.held ?? 0);
    /** Nobody near them for a while: they come to rest, and nothing is drawn any more. */
    const comesToRest = (): boolean => {
      if (!run || held || run.play.phase() !== "stay") return false;
      const [now, { play }] = [clock(), run];
      if (now - quietSince < awake) return false;
      if (!play.cast.every((id) => play.actor(id)?.resting()))
        return now - quietSince > LONGEST_AWAKE_MS;
      // Eyes open, breath out: a picture to stop on.
      play.cast.forEach((id) => play.actor(id)?.stand(now));
      paint(play.frame(now), run.art);
      return true;
    };
    const halted = () => paused || document.hidden || !inView;
    /** Stopped for whatever reason, or going again. */
    const settleClock = () => {
      if (!run) return ask();
      const now = performance.now();
      // On its way out he isn't held up: his corner is waiting for him.
      const stop = halted() && !leaving;
      if (stop && stoppedAt === null) stoppedAt = now;
      else if (!stop && stoppedAt !== null) {
        run.held += now - stoppedAt;
        stoppedAt = null;
      }
      if (stoppedAt === null) ask();
    };
    /** The visitor's hand is on it, or near. */
    const wake = () => {
      quietSince = clock();
      awake = PLAYFUL_MS;
      ask();
    };
    const ask = () => {
      if (!raf && !disposed && (run || coming)) raf = requestAnimationFrame(tick);
    };

    function tick(): void {
      raf = 0;
      if (disposed) return;
      if (coming && begin()) ask();
      if (!run || stoppedAt !== null) return;
      const now = clock();
      const { play, art, plan } = run;
      const frame = play.frame(now);
      amrNow = frame.amr;
      paint(frame, art);
      placeHits(play, frame);
      if (plan.still) return;
      const phase = play.phase();
      if (!fetched) {
        // It has begun, so there's room on the line for the rest: how a friend answers a hand,
        // how he takes his leave.
        fetched = true;
        art.want(sheetsOf(plan).then, packsOf(plan).then);
        if (!plan.over) fetchForCorner();
      }
      if (phase === "leaving" && !leaving) leave(play);
      if (phase === "leaving" && !walking && leaving && performance.now() - leaving > FETCHED_MS) {
        // His corner can't show him just now; should it be able to after all, it picks him up
        // on the way.
        walking = true;
        play.walkOff(clock());
      }
      if (phase === "stay" && !ended) {
        ended = true;
        leaving = 0;
        paused = false;
        quietSince = now;
        if (hushed) awake = 0;
        settleClock();
        setMode("over");
      }
      if (!comesToRest()) ask();
    }

    /** His part is over: his corner may come for him. */
    const leave = (play: Play) => {
      leaving = performance.now();
      // Still on his way up: his button has him, and turns round with him.
      if (!play.amrAt()) return;
      letAmrGo({
        spot: () => (disposed || !amrNow ? null : onScreen(amrNow.x, amrNow.y, amrNow.k)),
        gone: () => {
          play.gone(clock());
          drawn = "";
          ask();
        },
      });
    };
    /** Something else needs him. Let go here and not in the next tick: the clock may stop first. */
    const callOff = (hurry: boolean) => {
      if (!run || run.plan.still || leaving || run.play.phase() === "stay") return;
      paused = false;
      run.play.cut(clock());
      once();
      leave(run.play);
      if (hurry) flight?.stop();
      else flight?.back();
      settleClock();
    };
    /** Asked for, he comes at once; asked before it began, his friends are there without him. */
    const askedFor = () => {
      if (coming && !coming.plan.still && !coming.plan.over) {
        coming.plan = { ...coming.plan, over: true };
        letAmrGo();
      }
      callOff(true);
    };
    const isAskedFor = () =>
      useMascotStore.getState().panel !== null || useAgentStore.getState().open;
    /** So much of the panel shows now. */
    const look = (ratio: number) => {
      const was = looked;
      looked = ratio >= IN_VIEW;
      inView = ratio > 0;
      // Reading on already: he comes along to his corner, and one that hasn't begun waits.
      if (was && !looked && window.scrollY > 0) callOff(false);
      if (coming && !looked) letAmrGo();
      settleClock();
    };

    // ── Which one, and when ─────────────────────────────────────────────────

    /** Up they come once everything is in. True while it's worth asking again next frame. */
    function begin(): boolean {
      if (!coming?.drawing) return false;
      const { plan, art, drawing } = coming;
      const now = performance.now();
      coming.since ??= now;
      const state = wantFirst(coming);
      if (state === "failed" || (state === "loading" && now - coming.since > LOAD_MS)) {
        coming = null;
        letAmrGo();
        setMode("over");
        return false;
      }
      if (state === "loading" || now - drawing < (plan.over || plan.still ? 250 : ROOM_FIRST_MS))
        return true;
      // It waits to be looked at: the panel comes into view, and it's asked again (`look`).
      if (!looked && !plan.over && !plan.still) return false;
      start(coming, art);
      return false;
    }
    /** What it can't begin without; he may yet have to fly in from his corner for it. */
    const wantFirst = ({ plan, art }: Coming) => {
      const ways: PlayPlan[] = [plan];
      if (!plan.over && !plan.still && !amrOnStage()) ways.push({ ...plan, entrance: "fetched" });
      return art.want(
        ways.flatMap((way) => sheetsOf(way).first),
        ways.flatMap((way) => packsOf(way).first)
      );
    };
    const start = ({ opening: next, plan: planned }: Coming, art: Art) => {
      coming = null;
      let plan = planned;
      if (!plan.over && !plan.still && !amrOnStage()) {
        // There's only the one of him: up he comes from his corner, while his friends walk in.
        const spot = onScreen(amrIn(plan.scene).from, 0, plan.scene.amr?.[2]);
        flight = callAmrUp(spot, (there) => {
          flight = null;
          if (disposed || run?.play !== play) return;
          if (there && play.phase() === "enter") {
            takeAmr();
            play.landed(clock());
          } else if (!there) play.gone(clock()); // Caught on his way: his friend is on alone.
          once();
          ask();
        });
        if (flight) plan = { ...plan, entrance: "fetched" };
        else takeAmr();
      }
      const now = performance.now();
      const play = createPlay(plan, now);
      run = { play, plan, art, held: 0 };
      stoppedAt = null;
      ended = !!plan.over;
      quietSince = now;
      awake = AWAKE_MS;
      const cast = castOf(plan.scene);
      cast.forEach((id) => meet(id));
      noteFriendsOnStage(cast);
      if (!plan.over) {
        did(visitKey(plan.scene));
        noteVisit();
      }
      notePlayed(next);
      if (dealt === next) dealt = null;
      setOpening(next);
      setMode(plan.over || plan.still ? "over" : "playing");
      settleClock();
    };

    const show = (next: Opening, how: { over?: boolean; still?: boolean }) => {
      const scene = sceneOf(next);
      const ways = entrancesFor(scene, next.place);
      const entrance: Entrance = ways[Math.floor(Math.random() * ways.length)];
      run = null;
      held = null;
      leaving = 0;
      walking = false;
      hushed = false;
      fetched = false;
      paused = false;
      stoppedAt = null;
      drawn = "";
      shown.clear();
      amrShown = null;
      amrNow = null;
      spans.forEach((el) => el.remove());
      spans.clear();
      noteFriendsOnStage([]);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      measure();
      setOpening(null);

      const mine: Coming = {
        opening: next,
        plan: { scene, entrance, ...how },
        art: createArt(size.density),
        drawing: 0,
        since: null,
      };
      coming = mine;
      // Not in his corner yet: the stage has him from the first. If he is, he flies up from
      // there, and the sheet he does that on is sent for (asking fetches it).
      if (!how.over && !how.still) {
        if (amrInCorner()) drawnReady("scene:travel.down");
        else if (looked) takeAmr();
      }
      wantFirst(mine);
      void loadPlace(next.place, room).then((place) => {
        if (disposed || coming !== mine) return;
        setPlace(place);
        mine.drawing = performance.now();
        ask();
      });
    };

    const calm = () => !companyWelcome(reducedMotion) || isQuietNow(path);
    const startUp = () => {
      const kept = openingOf(playedLately()?.code);
      // Bytes are counted here: the drawing of the room is the opening.
      if (!lineIsOpen()) return setPlace(room);
      if (kept) return show(kept, { over: !calm(), still: calm() });
      show(deal(), { still: calm(), over: !calm() && isAskedFor() });
    };

    api.current = {
      again: () => {
        if (!coming) show(deal(), { still: calm() });
      },
      pause: (on) => {
        // He's stepping out: that's over in a moment, and nothing could set it going again.
        if (leaving) return void (hushed = true);
        paused = on;
        settleClock();
        setMode(on ? "paused" : "playing");
      },
    };

    // ── The page around it ──────────────────────────────────────────────────

    const seen =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => look(entries[entries.length - 1].intersectionRatio),
            { threshold: [0, IN_VIEW], rootMargin: `-${HEADER}px 0px 0px` }
          )
        : null;
    seen?.observe(box);
    const resized =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            measure();
            // A play asleep, or a still picture, isn't drawing: once more at the new size.
            once();
            ask();
          })
        : null;
    resized?.observe(box);
    const onVisible = () => {
      // A tab opened behind another one has all the time there is.
      if (coming) coming.since = null;
      settleClock();
    };
    document.addEventListener("visibilitychange", onVisible);
    box.addEventListener("pointermove", onMove, { passive: true });
    box.addEventListener("pointerleave", onAway);
    const offStore = useMascotStore.subscribe((s, was) => {
      if (s.panel !== null && was.panel === null) askedFor();
    });
    const offAgent = useAgentStore.subscribe((s, was) => {
      if (s.open && !was.open) askedFor();
    });
    looked = share() >= IN_VIEW;
    inView = share() > 0;
    startUp();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      seen?.disconnect();
      resized?.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerleave", onAway);
      offStore();
      offAgent();
      spans.forEach((el) => el.remove());
      api.current = null;
      // Another page: he's simply back in his corner there.
      flight?.stop();
      letAmrGo();
      noteFriendsOnStage([]);
    };
  }, [path, reducedMotion, room, setPlace]);

  const press = useCallback(() => {
    if (mode === "over") api.current?.again();
    else api.current?.pause(mode === "playing");
  }, [mode]);

  const tool = opening && getToolById(opening.tool);
  const scene = opening && sceneOf(opening);
  const label =
    mode === "over"
      ? "Show another opening"
      : mode === "paused"
        ? "Play the opening"
        : "Pause the opening";
  const Icon = mode === "over" ? RefreshCw : mode === "paused" ? PlayIcon : Pause;

  return (
    <div ref={boxRef} className={styles.show} data-opening-mode={mode}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={styles.canvas}
        style={{ height: `${(1 + OVER) * 100}%` }}
      />
      <div ref={hitsRef} aria-hidden="true" className={styles.hits} />
      {opening && scene && tool && (
        <Link
          key={opening.code}
          href={tool.path}
          className={`comic-caption ${styles.caption}`}
          data-opening-code={opening.code}
        >
          <span className={styles.what}>
            <span className={styles.title}>{scene.title}</span>{" "}
            <span className={styles.who}>with {castNames(castOf(scene))}</span>
          </span>{" "}
          <span className={styles.tool}>
            {tool.name}
            <ArrowRight size={13} aria-hidden="true" />
          </span>
        </Link>
      )}
      {mode !== "idle" && (
        <button
          type="button"
          onClick={press}
          aria-label={label}
          title={label}
          className={`comic-caption ${styles.again}`}
        >
          <Icon size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Test-only. */
export function __forgetOpeningForTests(): void {
  __forgetPlayedForTests();
  dealt = null;
  unkept = null;
}
