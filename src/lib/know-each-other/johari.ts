/**
 * A Johari window's four panes, computed from picks, never arranged by
 * hand: the words a person picked for themselves (`self`) against the
 * team's totals (`peers`, how many people picked each word).
 *
 *   Open     they picked it, and so did at least one other person;
 *   Blind    others picked it, they didn't;
 *   Hidden   they picked it, nobody else did;
 *   Unknown  nobody picked it.
 *
 * No panes below KNOW_JOHARI_MIN people (3 by default, owner pick KE-4).
 * Words keep their set's order.
 *
 * Also the Johari tab's rules: the words in a person's own seeded order,
 * the pass-the-phone tally (each sheet folded into the totals and dropped
 * at once, so nothing per person is ever kept), the paper counts' checks,
 * and the writes that save a person's own words or the team's totals.
 * Pure and server-safe.
 */

import {
  KNOW_JOHARI_MIN,
  KNOW_MAX,
  type KnowPeers,
  type KnowProfile,
  type KnowWindow,
  type KnowWordSetId,
} from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { createRng, shuffle } from "@/lib/utils/random";
import { wordSet, type KnowWord } from "./words";

export const JOHARI_PANES = ["open", "blind", "hidden", "unknown"] as const;
export type JohariPane = (typeof JOHARI_PANES)[number];

/** Each pane's heading, so colour is never the only cue. */
export const JOHARI_PANE_NAMES: Record<JohariPane, string> = {
  open: "Open",
  blind: "Blind",
  hidden: "Hidden",
  unknown: "Unknown",
};

export interface PaneWord {
  id: string;
  label: string;
  /** How many others picked it (0 for Hidden and Unknown). */
  count: number;
}

export interface JohariPanes {
  people: number;
  open: PaneWord[];
  blind: PaneWord[];
  hidden: PaneWord[];
  unknown: PaneWord[];
}

/** The window's panes, or null without the team's totals from at least KNOW_JOHARI_MIN people. */
export function johariPanes(window: KnowWindow | undefined): JohariPanes | null {
  const peers = window?.peers;
  if (!window || !peers || peers.people < KNOW_JOHARI_MIN) return null;
  const self = new Set(window.self ?? []);
  const out: JohariPanes = { people: peers.people, open: [], blind: [], hidden: [], unknown: [] };
  for (const w of wordSet(window.setId).words) {
    const count = peers.counts[w.id] ?? 0;
    const word = { id: w.id, label: w.label, count };
    if (self.has(w.id)) (count > 0 ? out.open : out.hidden).push(word);
    else (count > 0 ? out.blind : out.unknown).push(word);
  }
  return out;
}

/** The words a person picked for themselves, as their labels in the set's order. */
export function ownWords(window: KnowWindow | undefined): string[] {
  if (!window?.self?.length) return [];
  const self = new Set(window.self);
  return wordSet(window.setId)
    .words.filter((w) => self.has(w.id))
    .map((w) => w.label);
}

/* ── The tab's rules ──────────────────────────────────────────────── */

/**
 * A set's 12 words in a seeded order for this person (seed: their row id
 * and the set id), so every sheet about them lists the words the same way
 * and no word always sits at the top.
 */
export function seededWords(profileId: string, setId: KnowWordSetId): KnowWord[] {
  return shuffle(wordSet(setId).words, createRng(`${profileId}:${setId}`));
}

/**
 * A pass-the-phone round's running totals: how many people picked each
 * word, and how many people have picked. Kept in the tab's memory only,
 * never per person, and never shown before the window.
 */
export interface JohariTally {
  counts: Record<string, number>;
  people: number;
}

export const EMPTY_TALLY: JohariTally = { counts: {}, people: 0 };

/** The words of this set a sheet holds: each once, at most 4, unknown ids dropped. */
function pickedWords(picks: readonly string[], setId: KnowWordSetId): string[] {
  const words = new Set(wordSet(setId).words.map((w) => w.id));
  return Array.from(new Set(picks.filter((p) => words.has(p)))).slice(0, KNOW_MAX.picks);
}

/**
 * One person's sheet folded into the totals. The sheet itself goes no
 * further. A sheet with no word of the set counts nobody, and a round
 * takes nobody past 99 people (`KNOW_MAX.people`).
 */
export function foldSheet(
  tally: JohariTally,
  picks: readonly string[],
  setId: KnowWordSetId
): JohariTally {
  const kept = pickedWords(picks, setId);
  if (kept.length === 0 || tally.people >= KNOW_MAX.people) return tally;
  const counts = { ...tally.counts };
  for (const id of kept) counts[id] = (counts[id] ?? 0) + 1;
  return { counts, people: tally.people + 1 };
}

/** Whether a round has enough people for its window (KNOW_JOHARI_MIN). */
export function tallyReady(tally: JohariTally): boolean {
  return tally.people >= KNOW_JOHARI_MIN;
}

/** The paper counts as typed: how many took part, and a count per word id ("" for none). */
export interface JohariCountsDraft {
  people: string;
  counts: Record<string, string>;
}

/** Totals ready to save: how many took part, and how many picked each word (0s left out). */
export interface JohariCounts {
  people: number;
  counts: Record<string, number>;
}

/** An empty paper form. */
export function blankCounts(): JohariCountsDraft {
  return { people: "", counts: {} };
}

/** Whether anything is typed on the paper form. */
export function countsTyped(draft: JohariCountsDraft): boolean {
  return draft.people.trim() !== "" || Object.values(draft.counts).some((v) => v.trim() !== "");
}

const WHOLE = /^\d{1,3}$/;

/**
 * Check the paper counts: how many people took part (KNOW_JOHARI_MIN to
 * 99), each word's count (blank for none, else a whole number up to the
 * people), at least one word counted, and no more picks than 4 a person.
 * Errors are keyed by "people", a word id, or "total".
 */
export function validateJohariCounts(
  draft: JohariCountsDraft,
  setId: KnowWordSetId
): Validation<JohariCounts> {
  const errors: Record<string, string> = {};
  const peopleText = draft.people.trim();
  const people = WHOLE.test(peopleText) ? Number(peopleText) : NaN;
  const peopleOk = people >= KNOW_JOHARI_MIN && people <= KNOW_MAX.people;
  if (!peopleOk) {
    errors.people = `Enter how many people took part, from ${KNOW_JOHARI_MIN} to ${KNOW_MAX.people}.`;
  }
  const counts: Record<string, number> = {};
  let total = 0;
  for (const w of wordSet(setId).words) {
    const text = (draft.counts[w.id] ?? "").trim();
    if (!text) continue;
    if (!WHOLE.test(text)) {
      errors[w.id] = "Enter a whole number, or leave it empty for none.";
      continue;
    }
    const n = Number(text);
    if (peopleOk && n > people) {
      errors[w.id] = `That's more than the ${people} people who took part.`;
      continue;
    }
    if (n > 0) counts[w.id] = n;
    total += n;
  }
  if (peopleOk && Object.keys(errors).length === 0) {
    if (total === 0) errors.total = "Enter how many people picked at least one word.";
    else if (total > KNOW_MAX.picks * people) {
      errors.total = `That's ${total} picks from ${people} people. Each person picks up to ${KNOW_MAX.picks} words, so ${KNOW_MAX.picks * people} at most.`;
    }
  }
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, values: { people, counts } };
}

/** Totals as a window keeps them, stamped `at`. */
export function peersOf(t: JohariCounts, how: KnowPeers["how"], at: string): KnowPeers {
  return { counts: { ...t.counts }, people: t.people, how, at };
}

/**
 * The person with one set's window replaced (or taken out, with
 * `undefined`), in its place, stamped `now`. A window with neither own
 * words nor totals goes.
 */
export function withWindow(
  p: KnowProfile,
  setId: KnowWordSetId,
  window: KnowWindow | undefined,
  now: string
): KnowProfile {
  const before = p.windows ?? [];
  const at = before.findIndex((w) => w.setId === setId);
  const windows = before.filter((w) => w.setId !== setId);
  if (window && ((window.self ?? []).length > 0 || window.peers)) {
    windows.splice(at < 0 ? windows.length : at, 0, { ...window, setId });
  }
  const next: KnowProfile = { ...p, updatedAt: now };
  if (windows.length > 0) next.windows = windows;
  else delete next.windows;
  return next;
}

/** The person's own words for a set (at most 4 of its words), keeping the team's totals. */
export function withSelfWords(
  p: KnowProfile,
  setId: KnowWordSetId,
  picks: readonly string[],
  now: string
): KnowProfile {
  const current = (p.windows ?? []).find((w) => w.setId === setId);
  const self = pickedWords(picks, setId);
  return withWindow(
    p,
    setId,
    {
      setId,
      ...(self.length > 0 ? { self } : {}),
      ...(current?.peers ? { peers: current.peers } : {}),
    },
    now
  );
}

/** The team's totals for a set (replacing any earlier ones), keeping the person's own words. */
export function withPeers(
  p: KnowProfile,
  setId: KnowWordSetId,
  peers: KnowPeers,
  now: string
): KnowProfile {
  const current = (p.windows ?? []).find((w) => w.setId === setId);
  return withWindow(
    p,
    setId,
    { setId, ...(current?.self?.length ? { self: current.self } : {}), peers },
    now
  );
}

/** A word the team picked, with how many people took part. */
export interface TeamWord extends PaneWord {
  of: number;
}

/** The words the team picked, most picked first, then in the set's order; none below the floor. */
export function teamWords(window: KnowWindow | undefined): TeamWord[] {
  const peers = window?.peers;
  if (!window || !peers || peers.people < KNOW_JOHARI_MIN) return [];
  return wordSet(window.setId)
    .words.map((w) => ({
      id: w.id,
      label: w.label,
      count: peers.counts[w.id] ?? 0,
      of: peers.people,
    }))
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count);
}
