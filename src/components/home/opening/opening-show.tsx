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
import type { StagePicture } from "@/components/agent/mascot/engine/company/actor";
import { visitKey } from "@/components/agent/mascot/engine/company/choose";
import {
  companyWelcome,
  lineIsOpen,
  noteVisit,
} from "@/components/agent/mascot/engine/company/gate";
import { friendOf, type FriendId } from "@/components/agent/mascot/engine/company/scripts";
import { standsOf } from "@/components/agent/mascot/engine/company/visit";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { did, meet } from "@/lib/agent/mascot/mind";
import {
  callAmrUp,
  letAmrGo,
  noteFriendsOnStage,
  takeAmr,
  takeExit,
  type StageSpot,
} from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";
import { getToolById } from "@/lib/constants/tools";
import type { InkScene } from "@/lib/ink/types";
import { isQuietNow } from "@/lib/notify/quiet-now";
import { createArt, fetchForCorner, type Art } from "./art";
import { actOf, castNames, openingOf, type Opening } from "./openings";
import { pickOpening } from "./pick";
import { loadPlace } from "./places";
import {
  STAGE,
  createPlay,
  entrancesFor,
  packsOf,
  placeOn,
  sheetsOf,
  type Entrance,
  type Play,
  type PlayFrame,
  type PlayPlan,
} from "./play";
import styles from "./opening.module.css";

/** How far over the frame a figure may reach, as a share of the panel's height. */
const OVER = 0.16;
/** The room has this long to ink in before anybody sets foot in it. */
const ROOM_FIRST_MS = 650;
/** Its pictures still not here: the panel stays a drawing of the place. */
const LOAD_MS = 15_000;
/** Nobody came for him from his corner in this long: he walks off by himself. */
const FETCHED_MS = 4500;
/** Scrolled on so far that less than this share of the panel shows: he comes along. */
const IN_VIEW = 0.35;
/** The friend stands there this long with nobody near it, and then keeps still. */
const AWAKE_MS = 45_000;
/** A friend looks up when the cursor is this close to it, px. */
const NEAR_PX = 40;
/** A press that moves this far, px, picks it up. */
const LIFT_PX = 6;
/** Gone from home for longer than this, coming back to it is a visit of its own. */
const SAME_VISIT_MS = 30 * 60_000;

/** The opening of this visit, once it has played: home opened again shows how it ended. */
let played: { code: string; at: number } | null = null;
/** Dealt and not shown yet: home left before it began doesn't use one up. */
let dealt: Opening | null = null;
const deal = (): Opening => (dealt ??= pickOpening(storage()));

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

type Mode = "idle" | "playing" | "paused" | "over";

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
    /** On its way: which one, and since when. */
    let coming: { plan: PlayPlan; art: Art; from: number; ready: () => void } | null = null;
    let stoppedAt: number | null = null;
    let paused = false;
    let inView = true;
    /** He's on his way to his corner since then; and when it's all over. */
    let leaving = 0;
    let ended = false;
    let quietSince = 0;
    let drawn = "";
    let size = { w: 0, h: 0, unit: 1, density: 1 };
    let turn = 0;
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
    /** A place on the stage as viewport px. */
    const onScreen = (x: number, y: number): StageSpot => {
      const r = box.getBoundingClientRect();
      return { x: r.left + x * size.unit, y: r.top + floorPx() - y * size.unit, unit: size.unit };
    };
    const onStage = (x: number, y: number): [number, number] => {
      const r = box.getBoundingClientRect();
      return [(x - r.left) / size.unit, (r.top + floorPx() - y) / size.unit];
    };

    const paint = ({ pictures, amr }: PlayFrame, art: Art) => {
      const key = JSON.stringify([
        amr && [amr.f, Math.round(amr.x * 4), Math.round(amr.y * 4), amr.k, amr.opacity],
        ...pictures.map((p) => [
          p.sheet,
          p.slot,
          Math.round(p.x * 4),
          Math.round(p.y * 4),
          p.flip,
          p.opacity,
        ]),
      ]);
      if (key === drawn) return;
      drawn = key;
      const px = canvas.width / STAGE.w;
      const top = canvas.height / px - STAGE.h;
      ctx.setTransform(px, 0, 0, px, 0, 0);
      ctx.clearRect(0, 0, STAGE.w, canvas.height / px);
      ctx.imageSmoothingQuality = "high";
      const floor = top + STAGE.floor;
      const act = pictures.find((p) => p.key === "act");
      const inHand = (p: StagePicture) => p.front;
      pictures
        .filter((p) => p.key !== "act" && !inHand(p))
        .forEach((p) => art.drawFigure(ctx, p, floor));
      if (amr) {
        ctx.save();
        // Coming down from above he comes into the picture from behind its frame.
        if (amr.y > 0) {
          ctx.beginPath();
          ctx.rect(0, top, STAGE.w, STAGE.h);
          ctx.clip();
        }
        art.drawAmr(ctx, amr, floor);
        ctx.restore();
      }
      if (act) art.drawFigure(ctx, act, floor);
      pictures.filter(inHand).forEach((p) => art.drawFigure(ctx, p, floor));
    };

    // ── The visitor's hand on a friend ──────────────────────────────────────

    const boxOf = (id: FriendId, play: Play) => {
      const actor = play.actor(id);
      if (!actor) return null;
      const tall = friendOf(id).tall * 177;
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
        if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < LIFT_PX) return;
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
      for (const id of run.play.cast) {
        const b = boxOf(id, run.play);
        if (!b) continue;
        const dx = Math.max(b.left - x, 0, x - b.left - b.width);
        const dy = Math.max(-y, 0, y - b.tall);
        run.play.actor(id)?.near(Math.hypot(dx, dy) * size.unit < NEAR_PX, clock());
      }
      wake();
    };
    const onAway = () => {
      run?.play.cast.forEach((id) => run?.play.actor(id)?.near(false, clock()));
      wake();
    };

    // ── The clock ───────────────────────────────────────────────────────────

    /** The play's own time: it stands still while the play does. */
    const clock = (): number => (stoppedAt ?? performance.now()) - (run?.held ?? 0);
    const asleep = () =>
      !!run && run.play.phase() === "stay" && !held && clock() - quietSince > AWAKE_MS;
    const halted = () => paused || document.hidden || !inView;
    /** Stopped for whatever reason, or going again. */
    const settleClock = () => {
      const now = performance.now();
      // On its way out he isn't held up: his corner is waiting for him.
      const stop = halted() && !leaving;
      if (stop && stoppedAt === null) stoppedAt = now;
      else if (!stop && stoppedAt !== null) {
        if (run) run.held += now - stoppedAt;
        stoppedAt = null;
      }
      if (stoppedAt === null) ask();
    };
    const wake = () => {
      quietSince = clock();
      ask();
    };
    const ask = () => {
      if (!raf && !disposed && (run || coming)) raf = requestAnimationFrame(tick);
    };

    function tick(): void {
      raf = 0;
      if (disposed) return;
      if (coming) begin();
      if (!run || stoppedAt !== null) {
        if (coming) ask();
        return;
      }
      const now = clock();
      const { play, art, plan } = run;
      const frame = play.frame(now);
      paint(frame, art);
      placeHits(play, frame);
      if (plan.still) return;
      const phase = play.phase();
      if (phase === "act" || phase === "after") {
        const { first, then } = sheetsOf(plan);
        const packs = packsOf(plan);
        art.want([...first, ...then], [...packs.first, ...packs.then]);
        fetchForCorner();
      }
      if (phase === "leaving" && !leaving) leave(play);
      if (leaving && performance.now() - leaving > FETCHED_MS && takeExit()) {
        // His corner can't show him just now.
        play.walkOff(clock());
      }
      if (phase === "stay" && !ended) {
        ended = true;
        leaving = 0;
        quietSince = now;
        settleClock();
        setMode("over");
      }
      if (!asleep()) ask();
    }

    /** His part is over: his corner may come for him. */
    const leave = (play: Play) => {
      leaving = performance.now();
      const at = play.amrAt();
      letAmrGo({
        spot: () => (at && !disposed ? onScreen(at.x, at.y) : null),
        gone: () => {
          play.gone(clock());
          drawn = "";
          ask();
        },
      });
    };
    /** Something else needs him. */
    const callOff = () => {
      if (!run || run.plan.still || leaving || run.play.phase() === "stay") return;
      paused = false;
      settleClock();
      run.play.cut(clock());
      ask();
    };

    // ── Which one, and when ─────────────────────────────────────────────────

    /** Everything is in, and the place has been drawn: up they come. */
    function begin(): void {
      if (!coming) return;
      const { plan, art, from, ready } = coming;
      const now = performance.now();
      const state = art.want(sheetsOf(plan).first, packsOf(plan).first);
      if (state === "failed" || now - from > LOAD_MS) {
        coming = null;
        letAmrGo();
        setMode("over");
        return;
      }
      if (state === "loading" || now - from < (plan.over || plan.still ? 250 : ROOM_FIRST_MS))
        return;
      coming = null;
      ready();
    }

    const show = (
      next: Opening,
      {
        over = false,
        still = false,
        fly = false,
      }: { over?: boolean; still?: boolean; fly?: boolean }
    ) => {
      const mine = ++turn;
      const act = actOf(next);
      const ways = entrancesFor(act, next.place);
      let entrance: Entrance = ways[Math.floor(Math.random() * ways.length)];
      run = null;
      leaving = 0;
      ended = over;
      paused = false;
      stoppedAt = null;
      drawn = "";
      spans.forEach((el) => el.remove());
      spans.clear();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      measure();
      setOpening(null);

      // Asked up from his corner he flies in; there is only the one of him.
      const [x] = placeOn(act).amr;
      let arrived = false;
      let missed = false;
      const flies =
        fly &&
        !still &&
        callAmrUp(onScreen(x, 0), (there) => {
          if (disposed || mine !== turn) return;
          // Caught on his way: his friend is on alone.
          if (there) takeAmr();
          arrived = there;
          missed = !there;
          if (there) run?.play.landed(clock());
          else run?.play.gone(clock());
          ask();
        });
      if (flies) entrance = "fetched";
      else if (!over && !still) takeAmr();
      const plan: PlayPlan = { act, entrance, over, still };

      void loadPlace(next.place, room).then((scene) => {
        if (disposed || mine !== turn) return;
        setPlace(scene);
        const art = createArt(size.density);
        coming = {
          plan,
          art,
          from: performance.now(),
          ready: () => {
            const start = performance.now();
            const play = createPlay(plan, start);
            run = { play, plan, art, held: 0 };
            quietSince = start;
            if (arrived) play.landed(start);
            if (missed) play.gone(start);
            const cast = standsOf(act).cast.map(([id]) => id);
            cast.forEach((id) => meet(id));
            noteFriendsOnStage(cast);
            did(visitKey(act));
            noteVisit();
            played = { code: next.code, at: Date.now() };
            dealt = null;
            setOpening(next);
            setMode(over || still ? "over" : "playing");
            settleClock();
          },
        };
        ask();
      });
    };

    const calm = () => !companyWelcome(reducedMotion) || isQuietNow(path);
    const startUp = () => {
      const kept = played && Date.now() - played.at < SAME_VISIT_MS ? openingOf(played.code) : null;
      // Bytes are counted here: the drawing of the room is the opening.
      if (!lineIsOpen()) return setPlace(room);
      if (kept) return show(kept, { over: !calm(), still: calm() });
      show(deal(), { still: calm() });
    };

    api.current = {
      again: () => show(deal(), { still: calm(), fly: true }),
      pause: (on) => {
        paused = on;
        settleClock();
        setMode(on ? "paused" : "playing");
      },
    };

    // ── The page around it ──────────────────────────────────────────────────

    const seen =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            ([entry]) => {
              // Reading on already: he comes along to his corner.
              if (entry.intersectionRatio < IN_VIEW && window.scrollY > 0) callOff();
              inView = entry.intersectionRatio > 0;
              settleClock();
            },
            // What's under the header isn't seen.
            { threshold: [0, IN_VIEW], rootMargin: "-56px 0px 0px" }
          )
        : null;
    seen?.observe(box);
    const resized =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            measure();
            // A play asleep, or a still picture, isn't drawing: once more at the new size.
            if (run) paint(run.play.frame(clock()), run.art);
          })
        : null;
    resized?.observe(box);
    document.addEventListener("visibilitychange", settleClock);
    box.addEventListener("pointermove", onMove, { passive: true });
    box.addEventListener("pointerleave", onAway);
    // Asked for, he comes at once.
    const offStore = useMascotStore.subscribe((s, was) => {
      if (s.panel !== null && was.panel === null) callOff();
    });
    const offAgent = useAgentStore.subscribe((s, was) => {
      if (s.open && !was.open) callOff();
    });
    startUp();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      seen?.disconnect();
      resized?.disconnect();
      document.removeEventListener("visibilitychange", settleClock);
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerleave", onAway);
      offStore();
      offAgent();
      spans.forEach((el) => el.remove());
      api.current = null;
      // Another page: he's simply back in his corner there.
      letAmrGo();
      noteFriendsOnStage([]);
    };
  }, [path, reducedMotion, room, setPlace]);

  const press = useCallback(() => {
    if (mode === "over") api.current?.again();
    else api.current?.pause(mode === "playing");
  }, [mode]);

  const tool = opening && getToolById(opening.tool);
  const act = opening && actOf(opening);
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
      {opening && act && tool && (
        <Link
          key={opening.code}
          href={tool.path}
          className={`comic-caption ${styles.caption}`}
          data-opening-code={opening.code}
        >
          <span className={styles.what}>
            <span className={styles.title}>{act.title}</span>{" "}
            <span className={styles.who}>
              with {castNames(standsOf(act).cast.map(([id]) => id))}
            </span>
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
  played = null;
  dealt = null;
}
