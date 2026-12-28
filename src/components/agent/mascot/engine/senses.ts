/**
 * Everything Amr notices without being touched, installed once his figure is on
 * screen (mascot-sprite.tsx): the page (interactions/page.ts), the phone's motion
 * (interactions/sensors.ts, when the visitor allows it), the day, the weather and
 * the hour (interactions/context.ts) and the idle ladder (idle.ts), all speaking
 * to the store and all sharing one director, so the unprompted ones stay rare.
 * Paused while the tab is hidden.
 *
 * His mind (lib/agent/mascot/mind.ts) ticks along here too: his temperament sets
 * how often he does something unprompted and how soon he tires, his mood reaches
 * the sprite, someone he knows gets a wave, and he remembers what he's played.
 * And he reads how the visit is going (interactions/intent.ts): an offer of help
 * when someone seems stuck, quiet while they read, a stretch after a long haul.
 */

import { useAgentStore } from "@/lib/agent/store";
import { HELP_OFFER, STRETCH_OFFER, WELCOME_BACK, streakLine } from "@/lib/agent/mascot/lines";
import {
  caughtToday,
  did,
  feel,
  getMind,
  noteCaught,
  recentlyDid,
  takeArrival,
} from "@/lib/agent/mascot/mind";
import { say } from "@/lib/agent/mascot/say";
import { useMascotStore, type MascotReaction } from "@/lib/agent/mascot/store";
import { noteTrouble } from "@/lib/agent/mascot/companion";
import type { PackId } from "../mascot-packs";
import { ALBUM_PASTIMES, ONCE_A_VISIT } from "./album-clips";
import {
  GAP_MS,
  callCompany,
  companyOnStage,
  lineIsOpen,
  companyReady,
  companyWelcome,
  crowdKnown,
  mayDropIn,
} from "./company/gate";
import { drawnReady } from "./drawn-ready";
import type { Occasion } from "./outing/acts";
import { answerGap, callOuting, mayAnswer, outingOn } from "./outing/gate";
import { installOccasions } from "./outing/occasions";
import { COMPANION_SCENES, sceneReaction } from "./scenes";
import { clipPacks, shippedScene, type AheadMoment } from "./sprite-poses";
import { createDirector } from "./director";
import { createIdleLadder, firstMorningVisit, type IdleLadder } from "./idle";
import { installContextSenses } from "./interactions/context";
import { installIntentSenses, type IntentSenses } from "./interactions/intent";
import { installPageSenses } from "./interactions/page";
import { moodFor } from "./mood";
import { fetchVisitorWeather } from "@/lib/agent/mascot/context/weather";
import { visitorWeekend } from "@/lib/agent/mascot/context/moments";
import {
  canFeelPhone,
  feelsPhone,
  installMotionSenses,
  type MotionFrame,
} from "./interactions/sensors";
import { isPhoneViewport } from "@/lib/layout/breakpoints";
import { APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { deepActiveElement } from "@/lib/utils/deep-active";
import { CONTROL_SELECTOR, controlsUnder } from "../mascot-nudge";

export interface SensesOptions {
  reducedMotion: boolean;
  /** Where he stands: the figure's box. */
  figure: () => HTMLElement | null;
  /** Load packs ahead of need. */
  want(packs: PackId[]): void;
  /** Load the drawn reactions of a moment that's about to come. */
  ahead?(moment: AheadMoment): void;
  /** Where the phone's pose is kept for the sprite's tick (see sensors.ts). */
  motion?: MotionFrame;
  gyroBusy?: () => boolean;
}

const INPUTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
/** Keys this recently mean the visitor is typing: he keeps to himself. */
const TYPING_MS = 8000;
/** He greets someone he knows this long after arriving. */
const HELLO_MS = 1600;

/** Asleep this long, with everyone he knows about to nod off beside him. */
const NAP_MS = 8000;
/** The share of idle moments that are spent out on the page (outing/gate.ts); the rest, a friend drops in. */
const ON_THE_PAGE = 0.65;
/** What a visitor about to type does: that isn't typing yet. */
const AT_A_FIELD: readonly Occasion[] = ["focus", "search", "private", "box-empty"];
/** One scroll in so many is answered: on a phone it's most of what a visitor does. */
const SCROLLS = 3;
/** His own small answers to a box ticked or left empty: whoever comes out waits for them to end. */
const SMALL: readonly MascotReaction[] = ["weigh", "consider", "concerned"];
/** Nobody comes out at what the visitor does in the first moments of a visit: they came for something. */
const SETTLED_IN_MS = 20_000;
/** One photo with everybody, this long after the visit begins, every fifth day of them. */
const PHOTO = { days: 5, ms: 25_000 } as const;

/** His own figure, panel and bubble: a tap there is answered by him. */
const HIS_OWN = "[data-mascot-hit], [data-agent-sheet-root], [data-amr-bubble]";

/**
 * How he greets someone he knows: open arms after days away, a wave the next day,
 * or a cheer on the third and seventh day running.
 */
export function helloFor(arrival: ReturnType<typeof takeArrival>): MascotReaction | null {
  if (arrival.kind === "back") return "welcome";
  if (arrival.kind !== "next-day") return null;
  return arrival.streak === 3 || arrival.streak === 7 ? "cheer" : "wave";
}

/** Someone's engaged with him: his panel is open, or he is talking. Exported for tests. */
export function engaged(): boolean {
  return useAgentStore.getState().open || useMascotStore.getState().talking;
}

/**
 * Whether he may take a stroll along the bottom of the screen now: on a
 * desktop with a mouse, parked at the bottom, motion allowed, and never while
 * his panel is open, so he doesn't wander off from the panel beside him. The
 * idle ladder pauses while it is open too (engaged); the rule sits here as
 * well, with the stroll itself, for whatever asks. Exported for tests.
 */
export function canStroll(opts: { reducedMotion: boolean; parkedTop: () => boolean }): boolean {
  return (
    !opts.reducedMotion &&
    !useAgentStore.getState().open &&
    !isPhoneViewport() &&
    window.matchMedia?.("(pointer: fine)").matches === true &&
    !opts.parkedTop()
  );
}

/** Pages with a long read on them: there he lies down beside it. */
const READING = /^\/(comics|book|scrum-guide|estimation-guide)(\/|$)/;

/** How far he'd walk along the bottom, in his box's widths. */
const WALK_SPAN = 1.7;

/**
 * Whether the strip beside him is free: no control along the way he'd walk, so he
 * never gets between a hand and what it's reaching for.
 */
function stripIsFree(figure: HTMLElement): boolean {
  const r = figure.getBoundingClientRect();
  const left = r.left + r.width / 2 < window.innerWidth / 2;
  const width = r.width * WALK_SPAN;
  const from = left ? r.right : r.left - width;
  if (from < 0 || from + width > window.innerWidth || !document.elementsFromPoint) return false;
  const button = figure.closest("[data-amr-button]");
  return Array.from({ length: 4 }, (_, i) => i).every(
    (i) =>
      controlsUnder(
        {
          left: from + (width * i) / 4,
          top: r.top + r.height * 0.15,
          width: width / 4,
          height: r.height * 0.8,
        },
        {
          elementsFromPoint: (x, y) => document.elementsFromPoint(x, y),
          ignore: (el) => !!button?.contains(el),
        }
      ).length === 0
  );
}

/** What the page has to say to him even with a friend there. His small answers wait. */
const NEWS: readonly MascotReaction[] = [
  "offline",
  "online",
  "concerned",
  "yes",
  "wave",
  "caughtDancing",
];

export function installSenses(opts: SensesOptions): () => void {
  const mascot = () => useMascotStore.getState();
  const mind = getMind();
  const came = Date.now();
  let lastKeyAt = -Infinity;
  /** The last key that writes something, or may. */
  let lastTextAt = -Infinity;
  let lastInputAt = -Infinity;
  const typing = () => Date.now() - lastKeyAt < TYPING_MS;
  let intent: IntentSenses | null = null;
  // While the visitor types or reads, he keeps to himself.
  const director = createDirector(
    () => Date.now(),
    () => mind.brain.gapMs(typing() || intent?.reading() === true)
  );
  const isPhone = isPhoneViewport;
  const parkedTop = () => {
    const r = opts.figure()?.getBoundingClientRect();
    return !!r && r.top + r.height / 2 < window.innerHeight / 2;
  };
  const hold = (h: Parameters<ReturnType<typeof mascot>["setHold"]>[0], on: boolean) =>
    mascot().setHold(h, on);

  /** A friend's here, up and about: he has eyes for them. */
  const visited = () => companyOnStage() === "visit" || outingOn();
  const disposePage = installPageSenses({
    act: (r) => {
      if (visited() && !NEWS.includes(r)) return;
      if (r === "offline") noteTrouble(); // the connection dropped
      if (r === "attentive" || r === "consider" || r === "concerned") {
        const m = mascot();
        if (!m.talking && !m.drag && !m.holds.length) m.playNow(r);
        return;
      }
      mascot().queueReaction(r);
    },
    hold: (h, on) => hold(h, on && !visited()),
    allow: director.allow,
    isPhone,
    isOpen: () => useAgentStore.getState().open,
    parkedTop,
    reducedMotion: opts.reducedMotion,
    ready: drawnReady,
    gone: () => {
      opts.ahead?.("away");
      if (crowdKnown() && companyWelcome(opts.reducedMotion)) companyReady("busy");
    },
    // Once a day, theirs or his own dance: what was going on while nobody looked.
    back: () => {
      const here =
        crowdKnown() &&
        mayDropIn({ reducedMotion: opts.reducedMotion, gap: 0 }) &&
        companyReady("busy") &&
        !caughtToday() &&
        callCompany({ scene: "busy" });
      if (here) noteCaught();
      return here;
    },
    caughtToday: () => caughtToday(),
    caught: () => noteCaught(),
  });

  /** The album's pastimes that suit where he stands now (engine/album-clips.ts). */
  const seen = new Set<string>();
  const pastimes = (): string[] => {
    // Up to five sheets each: not over a line that counts its bytes, or is too slow for them.
    if (opts.reducedMotion || !lineIsOpen()) return [];
    const { lift, placed, panel } = mascot();
    const home = lift === 0 && panel === null;
    // From md the app's rail stands at the screen's left edge: nothing to peek round.
    const edge =
      placed.side === "right" ||
      !document.documentElement.style.getPropertyValue(APP_RAIL_VAR).trim();
    const figure = opts.figure();
    const roam = figure && canStroll({ reducedMotion: opts.reducedMotion, parkedTop });
    return [
      ...ALBUM_PASTIMES.here,
      ...(READING.test(window.location.pathname) ? ALBUM_PASTIMES.reading : []),
      ...(home && placed.edge === "top" ? ALBUM_PASTIMES.top : []),
      ...(home && edge && placed.edge === "bottom" ? ALBUM_PASTIMES.edge : []),
      ...(home && roam && stripIsFree(figure) ? ALBUM_PASTIMES.roam : []),
    ].filter((s) => !seen.has(s));
  };

  // Phone motion: follows the visitor's choice as it changes.
  let ladder: IdleLadder | null = null;
  let disposeMotion: (() => void) | null = null;
  const syncMotion = () => {
    const on =
      !opts.reducedMotion && !document.hidden && canFeelPhone() && feelsPhone(mascot().feelPhone);
    if (on && !disposeMotion) {
      // Tips and windmills, being tossed and hanging on, a glad face when it's turned back over.
      opts.want(["balance", "lifted", "social", "faces", "point", "stroll"]);
      disposeMotion = installMotionSenses({
        gyroBusy: () => {
          const m = mascot();
          return (
            engaged() ||
            !!m.drag ||
            !!m.reactionQueue.length ||
            !!opts.gyroBusy?.() ||
            companyOnStage() !== null ||
            outingOn() ||
            m.holds.some((h) => h !== "tipLeft" && h !== "tipRight" && h !== "whoa") ||
            !!deepActiveElement()?.matches("input,textarea,select,[contenteditable=true]")
          );
        },
        hold,
        act: (r) => {
          if (!visited()) mascot().queueReaction(r);
        },
        playNow: (r) => {
          if (r === "dizzy") feel("shaken");
          else if (r === "land") feel("thrown");
          else if (r === "startle") feel("startled");
          mascot().playNow(r);
        },
        frame: opts.motion,
        // Put down, he tires sooner; picked up, that's someone here.
        rest: (resting) => {
          ladder?.hurry(resting);
          if (!resting) ladder?.input();
        },
      });
    } else if (!on && disposeMotion) {
      disposeMotion();
      disposeMotion = null;
    }
  };
  syncMotion();
  document.addEventListener("visibilitychange", syncMotion);
  const unsubMotion = useMascotStore.subscribe((s, prev) => {
    if (s.feelPhone !== prev.feelPhone) syncMotion();
  });

  const busy = () => {
    const m = mascot();
    return (
      engaged() ||
      m.drag !== null ||
      // A friend is here (one that's come to nap with him is no reason to wake up).
      companyOnStage() === "visit" ||
      outingOn() ||
      // Waiting on the visitor's decision, or settled because they chose Quiet:
      // nothing unprompted (a pastime, a yawn) takes that moment over.
      m.holds.some((h) => h.startsWith("scene:"))
    );
  };

  // How the visit is going: stuck, reading, or at it for a long while.
  intent = installIntentSenses({
    act: (r) => mascot().queueReaction(r),
    allow: director.allow,
    busy,
    path: () => window.location.pathname,
    offerHelp: () =>
      say("help", {
        id: "help",
        text: HELP_OFFER,
        onTap: () => useAgentStore.getState().openSheet(),
      }),
    stuckScene: () => {
      const c = shippedScene(COMPANION_SCENES.stuck);
      if (!c) return null;
      opts.want(clipPacks(c));
      return sceneReaction(COMPANION_SCENES.stuck);
    },
    trouble: () => noteTrouble(),
    suggestStretch: () => {
      opts.want(["rest"]);
      say("stretch", { id: "stretch", text: STRETCH_OFFER });
    },
    isControl: (target) => {
      const el = target as Element | null;
      return !!el?.closest?.(`${CONTROL_SELECTOR}, ${HIS_OWN}`);
    },
  });

  // The day, the weather where the visitor is, the hour, the page.
  const context = installContextSenses({
    act: (r) => mascot().queueReaction(r),
    allow: director.allow,
    busy,
    want: opts.want,
    path: () => window.location.pathname,
    weather: () => fetchVisitorWeather(),
    weekend: visitorWeekend,
    recent: recentlyDid,
    played: (scene) => {
      did(scene);
      if (ONCE_A_VISIT.includes(scene)) seen.add(scene);
    },
    pastimes,
  });

  /** Out onto the page's own buttons and cards, or somebody from the book drops in on him, if
   *  the moment's right for it; or he's on his own. */
  const passTheTime = (): boolean => {
    const free =
      mayDropIn({ reducedMotion: opts.reducedMotion }) && director.allow("company", GAP_MS);
    if (!free) return context.play();
    // Nobody could come after all (no room beside him, say): the moment is still his, if the
    // visitor hasn't come back to the page by the time that's known.
    const [instead, since] = [() => context.play(true), lastInputAt];
    const still = (next: () => unknown) => () => void (since === lastInputAt && next());
    const theirs = () => callCompany({ otherwise: still(instead) }) || instead();
    return Math.random() < ON_THE_PAGE
      ? callOuting({ otherwise: still(theirs) }) || theirs()
      : theirs();
  };

  // What the visitor does on the page may bring one of them out to it, now and then.
  const disposeOccasions = installOccasions({
    open: () =>
      Date.now() - came > SETTLED_IN_MS &&
      mayAnswer() &&
      !document.hidden &&
      companyWelcome(opts.reducedMotion),
    on: (occasion, el, where) => {
      // On the way to a field the Tab key isn't typing; a letter in it is.
      const writing = Date.now() - lastTextAt < TYPING_MS && occasion !== "box-empty";
      if (busy() || writing || (typing() && !AT_A_FIELD.includes(occasion))) return;
      if (!mayDropIn({ reducedMotion: opts.reducedMotion, gap: answerGap() })) return;
      const { acting, reactionQueue } = mascot();
      if ([acting, ...reactionQueue].some((r) => r && !SMALL.includes(r))) return;
      if (occasion === "scroll" && Math.random() * SCROLLS >= 1) return;
      // It counts as something he did only if somebody goes.
      if (callOuting({ on: occasion, el, ...where })) director.allow("outing", 0, true);
    },
  });
  // Long asleep, he isn't alone: they've all sat down against each other.
  let napTimer: ReturnType<typeof setTimeout> | undefined;
  const nap = (on: boolean) => {
    clearTimeout(napTimer);
    if (!on || !crowdKnown() || !companyWelcome(opts.reducedMotion)) return;
    companyReady("nap");
    napTimer = setTimeout(() => {
      if (mayDropIn({ reducedMotion: opts.reducedMotion, gap: 0 })) callCompany({ scene: "nap" });
    }, NAP_MS);
  };

  // Nobody around → pass the time, yawn, sit, doze. Any input wakes him.
  ladder = createIdleLadder({
    act: (r) => mascot().queueReaction(r),
    playNow: (r) => mascot().playNow(r),
    hold: (h, on) => {
      hold(h, on);
      if (h === "sleeping") nap(on);
    },
    allow: director.allow,
    busy,
    play: () => {
      const playing = passTheTime();
      if (playing) feel("played");
      return playing;
    },
    pace: () => mind.brain.pace(),
    canStroll: () => canStroll({ reducedMotion: opts.reducedMotion, parkedTop }),
    want: opts.want,
    ahead: opts.ahead,
  });
  const idle = ladder;
  const onInput = () => {
    lastInputAt = Date.now();
    idle.input();
  };
  INPUTS.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
  const onKey = (e: KeyboardEvent) => {
    lastKeyAt = Date.now();
    if (!["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) lastTextAt = lastKeyAt;
  };
  window.addEventListener("keydown", onKey, { passive: true });

  // His mood reaches the sprite when it changes enough to show (its speed, the drone).
  let moodName = moodFor(mascot().mood.valence, mascot().mood.energy);
  const publishMood = () => {
    const mood = mind.brain.mood();
    const name = moodFor(mood.valence, mood.energy);
    if (name === moodName) return;
    moodName = name;
    mascot().setMood(mood);
  };
  let ticker: ReturnType<typeof setInterval> | undefined;
  const run = () => {
    clearInterval(ticker);
    ticker = undefined;
    if (document.hidden) return;
    idle.input(); // back from a hidden tab counts as being here
    ticker = setInterval(() => {
      mind.brain.tick();
      publishMood();
      idle.tick();
      context.check();
    }, 1000);
  };
  document.addEventListener("visibilitychange", run);
  run();

  // The first visit of a morning: a stretch, once he's settled in.
  const isMorning = firstMorningVisit();
  if (isMorning) opts.want(["rest"]);
  const morning = isMorning
    ? setTimeout(() => {
        if (director.allow("stretch", 60_000)) mascot().queueReaction("stretch");
      }, 2500)
    : undefined;

  // Someone he knows: a wave when they're back, a cheer on a run of days.
  const arrival = takeArrival();
  const hello = helloFor(arrival);
  if (hello === "welcome") opts.ahead?.("hello");
  const helloTimer = hello
    ? setTimeout(() => {
        if (!director.allow("hello", 60_000, true)) return;
        feel("greeted");
        // After days: open arms, or he's been sitting there waiting all along.
        const sat = hello === "welcome" && Math.random() < 0.5 && drawnReady("waited");
        mascot().queueReaction(sat ? "waited" : hello);
        if (arrival.kind === "back") say("welcome", { id: "welcome", text: WELCOME_BACK });
        else if (hello === "cheer" && arrival.kind === "next-day") {
          say("streak", { id: "streak", text: streakLine(arrival.streak) });
        }
      }, HELLO_MS)
    : undefined;

  // Every fifth day they've been here: everybody in one picture.
  const days = mind.memory.days;
  const photoTimer =
    arrival.kind !== "same-day" && days > 0 && days % PHOTO.days === 0 && crowdKnown()
      ? setTimeout(() => {
          if (busy() || typing() || !mayDropIn({ reducedMotion: opts.reducedMotion, gap: 0 }))
            return;
          if (director.allow("company", 60_000, true)) callCompany({ scene: "photo" });
        }, PHOTO.ms)
      : undefined;

  return () => {
    disposePage();
    disposeOccasions();
    clearTimeout(helloTimer);
    clearTimeout(photoTimer);
    clearTimeout(napTimer);
    intent?.dispose();
    window.removeEventListener("keydown", onKey);
    context.dispose();
    unsubMotion();
    document.removeEventListener("visibilitychange", syncMotion);
    disposeMotion?.();
    INPUTS.forEach((e) => window.removeEventListener(e, onInput));
    document.removeEventListener("visibilitychange", run);
    clearInterval(ticker);
    clearTimeout(morning);
    const m = mascot();
    m.setHold("sitting", false);
    m.setHold("dozing", false);
    m.setHold("sleeping", false);
  };
}
