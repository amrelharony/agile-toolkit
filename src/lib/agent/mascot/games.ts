"use client";

/**
 * Small games with Amr (docs/mascot/album-sheets.json A186 to A190). Rock, paper,
 * scissors is played on request, from his Scenes: he waits with a hand behind his
 * back while his bubble holds the three answers, then both hands come out at once.
 * The others he starts himself to pass the time, or from his Scenes, and a tap on him
 * is the visitor's move: which hand it's in, a shot at his goal, finding him while he
 * counts (gameTap).
 *
 * He plays fair: his hand is drawn before he's seen theirs. Nothing is scored or kept,
 * and there's nothing to win but his dance.
 */

import { useBubbleStore } from "./bubble";
import { GAME_HINTS, GAME_LINES } from "./lines";
import { feel } from "./mind";
import { say } from "./say";
import { useMascotStore, type MascotHold } from "./store";

export type Hand = "rock" | "paper" | "scissors";
export type Outcome = "yours" | "his" | "draw";
export const HANDS: readonly Hand[] = ["rock", "paper", "scissors"];
const BEATS: Readonly<Record<Hand, Hand>> = { rock: "scissors", paper: "rock", scissors: "paper" };

export function outcomeOf(yours: Hand, his: Hand): Outcome {
  if (yours === his) return "draw";
  return BEATS[yours] === his ? "yours" : "his";
}

/** The game's name as a scene, in the Scenes tab. */
export const HANDS_GAME = "a186.wait";
const WAITING: MascotHold = `scene:${HANDS_GAME}`;
const BUBBLE_ID = "game:hands";
const OVER_ID = "game:hands:over";
/** Nobody answers: he puts his hand away. */
export const HANDS_WAIT_MS = 45_000;
/** Who won stays up this long: time enough for a keyboard to reach "Again". */
export const AGAIN_MS = 20_000;

let giveUp: ReturnType<typeof setTimeout> | undefined;
let unwatch: (() => void) | undefined;

function stopWaiting(): void {
  clearTimeout(giveUp);
  giveUp = undefined;
  unwatch?.();
  unwatch = undefined;
  useMascotStore.getState().setHold(WAITING, false);
}

/** The keyboard or the mouse is on his bubble: it waits for them (as mascot-bubble.tsx does). */
function inHand(): boolean {
  const el = document.querySelector("[data-amr-bubble]");
  if (!el) return false;
  // A finger leaves its hover behind where it last tapped.
  const mouse = window.matchMedia?.("(hover: hover)").matches === true;
  return el.contains(document.activeElement) || (mouse && el.matches(":hover"));
}
/** Looked at again this soon while it's in hand. */
const AGAIN_LOOK_MS = 2000;

/** The bubble goes when nobody answers it for `ms`, or he's picked up or tapped meanwhile. */
function waitFor(id: string, ms: number): void {
  const away = () => useBubbleStore.getState().dismiss(id);
  const late = () => {
    if (inHand()) giveUp = setTimeout(late, AGAIN_LOOK_MS);
    else away();
  };
  giveUp = setTimeout(late, ms);
  const { interrupt } = useMascotStore.getState();
  unwatch = useMascotStore.subscribe((s) => {
    if (s.drag || s.interrupt !== interrupt || !s.ready) away();
  });
}

/** One hand each: his is out, and then how he takes it. */
function throwHands(yours: Hand, random: () => number): Outcome {
  const his = HANDS[Math.floor(random() * HANDS.length) % HANDS.length];
  const won = outcomeOf(yours, his);
  stopWaiting();
  feel("played");
  const mascot = useMascotStore.getState();
  mascot.playNow(`scene:a186.${his}`);
  if (won === "draw") mascot.queueReaction("shrug");
  else mascot.queueReaction(won === "yours" ? "scene:a187.yours" : "scene:a187.his");
  return won;
}

/** He puts a hand behind his back and asks for the visitor's. */
export function playHands(random: () => number = Math.random): void {
  stopWaiting();
  const bubbles = useBubbleStore.getState();
  // "Again" was the answer to who won: that bubble is done, and takes nothing of this round's.
  bubbles.dismiss(OVER_ID, true);
  useMascotStore.getState().setHold(WAITING, true);
  const pick = (hand: Hand) => () => {
    const won = throwHands(hand, random);
    // The bubble that asked closes itself after this; the word on it comes next.
    setTimeout(() => {
      stopWaiting();
      useBubbleStore.getState().show({
        id: OVER_ID,
        text: GAME_LINES[won],
        actions: [{ label: GAME_LINES.again, run: () => playHands(random) }],
        onIgnore: stopWaiting,
      });
      waitFor(OVER_ID, AGAIN_MS);
    }, SHOWN_MS);
  };
  bubbles.show({
    id: BUBBLE_ID,
    text: GAME_LINES.ask,
    actions: HANDS.map((hand) => ({ label: GAME_LINES[hand], run: pick(hand) })),
    onIgnore: stopWaiting,
  });
  waitFor(BUBBLE_ID, HANDS_WAIT_MS);
}
/** How long his hand is out before he says who won. */
const SHOWN_MS = 1900;

const HINT_ID = "game:hint";
/** He says how to play for as long as this; the game goes on after it. */
const HINT_MS = 6000;

/** Say what a tap does whenever he starts a game that takes one. Returns the cleanup. */
export function watchGames(): () => void {
  let answered = useMascotStore.getState().interrupt;
  return useMascotStore.subscribe((s, prev) => {
    if (s.acting === prev.acting) return;
    // Played at once is asked for (the sprite tells the two apart the same way).
    const asked = s.interrupt !== answered && s.playedNow === s.acting;
    if (s.acting) answered = s.interrupt;
    const scene = s.acting?.startsWith("scene:") ? s.acting.slice("scene:".length) : "";
    const hint = GAME_HINTS[scene];
    const line = { id: HINT_ID, text: hint, ms: HINT_MS };
    // Asked for, a game says how it's played whatever the hour; one of his own keeps to it.
    if (hint && asked) useBubbleStore.getState().show(line);
    else if (hint) say("ask", line);
    else useBubbleStore.getState().dismiss(HINT_ID, true);
  });
}

/** He's asking for the tap a game takes: his bubble says what it does. */
export const gameAsks = (): boolean => useBubbleStore.getState().current?.id === HINT_ID;

/**
 * What a tap on him means while he's in the middle of a game: the scene that answers
 * it, or null when `scene` isn't one a tap plays.
 */
export function gameTap(
  scene: string,
  side: "left" | "right",
  random: () => number = Math.random
): string | null {
  switch (scene) {
    // The hand tapped is opened, and the ball is in it, or it's in the other.
    case "a188":
      return random() < 0.5 ? "a188.left" : "a188.right";
    // Shoot at that side of the goal.
    case "a189":
      return side === "left" ? "a189.save" : "a189.miss";
    // Found him.
    case "a190":
      return "a190.found";
    default:
      return null;
  }
}
