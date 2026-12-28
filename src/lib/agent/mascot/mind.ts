"use client";

/**
 * Amr's mind for this tab: his inner state (brain/state.ts) and what he
 * remembers of the visitor (memory.ts), in one place that everything touching
 * him can reach: his taps and carries, his senses and the tools. It is
 * made the first time something asks for it, which is when the visit is noted.
 *
 * `feel` says something happened to him; `did` says he did something, so that he
 * varies what he does next. What he remembers is saved a moment later, to this
 * browser. "Clear data on this browser" forgets it, and a restored backup puts
 * the backup's memory in its place (see forgetMind).
 */

import { resetOnLocalDataReplaced } from "@/lib/utils/clear-local-data";
import { createBrain, type Brain, type BrainEvent } from "./brain/state";
import {
  acquainted,
  counted,
  localDay,
  loadMemory,
  noteVisit,
  recalled,
  saveMemory,
  type Arrival,
  type MascotMemory,
} from "./memory";

export interface Mind {
  brain: Brain;
  memory: MascotMemory;
  /** How this visit began: a first visit, the same day again, the next day, or back after a while. */
  arrival: Arrival;
}

let mind: Mind | null = null;
let saving: ReturnType<typeof setTimeout> | undefined;

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Someone he has met starts a little fonder, an old friend more so (up to a point). */
function fondness(memory: MascotMemory): number {
  return 0.4 + Math.min(0.2, Math.max(0, memory.days - 1) * 0.02);
}

export function getMind(): Mind {
  if (mind) return mind;
  const { memory, arrival } = noteVisit(loadMemory(storage()), new Date());
  saveMemory(storage(), memory);
  mind = { brain: createBrain({ start: { affection: fondness(memory) } }), memory, arrival };
  resetOnLocalDataReplaced(forgetMind);
  return mind;
}

/**
 * Forget the visitor in this tab. It runs whenever the stored memory is about
 * to be replaced: "Clear data on this browser" removes it, and a restored
 * backup writes its own. Otherwise a save already on its way, or the next thing
 * that happens to him before the page reloads, would put the old memory
 * straight back. If he is asked again before the reload, he starts from
 * whatever the storage holds by then.
 */
export function forgetMind(): void {
  clearTimeout(saving);
  saving = undefined;
  mind = null;
}

function saveSoon(): void {
  if (saving !== undefined) return;
  saving = setTimeout(() => {
    saving = undefined;
    if (mind) saveMemory(storage(), mind.memory);
  }, 1500);
}

/** Something happened to him: it moves his mood, and that kind of thing is counted. */
export function feel(event: BrainEvent): void {
  const m = getMind();
  m.brain.note(event);
  m.memory = counted(m.memory, event);
  saveSoon();
}

/** He did this (a reaction or a scene by name): remembered, so he doesn't repeat himself. */
export function did(what: string): void {
  const m = getMind();
  m.memory = recalled(m.memory, what);
  saveSoon();
}

/** The last things he did, oldest first. */
export function recentlyDid(): readonly string[] {
  return getMind().memory.recent;
}

/** The colleagues of the book who have come by, in the order they first did. */
export function friendsMet(): readonly string[] {
  return getMind().memory.friends ?? [];
}

/** One of them came by. */
export function meet(friend: string): void {
  const m = getMind();
  m.memory = acquainted(m.memory, friend);
  saveSoon();
}

/** Whether they've caught him dancing today already. */
export const caughtToday = (now: Date = new Date()): boolean =>
  getMind().memory.caughtOn === localDay(now);

/** They've just caught him at it: once a day is enough. */
export function noteCaught(now: Date = new Date()): void {
  const m = getMind();
  m.memory = { ...m.memory, caughtOn: localDay(now) };
  saveSoon();
}

let arrivalTaken = false;

/** How this visit began, the first time it's asked; after that it's old news. */
export function takeArrival(): Arrival {
  const { arrival } = getMind();
  if (arrivalTaken) return { kind: "same-day" };
  arrivalTaken = true;
  return arrival;
}

/** Test-only: forget the mind (not the storage). */
export function __resetMindForTests(): void {
  forgetMind();
  arrivalTaken = false;
}
