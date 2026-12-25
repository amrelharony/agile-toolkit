/**
 * The Management Kit's sorts: Moving Motivators and the values sort, and
 * the team's values. The rules the page, Amr's verbs and the next steps
 * share:
 *
 *   - a motivator sort as the cell board's cards and back (its order, most
 *     important first, and how a change moves each card), a person's sort,
 *     and the team's view merged from 3 or more saved sorts (each card's
 *     average place, never a name);
 *   - a values sort as two boards (three piles, then a top five from the
 *     "Matters most" pile), values of a person's or the team's own
 *     ("own-1" … "own-10"), and how many top fives hold each deck value,
 *     from 3 sorts with a top five up;
 *   - a team value set: its form and shortlist (2 to 10), the shortlist
 *     ranked by its points or counts, counted hands, agreeing values (1 to
 *     7) and going back to draft, and the lines of what each agreed value
 *     looks like (3 a value, 21 in all), with what stops one being sent.
 *
 * Nothing here is stored per person beyond the person's own sort, and no
 * team row ever holds counts from fewer than 3 sorts. Writes stamp
 * `updatedAt` with the `now` they're given, as the page does; the store
 * stamps nothing. Pure and server-safe: no store, no React, no "use client"
 * module.
 */

import { nanoid } from "nanoid";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import type { BoardCard } from "@/lib/boards/model";
import {
  ENTITY_ROW_MAX_BYTES,
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  TOOL_TEXT_MAX,
  VALUES_DECK_IDS,
  VALUES_SORT_PILES,
  type ManagementKitCustomValue,
  type MotivatorId,
  type MotivatorMove,
  type MotivatorSort,
  type TeamValueLine,
  type TeamValueSet,
  type ValuesSort,
  type ValuesSortPile,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { editedOver } from "@/lib/utils/edited-over";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { motivatorDef, valueDef } from "./decks";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** A line as the kit compares it (the sectioned kit's lineKey, copied: one line, case ignored). */
const lineKey = (s: string) => oneLine(s).toLowerCase();

export const newMotivatorSortId = () => `mot_${nanoid(8)}`;
export const newValuesSortId = () => `vals_${nanoid(8)}`;
export const newValueSetId = () => `tvs_${nanoid(8)}`;
export const newLineId = () => `line_${nanoid(8)}`;

/** The fewest saved sorts a team view (or a shortlist) is built from: no fewer, so no one's sort shows. */
export const SORTS_MIN = MIN_SAMPLE.anonymous;

/** "1 sort", "4 sorts". */
export const sortsText = (n: number) => `${n} ${n === 1 ? "sort" : "sorts"}`;

/** Real (non-example) rows only. */
const real = <T extends { id: string }>(rows: readonly T[]) =>
  rows.filter((r) => !isExampleId(r.id));

type PersonRow = { id: string; person?: string; date: string; createdAt?: string };

/**
 * The sorts a team count reads: real ones only, and one a person, their
 * newest (by name, case and spacing ignored; a teammate's id goes only
 * with a name). A sort with no name counts on its own. So three sorts of
 * one person never make a "team" view that is really theirs.
 */
export function onePerPerson<T extends PersonRow>(rows: readonly T[]): T[] {
  const newest = [...real(rows)].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  );
  const seen = new Set<string>();
  return newest.filter((r) => {
    const key = r.person?.trim() ? lineKey(r.person) : null;
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ── Motivator sorts ──────────────────────────────────────────────── */

/** The motivator board's one column. */
export const MOTIVATOR_COLUMN = "order";

/** A sort's cards for the board: one per motivator, in its order, each with how the change moves it. */
export function motivatorCards(
  sort: Pick<MotivatorSort, "order" | "moves">,
  withShift = true
): BoardCard[] {
  return sort.order.map((id, i) => {
    const move = withShift ? sort.moves?.[id] : undefined;
    return {
      id,
      text: motivatorDef(id).title,
      col: MOTIVATOR_COLUMN,
      order: i,
      ref: id,
      ...(move ? { shift: move } : {}),
    };
  });
}

/** The order (most first) and the moves the board's cards hold; every motivator once. */
export function sortFromMotivatorCards(cards: readonly BoardCard[]): {
  order: MotivatorId[];
  moves: Partial<Record<MotivatorId, MotivatorMove>>;
} {
  const placed = [...cards]
    .filter((c) => (MOTIVATOR_IDS as readonly string[]).includes(c.ref ?? c.id))
    .sort((a, b) => a.order - b.order);
  const seen = new Set<MotivatorId>();
  const moves: Partial<Record<MotivatorId, MotivatorMove>> = {};
  for (const c of placed) {
    const id = (c.ref ?? c.id) as MotivatorId;
    if (seen.has(id)) continue;
    seen.add(id);
    if (c.shift === -1 || c.shift === 1) moves[id] = c.shift;
  }
  for (const id of MOTIVATOR_IDS) seen.add(id);
  return { order: Array.from(seen), moves };
}

/** The ten motivators once each: the given order's known ids first, then any missing in deck order. */
export function fullMotivatorOrder(order: readonly string[]): MotivatorId[] {
  const seen = new Set<MotivatorId>();
  for (const id of order) {
    if ((MOTIVATOR_IDS as readonly string[]).includes(id)) seen.add(id as MotivatorId);
  }
  for (const id of MOTIVATOR_IDS) seen.add(id);
  return Array.from(seen);
}

/** How many cards a change moves. */
export const movesCount = (moves: MotivatorSort["moves"]) =>
  Object.values(moves ?? {}).filter((m) => m === -1 || m === 1).length;

/** The cards a change moves down, in the sort's order: the ones to ask about in a 1:1. */
export function movedDown(sort: Pick<MotivatorSort, "order" | "moves">): MotivatorId[] {
  return sort.order.filter((id) => sort.moves?.[id] === -1);
}

export interface PersonalSortInput {
  order: readonly MotivatorId[];
  moves: Partial<Record<MotivatorId, MotivatorMove>>;
  /** The change, "" for none: without one, no moves are kept. */
  change: string;
  person: string;
  /** The teammate's id, only for a real (non-example) teammate. */
  teamMemberId?: string;
}

/** A person's motivator sort (a new id and today's day, or `keep`'s on an update). */
export function personalMotivatorSort(
  input: PersonalSortInput,
  id: string,
  now: string,
  day: string,
  keep?: Pick<MotivatorSort, "createdAt" | "date">
): MotivatorSort {
  const change = cutText(oneLine(input.change), MANAGEMENT_KIT_MAX.change).trim();
  const person = cutText(oneLine(input.person), TOOL_TEXT_MAX.short).trim();
  const moves = change ? input.moves : {};
  const order = fullMotivatorOrder(input.order);
  return {
    id,
    kind: "personal",
    ...(person ? { person } : {}),
    ...(person && input.teamMemberId ? { teamMemberId: input.teamMemberId } : {}),
    date: keep?.date ?? day,
    order,
    ...(change ? { change } : {}),
    ...(movesCount(moves) > 0 ? { moves: { ...moves } } : {}),
    createdAt: keep?.createdAt ?? now,
    updatedAt: now,
  };
}

/** Borda points for an order of the ten: first place 9, last 0, in MOTIVATOR_IDS order. */
function bordaOf(order: readonly MotivatorId[]): number[] {
  const n = MOTIVATOR_IDS.length;
  return MOTIVATOR_IDS.map((id) => {
    const place = order.indexOf(id);
    return place < 0 ? 0 : n - 1 - place;
  });
}

/** Motivator ids ordered by points, most first; a tie keeps the deck's order. */
export function orderByPoints(points: readonly number[]): MotivatorId[] {
  return MOTIVATOR_IDS.map((id, i) => ({ id, i, p: points[i] ?? 0 }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.id);
}

/** A card's average place (1 for first) from its points and how many sorted. */
export function averagePlace(points: number, ballots: number): number | null {
  return ballots > 0 ? MOTIVATOR_IDS.length - points / ballots : null;
}

export interface MergedSorts {
  /** How many personal sorts went in. */
  sorts: number;
  /** Most important first. */
  order: MotivatorId[];
  /** Borda points, in MOTIVATOR_IDS order. */
  points: number[];
  /** Each card's average place, rounded to one decimal. */
  averagePlace: Record<MotivatorId, number>;
}

/**
 * The team's view merged from the saved personal sorts (examples left out,
 * and each person's newest sort only): each card's points, average place
 * and the order they give. Null under SORTS_MIN sorts, so nobody's own sort
 * can be read back from it alone (beside a saved team view, see
 * mergedBesideTeamViews). Never a name.
 */
export function mergeMotivatorSorts(sorts: readonly MotivatorSort[]): MergedSorts | null {
  const personal = onePerPerson(sorts.filter((s) => s.kind === "personal"));
  if (personal.length < SORTS_MIN) return null;
  const points = MOTIVATOR_IDS.map(() => 0);
  for (const s of personal) bordaOf(s.order).forEach((p, i) => (points[i] += p));
  const avg = {} as Record<MotivatorId, number>;
  MOTIVATOR_IDS.forEach((id, i) => {
    avg[id] = Math.round((averagePlace(points[i], personal.length) ?? 0) * 10) / 10;
  });
  return { sorts: personal.length, order: orderByPoints(points), points, averagePlace: avg };
}

/**
 * Whether a view of `n` saved sorts, read beside a saved team row made from
 * sorts (examples left out), would give one person's sort away: the row was
 * made from a few sorts more or fewer (under SORTS_MIN apart), so the two
 * differ by one or two people's sorts; or from as many sorts but with other
 * numbers (`same` says), so someone's sort was swapped or redone since.
 */
function nearSavedView<R extends { id: string; source?: string; ballots?: number }>(
  n: number,
  rows: readonly R[],
  same: (row: R) => boolean
): boolean {
  return real(rows).some((r) => {
    if (r.source !== "sorts" || !r.ballots) return false;
    const gap = Math.abs(n - r.ballots);
    return gap < SORTS_MIN && !(gap === 0 && same(r));
  });
}

/**
 * The merged view as a reader beside the team views may have it (Amr's
 * list_state): null when a team view saved from the sorts is close enough
 * that the two together give one person's order away (each card's points
 * from 4 sorts less its points from 3 are the 4th person's).
 */
export function mergedBesideTeamViews(
  merged: MergedSorts | null,
  sorts: readonly MotivatorSort[]
): MergedSorts | null {
  if (!merged) return null;
  const team = sorts.filter((s) => s.kind === "team");
  const same = (s: MotivatorSort) =>
    (s.points ?? []).length === merged.points.length &&
    merged.points.every((p, i) => s.points?.[i] === p);
  return nearSavedView(merged.sorts, team, same) ? null : merged;
}

/** The merged view saved as a team sort ("sorts": made from saved sorts). */
export function teamSortFromSorts(
  merged: MergedSorts,
  id: string,
  now: string,
  day: string
): MotivatorSort {
  return {
    id,
    kind: "team",
    date: day,
    order: merged.order,
    points: merged.points,
    ballots: merged.sorts,
    source: "sorts",
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A team sort's order with each card's average place (null where it has no
 * points) and its place in the order: equal averages share one, and the next
 * place follows directly.
 */
export function teamOrder(
  sort: Pick<MotivatorSort, "order" | "points" | "ballots">
): { id: MotivatorId; place: number; averagePlace: number | null }[] {
  let place = 0;
  let last: number | null = null;
  return sort.order.map((id) => {
    const p = sort.points?.[MOTIVATOR_IDS.indexOf(id)];
    const exact = p === undefined ? null : averagePlace(p, sort.ballots ?? 0);
    const avg = exact === null ? null : Math.round(exact * 10) / 10;
    if (avg === null || avg !== last) place++;
    last = avg;
    return { id, place, averagePlace: avg };
  });
}

/** Personal sorts, newest first; team views, newest first. */
export function splitSorts(sorts: readonly MotivatorSort[]): {
  personal: MotivatorSort[];
  team: MotivatorSort[];
} {
  const newest = (a: MotivatorSort, b: MotivatorSort) =>
    b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  return {
    personal: sorts.filter((s) => s.kind === "personal").sort(newest),
    team: sorts.filter((s) => s.kind === "team").sort(newest),
  };
}

/* ── Values sorts ─────────────────────────────────────────────────── */

const OWN_ID = /^own-(?:[1-9]|10)$/;

/** Whether an id names a value of someone's own ("own-1" … "own-10"). */
export const isOwnValueId = (id: string) => OWN_ID.test(id);

/** The lowest free own-value id, or null when all ten are taken. */
export function nextOwnId(custom: readonly ManagementKitCustomValue[] | undefined): string | null {
  const taken = new Set((custom ?? []).map((c) => c.id));
  for (let n = 1; n <= MANAGEMENT_KIT_MAX.customValues; n++) {
    if (!taken.has(`own-${n}`)) return `own-${n}`;
  }
  return null;
}

/** A value's name: the deck's title, or the row's own value's name ("" when it's neither). */
export function valueName(
  id: string,
  custom: readonly ManagementKitCustomValue[] | undefined
): string {
  return valueDef(id)?.title ?? custom?.find((c) => c.id === id)?.name ?? "";
}

/** A value's meaning: the deck's, or the row's own value's ("" for none). */
export function valueMeaning(
  id: string,
  custom: readonly ManagementKitCustomValue[] | undefined
): string {
  return valueDef(id)?.text ?? custom?.find((c) => c.id === id)?.meaning ?? "";
}

/** Why a value of one's own can't be added, or null when it can. */
export function ownValueProblem(
  custom: readonly ManagementKitCustomValue[] | undefined,
  name: string,
  meaning: string
): string | null {
  const n = oneLine(name);
  if (!n) return "Name the value.";
  if (n.length > MANAGEMENT_KIT_MAX.valueName) return "Keep the name to 40 characters.";
  if (oneLine(meaning).length > MANAGEMENT_KIT_MAX.valueMeaning) {
    return "Keep the meaning to 200 characters.";
  }
  const key = lineKey(n);
  const named = [
    ...VALUES_DECK_IDS.map((id) => valueDef(id)?.title ?? ""),
    ...(custom ?? []).map((c) => c.name),
  ];
  if (named.some((x) => lineKey(x) === key)) return "That value is in the deck already.";
  if (!nextOwnId(custom)) return "You have ten values of your own already.";
  return null;
}

/** The list with one more value of one's own (the lowest free id); the list as it was when it can't. */
export function withOwnValue(
  custom: readonly ManagementKitCustomValue[] | undefined,
  name: string,
  meaning: string
): { custom: ManagementKitCustomValue[]; id: string | null } {
  const list = [...(custom ?? [])];
  const id = ownValueProblem(list, name, meaning) ? null : nextOwnId(list);
  if (!id) return { custom: list, id: null };
  const m = cutText(oneLine(meaning), MANAGEMENT_KIT_MAX.valueMeaning).trim();
  list.push({
    id,
    name: cutText(oneLine(name), MANAGEMENT_KIT_MAX.valueName).trim(),
    ...(m ? { meaning: m } : {}),
  });
  return { custom: list, id };
}

/** Every value a sort shows: the deck's 24, then the person's own. */
export function allValueIds(custom: readonly ManagementKitCustomValue[] | undefined): string[] {
  return [...VALUES_DECK_IDS, ...(custom ?? []).map((c) => c.id)];
}

/** A values sort's pile board: every value as a card, in its pile or the tray. */
export function valuesPileCards(sort: Pick<ValuesSort, "piles" | "custom">): BoardCard[] {
  const counters: Record<string, number> = { tray: 0, most: 0, some: 0, less: 0 };
  return allValueIds(sort.custom).map((id) => {
    const pile = sort.piles[id];
    const col = pile && (VALUES_SORT_PILES as readonly string[]).includes(pile) ? pile : null;
    const key = col ?? "tray";
    const order = counters[key]++;
    return { id, text: valueName(id, sort.custom), col, order, ref: id };
  });
}

/** The piles the pile board's cards hold (a card in the tray has none). */
export function pilesFromCards(cards: readonly BoardCard[]): Record<string, ValuesSortPile> {
  const piles: Record<string, ValuesSortPile> = {};
  for (const c of [...cards].sort((a, b) => a.order - b.order)) {
    if (c.col && (VALUES_SORT_PILES as readonly string[]).includes(c.col)) {
      piles[c.ref ?? c.id] = c.col as ValuesSortPile;
    }
  }
  return piles;
}

/** The values in the "most" pile, in the deck's order then the person's own. */
export function mostPile(sort: Pick<ValuesSort, "piles" | "custom">): string[] {
  return allValueIds(sort.custom).filter((id) => sort.piles[id] === "most");
}

/** A top five kept to the "most" pile, each once, five at most. */
export function cleanTop(top: readonly string[], piles: Record<string, ValuesSortPile>): string[] {
  return Array.from(new Set(top.filter((id) => piles[id] === "most"))).slice(
    0,
    MANAGEMENT_KIT_MAX.valuesTop
  );
}

/** The top-five board: the "most" pile, the top five in their order and the rest in the tray. */
export function topCards(sort: Pick<ValuesSort, "piles" | "custom" | "top">): BoardCard[] {
  const top = cleanTop(sort.top, sort.piles);
  const rest = mostPile(sort).filter((id) => !top.includes(id));
  return [
    ...top.map((id, i) => ({
      id,
      text: valueName(id, sort.custom),
      col: "top",
      order: i,
      ref: id,
    })),
    ...rest.map((id, i) => ({
      id,
      text: valueName(id, sort.custom),
      col: null,
      order: i,
      ref: id,
    })),
  ];
}

/** The top five the top board's cards hold, in their order. */
export function topFromCards(cards: readonly BoardCard[]): string[] {
  return [...cards]
    .filter((c) => c.col === "top")
    .sort((a, b) => a.order - b.order)
    .map((c) => c.ref ?? c.id)
    .slice(0, MANAGEMENT_KIT_MAX.valuesTop);
}

export interface ValuesSortInput {
  piles: Record<string, ValuesSortPile>;
  top: readonly string[];
  custom: readonly ManagementKitCustomValue[];
  person: string;
  teamMemberId?: string;
}

/** A person's values sort (a new id and today's day, or `keep`'s on an update). */
export function personalValuesSort(
  input: ValuesSortInput,
  id: string,
  now: string,
  day: string,
  keep?: Pick<ValuesSort, "createdAt" | "date">
): ValuesSort {
  const person = cutText(oneLine(input.person), TOOL_TEXT_MAX.short).trim();
  const known = new Set(allValueIds(input.custom));
  const piles: Record<string, ValuesSortPile> = {};
  for (const [k, p] of Object.entries(input.piles)) if (known.has(k)) piles[k] = p;
  return {
    id,
    ...(person ? { person } : {}),
    ...(person && input.teamMemberId ? { teamMemberId: input.teamMemberId } : {}),
    date: keep?.date ?? day,
    piles,
    top: cleanTop(input.top, piles),
    ...(input.custom.length > 0 ? { custom: [...input.custom] } : {}),
    createdAt: keep?.createdAt ?? now,
    updatedAt: now,
  };
}

/** How many piles a sort fills, and how many of its values it has sorted. */
export const sortedCount = (sort: Pick<ValuesSort, "piles">) => Object.keys(sort.piles).length;

const isDeckValue = (id: string) => (VALUES_DECK_IDS as readonly string[]).includes(id);

/**
 * The sorts the team's top-five counts read: each person's newest (examples
 * left out), and only those whose top five holds a value of the deck's. A
 * sort with piles but no top five, or a top five of the person's own values
 * only, adds nothing to the counts, so it never makes up the 3.
 */
export function topFiveSorts(sorts: readonly ValuesSort[]): ValuesSort[] {
  return onePerPerson(sorts).filter((s) => s.top.some(isDeckValue));
}

/**
 * How many saved top fives hold each deck value (examples left out, and
 * each person's newest sort only), from SORTS_MIN sorts with a top five up;
 * null under it. Only the deck's values count: a value of someone's own is
 * theirs alone, and its id means another value in the next sort.
 */
export function topFiveCounts(sorts: readonly ValuesSort[]): {
  sorts: number;
  counts: Record<string, number>;
} | null {
  const mine = topFiveSorts(sorts);
  if (mine.length < SORTS_MIN) return null;
  const counts: Record<string, number> = {};
  for (const s of mine) {
    for (const id of Array.from(new Set(s.top))) {
      if (isDeckValue(id)) counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return { sorts: mine.length, counts };
}

/**
 * A shortlist from the saved sorts: the deck values the most top fives hold,
 * most first (a tie keeps the deck's order), 10 at most. Null under SORTS_MIN
 * sorts with a top five, or when fewer than 2 values are in anyone's top five.
 */
export function shortlistFromSorts(sorts: readonly ValuesSort[]): {
  sorts: number;
  shortlist: string[];
  counts: Record<string, number>;
} | null {
  const tally = topFiveCounts(sorts);
  if (!tally) return null;
  const shortlist = VALUES_DECK_IDS.map((id, i) => ({ id, i, n: tally.counts[id] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, MANAGEMENT_KIT_MAX.shortlist)
    .map((x) => x.id as string);
  if (shortlist.length < MANAGEMENT_KIT_MAX.shortlistMin) return null;
  const counts: Record<string, number> = {};
  for (const id of shortlist) counts[id] = tally.counts[id];
  return { sorts: tally.sorts, shortlist, counts };
}

/**
 * The top-five counts as a reader beside the value sets may have them
 * (Amr's list_state): null when a set's counts, made from the sorts, are
 * close enough that the two together give one person's top five away.
 */
export function topFiveCountsBesideSets(
  tally: { sorts: number; counts: Record<string, number> } | null,
  sets: readonly TeamValueSet[]
): { sorts: number; counts: Record<string, number> } | null {
  if (!tally) return null;
  const same = (s: TeamValueSet) =>
    s.shortlist.every((id) => (s.counts?.[id] ?? 0) === (tally.counts[id] ?? 0));
  return nearSavedView(tally.sorts, sets, same) ? null : tally;
}

/* ── Team value sets ──────────────────────────────────────────────── */

export interface ValueSetDraft {
  title: string;
  note: string;
  shortlist: readonly string[];
  custom: readonly ManagementKitCustomValue[];
}

export type ValueSetField = "title" | "note" | "shortlist";

/** What the set's form opens on. */
export const valueSetDraftOf = (s: TeamValueSet): ValueSetDraft => ({
  title: s.title,
  note: s.note ?? "",
  shortlist: s.shortlist,
  custom: s.custom ?? [],
});

/** A team value set's form, one plain sentence per field it refuses. */
export function validateValueSet(d: ValueSetDraft): Validation<ValueSetDraft, ValueSetField> {
  const known = new Set(allValueIds(d.custom));
  const v: ValueSetDraft = {
    title: oneLine(d.title),
    note: d.note.trim(),
    shortlist: Array.from(new Set(d.shortlist.filter((id) => known.has(id)))),
    custom: d.custom,
  };
  const errors: Partial<Record<ValueSetField, string>> = {};
  if (!v.title) errors.title = "Give the set a title.";
  else if (v.title.length > TOOL_TEXT_MAX.short) errors.title = "Keep the title to 200 characters.";
  if (v.note.length > MANAGEMENT_KIT_MAX.setNote)
    errors.note = "Keep the note to 1,000 characters.";
  if (v.shortlist.length < MANAGEMENT_KIT_MAX.shortlistMin) {
    errors.shortlist = "Pick at least 2 values for the shortlist.";
  } else if (v.shortlist.length > MANAGEMENT_KIT_MAX.shortlist) {
    errors.shortlist = "A shortlist holds 10 values at most.";
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: v };
}

/** A new team value set, with counts from the saved sorts when the shortlist came from them. */
export function newValueSet(
  v: ValueSetDraft,
  id: string,
  now: string,
  day: string,
  fromSorts?: { sorts: number; counts: Record<string, number> } | null
): TeamValueSet {
  const counts: Record<string, number> = {};
  if (fromSorts)
    for (const k of v.shortlist) if (fromSorts.counts[k]) counts[k] = fromSorts.counts[k];
  const usedOwn = v.custom.filter((c) => v.shortlist.includes(c.id));
  return {
    id,
    title: v.title,
    ...(v.note ? { note: v.note } : {}),
    date: day,
    shortlist: [...v.shortlist],
    ...(fromSorts && Object.keys(counts).length > 0
      ? { counts, ballots: fromSorts.sorts, source: "sorts" as const }
      : {}),
    agreed: [],
    ...(usedOwn.length > 0 ? { custom: usedOwn } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

const sameMembers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/**
 * The set with its form's values. A shortlist with other values clears the
 * vote it had (its points or counts were for the old list) and drops agreed
 * values that left it; the team's own values not on it or any line go.
 */
export function withValueSetDetails(
  set: TeamValueSet,
  values: ValueSetDraft,
  now: string,
  fromSorts?: { sorts: number; counts: Record<string, number> } | null,
  opened?: ValueSetDraft
): TeamValueSet {
  const v = opened ? editedOver(valueSetDraftOf(set), opened, values) : values;
  const changed = !sameMembers(set.shortlist, v.shortlist);
  const {
    note: _note,
    points: _points,
    counts: _counts,
    ballots: _ballots,
    source: _source,
    custom: _custom,
    ...rest
  } = set;
  void _note;
  void _custom;
  const keepVote = !changed;
  const lineValues = new Set((set.lines ?? []).map((l) => l.valueId));
  const custom = v.custom.filter((c) => v.shortlist.includes(c.id) || lineValues.has(c.id));
  const counts: Record<string, number> = {};
  if (changed && fromSorts) {
    for (const k of v.shortlist) if (fromSorts.counts[k]) counts[k] = fromSorts.counts[k];
  }
  return {
    ...rest,
    title: v.title,
    ...(v.note ? { note: v.note } : {}),
    shortlist: [...v.shortlist],
    ...(keepVote
      ? {
          ...(_points ? { points: _points } : {}),
          ...(_counts ? { counts: _counts } : {}),
          ...(_ballots !== undefined ? { ballots: _ballots } : {}),
          ...(_source ? { source: _source } : {}),
        }
      : Object.keys(counts).length > 0 && fromSorts
        ? { counts, ballots: fromSorts.sorts, source: "sorts" as const }
        : {}),
    agreed: set.agreed.filter((id) => v.shortlist.includes(id)),
    ...(custom.length > 0 ? { custom } : {}),
    updatedAt: now,
  };
}

/** The shortlist with each value's points or count, most first (a tie keeps the list's order). */
export function rankedShortlist(
  set: Pick<TeamValueSet, "shortlist" | "points" | "counts">
): { id: string; score: number | null }[] {
  const score = (id: string) => set.points?.[id] ?? set.counts?.[id] ?? null;
  const any = Boolean(set.points || set.counts);
  return set.shortlist
    .map((id, i) => ({ id, i, score: any ? (score(id) ?? 0) : null }))
    .sort((a, b) => (any ? (b.score ?? 0) - (a.score ?? 0) : 0) || a.i - b.i)
    .map(({ id, score: s }) => ({ id, score: s }));
}

/**
 * The values agree checks by default: the first three of the shortlist, or,
 * once there are scores, the top three with any level with the third. A
 * value nobody picked is never one, and a tie too long for the agreement
 * isn't split: its values are left for the team to pick.
 */
export function defaultAgreed(
  set: Pick<TeamValueSet, "shortlist" | "points" | "counts">
): string[] {
  const ranked = rankedShortlist(set);
  const third = ranked[2]?.score ?? 0;
  const top = ranked.filter((x, i) => i < 3 || x.score === third);
  const fits = ranked.some((x) => x.score === null)
    ? ranked.slice(0, 3)
    : top.length > MANAGEMENT_KIT_MAX.teamValues
      ? top.filter((x) => x.score !== third)
      : top.filter((x) => x.score);
  return fits.map((x) => x.id);
}

/** Why these values can't be agreed, or null. */
export function agreeProblem(set: TeamValueSet, ids: readonly string[]): string | null {
  const picked = ids.filter((id) => set.shortlist.includes(id));
  if (picked.length === 0) return "Pick at least one value to agree.";
  if (picked.length > MANAGEMENT_KIT_MAX.teamValues) return "A team agrees 7 values at most.";
  return null;
}

/** The set with these values agreed (in the shortlist's ranked order), dated now. */
export function withAgreed(set: TeamValueSet, ids: readonly string[], now: string): TeamValueSet {
  const order = rankedShortlist(set).map((x) => x.id);
  const agreed = order.filter((id) => ids.includes(id)).slice(0, MANAGEMENT_KIT_MAX.teamValues);
  return { ...set, agreed, agreedAt: now, updatedAt: now };
}

/** The set back to draft: nothing agreed (its lines stay, for when it's agreed again). */
export function backToDraft(set: TeamValueSet, now: string): TeamValueSet {
  const { agreedAt: _at, ...rest } = set;
  void _at;
  return { ...rest, agreed: [], updatedAt: now };
}

export interface HandCountDraft {
  counts: Record<string, string>;
  people: string;
}

export type HandCountErrors = Partial<Record<string, string>>;

const WHOLE = /^\d+$/;
/** Hands each person may raise: up to three values. */
export const HANDS_EACH = 3;
/** The most anyone types: as the vote room's tally. */
export const HANDS_MAX = 999;

/**
 * Counted hands for a shortlist: how many people were there (1 to 999),
 * and a whole count per value, each at most the people, all of them at most
 * three hands a person. Under SORTS_MIN people, nothing is kept (as a live
 * round). Errors are keyed by value id, and `people`, or `form` for the sum.
 */
export function validateHandCounts(
  shortlist: readonly string[],
  d: HandCountDraft
):
  | { ok: true; counts: Record<string, number>; people: number }
  | { ok: false; errors: HandCountErrors } {
  const errors: HandCountErrors = {};
  const p = d.people.trim();
  const people = WHOLE.test(p) ? Number(p) : NaN;
  if (!WHOLE.test(p) || people < 1) errors.people = "Enter how many people were there: 1 or more.";
  else if (people > HANDS_MAX) errors.people = `At most ${HANDS_MAX}.`;
  else if (people < SORTS_MIN) {
    errors.people = `Results show from ${SORTS_MIN} people, so a small group's hands stay hidden.`;
  }
  const counts: Record<string, number> = {};
  for (const id of shortlist) {
    const raw = (d.counts[id] ?? "").trim();
    const n = raw === "" ? 0 : WHOLE.test(raw) ? Number(raw) : NaN;
    if (Number.isNaN(n)) errors[id] = "Enter a whole number, 0 or more.";
    else if (n > HANDS_MAX) errors[id] = `At most ${HANDS_MAX}.`;
    else if (!errors.people && n > people) errors[id] = "More hands than people.";
    else counts[id] = n;
  }
  const sum = Object.values(counts).reduce((a, b) => a + b, 0);
  if (Object.keys(errors).length === 0 && sum === 0) errors.form = "Type at least one count.";
  if (Object.keys(errors).length === 0 && sum > people * HANDS_EACH) {
    errors.form = `Each person raises a hand for up to ${HANDS_EACH} values: that's ${people * HANDS_EACH} hands at most from ${people}.`;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, counts, people };
}

/** Counted hands written to the set: its counts and how many people, the room's points dropped. */
export function applyHandCounts(
  set: TeamValueSet,
  counts: Record<string, number>,
  people: number,
  now: string
): TeamValueSet {
  const { points: _p, ...rest } = set;
  void _p;
  const kept: Record<string, number> = {};
  for (const id of set.shortlist) kept[id] = counts[id] ?? 0;
  return { ...rest, counts: kept, ballots: people, source: "hands", updatedAt: now };
}

/* ── What each agreed value looks like ────────────────────────────── */

/** A line with a [bracketed] part still to fill in (as the sectioned kit's check). */
const PLACEHOLDER = new RegExp("\\[[^\\[\\]\\r\\n]*[\\p{L}\\p{N}][^\\[\\]\\r\\n]*\\]", "u");

export const hasPlaceholder = (text: string) => PLACEHOLDER.test(text);

export const LINE_NEEDS_FILLING = "Fill in the brackets first.";
export const EXAMPLE_SET_NOT_SENT = "Example sets aren't sent.";

/** Why a line can't go to the Working Agreement, or null when it can. */
export function lineSendProblem(set: Pick<TeamValueSet, "id">, line: TeamValueLine): string | null {
  if (isExampleId(set.id)) return EXAMPLE_SET_NOT_SENT;
  if (hasPlaceholder(line.text)) return LINE_NEEDS_FILLING;
  return null;
}

/** The rule's description: "One of our team values: Openness." */
export const lineRuleDescription = (valueTitle: string) =>
  `One of our team values: ${oneLine(valueTitle)}.`;

/** The lines of each agreed value, in the agreed order. */
export function linesByValue(set: TeamValueSet): { valueId: string; lines: TeamValueLine[] }[] {
  return set.agreed.map((valueId) => ({
    valueId,
    lines: (set.lines ?? []).filter((l) => l.valueId === valueId),
  }));
}

export interface LineInput {
  valueId: string;
  text: string;
}

/**
 * The set with these lines added, in order: blank lines, lines it already
 * has (case and spacing ignored), lines for a value that isn't agreed, and
 * lines past a value's 3 or the set's 21 are left out.
 */
export function addLines(
  set: TeamValueSet,
  items: readonly LineInput[],
  makeId: () => string,
  now: string
): { set: TeamValueSet; added: TeamValueLine[]; left: number } {
  const lines = [...(set.lines ?? [])];
  const keys = new Set(lines.map((l) => lineKey(l.text)));
  const added: TeamValueLine[] = [];
  let left = 0;
  for (const item of items) {
    const text = cutText(oneLine(item.text), TOOL_TEXT_MAX.short).trim();
    const per = lines.filter((l) => l.valueId === item.valueId).length;
    if (
      !text ||
      keys.has(lineKey(text)) ||
      !set.agreed.includes(item.valueId) ||
      per >= MANAGEMENT_KIT_MAX.linesPerValue ||
      lines.length >= MANAGEMENT_KIT_MAX.valueLines
    ) {
      left++;
      continue;
    }
    const line: TeamValueLine = { id: makeId(), valueId: item.valueId, text };
    keys.add(lineKey(text));
    lines.push(line);
    added.push(line);
  }
  return {
    set: added.length > 0 ? { ...set, lines, updatedAt: now } : set,
    added,
    left,
  };
}

/** Why a line's text can't be saved, or null (`except`: the line being edited). */
export function lineTextProblem(set: TeamValueSet, text: string, except?: string): string | null {
  const t = oneLine(text);
  if (!t) return "Write what the value looks like.";
  if (t.length > TOOL_TEXT_MAX.short) return "Keep it to 200 characters.";
  if ((set.lines ?? []).some((l) => l.id !== except && lineKey(l.text) === lineKey(t))) {
    return "This set has that line already.";
  }
  return null;
}

/** The set with a line's new text (a send stays: the rule keeps the text it was sent with). */
export function withLineText(
  set: TeamValueSet,
  lineId: string,
  text: string,
  now: string
): TeamValueSet {
  const t = cutText(oneLine(text), TOOL_TEXT_MAX.short).trim();
  if (!t || !(set.lines ?? []).some((l) => l.id === lineId)) return set;
  return {
    ...set,
    lines: (set.lines ?? []).map((l) => (l.id === lineId ? { ...l, text: t } : l)),
    updatedAt: now,
  };
}

/** The set without that line. */
export function withoutLine(set: TeamValueSet, lineId: string, now: string): TeamValueSet {
  if (!(set.lines ?? []).some((l) => l.id === lineId)) return set;
  const lines = (set.lines ?? []).filter((l) => l.id !== lineId);
  const { lines: _l, ...rest } = set;
  void _l;
  return { ...rest, ...(lines.length > 0 ? { lines } : {}), updatedAt: now };
}

/** Said when a write would take a set past the row limit. */
export const SET_TOO_BIG =
  "This value set is too big to save. Shorten or remove some lines. Nothing was saved.";

/** Whether the set fits one stored row. */
export const fitsSetRow = (set: TeamValueSet) => jsonBytes(set) <= ENTITY_ROW_MAX_BYTES;
