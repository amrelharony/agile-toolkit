/**
 * The Kudos screen (the tools plan's phase 3, P3.10): the kudos the owner
 * ticks, shown on a screen nobody touches (a team room's TV), six to a
 * page, a page a tick. Only the signed-in owner can start it.
 *
 * Kudos are private by default, so the screen keeps nothing: the picks live
 * in the page's memory, never in a store, a sync or the room, and closing
 * the screen forgets them. What it may show is recognition only (no
 * replies, no example kudos), newest first, and the history line holds
 * counts only.
 *
 * Pure: no React, no store.
 */

import type { Kudos } from "@/lib/stores/workspace-types";
import { isRecognition, sentIn, type RecognitionWindow } from "./recognition";

/** Cards on one page of the screen. */
export const SCREEN_PER_PAGE = 6;
/** How often the screen turns the page, in ms. */
export const SCREEN_REFRESH_MS = 20_000;

const sentMs = (k: Pick<Kudos, "sentAt">): number => {
  const t = Date.parse(k.sentAt);
  return Number.isFinite(t) ? t : -Infinity;
};

/** The kudos the picker offers: recognition only (no replies, no examples), newest first. */
export function screenCandidates(kudos: readonly Kudos[]): Kudos[] {
  return kudos
    .filter(isRecognition)
    .map((k, i) => ({ k, i }))
    .sort((a, b) => sentMs(b.k) - sentMs(a.k) || a.i - b.i)
    .map((x) => x.k);
}

/** Whether the wall holds kudos, but none the screen may show (examples and replies only). */
export const onlyExamples = (kudos: readonly Kudos[]): boolean =>
  kudos.length > 0 && screenCandidates(kudos).length === 0;

/** The ids a quick pick ticks: the candidates sent in `window`. */
export function quickPick(candidates: readonly Kudos[], window: RecognitionWindow): string[] {
  return candidates.filter((k) => sentIn(k, window)).map((k) => k.id);
}

/** The ticked kudos still on the wall, in the picker's order. */
export function pickedKudos(candidates: readonly Kudos[], picked: ReadonlySet<string>): Kudos[] {
  return candidates.filter((k) => picked.has(k.id));
}

/** The screen's pages, at most `size` cards each. */
export function screenPages<T>(items: readonly T[], size: number = SCREEN_PER_PAGE): T[][] {
  const per = Math.max(1, Math.floor(size));
  const pages: T[][] = [];
  for (let at = 0; at < items.length; at += per) pages.push(items.slice(at, at + per));
  return pages;
}

/** The page the screen's `n`th refresh shows. */
export const pageIndex = (n: number, pages: number): number =>
  pages > 0 ? ((Math.floor(n) % pages) + pages) % pages : 0;

/** "Page 2 of 3". */
export const pageText = (index: number, pages: number): string => `Page ${index + 1} of ${pages}`;

/** What KUDOS_ACTIONS.SCREEN_SHOWN logs: how many and whether senders show, nothing else. */
export const screenShownPayload = (
  count: number,
  showFrom: boolean
): { count: number; showFrom: boolean } => ({ count, showFrom });
