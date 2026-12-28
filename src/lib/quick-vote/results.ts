/**
 * Quick Vote's saved results: a closed round's totals as the vote kit
 * hands them to `onSave` (never a ballot, a name or who picked what), plus
 * what the host adds afterwards: the real answer to a guess, the value
 * written to a backlog item, where the result was sent.
 *
 * The result shapes below mirror the kit's (`VoteRoundResult`,
 * `ChoiceRoundResult`, `RankRoundResult`, `NumberRoundResult`,
 * `PairRoundResult`) field for field, so the page passes them straight
 * through; the tool's model.ts checks at compile time that both ways still
 * fit. They are written out here, from the kit's protocol types only, so
 * Amr's actions can read saved results without loading the kit's counting
 * code; a grid round reads through Quick Vote's own `./grid.ts`.
 *
 * Everything read back from storage is rebuilt field by field and capped
 * (`normalizeResults`): a synced or hand-edited value can hold anything.
 * Pure and server-safe.
 */

import type { VoteRoomTool, VoteScale } from "@/lib/realtime/vote-room/protocol";
import type { HandoffLink, HandoffRouteId } from "@/lib/stores/workspace-types";
import { unitAfter } from "@/lib/utils/unit-after";
import { cleanLine } from "./draft";
import { gridRoundSummary, type GridLayout } from "./grid";
import { isPresetId, presetById, type PresetId, type QuickVoteKind } from "./presets";
import { readSheetId } from "./sheets";

export { savedDay } from "@/lib/utils/formatters";

// ── Shapes (the kit's, totals only) ──────────────────────────────────

type Source = "live" | "facilitator";

/** A scale round (the kit's `VoteRoundResult`): count per point, per question. */
export interface StoredScaleResult {
  roundId: string;
  tool: VoteRoomTool;
  questionnaireId: string;
  title: string;
  scale: VoteScale;
  closedAt: string;
  minN: number;
  ballots: number;
  source: Source;
  questions: {
    id: string;
    text: string;
    responses: number;
    distribution: number[] | null;
  }[];
}

/** A choice round (the kit's `ChoiceRoundResult`): people (or dots) per option. */
export interface StoredChoiceResult {
  kind: "choice";
  roundId: string;
  tool: "quick-vote";
  sheetId: string;
  title: string;
  mode: "single" | "multi" | "dots";
  limit: number;
  closedAt: string;
  minN: number;
  ballots: number;
  source: Source;
  options: { id: string; text: string; total: number; backers: number | null }[];
}

/** A rank round (the kit's `RankRoundResult`): Borda points per option. */
export interface StoredRankResult {
  kind: "rank";
  roundId: string;
  tool: "quick-vote";
  sheetId: string;
  title: string;
  closedAt: string;
  minN: number;
  ballots: number;
  source: Source;
  options: { id: string; text: string; points: number }[];
}

/** A number round (the kit's `NumberRoundResult`): the median, and the spread from 5. */
export interface StoredNumberResult {
  kind: "number";
  roundId: string;
  tool: "quick-vote";
  sheetId: string;
  title: string;
  min: number;
  max: number;
  decimals: 0 | 1 | 2;
  unit: string;
  closedAt: string;
  minN: number;
  ballots: number;
  source: Source;
  median: number;
  spread: { min: number; q1: number; q3: number; max: number; histogram: number[] } | null;
}

/**
 * A 2×2 and XY plot or a pin on a picture (the kit's `PairRoundResult`):
 * per item, the people at each spot of its grid (`joint[across × P + up]`,
 * P answers a side), never anyone's own spot.
 */
export interface StoredPairResult {
  kind: "pair";
  roundId: string;
  tool: "quick-vote";
  sheetId: string;
  title: string;
  /** The question across (`first`) and up (`second`). */
  prompts: { first: string; second: string };
  answers: string[];
  closedAt: string;
  minN: number;
  ballots: number;
  source: Source;
  items: { id: string; text: string; responses: number; joint: number[] | null }[];
}

export type StoredRoundResult =
  | StoredScaleResult
  | StoredChoiceResult
  | StoredRankResult
  | StoredNumberResult
  | StoredPairResult;

/** The routes a result can be sent on. */
export const RESULT_ROUTES = [
  "decision",
  "retro-topic",
] as const satisfies readonly HandoffRouteId[];
export type ResultRoute = (typeof RESULT_ROUTES)[number];

/** One saved round. */
export interface SavedResult {
  id: string;
  /** The format it was run as. */
  presetId: PresetId;
  /** When the host saved it (ISO). */
  savedAt: string;
  result: StoredRoundResult;
  /** Guess the number: the real answer, added afterwards. */
  realAnswer?: number;
  /** Value poker: the backlog item it valued. */
  backlogItemId?: string;
  /** Value poker: the value written to that item (absent until the host saves one). */
  valueSaved?: number;
  /** Where it was sent (the Decision Log, the retro). */
  sentTo?: HandoffLink[];
}

/** The most results kept: years of meetings, without growing forever. */
export const MAX_RESULTS = 100;

// ── Reading back ─────────────────────────────────────────────────────

const ID_RE = /^[A-Za-z0-9:_-]{1,64}$/;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const isCount = (v: unknown, max = 100_000): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isId = (v: unknown): v is string => typeof v === "string" && ID_RE.test(v);
const isTime = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max: number): string | null => {
  const t = cleanLine(v, max);
  return t ? t : null;
};

/** The parts every kind of result has, or null. */
function readHead(r: Record<string, unknown>) {
  if (r.tool !== "quick-vote") return null;
  if (typeof r.roundId !== "string" || !r.roundId || r.roundId.length > 64) return null;
  const title = text(r.title, 200);
  if (!title || !isTime(r.closedAt)) return null;
  if (!isCount(r.minN, 99) || r.minN < 1 || !isCount(r.ballots, 9_999)) return null;
  if (r.source !== "live" && r.source !== "facilitator") return null;
  return {
    roundId: r.roundId,
    tool: "quick-vote" as const,
    title,
    closedAt: r.closedAt,
    minN: r.minN,
    ballots: r.ballots,
    source: r.source as Source,
  };
}

function readOptionsOf<T>(
  raw: unknown,
  read: (o: Record<string, unknown>) => T | null
): T[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 12) return null;
  const out: T[] = [];
  for (const x of raw) {
    const o = obj(x);
    const row = o ? read(o) : null;
    if (!row) return null;
    out.push(row);
  }
  return out;
}

/** A stored round result, rebuilt field by field, or null when it isn't one. */
export function normalizeRoundResult(raw: unknown): StoredRoundResult | null {
  const r = obj(raw);
  if (!r) return null;
  const head = readHead(r);
  if (!head) return null;

  if (r.kind === undefined) {
    const scale = obj(r.scale);
    if (!isId(r.questionnaireId) || !scale || !isId(scale.id)) return null;
    if (!Array.isArray(scale.points) || scale.points.length < 2 || scale.points.length > 11) {
      return null;
    }
    const points: VoteScale["points"] = [];
    for (const x of scale.points) {
      const p = obj(x);
      const label = p ? text(p.label, 40) : null;
      if (!p || !label || !Number.isInteger(p.value)) return null;
      points.push({ value: p.value as number, label });
    }
    if (!Array.isArray(r.questions) || r.questions.length < 1 || r.questions.length > 32) {
      return null;
    }
    const questions: StoredScaleResult["questions"] = [];
    for (const x of r.questions) {
      const q = obj(x);
      const qText = q ? text(q.text, 200) : null;
      if (!q || !isId(q.id) || !qText || !isCount(q.responses, 9_999)) return null;
      let distribution: number[] | null = null;
      if (q.distribution !== null) {
        if (
          !Array.isArray(q.distribution) ||
          q.distribution.length !== points.length ||
          !q.distribution.every((n) => isCount(n, 9_999))
        ) {
          return null;
        }
        distribution = (q.distribution as number[]).slice();
      }
      questions.push({ id: q.id, text: qText, responses: q.responses, distribution });
    }
    return {
      roundId: head.roundId,
      tool: head.tool,
      questionnaireId: r.questionnaireId,
      title: head.title,
      scale: { id: scale.id, points },
      closedAt: head.closedAt,
      minN: head.minN,
      ballots: head.ballots,
      source: head.source,
      questions,
    };
  }

  if (!isId(r.sheetId)) return null;

  if (r.kind === "choice") {
    if (r.mode !== "single" && r.mode !== "multi" && r.mode !== "dots") return null;
    if (!isCount(r.limit, 12) || r.limit < 1) return null;
    const options = readOptionsOf(r.options, (o) => {
      const t = text(o.text, 120);
      if (!isId(o.id) || !t || !isCount(o.total)) return null;
      if (o.backers !== null && !isCount(o.backers)) return null;
      return { id: o.id, text: t, total: o.total, backers: o.backers as number | null };
    });
    if (!options) return null;
    return {
      kind: "choice",
      ...head,
      sheetId: r.sheetId,
      mode: r.mode,
      limit: r.limit,
      options,
    };
  }

  if (r.kind === "rank") {
    const options = readOptionsOf(r.options, (o) => {
      const t = text(o.text, 120);
      return isId(o.id) && t && isCount(o.points) ? { id: o.id, text: t, points: o.points } : null;
    });
    if (!options || options.length > 10) return null;
    return { kind: "rank", ...head, sheetId: r.sheetId, options };
  }

  if (r.kind === "number") {
    if (!isNum(r.min) || !isNum(r.max) || r.min >= r.max || !isNum(r.median)) return null;
    if (r.decimals !== 0 && r.decimals !== 1 && r.decimals !== 2) return null;
    const unit = typeof r.unit === "string" ? cleanLine(r.unit, 8) : "";
    let spread: StoredNumberResult["spread"] = null;
    if (r.spread !== null) {
      const s = obj(r.spread);
      if (
        !s ||
        !isNum(s.min) ||
        !isNum(s.q1) ||
        !isNum(s.q3) ||
        !isNum(s.max) ||
        !Array.isArray(s.histogram) ||
        s.histogram.length !== 10 ||
        !s.histogram.every((n) => isCount(n, 9_999))
      ) {
        return null;
      }
      spread = {
        min: s.min,
        q1: s.q1,
        q3: s.q3,
        max: s.max,
        histogram: (s.histogram as number[]).slice(),
      };
    }
    return {
      kind: "number",
      ...head,
      sheetId: r.sheetId,
      min: r.min,
      max: r.max,
      decimals: r.decimals,
      unit,
      median: r.median,
      spread,
    };
  }

  if (r.kind === "pair") return readPairResult(r, head);
  return null;
}

/**
 * A grid round read back: two questions, 2 to 5 answers each, 1 to 32
 * items, and per item a joint of P² counts that add up to its answers, or
 * null (withheld). Anything else, and the whole result is refused.
 */
function readPairResult(
  r: Record<string, unknown>,
  head: NonNullable<ReturnType<typeof readHead>>
): StoredPairResult | null {
  const prompts = obj(r.prompts);
  const first = prompts ? text(prompts.first, 200) : null;
  const second = prompts ? text(prompts.second, 200) : null;
  if (!first || !second || !isId(r.sheetId)) return null;
  if (!Array.isArray(r.answers) || r.answers.length < 2 || r.answers.length > 5) return null;
  const answers: string[] = [];
  for (const a of r.answers) {
    const label = text(a, 40);
    if (!label || answers.includes(label)) return null;
    answers.push(label);
  }
  const width = answers.length * answers.length;
  if (!Array.isArray(r.items) || r.items.length < 1 || r.items.length > 32) return null;
  const items: StoredPairResult["items"] = [];
  for (const x of r.items) {
    const item = obj(x);
    const itemText = item ? text(item.text, 200) : null;
    if (!item || !isId(item.id) || !itemText || !isCount(item.responses, 9_999)) return null;
    let joint: number[] | null = null;
    if (item.joint !== null) {
      if (
        !Array.isArray(item.joint) ||
        item.joint.length !== width ||
        !item.joint.every((n) => isCount(n, 9_999))
      ) {
        return null;
      }
      joint = (item.joint as number[]).slice();
      if (joint.reduce((a, b) => a + b, 0) !== item.responses) return null;
    }
    items.push({ id: item.id, text: itemText, responses: item.responses, joint });
  }
  return {
    kind: "pair",
    roundId: head.roundId,
    tool: head.tool,
    sheetId: r.sheetId,
    title: head.title,
    prompts: { first, second },
    answers,
    closedAt: head.closedAt,
    minN: head.minN,
    ballots: head.ballots,
    source: head.source,
    items,
  };
}

/** The kind of round a result is ("scale" for the kit's result without a `kind`). */
export function resultKind(r: StoredRoundResult): QuickVoteKind {
  return "kind" in r ? r.kind : "scale";
}

/** The format a result with no stored one most likely came from. */
export function presetForKind(kind: QuickVoteKind): PresetId {
  return kind === "scale"
    ? "custom-scale"
    : kind === "rank"
      ? "ranking"
      : kind === "number"
        ? "guess-number"
        : kind === "pair"
          ? "xy"
          : "poll";
}

/** How a saved grid round is drawn: on a picture (a pin), or as a 2×2 or XY plot. */
export function gridLayoutOf(r: StoredPairResult): GridLayout {
  return readSheetId(r.sheetId).presetId === "pin" ? "picture" : "grid";
}

/** A grid round's one line after who answered, or null when no item showed. */
export function pairRoundLine(r: StoredPairResult): string | null {
  return gridRoundSummary(gridLayoutOf(r), r.answers, r.items);
}

function readLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HandoffLink[] = [];
  for (const x of raw.slice(0, 10)) {
    const l = obj(x);
    if (!l || !(RESULT_ROUTES as readonly string[]).includes(l.route as string)) continue;
    if (typeof l.targetId !== "string" || !l.targetId || l.targetId.length > 120) continue;
    if (!isTime(l.at)) continue;
    out.push({ route: l.route as ResultRoute, targetId: l.targetId, at: l.at });
  }
  return out.length > 0 ? out : undefined;
}

/** One saved result read back, or null. */
export function normalizeSavedResult(raw: unknown): SavedResult | null {
  const r = obj(raw);
  if (!r || typeof r.id !== "string" || !r.id || r.id.length > 80) return null;
  const result = normalizeRoundResult(r.result);
  if (!result || !isTime(r.savedAt)) return null;
  const kind = resultKind(result);
  const fromStore = isPresetId(r.presetId) ? r.presetId : null;
  // A format of another kind than the result can't be right.
  const presetId =
    fromStore && presetById(fromStore)?.kind === kind ? fromStore : presetForKind(kind);
  const saved: SavedResult = { id: r.id, presetId, savedAt: r.savedAt, result };
  if (kind === "number" && isNum(r.realAnswer)) saved.realAnswer = r.realAnswer;
  if (presetId === "value-poker") {
    if (typeof r.backlogItemId === "string" && r.backlogItemId && r.backlogItemId.length <= 64) {
      saved.backlogItemId = r.backlogItemId;
    }
    if (isCount(r.valueSaved, 100)) saved.valueSaved = r.valueSaved;
  }
  const links = readLinks(r.sentTo);
  if (links) saved.sentTo = links;
  return saved;
}

/** Saved results read back: valid ones only, each id once, newest first, at most MAX_RESULTS. */
export function normalizeResults(raw: unknown): SavedResult[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SavedResult[] = [];
  for (const x of raw) {
    const saved = normalizeSavedResult(x);
    if (!saved || seen.has(saved.id)) continue;
    seen.add(saved.id);
    out.push(saved);
  }
  out.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  return out.slice(0, MAX_RESULTS);
}

// ── Reading a result ─────────────────────────────────────────────────

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** "a, b and c". */
function listAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** A number with its unit: "40%", "12 days", "1 day". */
export function withUnit(n: number, unit: string): string {
  const num = n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (!unit) return num;
  if (num === "1" || num === "-1") unit = unitAfter(1, unit);
  return /[0-9A-Za-zÀ-ɏ]/.test(unit) ? `${num} ${unit}` : `${num}${unit}`;
}

/** A scale round's mean (its first question), or null while withheld. */
export function scaleMean(r: StoredScaleResult): number | null {
  const d = r.questions[0]?.distribution;
  if (!d) return null;
  const n = d.reduce((a, b) => a + b, 0);
  if (n === 0) return null;
  return d.reduce((sum, c, i) => sum + c * r.scale.points[i].value, 0) / n;
}

/** The options with the most people (or dots), and that total; none when nothing was picked. */
export function choiceLeaders(r: StoredChoiceResult): { texts: string[]; total: number } {
  const top = Math.max(0, ...r.options.map((o) => o.total));
  if (top === 0) return { texts: [], total: 0 };
  return { texts: r.options.filter((o) => o.total === top).map((o) => o.text), total: top };
}

/** The options ranked first overall: every one with the most points, so several when tied. */
export function rankLeaders(r: StoredRankResult): string[] {
  const top = Math.max(...r.options.map((o) => o.points));
  return r.options.filter((o) => o.points === top).map((o) => o.text);
}

/** Value poker: the most-picked values (several when tied), as numbers. */
export function valuePicks(r: StoredRoundResult): number[] {
  if (resultKind(r) !== "choice") return [];
  return choiceLeaders(r as StoredChoiceResult)
    .texts.map(Number)
    .filter((n) => Number.isFinite(n));
}

/**
 * One sentence for a saved round: who answered and what came out on top. A
 * fist of five with anyone under 3 says its blocks and votes under 3 first,
 * a confidence vote its votes under 3 (`blockLine`), and gradients of
 * agreement its blocks and votes below "I can live with it"
 * (`consentBlockLine`): an average, a most-given or a top answer can't show
 * who isn't on board.
 */
export function resultSummary(saved: SavedResult): string {
  const r = saved.result;
  const who = `${people(r.ballots)} answered`;
  switch (resultKind(r)) {
    case "scale": {
      const s = r as StoredScaleResult;
      const mean = scaleMean(s);
      const top = s.scale.points[s.scale.points.length - 1]?.value;
      if (mean === null) return `${who}; too few to show the scale.`;
      const d = s.questions[0].distribution as number[];
      const most = Math.max(...d);
      const modes = s.scale.points.filter((_, i) => d[i] === most).map((p) => p.label);
      const block = blockLine(saved.presetId, s.scale.points, d);
      const head = block ? `${who}: ${block}.` : `${who}.`;
      return `${head} Average ${round1(mean)} of ${top}; most said ${listAnd(modes)} (${most}).`;
    }
    case "choice": {
      const c = r as StoredChoiceResult;
      const { texts, total } = choiceLeaders(c);
      if (texts.length === 0) return `${who}; nothing was picked.`;
      const what =
        c.mode === "dots" ? (total === 1 ? "dot" : "dots") : total === 1 ? "vote" : "votes";
      const block = consentBlockLine(
        saved.presetId,
        c.options.map((o) => o.total)
      );
      const head = block ? `${who}: ${block}.` : `${who}.`;
      return texts.length === 1
        ? `${head} Top: ${texts[0]} (${total} ${what}).`
        : `${head} Tied at the top: ${listAnd(texts)} (${total} ${what} each).`;
    }
    case "rank": {
      const leaders = rankLeaders(r as StoredRankResult);
      return leaders.length === 1
        ? `${who}. Ranked first overall: ${leaders[0]}.`
        : `${who}. Tied first: ${listAnd(leaders)}.`;
    }
    case "number": {
      const n = r as StoredNumberResult;
      const base = `${who}. Median guess ${withUnit(n.median, n.unit)}.`;
      return saved.realAnswer === undefined ? base : `${base} ${guessVerdict(n, saved.realAnswer)}`;
    }
    case "pair": {
      const p = r as StoredPairResult;
      const line = pairRoundLine(p);
      if (line) return `${who}. ${line}`;
      return gridLayoutOf(p) === "picture"
        ? `${who}; too few to show any question.`
        : `${who}; too few to show any item.`;
    }
  }
}

/**
 * Guess the number, once the real answer is in: how far the median was,
 * and where the real answer sits against the guesses (the spread shows
 * from 5 answers; before that only the median compares).
 */
export function guessVerdict(r: StoredNumberResult, real: number): string {
  const off = Math.abs(r.median - real);
  const dir = r.median > real ? " high" : " low";
  const share = real !== 0 ? Math.round((off / Math.abs(real)) * 100) : null;
  const pct = share === null ? "" : ` (${share === 0 ? "less than 1" : share}%)`;
  // `withUnit` shows two decimals: a smaller miss is said in words, never as "0 high".
  const miss = off < 0.005 ? `less than ${withUnit(0.01, r.unit)}` : withUnit(off, r.unit);
  const median =
    // Two guesses averaged can miss by a rounding error alone.
    off < 1e-9
      ? `The real answer was ${withUnit(real, r.unit)}: the median guess was spot on.`
      : `The real answer was ${withUnit(real, r.unit)}: the median guess was ${miss}${dir}${pct}.`;
  if (!r.spread) return median;
  const s = r.spread;
  const where =
    real < s.min || real > s.max
      ? "Nobody guessed that far out."
      : real >= s.q1 && real <= s.q3
        ? "It sits inside the middle half of the guesses."
        : "It sits inside the guesses, outside their middle half.";
  return `${median} ${where}`;
}

/** Answers whose point's value passes `test`, in one question's counts on `points`. */
function countWhere(
  points: VoteScale["points"],
  d: readonly number[],
  test: (value: number) => boolean
): number {
  return points.reduce((n, p, i) => (test(p.value) ? n + (d[i] ?? 0) : n), 0);
}

/** Answers on a scale at or below `value`, in a scale result's first question. */
function atOrBelow(r: StoredScaleResult, value: number): number {
  const d = r.questions[0]?.distribution;
  if (!d) return 0;
  return countWhere(r.scale.points, d, (v) => v <= value);
}

/** Fist of five's fist, its 0: a block. */
const FIST_BLOCK = 0;
/** The highest answer under 3, in fist of five and a confidence vote: from here down, a vote is heard out first. */
const FIST_CONCERN = 2;
/** Fist of five's five: full support. */
const FIST_FULL = 5;

/**
 * What a fist of five's totals must never leave out, on one question: its
 * blocks (fists), its other votes under 3 and its full support, each left
 * out at 0: "1 block · 1 more vote under 3 · 2 full support". A confidence
 * vote has no block, but its low votes are the ones to talk about before
 * the team commits: "2 votes under 3, hear them before you commit". Null
 * when nobody is under 3 (the agreement `showsAgreement` cheers), and for
 * every other format: on their scales a low answer asks for nothing yet.
 */
export function blockLine(
  presetId: PresetId | null,
  points: VoteScale["points"],
  d: readonly number[]
): string | null {
  if (presetId !== "fist-of-five" && presetId !== "confidence") return null;
  const under = countWhere(points, d, (v) => v <= FIST_CONCERN);
  if (under === 0) return null;
  if (presetId === "confidence") {
    return under === 1
      ? "1 vote under 3, hear it before you commit"
      : `${under} votes under 3, hear them before you commit`;
  }
  const blocks = countWhere(points, d, (v) => v === FIST_BLOCK);
  const full = countWhere(points, d, (v) => v === FIST_FULL);
  const parts = concernParts(blocks, under, "under 3");
  if (full > 0) parts.push(`${full} full support`);
  return parts.join(" · ");
}

/**
 * "1 block", then "2 more votes under 3": the blocks, and the other votes at
 * or past the line (`concerns` counts the blocks too), each left out at 0.
 */
function concernParts(blocks: number, concerns: number, past: string): string[] {
  const parts: string[] = [];
  if (blocks > 0) parts.push(`${blocks} ${blocks === 1 ? "block" : "blocks"}`);
  const more = concerns - blocks;
  if (more > 0) {
    parts.push(`${more} ${blocks > 0 ? "more " : ""}${more === 1 ? "vote" : "votes"} ${past}`);
  }
  return parts;
}

/** Gradients of agreement's eight steps, "Fully in favour" to "I block this". */
const CONSENT_STEPS = 8;
/** Its first step below "I can live with it": from here on, a reason to talk first. */
const CONSENT_CONCERN = 4;
/** Its last step, "I block this". */
const CONSENT_BLOCK = 7;

/**
 * Gradients of agreement's `blockLine`, on its eight steps' totals: its
 * blocks ("I block this") and its other votes below "I can live with it",
 * each left out at 0: "1 block · 2 more votes below “I can live with it”".
 * Null when nobody is below it (the agreement `showsAgreement` cheers), and
 * for every other format. The steps can't be edited, so the places hold.
 */
export function consentBlockLine(
  presetId: PresetId | null,
  totals: readonly number[]
): string | null {
  if (presetId !== "consent" || totals.length !== CONSENT_STEPS) return null;
  const concerns = totals.slice(CONSENT_CONCERN).reduce((n, t) => n + t, 0);
  if (concerns === 0) return null;
  const blocks = totals[CONSENT_BLOCK] ?? 0;
  return concernParts(blocks, concerns, "below “I can live with it”").join(" · ");
}

/**
 * Whether a saved round shows the room agreeing, for the formats that ask
 * for agreement: fist of five with nobody under 3, gradients of agreement
 * with nobody below "I can live with it", a Roman vote with no thumbs down
 * and most thumbs up. False for every other format, and for a withheld scale.
 */
export function showsAgreement(saved: SavedResult): boolean {
  const r = saved.result;
  if (saved.presetId === "fist-of-five" && resultKind(r) === "scale") {
    const s = r as StoredScaleResult;
    return scaleMean(s) !== null && atOrBelow(s, FIST_CONCERN) === 0;
  }
  if (saved.presetId === "consent" && resultKind(r) === "choice") {
    const c = r as StoredChoiceResult;
    return (
      c.options.length === CONSENT_STEPS &&
      c.options.slice(CONSENT_CONCERN).every((o) => o.total === 0)
    );
  }
  if (saved.presetId === "roman" && resultKind(r) === "choice") {
    const c = r as StoredChoiceResult;
    const [up, , down] = c.options;
    return Boolean(up && down) && down.total === 0 && up.total * 2 > c.ballots;
  }
  return false;
}

/** The format's name for a saved result. */
export function presetName(saved: SavedResult): string {
  return presetById(saved.presetId)?.name ?? "Quick Vote";
}

/** The page's one line about the latest result, or the empty state's. */
export function latestVerdict(results: readonly SavedResult[]): string {
  const latest = results[0];
  if (!latest) return "No rounds saved yet. Pick a format, ask, and save the totals.";
  return `Latest, ${presetName(latest)}: “${latest.result.title}”. ${resultSummary(latest)}`;
}
