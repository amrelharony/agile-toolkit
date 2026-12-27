"use client";

/**
 * Amr — the 2D sprite that stands in the corner of every page. It replaces the
 * 3D mascot: no WebGL, no model parse, one image and CSS frame steps.
 *
 * useMascotStore drives it the way it drove the 3D figure: reactions play one at
 * a time as poses (engine/sprite-poses.ts), `talking` holds the talking clip, the
 * mood sets the playback speed and the drone. Between reactions Amr looks at the
 * cursor through the 16 look poses, then settles back to idle. The springs in
 * engine/procedural-anim.ts add small fidgets and soften a landing, and
 * write to the DOM only when they move.
 *
 * The interactive pet's reactions and held poses (engine/clips.ts) play on a
 * second layer, from lazy packs (engine/packs.ts) fetched when the page is idle
 * or the first time a clip needs one; a live-sheet pose stands in until then.
 * That layer is painted here, frame by frame, without re-rendering React: the
 * lip-sync while a reply streams (engine/talk.ts), the dangle while he's
 * carried (with a pendulum swing), the stroll's slide along the bottom. A reaction
 * with a drawn version (engine/reaction-clips.ts) plays that one once it's loaded. A pack's
 * cells are taller than the live sheet's, with room on top for a raised prop, so
 * the layer stands on his floor and takes the height of the cell it paints. A
 * weather or fireworks scene also sets the air around him (mascot-fx.tsx). His
 * senses (engine/senses.ts) start once he's on screen.
 *
 * On a phone that lets him feel it (engine/interactions/sensors.ts) the tilt is
 * read here every tick. It moves his head and shoulders, never the figure or
 * the hit target. His gaze and the rain can follow the phone too.
 *
 * Reduced motion shows a still frame of the current pose: no frame steps, no
 * springs, no cursor tracking, no entrance, no sensors or stroll.
 *
 * Mount lazily (next/dynamic, ssr:false).
 */

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { themed } from "@/lib/utils/theme-color";
import { useAgentStore } from "@/lib/agent/store";
import { useMascotStore, type MascotReaction } from "@/lib/agent/mascot/store";
import { useSonificationStore } from "@/lib/stores/sonification-store";
import { createBalance, paintBalance } from "./engine/balance";
import { drawWeather, weatherPack, weatherPosture } from "./engine/weather-balance";
import { MASCOT_SPRITE_URL } from "./mascot-asset";
import { FRAMES, PACK_CELL, PACK_COLUMNS, PACKS, type FrameId, type PackId } from "./mascot-packs";
import { createMascotDrone } from "./engine/audio/mascot-drone";
import { playMascotSound } from "./engine/audio/mascot-audio";
import {
  HOLD_CLIPS,
  STROLL_FROM_LEFT,
  STROLL_FROM_RIGHT,
  clipFrameAt,
  type Clip,
  type FrameRef,
  type PoseHold,
} from "./engine/clips";
import { createAttention, scrollLook } from "./engine/attention";
import { createGestureTracker } from "./engine/interactions/gestures";
import { restingFrame } from "./engine/interactions/sensors";
import { MOOD_DRONE, MOOD_SPEED, moodFor, type MoodName } from "./engine/mood";
import { mountVisitorMotion, visitorArt } from "./engine/visitor-motion";
import { createPackLoader, wantsSharp } from "./engine/packs";
import { createProceduralAnim, springAdvance, type Spring } from "./engine/procedural-anim";
import { createReactionFx, type ActiveMicro, type MicroName } from "./engine/reactions";
import { installSenses } from "./engine/senses";
import {
  FIGURE_BOTTOM,
  FIGURE_TOP,
  SHEET,
  actVersion,
  ahead,
  chooseShot,
  clipPacks,
  holdVersion,
  lookIndex,
  microVersion,
  reactionSeconds,
  standIn,
  tiltLook,
  type AheadMoment,
  type Shot,
  type Version,
  type VersionInput,
} from "./engine/sprite-poses";
import { clipMs } from "./engine/clips";
import { createTalker } from "./engine/talk";
import { sceneFx, type SceneFx } from "./engine/scene-fx";
import { FX_FADE_MS, MascotFx } from "./mascot-fx";
import { MascotInk } from "./mascot-ink";
import styles from "./mascot-assistant.module.css";

interface MascotSpriteProps {
  width?: number;
  height?: number;
  className?: string;
  /** Sheet url — defaults to the committed, content-hashed sheet. */
  src?: string;
  /** The sheet failed to load. */
  onLoadError?: () => void;
  /** What the stroll slides along the bottom of the screen (his button). */
  moveRef?: RefObject<HTMLElement | null>;
}

/** Seconds between spring updates (about 30 fps). */
const TICK_S = 1 / 32;
/** How long Amr keeps looking after the cursor stops moving. */
const LOOK_HOLD_MS = 1800;
/** How long he keeps looking where a tilt, a finger or a field drew his eye, once it's gone. */
const LOOK_LINGER_MS = 400;
/** Where his face sits in the box, for aiming the look poses. */
const FACE_ROW = 0.25;
/** Loaded as soon as the page is idle: touch, faces and being picked up. */
const CORE_PACKS: PackId[] = ["faces", "touch", "lifted"];
/** Loaded a little later, unless the connection is slow. */
const LATER_PACKS: PackId[] = ["page", "social", "balance", "point"];
const LATER_MS = 20_000;
/** A pointer passing him faster than this (px/s), this close (px), startles him. */
const FAST_PASS = { speed: 2400, near: 160, cooldownMs: 15_000 };
/** Carried: frames by sideways speed (px/s). */
const SWING_V = 140;
const FLAIL_V = 1400;
/** A drag report older than this means the pointer has stopped. */
const DRAG_STALE_MS = 150;
/** A tilt reading older than this means the phone has stopped sending them. */
const MOTION_STALE_MS = 700;
/** The rain slants with the tilt up to this many degrees. */
const SLANT_MAX_DEG = 35;

/** Gestures that wait for an answer: none plays on once the answer is being said. */
const WAITING: ReadonlySet<MascotReaction> = new Set<MascotReaction>([
  "thinking",
  "attentive",
  "consider",
  "hangOn",
  "passTime",
]);

/** The two that fill a long wait: over as soon as it is, whatever ended it. */
const FILLERS: ReadonlySet<MascotReaction> = new Set<MascotReaction>(["hangOn", "passTime"]);

/** A gesture with nothing left to wait for. */
const isStale = (r: MascotReaction, s: { talking: boolean; awaiting: boolean }): boolean =>
  (s.talking && WAITING.has(r)) || (!s.awaiting && FILLERS.has(r));

const IDLE_SHOT = chooseShot({
  drag: null,
  reaction: null,
  micro: null,
  talking: false,
  look: null,
  reducedMotion: false,
  speed: 1,
});

/** CSS class that plays a shot. `take` flips the keyframes so each new loop restarts. */
function animClass(shot: Shot, take: number): string | undefined {
  if (shot.anim === "frames") return take % 2 ? styles.framesA : styles.framesB;
  if (shot.anim === "idle") return styles.idleLoop;
  if (shot.anim === "spin") return styles.spinTurn;
  if (shot.anim === "wiggle") return styles.wiggleShake;
  return undefined;
}

/**
 * His aura's filter: a hard 2px offset in `color`, with no blur, like the
 * neon 2px offset shadows. A brand hex is mapped onto its theme token, so the
 * aura follows the theme; a token (the Konami sweep's) or any other colour
 * passes through. Exported for tests.
 */
export function auraFilter(color: string): string {
  return `drop-shadow(2px 2px 0 ${themed(color)})`;
}

function whenIdle(fn: () => void): void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 4000 });
  else setTimeout(fn, 300);
}

type Connection = { effectiveType?: string; saveData?: boolean };
const connection = (): Connection | undefined =>
  (navigator as Navigator & { connection?: Connection }).connection;

function slowConnection(): boolean {
  const type = connection()?.effectiveType;
  return type === "slow-2g" || type === "2g";
}

/** Nothing is fetched here only to look better: today's reactions do. */
function frugalConnection(): boolean {
  return (
    slowConnection() || connection()?.effectiveType === "3g" || connection()?.saveData === true
  );
}

export default function MascotSprite({
  width = 132,
  height = 143,
  className,
  src = MASCOT_SPRITE_URL,
  onLoadError,
  moveRef,
}: MascotSpriteProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const swingRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<HTMLCanvasElement>(null);
  // The effect runs once, so it reads the latest props via a ref.
  const latestRef = useRef({ onLoadError, width, height, src, moveRef });
  latestRef.current = { onLoadError, width, height, src, moveRef };

  const [{ shot, take }, setPlaying] = useState({ shot: IDLE_SHOT, take: 0 });
  const [loaded, setLoaded] = useState(false);
  // The launcher already waits for page load. On untouched pages, show the
  // first smiling frame from the small face pack before fetching animations.
  const [stageArt] = useState(
    () =>
      typeof navigator !== "undefined" &&
      navigator.userActivation?.hasBeenActive === false &&
      src === MASCOT_SPRITE_URL &&
      !slowConnection()
  );
  const reducedMotion = usePrefersReducedMotion();
  const auraColor = useMascotStore((s) => s.auraColor);
  // The air around him for a weather or fireworks scene; it clears after the scene.
  const [fx, setFx] = useState<{ kind: SceneFx; leaving: boolean } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // The OS motion setting can change while this tab is open.
    for (const layer of [swingRef.current, bodyRef.current]) {
      if (layer) layer.style.transform = "";
    }
    container.style.removeProperty("--amr-roll");
    container.style.removeProperty("--amr-slant");
    setPlaying({ shot: IDLE_SHOT, take: 0 });

    let disposed = false;
    let raf = 0;
    let reaction: MascotReaction | null = null;
    const pose = createBalance();
    const coat = weatherPosture();
    const rig = rigRef.current;
    let visible = false;
    const setRig = (active: boolean) => {
      if (visible === active || !rig) return;
      visible = active;
      rig.hidden = !active;
      bodyRef.current?.toggleAttribute("data-amr-balance", active);
    };
    let reactionTimer: ReturnType<typeof setTimeout> | undefined;
    // A reaction's clip waiting for its pack: once it shows, it gets its whole length.
    let reactionClipShown = false;
    let reactionWaited = false;
    // When each held scene first showed, so a reaction over it doesn't replay its way in.
    const holdStarts = new Map<string, number>();
    // The version of the reaction that's playing, and of each pose being held: picked
    // as it starts, so a pack that arrives meanwhile never swaps it half way through.
    let act: Clip | undefined;
    const heldVersions = new Map<PoseHold, Clip | undefined>();
    let micro: ActiveMicro | null = null;
    let look: number | null = null;
    let lastMoveAt = 0;
    let speed = 1;
    let currentMood: MoodName = "neutral";
    let shown: Shot = IDLE_SHOT;
    let shownTransform = "";
    let pumping = false;
    let lastInterrupt = useMascotStore.getState().interrupt;
    let disposeSenses: (() => void) | null = null;
    let laterTimer: ReturnType<typeof setTimeout> | undefined;

    // The clip layer: when the clip started, what's painted, how far it walked him.
    let clipStart = 0;
    let painted = "";
    let weather: readonly [PackId, number] | undefined;
    let movedX = 0;
    let swingVx = 0;
    // The pendulum's angle, in degrees.
    const swing: Spring = { value: 0, velocity: 0, target: 0, stiffness: 90, damping: 7 };
    let shownSwing = "";
    let lastPointer: { x: number; y: number; t: number } | null = null;
    let lastStartle = -Infinity;
    let lastMouseAt = -Infinity;

    // What has his eye when no cursor does: a finger, a field, the scroll.
    const attention = createAttention();
    let lastScrollY = window.scrollY;
    let lastScrollLook = -Infinity;

    // The phone's pose, written by his senses and read in the tick below.
    const motion = restingFrame();
    let shownSlant = 0;

    const nowS = () => performance.now() / 1000;

    const loader = createPackLoader(
      wantsSharp(latestRef.current.width, window.devicePixelRatio),
      () => refresh()
    );
    const talker = createTalker();
    const procedural = createProceduralAnim();
    const reactionFx = createReactionFx({
      queueReaction: (r) => useMascotStore.getState().queueReaction(r),
      setBreathTarget: (v) => procedural.setBreathTarget(v),
      drawn: (name) => microVersion(name, loader.isReady),
    });
    // Ambient mood drone (piggybacks the sonification engine; silent unless sound
    // is enabled + the context already exists from another mascot sound).
    const drone = createMascotDrone();
    // Circle gesture → spin, back-and-forth over him → tickle.
    const gestureTracker = createGestureTracker((g) =>
      useMascotStore.getState().queueReaction(g === "circle" ? "spin" : "tickle")
    );

    /** He's parked on the left half of the screen: a stroll heads right first. */
    const strollClip = (): Clip => {
      const r = container.getBoundingClientRect();
      return r.left + r.width / 2 < window.innerWidth / 2 ? STROLL_FROM_LEFT : STROLL_FROM_RIGHT;
    };

    /** Put a frame on the clip layer (no-op when it's already there). */
    const paintFrame = (ref: FrameRef) => {
      const el = clipRef.current;
      if (!el) return;
      const { width: w, height: h, src: baseSrc } = latestRef.current;
      let url: string;
      let rows: number;
      let index: number;
      let cellH = h;
      if (ref.startsWith("base:")) {
        weather = undefined;
        const [, row, col] = ref.split(":").map(Number);
        url = baseSrc;
        rows = SHEET.rows;
        index = row * SHEET.columns + col;
      } else {
        const frame = FRAMES[ref as FrameId] as readonly [PackId, number];
        const [pack, i] = frame;
        weather = weatherPack(pack) ? frame : undefined;
        url = loader.url(pack);
        rows = loader.rows(pack);
        index = i;
        cellH = (h * PACK_CELL.h) / SHEET.cellH;
      }
      const key = `${url}#${index}@${w}`;
      if (key === painted) return;
      painted = key;
      el.dataset.amrFrame = ref;
      el.style.height = `${cellH}px`;
      el.style.backgroundImage = `url(${url})`;
      el.style.backgroundSize = `${w * PACK_COLUMNS}px ${cellH * rows}px`;
      el.style.backgroundPosition = `${-(index % PACK_COLUMNS) * w}px ${-Math.floor(index / PACK_COLUMNS) * cellH}px`;
    };

    /** Only an explicitly requested walk can move the button. */
    const place = () => {
      const el = latestRef.current.moveRef?.current;
      if (!el) return;
      const px = (movedX * latestRef.current.width) / SHEET.cellW;
      el.style.translate = Math.abs(px) < 0.05 ? "" : `${px.toFixed(1)}px 0`;
    };

    /** Slide him (the stroll) by `x` sheet px; 0 puts him back. */
    const moveBy = (x: number) => {
      if (x === movedX) return;
      movedX = x;
      place();
    };

    /** The carried frame for the drag's current speed. */
    const liftedFrame = (): FrameId => {
      const v = Math.abs(swingVx);
      if (v > FLAIL_V) return "lifted.flail";
      if (v < SWING_V) return "lifted.hang";
      // Moving right, his legs trail to the left.
      return swingVx > 0 ? "lifted.swing-l" : "lifted.swing-r";
    };

    /** Paint the clip layer for `now` (ms, performance clock). */
    const paintClip = (now: number) => {
      const c = shown.anim === "clip" ? shown.clip : undefined;
      if (!c) {
        weather = undefined;
        moveBy(0);
        return;
      }
      if (shown.still) {
        moveBy(0);
        paintFrame(c.driven === "lifted" ? "lifted.hang" : c.still);
        return;
      }
      if (c.driven === "lifted") {
        paintFrame(liftedFrame());
      } else if (c.driven === "talk") {
        paintFrame(talker.frame(now, useMascotStore.getState().speechPulse));
      } else {
        const { f, x } = clipFrameAt(c, now - clipStart);
        paintFrame(f);
        moveBy(x);
      }
    };

    /** The clip a version picker chose; the drawn one it passed over is fetched for next time. */
    const choose = (pickVersion: (input: VersionInput) => Version): Clip | undefined => {
      const { clip, want } = pickVersion({
        reducedMotion,
        ready: loader.isReady,
        failed: loader.hasFailed,
        frugal: frugalConnection(),
      });
      if (want.length) loader.ensure(want);
      return clip;
    };
    /** Fetch the drawn reactions of a moment that's coming, where that costs nobody anything. */
    const loadAhead = (moment: AheadMoment) => {
      if (reducedMotion || frugalConnection()) return;
      loader.ensure(ahead(moment));
      if (moment === "hello") loader.ensure(["v001"]);
      if (moment === "near") loader.ensure(["v006"]);
    };
    const heldClip = (h: PoseHold): Clip | undefined => {
      const held = heldVersions.get(h);
      // Picked while neither was loaded, and its sheet won't come: today's after all.
      if (held && held !== HOLD_CLIPS[h] && clipPacks(held).some(loader.hasFailed))
        heldVersions.delete(h);
      if (!heldVersions.has(h))
        heldVersions.set(
          h,
          choose((input) => holdVersion(h, input))
        );
      return heldVersions.get(h);
    };

    /** Show the shot the current inputs call for, if it isn't showing already. */
    const refresh = () => {
      if (disposed) return;
      const s = useMascotStore.getState();
      const stroll = reaction === "stroll" ? strollClip() : undefined;
      const next = chooseShot({
        drag: s.drag,
        holds: s.holds,
        held: heldClip,
        reaction,
        act,
        micro: micro?.pose ?? null,
        microClip: micro?.clip,
        talking: s.talking,
        look,
        reducedMotion,
        speed,
        ready: loader.isReady,
        stroll,
      });
      if (next.needs) loader.ensure(next.needs);
      const holding = s.holds as readonly string[];
      Array.from(holdStarts.keys()).forEach((h) => {
        if (!holding.includes(h)) holdStarts.delete(h);
      });
      Array.from(heldVersions.keys()).forEach((h) => {
        if (!holding.includes(h)) heldVersions.delete(h);
      });
      if (reaction && !reactionClipShown) {
        const c = stroll ?? act; // the clip chooseShot plays for it
        if (c && next.anim === "clip" && next.clip === c) {
          reactionClipShown = true;
          // Its pack came late: play it all from here, not what's left of its time.
          if (reactionWaited) armReaction(clipMs(c));
        } else if (c && next.needs?.length) {
          reactionWaited = true;
        }
      }
      if (next.key === shown.key) return;
      const wasTalk = shown.clip?.driven === "talk";
      shown = next;
      clipStart = performance.now();
      if (next.hold && next.anim === "clip") {
        const since = holdStarts.get(next.hold);
        if (since === undefined) holdStarts.set(next.hold, clipStart);
        else clipStart = since;
      }
      if (next.clip?.driven === "talk" && !wasTalk) talker.reset();
      paintClip(performance.now()); // a held scene picks up where its clock is
      setPlaying((p) => ({ shot: next, take: p.take + 1 }));
    };

    const endReaction = () => {
      clearTimeout(reactionTimer);
      reactionTimer = undefined;
      reaction = null;
      useMascotStore.getState().setActing(null);
    };

    /** End the playing reaction `ms` from now. */
    const armReaction = (ms: number) => {
      clearTimeout(reactionTimer);
      reactionTimer = setTimeout(() => {
        endReaction();
        pump();
        refresh();
      }, ms);
    };

    const unmountVisitorMotion = mountVisitorMotion((id, hook) => {
      if (reducedMotion || frugalConnection()) return false;
      // A gesture has a native answer. Never interrupt it with a late download.
      // Tool and comic scenes use the existing queue, including its late-start timer.
      if (hook.startsWith("act:") && !loader.isReady(id)) {
        loader.ensure([id]);
        return false;
      }
      return !loader.hasFailed(id);
    });

    const startReaction = (r: MascotReaction) => {
      reaction = r;
      reactionClipShown = false;
      reactionWaited = false;
      const artReaction = visitorArt(r);
      act = choose((input) => actVersion(artReaction, input));
      if (r === "land" && !reducedMotion) procedural.triggerSquashStretch("land");
      playMascotSound(standIn(r) ?? r); // reaction sound (no-op if not in the palette / muted)
      armReaction(reactionSeconds(r, speed, act) * 1000);
      useMascotStore.getState().setActing(r);
    };

    /** Take the next queued reaction and micro-expression off the store. */
    const pump = () => {
      if (pumping) return; // dequeuing notifies the subscriber below
      pumping = true;
      const store = useMascotStore.getState();
      if (!reaction) {
        let r = store.dequeueReaction();
        // Do not play a stale thinking/listening gesture over an answer.
        while (r && isStale(r, store)) {
          r = store.dequeueReaction();
        }
        if (r) startReaction(r);
      }
      const queuedMicro = store.dequeueMicroExpression();
      if (queuedMicro && !reducedMotion) {
        reactionFx.triggerMicroExpression(queuedMicro as MicroName, nowS());
      }
      pumping = false;
    };

    let waitingForSheet = stageArt;
    const unsub = useMascotStore.subscribe((s) => {
      if (waitingForSheet) return;
      const mood = moodFor(s.mood.valence, s.mood.energy);
      if (mood !== currentMood) {
        currentMood = mood;
        speed = MOOD_SPEED[mood];
        drone.setMood(MOOD_DRONE[mood]);
        playMascotSound("mood"); // soft swell on mood change (source plays 'mood')
      }
      // playNow: cut the current reaction short for the one it queued.
      // Something real to answer: filling the time gives way to it.
      const gaveWay = !!reaction && FILLERS.has(reaction) && s.reactionQueue.length > 0;
      if (s.interrupt !== lastInterrupt || gaveWay || (reaction && isStale(reaction, s))) {
        lastInterrupt = s.interrupt;
        endReaction();
      }
      pump();
      refresh();
    });

    const onMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      gestureTracker.track(e.clientX, e.clientY, cx, cy, nowS());
      look = lookIndex(e.clientX - cx, e.clientY - (rect.top + rect.height * FACE_ROW));
      const t = performance.now();
      lastMoveAt = t;
      lastMouseAt = t;
      // A pointer whizzing past close by startles him.
      if (lastPointer && t > lastPointer.t) {
        const v =
          (Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y) / (t - lastPointer.t)) *
          1000;
        const near = Math.hypot(e.clientX - cx, e.clientY - cy) < FAST_PASS.near;
        if (v > FAST_PASS.speed && near && t - lastStartle > FAST_PASS.cooldownMs && !reaction) {
          lastStartle = t;
          useMascotStore.getState().queueReaction("startle");
        }
      }
      lastPointer = { x: e.clientX, y: e.clientY, t };
      refresh();
    };

    /** Where his face is on screen: what a look is aimed from. */
    const faceAt = () => {
      const rect = container.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height * FACE_ROW };
    };
    const onTouch = (e: TouchEvent) => {
      const finger = e.touches[0];
      if (finger) attention.see("touch", finger.clientX, finger.clientY, performance.now());
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      // A field in his own panel is him being talked to, not something to glance at.
      if (!el?.getBoundingClientRect || el.closest?.("[data-agent-sheet-root]")) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      attention.see("focus", r.left + r.width / 2, r.top + r.height / 2, performance.now());
    };
    const onScrollLook = () => {
      if (reaction?.startsWith("gyro-")) endReaction();
      const t = performance.now();
      const y = window.scrollY;
      const dy = y - lastScrollY;
      lastScrollY = y;
      if (t - lastScrollLook < 120) return;
      const toward = scrollLook(faceAt(), dy);
      if (!toward) return;
      lastScrollLook = t;
      attention.see("scroll", toward.x, toward.y, t);
    };

    // Hovering or pressing him: get the packs his touch reactions need.
    const onPointerOver = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.("[data-mascot-hit]")) return;
      loader.ensure([...CORE_PACKS, "social", "balance"]);
      loadAhead("near");
    };

    // Springs, quirks, the look timeout and the clip layer's frames.
    let lastTick = 0;
    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const elapsed = (now - lastTick) / 1000;
      if (elapsed < TICK_S) return;
      lastTick = now;

      const store = useMascotStore.getState();
      const talking = store.talking;
      const isOpen = useAgentStore.getState().open;
      if (
        reaction?.startsWith("gyro-") &&
        (isOpen ||
          talking ||
          store.drag ||
          store.feelPhone !== true ||
          document.hidden ||
          store.holds.some((h) => h.startsWith("scene:")) ||
          store.reactionQueue.length)
      ) {
        endReaction();
        pump();
      }
      const t = now / 1000;
      reactionFx.updateQuirks(t, {
        isOpen,
        isTalking: talking,
        activeReaction: !!reaction || store.holds.length > 0,
      });
      micro = reactionFx.activeMicroExpression(t);
      if (look !== null && now - lastMoveAt > LOOK_HOLD_MS) look = null;
      refresh();

      // Carried: ease toward the drag's speed (zero once the pointer rests).
      const drag = store.drag;
      const vx = drag && Date.now() - drag.at < DRAG_STALE_MS ? drag.vx : 0;
      swingVx += (vx - swingVx) * 0.3;
      paintClip(now);

      // Every spring below steps through springAdvance, which splits a slow
      // frame into short steps so none of them can blow up.
      const dt = Math.min(elapsed, 0.1);
      // The pendulum: he swings from the collar while carried, and settles after.
      swing.target = drag ? Math.max(-9, Math.min(9, swingVx * 0.008)) : 0;
      springAdvance(swing, dt);
      const rot = Math.abs(swing.value) < 0.05 ? "" : `rotate(${swing.value.toFixed(2)}deg)`;
      if (rot !== shownSwing && swingRef.current) {
        shownSwing = rot;
        swingRef.current.style.transform = rot;
      }

      // Phone motion belongs to the articulated sprite or the gaze.
      const tilted = motion.live && Date.now() - motion.at < MOTION_STALE_MS;
      const lead =
        motion.gyro && Date.now() - motion.gyro.at < 165 && !reaction && !drag && !isOpen
          ? motion.gyro
          : null;
      const roll = tilted ? motion.roll : 0;
      // A scene owns its gesture and expression, but it can still balance.
      // No whole-figure tilt or sliding under an articulated weather pose.
      const weatherPose =
        weather &&
        tilted &&
        !reducedMotion &&
        !isOpen &&
        !talking &&
        !drag &&
        store.feelPhone === true &&
        !document.hidden &&
        !shown.still
          ? weather
          : undefined;
      const weatherImage = weatherPose && loader.image(weatherPose[0]);
      const available =
        store.feelPhone === true &&
        !reducedMotion &&
        !document.hidden &&
        !isOpen &&
        !talking &&
        !reaction &&
        !drag &&
        !store.holds.some((h) => h !== "tipLeft" && h !== "tipRight" && h !== "whoa");
      // Preserve authored clips, active controls and explicit input. A held
      // tilt still has a posture once its angular rate has returned to zero.
      const handsFree =
        available &&
        now - lastMouseAt > LOOK_HOLD_MS &&
        now - lastScrollLook > 450 &&
        attention.target(now)?.source !== "touch" &&
        !document.activeElement?.matches("input,textarea,select,[contenteditable=true]");
      if (!handsFree || (!motion.gyro && !tilted)) pose.reset();
      const strength = pose.tick(handsFree ? lead : null, dt, handsFree && tilted ? motion : null);
      if (!weatherPose) coat.reset();
      if (rig && !weatherImage && rig.dataset.amrWeather) {
        delete rig.dataset.amrWeather;
        rig.height = 416;
      }
      if (rig && weatherPose && weatherImage?.naturalWidth) {
        const context = rig.getContext("2d");
        if (context) {
          const [pack, frame] = weatherPose;
          if (rig.dataset.amrWeather !== pack) {
            rig.dataset.amrWeather = pack;
            rig.height = 448;
          }
          drawWeather(context, weatherImage, frame, pack, coat.advance(roll, motion.pitch, dt));
          setRig(true);
        } else setRig(false);
      } else if (
        available &&
        rig &&
        sheet.naturalWidth === 1536 &&
        strength > (visible ? 0.045 : 0.105)
      ) {
        const context = rig.getContext("2d");
        if (context) {
          paintBalance(context, sheet, pose, now);
          setRig(true);
        }
      } else setRig(false);
      // A cursor has his eye first, then a finger on
      // the screen, then the tilt, then a field just entered or the page scrolling by.
      if (now - lastMouseAt > LOOK_HOLD_MS) {
        const seen = attention.target(now);
        let toward =
          seen?.source === "touch"
            ? null
            : ((lead ? tiltLook((lead.x + lead.z * 0.55) * 18, -lead.y * 18) : null) ??
              (tilted ? tiltLook(motion.roll, motion.pitch) : null));
        if (toward === null && seen) {
          const face = faceAt();
          toward = lookIndex(seen.x - face.x, seen.y - face.y);
        }
        if (toward !== null) {
          look = toward;
          // Not a cursor that may come back: once it's gone he faces the visitor again.
          lastMoveAt = now - (LOOK_HOLD_MS - LOOK_LINGER_MS);
        }
      }
      // The rain falls the way gravity points (mascot-fx.module.css reads these).
      const slant = Math.round(Math.max(-SLANT_MAX_DEG, Math.min(SLANT_MAX_DEG, roll)));
      if (slant !== shownSlant) {
        shownSlant = slant;
        container.style.setProperty("--amr-roll", `${slant}deg`);
        container.style.setProperty("--amr-slant", Math.tan((slant * Math.PI) / 180).toFixed(3));
      }

      const pa = procedural.update({
        dt,
        activeReaction: !!reaction,
        isTalking: talking,
        isOpen,
        reducedMotion,
        hooks: {
          requestBlink: () => {
            /* the idle row blinks on its own */
          },
          emitSparkles: () => {
            /* no particles on the sprite */
          },
        },
      });
      // Breathing and idle weight shifts must never translate the entire
      // drawing. The authored landing is the only squash/stretch impulse.
      const transform = `scale(${pa.scaleXZ.toFixed(3)}, ${pa.scaleY.toFixed(3)})`;
      if (transform !== shownTransform && bodyRef.current) {
        shownTransform = transform;
        bodyRef.current.style.transform = transform;
      }

      // Ambient drone: gated on the sound pref + reduced-motion, modulated by
      // the procedural springs (breath = louder, lean = brighter, bob = wobble).
      drone.setEnabled(useSonificationStore.getState().enabled && !reducedMotion);
      drone.update({ breath: pa.breathScale, lean: pa.bodyLean, bob: pa.bobY });
    };

    const sheet = new Image();
    sheet.onload = () => {
      if (disposed) return;
      waitingForSheet = false;
      setLoaded(true);
      useMascotStore.getState().setReady(true);
      playMascotSound("open"); // entrance chime (source plays 'open')
      if (!reducedMotion) {
        window.addEventListener("mousemove", onMouseMove, { passive: true });
        window.addEventListener("touchstart", onTouch, { passive: true });
        window.addEventListener("touchmove", onTouch, { passive: true });
        window.addEventListener("scroll", onScrollLook, { passive: true });
        document.addEventListener("focusin", onFocusIn);
        raf = requestAnimationFrame(tick);
      }
      window.addEventListener("pointerover", onPointerOver, { passive: true });
      disposeSenses = installSenses({
        reducedMotion,
        figure: () => containerRef.current,
        want: (packs) => {
          loader.ensure(packs);
          if (packs.includes("rest")) loadAhead("rest");
        },
        ahead: loadAhead,
        gyroBusy: () => !!reaction,
        motion,
      });
      whenIdle(() => loader.ensure(CORE_PACKS));
      laterTimer = setTimeout(() => {
        if (!slowConnection()) whenIdle(() => loader.ensure(LATER_PACKS));
        whenIdle(() => loadAhead("later"));
      }, LATER_MS);
      pump();
      refresh();
    };
    sheet.onerror = () => {
      // Leave the launcher up; the panel still works.
      if (!disposed) latestRef.current.onLoadError?.();
    };
    // An anchor or history restoration can scroll the page without user input.
    const events = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;
    let wait: number | undefined;
    let starter: HTMLImageElement | undefined;
    let started = false;
    const cancelWarmup = () => {
      events.forEach((event) => window.removeEventListener(event, startSheet));
      window.clearTimeout(wait);
    };
    function startSheet() {
      if (disposed || started) return;
      started = true;
      cancelWarmup();
      sheet.src = src;
    }
    if (stageArt && navigator.userActivation?.hasBeenActive === false) {
      starter = new Image();
      starter.onload = () => {
        if (!disposed && waitingForSheet) useMascotStore.getState().setReady(true);
      };
      starter.onerror = startSheet;
      starter.src = PACKS.faces.src;
      events.forEach((event) =>
        window.addEventListener(event, startSheet, { once: true, passive: true })
      );
      wait = window.setTimeout(() => whenIdle(startSheet), 8000);
    } else startSheet();

    return () => {
      disposed = true;
      cancelWarmup();
      if (starter) starter.onload = starter.onerror = null;
      cancelAnimationFrame(raf);
      clearTimeout(reactionTimer);
      clearTimeout(laterTimer);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("scroll", onScrollLook);
      document.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("pointerover", onPointerOver);
      disposeSenses?.();
      gestureTracker.dispose();
      unsub();
      drone.dispose();
      setRig(false);
      if (rig?.dataset.amrWeather) {
        delete rig.dataset.amrWeather;
        rig.height = 416;
      }
      unmountVisitorMotion();
      loader.dispose();
      movedX = 0;
      place();
      sheet.onload = null;
      sheet.onerror = null;
      useMascotStore.getState().setActing(null);
      useMascotStore.getState().setReady(false);
    };
  }, [reducedMotion, src, stageArt]);

  const isClip = shot.anim === "clip";
  const dozing = shot.clip?.name === "hold.dozing";
  // A still frame (reduced motion) gets no air.
  const fxNow = isClip && !shot.still && shot.clip ? sceneFx(shot.clip.name) : null;
  useEffect(() => {
    if (fxNow) {
      setFx({ kind: fxNow, leaving: false });
      return;
    }
    setFx((cur) => (cur && !cur.leaving ? { ...cur, leaving: true } : cur));
    const t = setTimeout(() => setFx(null), FX_FADE_MS);
    return () => clearTimeout(t);
  }, [fxNow]);
  const still = stageArt && !loaded;
  const sheetStyle = {
    width,
    height,
    backgroundImage: `url(${still ? PACKS.faces.src : src})`,
    backgroundSize: still
      ? `${width * PACK_COLUMNS}px ${(height * PACK_CELL.h) / SHEET.cellH}px`
      : `${width * SHEET.columns}px ${height * SHEET.rows}px`,
    backgroundPosition: still
      ? `0px ${(-height * PACK_CELL.headroom) / SHEET.cellH}px`
      : `${-shot.col * width}px ${-shot.row * height}px`,
    visibility: isClip ? "hidden" : undefined,
    "--cell-w": `${width}px`,
    "--cell-h": `${height}px`,
    "--frames": shot.frames,
    "--loop": `${shot.seconds}s`,
  } as CSSProperties;

  return (
    <div
      ref={containerRef}
      className={cn(loaded && !stageArt && styles.enter, className)}
      style={{ width, height, position: "relative" }}
      aria-hidden="true"
      data-amr-shot={shot.key}
    >
      {fx && <MascotFx kind={fx.kind} leaving={fx.leaving} width={width} height={height} />}
      <div
        data-amr-lean
        style={{ transformOrigin: `50% ${((FIGURE_BOTTOM / SHEET.cellH) * 100).toFixed(1)}%` }}
      >
        {/* His aura is a hard 2px offset in its colour, never a glow (DNA-SPEC
            §1); a brand hex follows the theme through themed(). The module CSS
            turns it off in high contrast through data-amr-aura. */}
        <div
          ref={swingRef}
          className={styles.swing}
          data-amr-aura={auraColor ? "" : undefined}
          style={{
            transformOrigin: `50% ${((FIGURE_TOP / SHEET.cellH) * 100).toFixed(1)}%`,
            ...(auraColor ? { filter: auraFilter(auraColor) } : {}),
          }}
        >
          <div ref={bodyRef} className={styles.body}>
            <div className={cn(styles.sheet, !still && animClass(shot, take))} style={sheetStyle} />
            <canvas ref={rigRef} hidden width={384} height={416} className={styles.rig} />
            <div
              ref={clipRef}
              className={styles.clip}
              data-amr-clip
              style={{ width, visibility: isClip ? undefined : "hidden" }}
            />
            {isClip && shot.clip && !shot.still && !reducedMotion && (
              <MascotInk key={take} clip={shot.clip} src={src} />
            )}
          </div>
        </div>
      </div>
      {dozing && (
        <span className={styles.zzz} style={{ top: (FIGURE_TOP / SHEET.cellH) * height }}>
          <span>z</span>
          <span>z</span>
          <span>Z</span>
        </span>
      )}
    </div>
  );
}
