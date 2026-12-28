"use client";

import { create } from "zustand";

export type GyroReaction =
  | `gyro-${"turn" | "sweep"}-${"left" | "right"}`
  | "gyro-pitch-forward"
  | "gyro-pitch-back"
  | "gyro-twist";

/**
 * Imperative control surface for Amr, the site's mascot.
 *
 * The sprite (src/components/agent/mascot/mascot-sprite.tsx) subscribes to this
 * store and picks its pose from it; the tool bridge and his senses (touch,
 * page, phone motion, idle) push intent here — a mood, a one-off reaction, a
 * pose held while something lasts — without prop-drilling into the component. Ported from the
 * vanilla mascot's global state (mascot-assistant.js) into a typed store.
 */

/**
 * One-shot reactions. Each maps to a pose or a clip (engine/sprite-poses.ts,
 * engine/clips.ts). The first twelve play rows of the live sheet; the rest play
 * the lazy packs drawn for the interactive pet (docs/mascot/AMR-ART-BRIEF.md) and
 * fall back to a live-sheet pose while their pack loads. Many have a drawn version
 * that takes over once it has shipped (engine/reaction-clips.ts). `scene:<name>` plays a
 * context scene (docs/mascot/context-sheets.json).
 */
export type MascotReaction =
  | "thinking"
  | "listening"
  | "talking"
  | "excited"
  | "nod"
  | "headShake"
  | "wave"
  | "spin"
  | "wiggle"
  | "dance"
  | "confused"
  | "surprised"
  // Touch
  | "poke"
  | "tickle"
  | "patLeft"
  | "patRight"
  | "eyeContact"
  | "listenLeft"
  | "listenRight"
  | "palmHello"
  | "stepLeft"
  | "stepRight"
  | "attentive"
  | "consider"
  | "wink"
  | "hairTidy"
  | "fingersWave"
  | "listenCloserLeft"
  | "listenCloserRight"
  | "heelTapLeft"
  | "heelTapRight"
  | "scan"
  | "reread"
  | "rethink"
  | "weigh"
  | "unfold"
  | "bashful"
  | "highFive"
  | "land"
  // Faces
  | "startle"
  | "happy"
  | "concerned"
  | "lookAround"
  // Balance
  | GyroReaction
  | "dizzy"
  | "steady"
  // Page moments
  | "yes"
  | "clap"
  | "downcast"
  | "shrug"
  | "thumbsUp"
  // Pointing
  | "pointLeft"
  | "pointUpLeft"
  | "pointUp"
  | "pointUpRight"
  | "pointRight"
  | "pointDownLeft"
  | "pointDownRight"
  // Social
  | "cheer"
  | "bow"
  | "peekFound"
  // Rest
  | "yawn"
  | "stretch"
  | "wake"
  | "standUp"
  // Desktop stroll along the bottom of the screen
  | "stroll"
  // Moments that came with the reaction sheets (engine/reaction-clips.ts): each
  // plays its stand-in, or nothing, until its own sheet has shipped.
  | "offline"
  | "online"
  | "welcome"
  | "goodbye"
  | "hangOn"
  | "passTime"
  | "aha"
  | "gladly"
  | "praise"
  // And with the album (engine/album-clips.ts): how he lands, a double tap and the
  // taps past a tickle, a second fist, and what you find when you come back.
  | "landHard"
  | "landHero"
  | "knock"
  | "ticklish"
  | "windmill"
  | "fistBump"
  | "caughtDancing"
  | "waited"
  | "wakeGently"
  | "notSleeping"
  // A context scene (engine/scenes.ts): weather, holidays, time of day, play.
  // Plays only once its sheet's pack has shipped; until then it's skipped.
  | `scene:${string}`;

/**
 * Poses held while something lasts: being carried, a long-press, fast
 * scrolling, the phone tilted, nobody around. Several can be on at once; the
 * sprite shows the most important (engine/sprite-poses.ts HOLD_ORDER).
 */
export type MascotHold =
  | "highFive"
  | "fistBump"
  | "falling"
  | "flying"
  | "whoa"
  | "tipLeft"
  | "tipRight"
  // The page rushing down past him, or up
  | "wind"
  | "windUp"
  | "peekHide"
  | "watching"
  | "sleeping"
  | "dozing"
  | "sitting"
  // A companion scene held while something real lasts (engine/scenes.ts
  // HOLD_SCENES): its way in once, then its waiting frames until it's let go.
  | `scene:${string}`;

/** Sentiment vector that drives playback speed + the drone (0..1 each). */
export interface MascotMood {
  /** negative ↔ positive */
  valence: number;
  /** calm ↔ excited */
  energy: number;
}

export const NEUTRAL_MOOD: MascotMood = { valence: 0.5, energy: 0.5 };

/** Being carried: how fast the pointer moves him sideways (px/s) and when it last moved. */
export interface MascotDrag {
  vx: number;
  at: number;
  /** Up and down, px/s (down is positive). */
  vy?: number;
  /** The side of the screen he's being pushed against, when he is. */
  against?: "left" | "right" | null;
}

/** The corner Amr is parked in (he can be dragged to any of the four). */
export type MascotCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

/**
 * Where his figure is drawn once the page has been laid out: the side of the
 * screen and the edge he stands against. Usually his corner's, but the other
 * side when he has stepped aside for one of the page's controls.
 */
export interface MascotPlacement {
  side: "left" | "right";
  edge: "top" | "bottom";
}

/** How his panel is laid out on this screen (amr-geometry's panelLayout). */
export type MascotPanelLayout = "float" | "sheet" | "side";

interface MascotState {
  /** True once the sprite sheet has loaded and Amr is on screen. */
  ready: boolean;
  /** True while he is speaking: his talking clip plays (engine/talk.ts). */
  talking: boolean;
  /** Bumped on every chunk of his words: the rhythm his mouth follows. */
  speechPulse: number;
  /** His mood now. */
  mood: MascotMood;
  /** Set while he's being dragged, null when he isn't. */
  drag: MascotDrag | null;
  /** FIFO of one-shot reactions the sprite consumes. */
  reactionQueue: MascotReaction[];
  /** Bumped to cut the reaction that's playing short (see playNow). */
  interrupt: number;
  /** What the last playNow played: a tap's reaction, or his own waking up. */
  playedNow: MascotReaction | null;
  /** The reaction playing now (the sprite reports it), null between them. */
  acting: MascotReaction | null;
  /**
   * An answer is on its way and nothing has come of it yet (drawn-moments.ts). Asking
   * for a moment and passing the time play only while it is.
   */
  awaiting: boolean;
  /** Poses held right now. */
  holds: MascotHold[];
  /** FIFO of micro-expression names (smirk/wideEyes/…) the sprite consumes. */
  microQueue: string[];
  /** Aura colour (CSS), or null for none. */
  auraColor: string | null;
  /**
   * Whether he may feel the phone's tilt and shakes: the visitor's choice, or
   * null before they've made one. Only true permits readings.
   */
  feelPhone: boolean | null;
  /** He has offered tilt once in his panel. */
  motionAsked: boolean;
  /**
   * The corner he was put in (by a drop, Move Amr or an arrow key). Things
   * shown beside him follow `placed` and `lift` instead, where he is drawn.
   */
  corner: MascotCorner;
  /**
   * Where he is actually drawn (see MascotPlacement). `corner` stays the corner
   * he was put in; things beside him (his bubble, the moment chip) follow this.
   */
  placed: MascotPlacement;
  /** How far (px) he has stepped up off his edge: his bubble and chips rise this much with him. */
  lift: number;
  /** The layout his panel is open in, null while it is closed: the toaster keeps off it. */
  panel: MascotPanelLayout | null;
}

interface MascotActions {
  setReady(v: boolean): void;
  setTalking(v: boolean): void;
  pulseSpeech(): void;
  setMood(m: MascotMood): void;
  /** Report the drag's sideways speed (and what else the hand is doing), or null when it ends. */
  setDrag(vx: number | null, hand?: Pick<MascotDrag, "vy" | "against">): void;
  /** Enqueue a one-shot reaction (the sprite plays + dequeues it). */
  queueReaction(r: MascotReaction): void;
  /** Drop anything queued, cut the current reaction short, and play this one now. */
  playNow(r: MascotReaction): void;
  /** Report the reaction that's playing, or null as it ends. Called by the sprite. */
  setActing(r: MascotReaction | null): void;
  /** An answer is being waited for, or no longer is. */
  setAwaiting(on: boolean): void;
  /** Pop the next queued reaction, or undefined. Called by the sprite. */
  dequeueReaction(): MascotReaction | undefined;
  /** Turn a held pose on or off. */
  setHold(h: MascotHold, on: boolean): void;
  /** Enqueue a micro-expression (smirk/wideEyes/…). */
  queueMicroExpression(name: string): void;
  /** Pop the next queued micro-expression, or undefined. */
  dequeueMicroExpression(): string | undefined;
  /** Set the aura colour (a CSS colour, or null for none), for as long as the page is up. */
  setAuraColor(hex: string | null): void;
  /** Let him feel the phone's motion, or stop; persisted. */
  setFeelPhone(on: boolean): void;
  /** Note that he has offered to feel the phone; persisted, for this device only. */
  setMotionAsked(): void;
  /** Report the corner he's parked in (the assistant calls it). */
  setCorner(c: MascotCorner): void;
  /**
   * Report where he is drawn and how far he has stepped off his edge (the
   * assistant calls it whenever it places him and his panel). A lift that
   * isn't a positive number counts as 0. Unchanged values change nothing.
   */
  setPlacement(placed: MascotPlacement, lift: number): void;
  /** Report the layout his panel is open in, or null as it closes (the assistant calls it). */
  setPanel(panel: MascotPanelLayout | null): void;
  /** Load the motion choice and the "already offered" mark from localStorage. */
  hydrateAppearance(): void;
  reset(): void;
}

const INITIAL: MascotState = {
  ready: false,
  talking: false,
  speechPulse: 0,
  mood: NEUTRAL_MOOD,
  drag: null,
  reactionQueue: [],
  interrupt: 0,
  playedNow: null,
  acting: null,
  awaiting: false,
  holds: [],
  microQueue: [],
  auraColor: null,
  feelPhone: null,
  motionAsked: false,
  corner: "bottomRight",
  placed: { side: "right", edge: "bottom" },
  lift: 0,
  panel: null,
};

const APPEARANCE_KEY = "mascot_appearance";

/**
 * The mark that he has offered to feel this phone. It has a key of its own
 * because his appearance travels in a backup (lib/data/backup.ts) and this
 * must not: it says what happened on this device, and a phone restored from
 * another phone's backup should still be asked. The visitor's answer
 * (feelPhone) is a choice, so it stays in the appearance and travels.
 */
export const MOTION_ASKED_KEY = "agile-toolkit:mascot:motion-asked";

/**
 * What is saved: the tilt choice. An aura colour, which the removed AI chat's
 * /mascot-aura could set, may still be in here; it is not read, as nothing can
 * change it any more (the Konami sweep's lasts seconds and is never saved).
 */
interface Appearance {
  feelPhone: boolean | null;
}

function saveAppearance(data: Appearance): void {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable — ignore */
  }
}

function loadMotionAsked(): boolean {
  try {
    return localStorage.getItem(MOTION_ASKED_KEY) !== null;
  } catch {
    return false;
  }
}

/** True when the mark was written. */
function saveMotionAsked(): boolean {
  try {
    localStorage.setItem(MOTION_ASKED_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/** Stop the queue from backing up behind a burst of events. */
const MAX_QUEUE = 4;

export const useMascotStore = create<MascotState & MascotActions>()((set, get) => ({
  ...INITIAL,

  setReady: (v) => set({ ready: v }),
  setTalking: (v) => set({ talking: v }),
  pulseSpeech: () => set((s) => ({ speechPulse: s.speechPulse + 1 })),
  setMood: (mood) =>
    set({
      mood: {
        valence: clamp01(mood.valence),
        energy: clamp01(mood.energy),
      },
    }),
  setDrag: (vx, hand) =>
    set({
      drag: vx === null ? null : { ...hand, vx: Number.isFinite(vx) ? vx : 0, at: Date.now() },
    }),
  queueReaction: (r) => set((s) => ({ reactionQueue: [...s.reactionQueue, r].slice(-MAX_QUEUE) })),
  playNow: (r) => set((s) => ({ reactionQueue: [r], interrupt: s.interrupt + 1, playedNow: r })),
  setActing: (acting) => set((s) => (s.acting === acting ? s : { acting })),
  setAwaiting: (awaiting) => set((s) => (s.awaiting === awaiting ? s : { awaiting })),
  dequeueReaction: () => {
    const [next, ...rest] = get().reactionQueue;
    if (next === undefined) return undefined;
    set({ reactionQueue: rest });
    return next;
  },
  setHold: (h, on) =>
    set((s) => {
      const has = s.holds.includes(h);
      if (has === on) return s;
      return { holds: on ? [...s.holds, h] : s.holds.filter((x) => x !== h) };
    }),
  queueMicroExpression: (name) => set((s) => ({ microQueue: [...s.microQueue, name] })),
  dequeueMicroExpression: () => {
    const [next, ...rest] = get().microQueue;
    if (next === undefined) return undefined;
    set({ microQueue: rest });
    return next;
  },
  setAuraColor: (auraColor) => set({ auraColor }),
  setFeelPhone: (feelPhone) => {
    set({ feelPhone });
    saveAppearance({ feelPhone });
  },
  setMotionAsked: () => {
    if (get().motionAsked) return;
    set({ motionAsked: true });
    saveMotionAsked();
  },
  setCorner: (corner) => set((s) => (s.corner === corner ? s : { corner })),
  setPlacement: ({ side, edge }, lift) =>
    set((s) => {
      const up = Number.isFinite(lift) && lift > 0 ? lift : 0;
      if (s.placed.side === side && s.placed.edge === edge && s.lift === up) return s;
      return { placed: { side, edge }, lift: up };
    }),
  setPanel: (panel) => set((s) => (s.panel === panel ? s : { panel })),
  hydrateAppearance: () => {
    let asked = loadMotionAsked();
    try {
      const raw = localStorage.getItem(APPEARANCE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as Partial<Appearance> & { motionAsked?: unknown };
        const stored: Appearance = {
          feelPhone: typeof data.feelPhone === "boolean" ? data.feelPhone : null,
        };
        set(stored);
        // The mark used to be kept in here. What this browser wrote that way is
        // moved to its own key, once. A backup never brings the old field in
        // (lib/data/backup.ts drops it), so one found here is this device's own.
        if (data.motionAsked === true) {
          asked = true;
          if (saveMotionAsked()) saveAppearance(stored);
        }
      }
    } catch {
      /* ignore */
    }
    if (asked) set({ motionAsked: true });
  },
  reset: () => set({ ...INITIAL }),
}));

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(1, n));
}
