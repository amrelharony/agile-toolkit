/**
 * Flow Games' stored data (`agile-toolkit:flow-games`, a tool store synced
 * like the others): the games played (runs), each with its own rounds, and
 * which run is open.
 *
 * Every field is rebuilt on the way out (`normalizeFlowGamesState`),
 * because a synced, imported, hand-edited or agent-written value can hold
 * anything: unknown keys go, a run whose play doesn't fit its game goes, a
 * bad id goes, every list and text is capped, and only the newest 12 of the
 * team's own runs are kept beside the example runs. Only the latest
 * coin-flip kanban round keeps its cards; finished rounds keep the counts
 * their results need.
 *
 * Pure and server-safe: Amr's actions read and write the user's stored row
 * through it on the server too (serverPatchUserStateBlob).
 */

import {
  HANDOFF_ROUTE_IDS,
  USER_STATE_BLOB_MAX_BYTES,
  type HandoffLink,
} from "@/lib/stores/workspace-types";
import { shareableText } from "@/lib/realtime/sanitize";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { FLOW_GAME_NAMES, isFlowGameId, type FlowGameId } from "./games";

export const FLOW_GAMES_STORE = "flow-games";
/** Where the store lives: the browser's key, and the synced row's store_key. */
export const FLOW_GAMES_STORE_KEY = `agile-toolkit:${FLOW_GAMES_STORE}`;

export const FLOW_GAMES_LIMITS = {
  /** The team's own runs kept (the newest). */
  ownRuns: 12,
  /** Every run kept: the team's 12 and the 3 example runs. */
  runs: 15,
  /** Stations or players in one game. */
  players: 8,
  /** Teams in a debt dice game. */
  teams: 4,
  /** A player's, a station's or a team's name. */
  name: 40,
  /** A run's title. */
  title: 80,
  /** A round's note, or a ball pass round's change. */
  note: 140,
  /** Coins in a penny game (at least 4). */
  coins: 40,
  /** Batch sizes in a penny game. */
  batches: 6,
  dotRounds: 10,
  ballRounds: 10,
  fbRounds: 3,
  fbDays: 15,
  /** Cards on a coin-flip kanban board, across every column. */
  cards: 80,
  wipLimit: 20,
  sprints: 12,
  /** Debrief lines kept on a run. */
  debrief: 8,
  debriefChars: 200,
  /** Any count a person types. */
  count: 999,
  /** Any time a person types or a stopwatch keeps, in seconds. */
  seconds: 3600,
} as const;

/**
 * The most the store may hold: a synced row's limit (`workspace-types`),
 * so the page and Amr's verbs refuse the same writes the server would.
 */
export const FLOW_GAMES_SAVE_MAX = USER_STATE_BLOB_MAX_BYTES;

/** A run's id: `fg_` plus 8 characters, or an example's. */
export const RUN_ID_RE = /^(fg_[A-Za-z0-9_-]{8}|example-[a-z0-9-]{1,40})$/;
/** A debrief line's id: `fd_` plus 8 characters, or an example's. */
export const DEBRIEF_ID_RE = /^(fd_[A-Za-z0-9_-]{8}|example-[a-z0-9-]{1,40})$/;
const CARD_ID_RE = /^[A-Za-z0-9_-]{1,16}$/;

/* ── Types ───────────────────────────────────────────────────────────── */

/** One batch size played with real coins: what the stopwatch read. */
export interface PennyReal {
  batch: number;
  firstOutSeconds?: number;
  allDoneSeconds?: number;
  /** Each station's own time, typed afterwards, in station order. */
  stationSeconds?: number[];
}

export interface PennyPlay {
  /** 4–40, default 20. */
  coins: number;
  /** Seconds a station takes to flip one coin, one per station (0.5–10 in steps of 0.5). */
  flipSeconds: number[];
  /** The batch sizes compared, largest first; each 1..coins. */
  batches: number[];
  /** Rounds played with real coins, one per batch size. */
  real: PennyReal[];
  /** Whether the page's simulation was shown (it counts as a round). */
  simulated: boolean;
}

export const DOT_RULES = ["push", "single", "pull"] as const;
export type DotRule = (typeof DOT_RULES)[number];

export interface DotRound {
  n: number;
  rule: DotRule;
  /** Push in batches: notes a batch (1–20). */
  batch?: number;
  /** Pull with a limit: notes waiting at most (1–10). */
  wip?: number;
  /** 1–10, default 3. */
  minutes: number;
  done: number;
  inProgress: number;
  rejected: number;
  note?: string;
}

export interface DotsPlay {
  rounds: DotRound[];
}

/** A coin-flip kanban board's counts at day 0 and at the end of each day played. */
export interface FbCounts {
  doing: number;
  checking: number;
  done: number;
  blocked: number;
}

export interface FbCard {
  id: string;
  /** The player's index (0–7). */
  owner: number;
  /** 0–3: where the card is on the board. */
  stage: number;
  blocked: boolean;
  startDay: number;
  doneDay?: number;
  blockedDays: number;
}

export interface FbRound {
  n: number;
  /** 3–15, default 7. */
  days: number;
  /** 0 means no limit. */
  limits: { doing: number; checking: number };
  /** The days played so far (0..days). */
  day: number;
  /** Whether it started from an empty board ("Start fresh") rather than the last one. */
  fresh: boolean;
  counts: FbCounts[];
  /** The finished cards' cycle days. */
  cycles: number[];
  unfinished: number;
  unfinishedAge: number;
  /** The board's cards: only the latest round keeps them. */
  cards?: FbCard[];
}

export interface FeaturebanPlay {
  seed: number;
  rounds: FbRound[];
}

export interface DebtSprint {
  n: number;
  tidy: boolean;
  automate: boolean;
  rush: boolean;
  diceBefore: number;
  rolled: number;
  /** The six faces the page rolled; null when the team typed a total. */
  faces: number[] | null;
  typedTotal?: number;
  value: number;
  debtAfter: number;
  automated: boolean;
}

export interface DebtTeam {
  played: DebtSprint[];
}

export interface DebtPlay {
  seed: number;
  /** 6–12, default 10. */
  sprints: number;
  /** One per team name in the run's players (1–4). */
  teams: DebtTeam[];
}

export interface BallRound {
  n: number;
  estimate?: number;
  actual?: number;
  dropped?: number;
  /** What the team changed after the round. */
  change?: string;
}

/** The steps of a ball pass round: Plan, Play, Improve (`BALL_STEPS` in ./ball-point). */
export const BALL_STEP_COUNT = 3;

/** A ball pass round on the step timer: its number and its step (0 Plan, 1 Play, 2 Improve). */
export interface BallLive {
  n: number;
  step: number;
}

export interface BallPlay {
  rounds: BallRound[];
  /**
   * The round being played on the step timer, so the page picks it up at
   * the same step after Close game, another game or another tool, or a
   * reload. Only the last round or the one after it, never past the 10,
   * and never on a finished game.
   */
  live?: BallLive;
}

/** A debrief question or takeaway kept on a run, and where it was sent. */
export interface DebriefLine {
  id: string;
  text: string;
  sentTo?: HandoffLink[];
}

interface RunBase {
  id: string;
  title: string;
  /**
   * The stations or players (2–8) of the penny, dot and coin-flip games;
   * the teams (1–4) of the debt dice game; none for the ball pass game.
   */
  players: string[];
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  debrief?: DebriefLine[];
}

export type FlowGameRun = RunBase &
  (
    | { game: "penny"; play: PennyPlay }
    | { game: "dots"; play: DotsPlay }
    | { game: "featureban"; play: FeaturebanPlay }
    | { game: "dice-of-debt"; play: DebtPlay }
    | { game: "ball-point"; play: BallPlay }
  );

export type RunOf<G extends FlowGameId> = Extract<FlowGameRun, { game: G }>;

export interface FlowGamesState {
  runs: FlowGameRun[];
  activeRunId: string | null;
}

export const FLOW_GAMES_INITIAL: FlowGamesState = { runs: [], activeRunId: null };

/* ── Defaults ────────────────────────────────────────────────────────── */

export const PENNY_DEFAULTS = { coins: 20, flipSeconds: 2, batches: [20, 5, 1] } as const;
export const DOT_DEFAULTS = { minutes: 3, batch: 5, wip: 2 } as const;
export const FB_DEFAULT_DAYS = 7;
export const DEBT_DEFAULT_SPRINTS = 10;
/** Stations or players when nobody named any. */
export const DEFAULT_PLAYERS = 4;

/** The players a game needs: [fewest, most]. */
export function playerRange(game: FlowGameId): [number, number] {
  if (game === "ball-point") return [0, 0];
  if (game === "dice-of-debt") return [1, FLOW_GAMES_LIMITS.teams];
  return [2, FLOW_GAMES_LIMITS.players];
}

/** "Player 3", or "Team 2" in the debt dice game: the name of an unnamed seat. */
export function seatName(game: FlowGameId, i: number): string {
  return `${game === "dice-of-debt" ? "Team" : "Player"} ${i + 1}`;
}

/* ── Field readers ───────────────────────────────────────────────────── */

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A whole number from `min` to `max`, or undefined. */
export function wholeIn(v: unknown, min: number, max: number): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
}

/** A number from `min` to `max`, rounded to `step`, or undefined. */
export function numberIn(v: unknown, min: number, max: number, step = 0.1): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const r = Math.round(v / step) * step;
  const rounded = Number(r.toFixed(2));
  return rounded >= min && rounded <= max ? rounded : undefined;
}

const bool = (v: unknown): boolean => v === true;

/** One line of the person's own text, hidden characters stripped, cut to `max`; "" when none. */
export const lineOf = (v: unknown, max: number): string =>
  typeof v === "string" ? shareableText(v, max) : "";

/** An ISO time that parses, or undefined. */
function isoTime(v: unknown): string | undefined {
  return typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : undefined;
}

/** A seed for the seeded games: a whole number from 0 to 2^31 − 1 (1 when missing). */
const seedOf = (v: unknown): number => wholeIn(v, 0, 2_147_483_647) ?? 1;

/** Where a line was sent: one link per route, a known route and target only. */
export function readLinks(raw: unknown): HandoffLink[] | undefined {
  const out: HandoffLink[] = [];
  for (const l of list(raw)) {
    const o = obj(l);
    if (!o) continue;
    const route = o.route;
    if (typeof route !== "string" || !(HANDOFF_ROUTE_IDS as readonly string[]).includes(route))
      continue;
    if (typeof o.targetId !== "string" || !o.targetId || o.targetId.length > 120) continue;
    if (typeof o.at !== "string" || o.at.length > 40) continue;
    const link = { route, targetId: o.targetId, at: o.at } as HandoffLink;
    const at = out.findIndex((x) => x.route === link.route);
    if (at >= 0) out[at] = link;
    else out.push(link);
  }
  return out.length > 0 ? out : undefined;
}

/** The players' names: one line each, at most 40 characters, no repeats (ignoring case). */
export function cleanNames(raw: unknown, max: number = FLOW_GAMES_LIMITS.players): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const n of list(raw)) {
    const name = lineOf(n, FLOW_GAMES_LIMITS.name);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/** `names` filled up to `count` seats with "Player 3"…, within the game's range. */
export function seatsFor(game: FlowGameId, names: readonly string[], count?: number): string[] {
  const [min, max] = playerRange(game);
  if (max === 0) return [];
  const want = Math.min(max, Math.max(min, count ?? names.length, names.length));
  const out = names.slice(0, want);
  const taken = new Set(out.map((n) => n.toLowerCase()));
  // An unnamed seat is named by its place ("Player 3" is the third), or the next free number.
  for (let i = out.length; out.length < want; i++) {
    const name = seatName(game, i);
    if (taken.has(name.toLowerCase())) continue;
    taken.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/* ── Plays ───────────────────────────────────────────────────────────── */

/** Seconds a flip: 0.5–10 in steps of 0.5. */
export const flipSecondsOf = (v: unknown): number | undefined => numberIn(v, 0.5, 10, 0.5);
/** Seconds a stopwatch read: 0–3,600, to a tenth. */
export const secondsOf = (v: unknown): number | undefined =>
  numberIn(v, 0, FLOW_GAMES_LIMITS.seconds, 0.1);
const countOf = (v: unknown): number | undefined => wholeIn(v, 0, FLOW_GAMES_LIMITS.count);

/** The batch sizes: whole numbers 1..coins, no repeats, largest first, at most 6. */
export function cleanBatches(raw: unknown, coins: number): number[] {
  const set = new Set<number>();
  for (const b of list(raw)) {
    const n = wholeIn(b, 1, coins);
    if (n !== undefined) set.add(n);
  }
  return Array.from(set)
    .sort((a, b) => b - a)
    .slice(0, FLOW_GAMES_LIMITS.batches);
}

function readPenny(raw: Obj, stations: number): PennyPlay | null {
  if (!Array.isArray(raw.batches) && !Array.isArray(raw.flipSeconds)) return null;
  const coins = wholeIn(raw.coins, 4, FLOW_GAMES_LIMITS.coins) ?? PENNY_DEFAULTS.coins;
  const flips = list(raw.flipSeconds);
  const flipSeconds = Array.from(
    { length: stations },
    (_, i) => flipSecondsOf(flips[i]) ?? PENNY_DEFAULTS.flipSeconds
  );
  let batches = cleanBatches(raw.batches, coins);
  if (batches.length === 0) batches = cleanBatches([coins, ...PENNY_DEFAULTS.batches], coins);
  const real = new Map<number, PennyReal>();
  for (const r of list(raw.real)) {
    const o = obj(r);
    const batch = o ? wholeIn(o.batch, 1, coins) : undefined;
    if (!o || batch === undefined || !batches.includes(batch)) continue;
    const row: PennyReal = { batch };
    const first = secondsOf(o.firstOutSeconds);
    const all = secondsOf(o.allDoneSeconds);
    if (first !== undefined) row.firstOutSeconds = first;
    if (all !== undefined) row.allDoneSeconds = all;
    const st = list(o.stationSeconds).slice(0, stations);
    if (st.length > 0) {
      const each = st.map((s) => secondsOf(s));
      if (each.every((s): s is number => s !== undefined)) row.stationSeconds = each;
    }
    real.set(batch, row);
  }
  return {
    coins,
    flipSeconds,
    batches,
    real: batches.flatMap((b) => {
      const r = real.get(b);
      return r ? [r] : [];
    }),
    simulated: bool(raw.simulated),
  };
}

function readDotRound(raw: unknown, n: number): DotRound | null {
  const o = obj(raw);
  if (!o || !(DOT_RULES as readonly unknown[]).includes(o.rule)) return null;
  const rule = o.rule as DotRule;
  const round: DotRound = {
    n,
    rule,
    minutes: wholeIn(o.minutes, 1, 10) ?? DOT_DEFAULTS.minutes,
    done: countOf(o.done) ?? 0,
    inProgress: countOf(o.inProgress) ?? 0,
    rejected: countOf(o.rejected) ?? 0,
  };
  if (rule === "push") round.batch = wholeIn(o.batch, 1, 20) ?? DOT_DEFAULTS.batch;
  if (rule === "pull") round.wip = wholeIn(o.wip, 1, 10) ?? DOT_DEFAULTS.wip;
  const note = lineOf(o.note, FLOW_GAMES_LIMITS.note);
  if (note) round.note = note;
  return round;
}

function readDots(raw: Obj): DotsPlay | null {
  if (!Array.isArray(raw.rounds)) return null;
  const rounds: DotRound[] = [];
  for (const r of raw.rounds) {
    const round = readDotRound(r, rounds.length + 1);
    if (round) rounds.push(round);
    if (rounds.length >= FLOW_GAMES_LIMITS.dotRounds) break;
  }
  return { rounds };
}

function readBallRound(raw: unknown, n: number): BallRound | null {
  const o = obj(raw);
  if (!o) return null;
  const round: BallRound = { n };
  const estimate = countOf(o.estimate);
  const actual = countOf(o.actual);
  const dropped = countOf(o.dropped);
  if (estimate !== undefined) round.estimate = estimate;
  if (actual !== undefined) round.actual = actual;
  if (dropped !== undefined) round.dropped = dropped;
  const change = lineOf(o.change, FLOW_GAMES_LIMITS.note);
  if (change) round.change = change;
  return round;
}

/** A ball pass game's round on the step timer, when it still fits its rounds. */
export function readBallLive(
  raw: unknown,
  rounds: readonly BallRound[],
  finished: boolean
): BallLive | undefined {
  const o = obj(raw);
  if (!o || finished) return undefined;
  const n = wholeIn(o.n, 1, FLOW_GAMES_LIMITS.ballRounds);
  const step = wholeIn(o.step, 0, BALL_STEP_COUNT - 1);
  if (n === undefined || step === undefined) return undefined;
  return n === rounds.length || n === rounds.length + 1 ? { n, step } : undefined;
}

function readBall(raw: Obj, finished: boolean): BallPlay | null {
  if (!Array.isArray(raw.rounds)) return null;
  const rounds: BallRound[] = [];
  for (const r of raw.rounds) {
    const round = readBallRound(r, rounds.length + 1);
    if (round) rounds.push(round);
    if (rounds.length >= FLOW_GAMES_LIMITS.ballRounds) break;
  }
  const live = readBallLive(raw.live, rounds, finished);
  return live ? { rounds, live } : { rounds };
}

function readFbCard(raw: unknown, players: number, days: number): FbCard | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !CARD_ID_RE.test(o.id)) return null;
  const owner = wholeIn(o.owner, 0, Math.max(0, players - 1));
  const stage = wholeIn(o.stage, 0, 3);
  const startDay = wholeIn(o.startDay, 0, days);
  if (owner === undefined || stage === undefined || startDay === undefined) return null;
  const card: FbCard = {
    id: o.id,
    owner,
    stage,
    blocked: bool(o.blocked),
    startDay,
    blockedDays: wholeIn(o.blockedDays, 0, days) ?? 0,
  };
  const doneDay = wholeIn(o.doneDay, startDay, days);
  if (doneDay !== undefined) card.doneDay = doneDay;
  return card;
}

function readFbRound(raw: unknown, n: number, players: number, last: boolean): FbRound | null {
  const o = obj(raw);
  if (!o) return null;
  const days = wholeIn(o.days, 3, FLOW_GAMES_LIMITS.fbDays) ?? FB_DEFAULT_DAYS;
  const limits = obj(o.limits);
  const max = FLOW_GAMES_LIMITS.cards;
  const counts: FbCounts[] = [];
  for (const c of list(o.counts).slice(0, days + 1)) {
    const x = obj(c);
    if (!x) continue;
    counts.push({
      doing: wholeIn(x.doing, 0, max) ?? 0,
      checking: wholeIn(x.checking, 0, max) ?? 0,
      done: wholeIn(x.done, 0, max) ?? 0,
      blocked: wholeIn(x.blocked, 0, max) ?? 0,
    });
  }
  const round: FbRound = {
    n,
    days,
    limits: {
      doing: wholeIn(limits?.doing, 0, FLOW_GAMES_LIMITS.wipLimit) ?? 0,
      checking: wholeIn(limits?.checking, 0, FLOW_GAMES_LIMITS.wipLimit) ?? 0,
    },
    day: wholeIn(o.day, 0, days) ?? 0,
    fresh: bool(o.fresh),
    counts,
    // A card carried into a round ("Carry on") starts at day 0, so its
    // cycle or age can be one day more than the round's days.
    cycles: list(o.cycles)
      .map((c) => wholeIn(c, 1, FLOW_GAMES_LIMITS.fbDays + 1))
      .filter((c): c is number => c !== undefined)
      .slice(0, max),
    unfinished: wholeIn(o.unfinished, 0, max) ?? 0,
    unfinishedAge: numberIn(o.unfinishedAge, 0, FLOW_GAMES_LIMITS.fbDays + 1, 0.1) ?? 0,
  };
  if (last && Array.isArray(o.cards)) {
    const seen = new Set<string>();
    const cards: FbCard[] = [];
    for (const c of o.cards) {
      const card = readFbCard(c, players, days);
      if (!card || seen.has(card.id)) continue;
      seen.add(card.id);
      cards.push(card);
      if (cards.length >= max) break;
    }
    round.cards = cards;
  }
  return round;
}

function readFeatureban(raw: Obj, players: number): FeaturebanPlay | null {
  if (!Array.isArray(raw.rounds)) return null;
  const rows = raw.rounds.slice(0, FLOW_GAMES_LIMITS.fbRounds);
  const rounds: FbRound[] = [];
  rows.forEach((r, i) => {
    const round = readFbRound(r, rounds.length + 1, players, i === rows.length - 1);
    if (round) rounds.push(round);
  });
  return { seed: seedOf(raw.seed), rounds };
}

function readDebtSprint(raw: unknown, n: number): DebtSprint | null {
  const o = obj(raw);
  if (!o) return null;
  const rolled = wholeIn(o.rolled, 1, 6);
  const diceBefore = wholeIn(o.diceBefore, 1, 5);
  if (rolled === undefined || diceBefore === undefined) return null;
  const facesRaw = list(o.faces);
  const faces =
    facesRaw.length === 6 && facesRaw.every((f) => wholeIn(f, 1, 6) !== undefined)
      ? (facesRaw as number[])
      : null;
  const sprint: DebtSprint = {
    n,
    tidy: bool(o.tidy),
    automate: bool(o.automate),
    rush: bool(o.rush),
    diceBefore,
    rolled,
    faces,
    value: wholeIn(o.value, 0, 36) ?? 0,
    debtAfter: wholeIn(o.debtAfter, 0, FLOW_GAMES_LIMITS.count) ?? 0,
    automated: bool(o.automated),
  };
  const typed = wholeIn(o.typedTotal, rolled, 6 * rolled);
  if (typed !== undefined) sprint.typedTotal = typed;
  return sprint;
}

function readDebt(raw: Obj, teams: number): DebtPlay | null {
  const rows = raw.teams;
  if (!Array.isArray(rows)) return null;
  const sprints = wholeIn(raw.sprints, 6, FLOW_GAMES_LIMITS.sprints) ?? DEBT_DEFAULT_SPRINTS;
  return {
    seed: seedOf(raw.seed),
    sprints,
    teams: Array.from({ length: teams }, (_, i) => {
      const t = obj(rows[i]);
      const played: DebtSprint[] = [];
      for (const s of list(t?.played)) {
        const sprint = readDebtSprint(s, played.length + 1);
        if (sprint) played.push(sprint);
        if (played.length >= sprints) break;
      }
      return { played };
    }),
  };
}

/* ── Runs ────────────────────────────────────────────────────────────── */

function readDebrief(raw: unknown): DebriefLine[] | undefined {
  const out: DebriefLine[] = [];
  const ids = new Set<string>();
  for (const l of list(raw)) {
    const o = obj(l);
    if (!o || typeof o.id !== "string" || !DEBRIEF_ID_RE.test(o.id) || ids.has(o.id)) continue;
    const text = lineOf(o.text, FLOW_GAMES_LIMITS.debriefChars);
    if (!text) continue;
    ids.add(o.id);
    const sentTo = readLinks(o.sentTo);
    out.push(sentTo ? { id: o.id, text, sentTo } : { id: o.id, text });
    if (out.length >= FLOW_GAMES_LIMITS.debrief) break;
  }
  return out.length > 0 ? out : undefined;
}

/** One run read back clean, or null when it can't be (a bad id, an unknown game, a play that doesn't fit). */
export function readRun(raw: unknown): FlowGameRun | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !RUN_ID_RE.test(o.id) || !isFlowGameId(o.game)) return null;
  const game = o.game;
  const play = obj(o.play);
  const createdAt = isoTime(o.createdAt) ?? isoTime(o.updatedAt);
  if (!play || !createdAt) return null;
  const names = cleanNames(
    o.players,
    game === "dice-of-debt" ? FLOW_GAMES_LIMITS.teams : FLOW_GAMES_LIMITS.players
  );
  const players = seatsFor(game, names);
  const base: RunBase = {
    id: o.id,
    title: lineOf(o.title, FLOW_GAMES_LIMITS.title) || FLOW_GAME_NAMES[game],
    players,
    createdAt,
    updatedAt: isoTime(o.updatedAt) ?? createdAt,
  };
  const finishedAt = isoTime(o.finishedAt);
  if (finishedAt) base.finishedAt = finishedAt;
  const debrief = readDebrief(o.debrief);
  if (debrief) base.debrief = debrief;
  switch (game) {
    case "penny": {
      const p = readPenny(play, players.length);
      return p ? { ...base, game, play: p } : null;
    }
    case "dots": {
      const p = readDots(play);
      return p ? { ...base, game, play: p } : null;
    }
    case "featureban": {
      const p = readFeatureban(play, players.length);
      return p ? { ...base, game, play: p } : null;
    }
    case "dice-of-debt": {
      const p = readDebt(play, players.length);
      return p ? { ...base, game, play: p } : null;
    }
    case "ball-point": {
      const p = readBall(play, Boolean(finishedAt));
      return p ? { ...base, game, play: p } : null;
    }
  }
}

const byNewest = (a: FlowGameRun, b: FlowGameRun) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt);

/**
 * The stored data read back clean: every run through `readRun`, repeats
 * dropped, the newest 12 of the team's own runs (newest first) and then
 * the example runs, and the open run only while it is still there.
 */
export function normalizeFlowGamesState(raw: unknown): FlowGamesState {
  const o = obj(raw);
  const seen = new Set<string>();
  const own: FlowGameRun[] = [];
  const examples: FlowGameRun[] = [];
  for (const r of list(o?.runs)) {
    const run = readRun(r);
    if (!run || seen.has(run.id)) continue;
    seen.add(run.id);
    (isExampleId(run.id) ? examples : own).push(run);
  }
  const kept = [
    ...own.sort(byNewest).slice(0, FLOW_GAMES_LIMITS.ownRuns),
    ...examples.slice(0, FLOW_GAMES_LIMITS.runs - FLOW_GAMES_LIMITS.ownRuns),
  ];
  const active = typeof o?.activeRunId === "string" ? o.activeRunId : null;
  return {
    runs: kept,
    activeRunId: active && kept.some((r) => r.id === active) ? active : null,
  };
}

/** Whether the data can be saved: at most a synced row's size. */
export function flowGamesFits(state: FlowGamesState): boolean {
  return jsonBytes(state) <= FLOW_GAMES_SAVE_MAX;
}

/** The team's own runs (never the examples). */
export const ownRuns = (state: FlowGamesState): FlowGameRun[] =>
  state.runs.filter((r) => !isExampleId(r.id));
