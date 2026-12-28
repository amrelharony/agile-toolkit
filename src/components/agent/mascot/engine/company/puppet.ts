/**
 * Amr and a friend on one stage. While somebody visits him (engine/company/visit.ts)
 * the two of them have to stay in step to the picture, so whoever runs the visit picks
 * his pictures too. This is the string between them: the visit writes what he does into
 * it, his sprite (mascot-sprite.tsx) reads it in its own tick and shows it as one more
 * thing he does, below being carried, below any reaction, so a tap on him still wins.
 *
 * A module of its own with nothing in it but the string: the sprite must not pull the
 * company's code in, which loads only when somebody comes.
 */

import type { PackId } from "../../mascot-packs";
import type { FrameRef } from "../clips";

/** What Amr shows for a moment of a visit. */
export interface PuppetFrame {
  f: FrameRef;
  /** How far he stands from his own spot, in sheet px. */
  x: number;
  /** A picture with both of them in it is on: his own figure steps out of the way. */
  hidden?: boolean;
}

/** What his sprite offers whoever runs the visit. */
export interface PuppetHost {
  /** Whether these packs of his are loaded, fetching the ones that aren't. */
  ready(packs: readonly PackId[]): boolean;
  /** He's doing what the visit says, right now: nothing more important has him. */
  showing(): boolean;
  /** Somebody took the strings, or let go of them: with motion reduced he has no tick to notice in. */
  changed(): void;
}

type Read = (now: number) => PuppetFrame | null;

let host: PuppetHost | null = null;
let read: Read | null = null;

/** The sprite, once it's on screen. Returns the unmount. */
export function mountPuppetHost(next: PuppetHost): () => void {
  host = next;
  return () => {
    if (host === next) host = null;
  };
}

export const puppetHost = (): PuppetHost | null => host;

/** Take the strings: `next` is asked for his picture on every tick, until released. */
export function takePuppet(next: Read): () => void {
  read = next;
  host?.changed();
  return () => {
    if (read !== next) return;
    read = null;
    host?.changed();
  };
}

/** Somebody has the strings. */
export const puppetTaken = (): boolean => read !== null;

/** His picture for now (ms, performance clock); null leaves him standing. */
export const puppetFrame = (now: number): PuppetFrame | null => read?.(now) ?? null;
