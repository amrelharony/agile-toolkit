/**
 * The Management Kit's rows as they are stored: readers that repair a
 * stored, synced or imported row (or drop it), and the rules the
 * workspace.delegation_board and workspace.team_value_set CRUDs refuse a
 * write for, one plain sentence each. The page, Amr's verbs and the CRUDs
 * all import it; lib/management-kit/model.ts re-exports it.
 *
 * The readers drop unknown motivator ids and refill a sort that lacks some,
 * so it holds all ten once; cut lists to their caps; drop levels outside 1–7
 * and counts that aren't exactly seven whole numbers; drop value ids that
 * are neither the deck's nor the row's own; keep a person's top five only
 * among the values in their "most" pile, and a set's agreed values only on
 * its shortlist.
 *
 * A contract module of the tools plan's phase 3 base: pure and server-safe.
 * The Management Kit's chain owns it after the pin and may add exports,
 * never change these.
 */

import {
  HANDOFF_ROUTE_IDS,
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  MOTIVATOR_SORT_KINDS,
  TOOL_TEXT_MAX,
  VALUES_DECK_IDS,
  VALUES_SORT_PILES,
  type DelegationArea,
  type DelegationBoard,
  type DelegationLevel,
  type DelegationRound,
  type HandoffLink,
  type HandoffRouteId,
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

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** A string cut to `max`, or undefined when it isn't a non-empty one. */
const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v !== "" ? cutText(v, max) : undefined;

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

const isInstant = (v: unknown): v is string =>
  typeof v === "string" && !Number.isNaN(Date.parse(v));

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

const isLevel = (v: unknown): v is DelegationLevel =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7;

/** A row's day, or the day it was made when its own is missing or bad; null when neither reads. */
const dayOf = (raw: Row): string | null => {
  if (isDay(raw.date)) return raw.date;
  return isInstant(raw.createdAt) ? new Date(raw.createdAt).toISOString().slice(0, 10) : null;
};

const stamps = (raw: Row) => ({
  createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
});

const ROUTES = new Set<string>(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
function links(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRow(l) || typeof l.route !== "string" || !ROUTES.has(l.route)) continue;
    if (typeof l.targetId !== "string" || !l.targetId || typeof l.at !== "string" || !l.at) {
      continue;
    }
    byRoute.delete(l.route);
    byRoute.set(l.route, { route: l.route as HandoffRouteId, targetId: l.targetId, at: l.at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

/** The rows of a stored collection that `read` can use, in order. */
const readAll = <T>(raw: unknown, read: (row: unknown) => T | null): T[] =>
  Array.isArray(raw) ? raw.map(read).filter((r): r is T => r !== null) : [];

/** A round's totals, or undefined unless it has exactly seven whole counts. */
function readRound(raw: unknown): DelegationRound | undefined {
  if (!isRow(raw) || !isInstant(raw.at) || !isCount(raw.responses)) return undefined;
  if (raw.source !== "room" && raw.source !== "facilitator") return undefined;
  if (!Array.isArray(raw.counts) || raw.counts.length !== 7 || !raw.counts.every(isCount)) {
    return undefined;
  }
  return { at: raw.at, source: raw.source, responses: raw.responses, counts: [...raw.counts] };
}

function readArea(raw: unknown): DelegationArea | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const areaText = text(raw.text, TOOL_TEXT_MAX.short);
  if (!areaText) return null;
  const situation = text(raw.situation, MANAGEMENT_KIT_MAX.situation);
  const note = text(raw.note, TOOL_TEXT_MAX.text);
  const lastRound = readRound(raw.lastRound);
  // Only beside a last round: it is the round that last one replaced.
  const previousRound = lastRound ? readRound(raw.previousRound) : undefined;
  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((h): h is Row => isRow(h) && isInstant(h.at) && isLevel(h.level))
        .map((h) => ({ at: h.at as string, level: h.level as DelegationLevel }))
        .slice(-MANAGEMENT_KIT_MAX.areaHistory)
    : undefined;
  const sentTo = links(raw.sentTo);
  return {
    id: raw.id,
    text: areaText,
    ...(situation ? { situation } : {}),
    ...(isLevel(raw.level) ? { level: raw.level } : {}),
    ...(isInstant(raw.agreedAt) ? { agreedAt: raw.agreedAt } : {}),
    ...(isDay(raw.reviewBy) ? { reviewBy: raw.reviewBy } : {}),
    ...(note ? { note } : {}),
    ...(lastRound ? { lastRound } : {}),
    ...(previousRound ? { previousRound } : {}),
    ...(history && history.length > 0 ? { history } : {}),
    ...(sentTo ? { sentTo } : {}),
  };
}

function readBoard(raw: unknown): DelegationBoard | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const note = text(raw.note, MANAGEMENT_KIT_MAX.boardNote);
  return {
    id: raw.id,
    title: text(raw.title, TOOL_TEXT_MAX.short) ?? "",
    ...(note ? { note } : {}),
    leader: text(raw.leader, MANAGEMENT_KIT_MAX.party) ?? "",
    team: text(raw.team, MANAGEMENT_KIT_MAX.party) ?? "",
    areas: readAll(raw.areas, readArea).slice(0, MANAGEMENT_KIT_MAX.areas),
    ...stamps(raw),
  };
}

/** The ten motivators once each: the stored order's known ids first, then any missing in deck order. */
function fullOrder(raw: unknown): MotivatorId[] {
  const seen = new Set<MotivatorId>();
  for (const m of Array.isArray(raw) ? raw : []) if (oneOf(MOTIVATOR_IDS, m)) seen.add(m);
  for (const m of MOTIVATOR_IDS) seen.add(m);
  return Array.from(seen);
}

function readMotivatorSort(raw: unknown): MotivatorSort | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const date = dayOf(raw);
  if (!date) return null;
  const person = text(raw.person, TOOL_TEXT_MAX.short);
  const teamMemberId = text(raw.teamMemberId, TOOL_TEXT_MAX.short);
  const change = text(raw.change, MANAGEMENT_KIT_MAX.change);
  const points =
    Array.isArray(raw.points) &&
    raw.points.length === MOTIVATOR_IDS.length &&
    raw.points.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
      ? [...(raw.points as number[])]
      : undefined;
  const moves: Partial<Record<MotivatorId, MotivatorMove>> = {};
  const changeCounts: Partial<Record<MotivatorId, [number, number, number]>> = {};
  for (const m of MOTIVATOR_IDS) {
    const move = isRow(raw.moves) ? raw.moves[m] : undefined;
    if (move === -1 || move === 0 || move === 1) moves[m] = move;
    const c = isRow(raw.changeCounts) ? raw.changeCounts[m] : undefined;
    if (Array.isArray(c) && c.length === 3 && c.every(isCount)) {
      changeCounts[m] = [c[0], c[1], c[2]] as [number, number, number];
    }
  }
  const source =
    raw.source === "room" || raw.source === "facilitator" || raw.source === "sorts"
      ? raw.source
      : undefined;
  return {
    id: raw.id,
    kind: oneOf(MOTIVATOR_SORT_KINDS, raw.kind) ? raw.kind : MOTIVATOR_SORT_KINDS[0],
    ...(person ? { person } : {}),
    ...(teamMemberId ? { teamMemberId } : {}),
    date,
    order: fullOrder(raw.order),
    ...(points ? { points } : {}),
    ...(isCount(raw.ballots) ? { ballots: raw.ballots } : {}),
    ...(source ? { source } : {}),
    ...(change ? { change } : {}),
    ...(Object.keys(moves).length > 0 ? { moves } : {}),
    ...(Object.keys(changeCounts).length > 0 ? { changeCounts } : {}),
    ...(isCount(raw.changeBallots) ? { changeBallots: raw.changeBallots } : {}),
    ...stamps(raw),
  };
}

const OWN_ID = /^own-(?:[1-9]|10)$/;

/** A row's own values: "own-1" … "own-10", each once, named, cut to their caps. */
function readCustom(raw: unknown): ManagementKitCustomValue[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ManagementKitCustomValue[] = [];
  for (const c of raw) {
    if (out.length >= MANAGEMENT_KIT_MAX.customValues) break;
    if (!isRow(c) || typeof c.id !== "string" || !OWN_ID.test(c.id)) continue;
    if (out.some((o) => o.id === c.id)) continue;
    const name = text(c.name, MANAGEMENT_KIT_MAX.valueName);
    if (!name) continue;
    const meaning = text(c.meaning, MANAGEMENT_KIT_MAX.valueMeaning);
    out.push({ id: c.id, name, ...(meaning ? { meaning } : {}) });
  }
  return out;
}

/** The value ids a row may name: the deck's and its own. */
const knownValues = (custom: readonly ManagementKitCustomValue[] | undefined) =>
  new Set<string>([...VALUES_DECK_IDS, ...(custom ?? []).map((c) => c.id)]);

/** Known value ids from a stored list, each once, at most `max`. */
const valueIds = (raw: unknown, known: ReadonlySet<string>, max: number): string[] =>
  Array.from(
    new Set((Array.isArray(raw) ? raw : []).filter((v): v is string => known.has(v as string)))
  ).slice(0, max);

/** A record of known value ids to whole counts, or undefined when none is left. */
function valueCounts(raw: unknown, known: ReadonlySet<string>): Record<string, number> | undefined {
  if (!isRow(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(raw)) if (known.has(k) && isCount(n)) out[k] = n;
  return Object.keys(out).length > 0 ? out : undefined;
}

function readValuesSort(raw: unknown): ValuesSort | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const date = dayOf(raw);
  if (!date) return null;
  const custom = readCustom(raw.custom);
  const known = knownValues(custom);
  const piles: Record<string, ValuesSortPile> = {};
  if (isRow(raw.piles)) {
    for (const [k, pile] of Object.entries(raw.piles)) {
      if (known.has(k) && oneOf(VALUES_SORT_PILES, pile)) piles[k] = pile;
    }
  }
  const most = new Set(Object.keys(piles).filter((k) => piles[k] === "most"));
  const person = text(raw.person, TOOL_TEXT_MAX.short);
  const teamMemberId = text(raw.teamMemberId, TOOL_TEXT_MAX.short);
  return {
    id: raw.id,
    ...(person ? { person } : {}),
    ...(teamMemberId ? { teamMemberId } : {}),
    date,
    piles,
    top: valueIds(raw.top, most, MANAGEMENT_KIT_MAX.valuesTop),
    ...(custom && custom.length > 0 ? { custom } : {}),
    ...stamps(raw),
  };
}

function readLines(raw: unknown, known: ReadonlySet<string>): TeamValueLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const perValue = new Map<string, number>();
  const out: TeamValueLine[] = [];
  for (const l of raw) {
    if (out.length >= MANAGEMENT_KIT_MAX.valueLines) break;
    if (!isRow(l) || !isId(l.id) || typeof l.valueId !== "string" || !known.has(l.valueId)) {
      continue;
    }
    const lineText = text(l.text, TOOL_TEXT_MAX.short);
    const n = perValue.get(l.valueId) ?? 0;
    if (!lineText || n >= MANAGEMENT_KIT_MAX.linesPerValue) continue;
    perValue.set(l.valueId, n + 1);
    const sentTo = links(l.sentTo);
    out.push({ id: l.id, valueId: l.valueId, text: lineText, ...(sentTo ? { sentTo } : {}) });
  }
  return out;
}

function readTeamValueSet(raw: unknown): TeamValueSet | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const date = dayOf(raw);
  if (!date) return null;
  const custom = readCustom(raw.custom);
  const known = knownValues(custom);
  const shortlist = valueIds(raw.shortlist, known, MANAGEMENT_KIT_MAX.shortlist);
  const note = text(raw.note, MANAGEMENT_KIT_MAX.setNote);
  const points = valueCounts(raw.points, known);
  const counts = valueCounts(raw.counts, known);
  const source =
    raw.source === "room" ||
    raw.source === "facilitator" ||
    raw.source === "sorts" ||
    raw.source === "hands"
      ? raw.source
      : undefined;
  const lines = readLines(raw.lines, known);
  return {
    id: raw.id,
    title: text(raw.title, TOOL_TEXT_MAX.short) ?? "",
    ...(note ? { note } : {}),
    date,
    shortlist,
    ...(points ? { points } : {}),
    ...(counts ? { counts } : {}),
    ...(isCount(raw.ballots) ? { ballots: raw.ballots } : {}),
    ...(source ? { source } : {}),
    agreed: valueIds(raw.agreed, new Set(shortlist), MANAGEMENT_KIT_MAX.teamValues),
    ...(isInstant(raw.agreedAt) ? { agreedAt: raw.agreedAt } : {}),
    ...(custom && custom.length > 0 ? { custom } : {}),
    ...(lines && lines.length > 0 ? { lines } : {}),
    ...stamps(raw),
  };
}

/** The delegation boards that read, in order: an area with no id or no text is dropped. */
export function readDelegationBoards(raw: unknown): DelegationBoard[] {
  return readAll(raw, readBoard);
}

/** The motivator sorts that read: each holds all ten motivators once. */
export function readMotivatorSorts(raw: unknown): MotivatorSort[] {
  return readAll(raw, readMotivatorSort);
}

/** The values sorts that read: only the deck's values and the person's own, a top five from "most". */
export function readValuesSorts(raw: unknown): ValuesSort[] {
  return readAll(raw, readValuesSort);
}

/** The team value sets that read: agreed values on the shortlist, at most three lines a value. */
export function readTeamValueSets(raw: unknown): TeamValueSet[] {
  return readAll(raw, readTeamValueSet);
}

/** Ids that appear more than once, in order of their second appearance. */
const repeats = (ids: readonly string[]) =>
  Array.from(new Set(ids.filter((id, i) => ids.indexOf(id) !== i)));

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * What's wrong with a delegation board a write would save, one plain
 * sentence each (empty when nothing is): area ids or decision areas that
 * repeat, a level outside 1–7, a round without seven whole counts, a level
 * history past its cap, a check-again day that isn't on the calendar.
 * `current` is the stored board on an update (undefined on a create).
 */
export function delegationBoardProblems(
  next: DelegationBoard,
  current: DelegationBoard | undefined
): string[] {
  void current;
  const problems: string[] = [];
  const areas = next.areas ?? [];
  const sameId = repeats(areas.map((a) => a.id));
  if (sameId.length > 0) {
    problems.push(`Decision area ids repeat (${sameId.join(", ")}). Give each area its own id.`);
  }
  const sameText = repeats(areas.map((a) => key(a.text)).filter(Boolean));
  for (const k of sameText) {
    const name = areas.find((a) => key(a.text) === k)?.text.trim() ?? k;
    problems.push(`“${name}” is on the board twice. Keep one, or say how they differ.`);
  }
  for (const a of areas) {
    if (a.level !== undefined && !isLevel(a.level)) {
      problems.push(
        `“${a.text}” has level ${String(a.level)}: a level is a whole number from 1 to 7.`
      );
    }
    if (a.lastRound && (a.lastRound.counts.length !== 7 || !a.lastRound.counts.every(isCount))) {
      problems.push(`“${a.text}”'s last round needs seven whole counts, one for each level.`);
    }
    // The reader keeps a round before only beside a last round: refused, not dropped.
    if (a.previousRound && !a.lastRound) {
      problems.push(
        `“${a.text}” has a round before but no last round. Add the last round, or leave the round before out.`
      );
    } else if (
      a.previousRound &&
      (a.previousRound.counts.length !== 7 || !a.previousRound.counts.every(isCount))
    ) {
      problems.push(`“${a.text}”'s round before needs seven whole counts, one for each level.`);
    }
    if ((a.history?.length ?? 0) > MANAGEMENT_KIT_MAX.areaHistory) {
      problems.push(
        `“${a.text}” keeps ${MANAGEMENT_KIT_MAX.areaHistory} earlier levels at most. Drop the oldest.`
      );
    }
    if (a.reviewBy !== undefined && !isDay(a.reviewBy)) {
      problems.push(
        `“${a.text}”'s check-again day ${a.reviewBy} isn't a day on the calendar (YYYY-MM-DD).`
      );
    }
  }
  return problems;
}

/**
 * What's wrong with a team value set a write would save, one plain
 * sentence each (empty when nothing is): a value that is neither the deck's
 * nor the team's own, own values that repeat, agreed values off the
 * shortlist or past their cap, a shortlist of the wrong size, more than
 * three lines for a value. `current` is the stored set on an update.
 */
export function teamValueSetProblems(
  next: TeamValueSet,
  current: TeamValueSet | undefined
): string[] {
  void current;
  const problems: string[] = [];
  const sameOwn = repeats((next.custom ?? []).map((c) => c.id));
  if (sameOwn.length > 0) {
    problems.push(`The team's own values repeat ids (${sameOwn.join(", ")}). Give each its own.`);
  }
  const known = knownValues(next.custom);
  const named = [
    ...next.shortlist,
    ...next.agreed,
    ...Object.keys(next.points ?? {}),
    ...Object.keys(next.counts ?? {}),
    ...(next.lines ?? []).map((l) => l.valueId),
  ];
  const unknown = Array.from(new Set(named.filter((id) => !known.has(id))));
  if (unknown.length > 0) {
    problems.push(
      `${unknown.join(", ")} ${unknown.length === 1 ? "isn't a value" : "aren't values"} of the deck or the team's own.`
    );
  }
  const n = next.shortlist.length;
  if (n < MANAGEMENT_KIT_MAX.shortlistMin || n > MANAGEMENT_KIT_MAX.shortlist) {
    problems.push(
      `A shortlist holds ${MANAGEMENT_KIT_MAX.shortlistMin} to ${MANAGEMENT_KIT_MAX.shortlist} values; this one has ${n}.`
    );
  }
  const off = next.agreed.filter((id) => !next.shortlist.includes(id));
  if (off.length > 0) {
    problems.push(`Agreed values ${off.join(", ")} aren't on the shortlist. Agree values from it.`);
  }
  if (next.agreed.length > MANAGEMENT_KIT_MAX.teamValues) {
    problems.push(`A team agrees ${MANAGEMENT_KIT_MAX.teamValues} values at most.`);
  }
  const perValue = new Map<string, number>();
  for (const l of next.lines ?? []) perValue.set(l.valueId, (perValue.get(l.valueId) ?? 0) + 1);
  perValue.forEach((count, valueId) => {
    if (count > MANAGEMENT_KIT_MAX.linesPerValue) {
      problems.push(
        `${valueId} has ${count} lines; a value keeps ${MANAGEMENT_KIT_MAX.linesPerValue} at most.`
      );
    }
  });
  return problems;
}
