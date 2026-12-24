"use client";

/**
 * The moments Amr used to let pass, answered now that they are drawn
 * (docs/mascot/reaction-sheets.json; the clips are in components/agent/mascot/
 * engine/reaction-clips.ts):
 *
 *   • an answer that takes a while: "one moment", then he passes the time, and
 *     when the words come after such a wait, the idea lands,
 *   • his panel closed on him: a wink and a small salute.
 *
 * Each checks reactionPlays() first, so until its sheet has shipped nothing is
 * queued and the site is as it was.
 */

import { reactionPlays } from "@/components/agent/mascot/engine/sprite-poses";
import { troubleRecent } from "./companion";
import { useMascotStore, type MascotReaction } from "./store";
import type { PanelCloseReason } from "./use-panel-focus";

/** Quiet this long, he asks for a moment (his thinking gesture is over by then). */
export const HANG_ON_MS = 7000;
/** Still quiet this long after his last sign of patience, he shows the next one. */
export const PASS_TIME_MS = 11_000;
/** He stops filling the time after this many signs, and just stands by. */
export const MAX_SIGNS = 5;
/** Words that come after a quiet this long get the moment the idea lands. */
export const AHA_AFTER_MS = 6000;
/** One goodbye in this long, however often the panel is opened and shut. */
export const GOODBYE_EVERY_MS = 60_000;

/** Queue it if he's on screen, free, and it has something to play. It is now or not at all. */
function offer(r: MascotReaction): boolean {
  const m = useMascotStore.getState();
  if (!m.ready || m.acting || m.reactionQueue.length || !reactionPlays(r)) return false;
  m.queueReaction(r);
  return true;
}

export interface AnswerWait {
  /** The turn is live and he has nothing to say or ask yet, or that stopped being so. */
  quiet(on: boolean): void;
  /** Something happened in the quiet (a tool answered, and he nodded): wait from here. */
  sign(): void;
  /** His words started. */
  answered(): void;
  dispose(): void;
}

export function createAnswerWait(now: () => number = () => Date.now()): AnswerWait {
  let since: number | null = null;
  let signs = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // "One moment" first, then the time passes, with the same request in between.
      offer(signs % 3 === 0 ? "hangOn" : "passTime");
      signs += 1;
      if (signs < MAX_SIGNS) arm(PASS_TIME_MS);
    }, ms);
  };
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    since = null;
    // Whatever ended it (words, a card, Stop, an error), he stops asking for a moment.
    useMascotStore.getState().setAwaiting(false);
  };

  return {
    quiet(on) {
      if (!on) return stop();
      if (since !== null) return;
      since = now();
      signs = 0;
      useMascotStore.getState().setAwaiting(true);
      arm(HANG_ON_MS);
    },
    sign() {
      if (since !== null && signs < MAX_SIGNS) arm(HANG_ON_MS);
    },
    answered() {
      const waited = since === null ? 0 : now() - since;
      stop();
      // Not when the words are likely to say that something went wrong.
      if (waited >= AHA_AFTER_MS && !troubleRecent()) offer("aha");
    },
    dispose: stop,
  };
}

/** The visitor shut the panel themselves. A tap on him has its own answer, and a link leaves. */
const SHUT_BY_HAND: ReadonlySet<PanelCloseReason> = new Set<PanelCloseReason>([
  "escape",
  "close-button",
  "shortcut",
  "back",
]);

let lastGoodbye = -Infinity;

/** His panel just closed: a small goodbye, unless he's still working or something went wrong. */
export function sayGoodbye(
  reason: PanelCloseReason,
  streaming: boolean,
  now: number = Date.now()
): boolean {
  if (!SHUT_BY_HAND.has(reason) || streaming || troubleRecent(now)) return false;
  if (now - lastGoodbye < GOODBYE_EVERY_MS || !offer("goodbye")) return false;
  lastGoodbye = now;
  return true;
}

/** Test-only. */
export function __resetGoodbyeForTests(): void {
  lastGoodbye = -Infinity;
}
