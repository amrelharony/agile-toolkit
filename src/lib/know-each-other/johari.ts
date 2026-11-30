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
 * Words keep their set's order. Pure and server-safe; the tally and count
 * rules of the Johari tab build on it.
 */

import { KNOW_JOHARI_MIN, type KnowWindow } from "@/lib/stores/workspace-types";
import { wordSet } from "./words";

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
