/**
 * The game open on the Ice Breaker page, for this tab only (sessionStorage,
 * `agile-toolkit:icebreaker:game`, swept by "clear local data" with every
 * `agile-toolkit:` key). It is never synced, for a visitor or the owner:
 * names, statements and scores typed for a game stay in this tab, and Close
 * the game clears them.
 *
 * A session opens with Play it here (the game's setup: no `startedAt`), and
 * starts when the host plays it on this screen or on everyone's phones.
 *
 * Pure: the types, the caps and the normaliser every read goes through. The
 * page's zustand store is `src/app/(tools)/icebreaker/game-store.ts`.
 */

import { cutText } from "@/lib/utils/cut-text";
import { isIcebreakerId } from "./settings";
import { PLAYABLE, isIcebreakerGame, type IcebreakerGame } from "./games";
import { cleanGameLine } from "./text";

/** Where the session is kept: this tab only. */
export const GAME_SESSION_KEY = "agile-toolkit:icebreaker:game";

/** The caps on a session. */
export const GAME_SESSION_CAPS = {
  players: 20,
  player: 40,
  score: 999,
  log: 30,
  logPrompt: 200,
  /** The most options any one round has: Would You Rather 2, Team Spectrum 5, an escape lock up to 6. */
  logTotals: 6,
  logTotal: 999,
  logNote: 120,
  bag: 200,
  bagItem: 160,
  truths: 20,
  teller: 40,
  statement: 120,
  bingoTitle: 60,
  bingoWords: 40,
  bingoWord: 32,
  escapeHints: 2,
} as const;

/** How a game is played: on this screen, or on everyone's phones (the quiz room). */
export const GAME_MODES = ["one-screen", "live"] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** One round played, as the session log keeps it. */
export interface GameLogRound {
  /** 1-based. */
  n: number;
  /** What was asked, at most 200 characters. */
  prompt: string;
  /** How many picked each option, in order (at most 6, each 0–999); empty when nobody counted. */
  totals: number[];
  note?: string;
}

/** A Two Truths teller: three statements, and which one is the lie. */
export interface TruthTeller {
  teller: string;
  statements: [string, string, string];
  lie: 0 | 1 | 2;
}

/** A bingo round frozen for its card links. */
export interface BingoRound {
  /** 8 characters of the visitor-code alphabet. */
  roundId: string;
  title: string;
  words: string[];
  size: 3 | 4 | 5;
  free: boolean;
  /** Indexes into `words`, in the order called. */
  called: number[];
  /**
   * The built-in list the words were taken from, by id (lib/icebreaker/
   * bingo-lists): its card link then names the list. Checked there, not
   * here, so the page's first load never carries the lists.
   */
  list?: string;
}

/** An escape run in progress. */
export interface EscapeRun {
  chainId: string;
  players: number;
  minutes: number;
  startedAt: string;
  /** Lock id → hints shown (0–2). */
  hints: Record<string, number>;
  finishedAt?: string;
  /** Once finished: how many locks were opened (0–4). */
  opened?: number;
  /** Once finished: the saved result's id in the games store (escapeResults). */
  resultId?: string;
}

/** A drawing turn's lengths, in seconds. */
export const DRAW_TURN_SECONDS = [60, 90, 120] as const;
export type DrawTurnSeconds = (typeof DRAW_TURN_SECONDS)[number];

export interface GameSession {
  game: IcebreakerGame;
  /** The catalog activity it plays. */
  activityId: string;
  /** When it started, ISO; absent while the setup is open. */
  startedAt?: string;
  mode?: GameMode;
  players: string[];
  /** In step with `players`, each 0–999. */
  scores: number[];
  /** Whose turn, or the round in play (0-based). */
  turn: number;
  log: GameLogRound[];
  /** What the game draws from, in the order it draws (keys into the game's lists). */
  bag: string[];
  truths?: TruthTeller[];
  bingo?: BingoRound;
  escape?: EscapeRun;
  /** Guess the Drawing: how long a turn lasts. */
  turnSeconds?: DrawTurnSeconds;
}

const C = GAME_SESSION_CAPS;

/** A new session, its setup open. */
export function newGameSession(game: IcebreakerGame, activityId: string): GameSession {
  return { game, activityId, players: [], scores: [], turn: 0, log: [], bag: [] };
}

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

const wholeIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** The highest round number a log keeps (far past any game played in one tab). */
const ROUND_N_MAX = 1_000_000;

function readLog(raw: unknown): GameLogRound[] {
  if (!Array.isArray(raw)) return [];
  const out: GameLogRound[] = [];
  let last = 0;
  // Only the newest rounds are kept, so only those are read.
  for (const r of raw.slice(-C.log * 2)) {
    const o = obj(r);
    if (!o) continue;
    const prompt = cleanGameLine(o.prompt, C.logPrompt);
    if (!prompt) continue;
    const totals = Array.isArray(o.totals)
      ? o.totals.slice(0, C.logTotals).map((t) => wholeIn(t, 0, C.logTotal) ?? 0)
      : [];
    // A round keeps the number it was played as, while the numbers go up;
    // one without a number (or out of order) takes the next.
    const stored = wholeIn(o.n, 1, ROUND_N_MAX);
    const n = stored !== null && stored > last ? stored : last + 1;
    last = n;
    const round: GameLogRound = { n, prompt, totals };
    const note = cleanGameLine(o.note, C.logNote);
    if (note) round.note = note;
    out.push(round);
  }
  // The newest rounds are kept, numbered as played.
  return out.slice(-C.log);
}

function readTeller(raw: unknown): TruthTeller | null {
  const o = obj(raw);
  if (!o || !Array.isArray(o.statements) || o.statements.length !== 3) return null;
  const teller = cleanGameLine(o.teller, C.teller);
  const statements = o.statements.map((s) => cleanGameLine(s, C.statement));
  const lie = wholeIn(o.lie, 0, 2);
  if (!teller || statements.some((s) => !s) || lie === null) return null;
  return { teller, statements: statements as [string, string, string], lie: lie as 0 | 1 | 2 };
}

function readBingo(raw: unknown): BingoRound | undefined {
  const o = obj(raw);
  if (!o || typeof o.roundId !== "string" || !/^[A-Za-z0-9]{8}$/.test(o.roundId)) return undefined;
  const size = o.size === 3 || o.size === 4 || o.size === 5 ? o.size : null;
  if (!size || !Array.isArray(o.words)) return undefined;
  const words = o.words
    .slice(0, C.bingoWords)
    .map((w) => cleanGameLine(w, C.bingoWord))
    .filter(Boolean);
  const free = o.free === true && size === 5;
  if (words.length < size * size - (free ? 1 : 0)) return undefined;
  const called: number[] = [];
  for (const c of Array.isArray(o.called) ? o.called : []) {
    const i = wholeIn(c, 0, words.length - 1);
    if (i !== null && !called.includes(i)) called.push(i);
  }
  const round: BingoRound = {
    roundId: o.roundId,
    title: cleanGameLine(o.title, C.bingoTitle),
    words,
    size,
    free,
    called,
  };
  if (typeof o.list === "string" && /^[a-z]{1,20}$/.test(o.list)) round.list = o.list;
  return round;
}

function readEscape(raw: unknown): EscapeRun | undefined {
  const o = obj(raw);
  if (!o || typeof o.chainId !== "string" || !/^[a-z0-9-]{1,40}$/.test(o.chainId)) return undefined;
  const players = wholeIn(o.players, 2, 8);
  const minutes = wholeIn(o.minutes, 1, 120);
  if (players === null || minutes === null || !isTime(o.startedAt)) return undefined;
  const hints: Record<string, number> = {};
  const h = obj(o.hints) ?? {};
  for (const [lock, n] of Object.entries(h)) {
    const v = wholeIn(n, 0, C.escapeHints);
    if (/^[a-z0-9-]{1,40}$/.test(lock) && v !== null) hints[lock] = v;
  }
  const run: EscapeRun = { chainId: o.chainId, players, minutes, startedAt: o.startedAt, hints };
  if (isTime(o.finishedAt)) {
    run.finishedAt = o.finishedAt;
    const opened = wholeIn(o.opened, 0, 4);
    if (opened !== null) run.opened = opened;
    if (typeof o.resultId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o.resultId)) {
      run.resultId = o.resultId;
    }
  }
  return run;
}

/**
 * A stored session made safe to read, or null when it isn't one: an
 * unknown game, an activity not in the catalog, or a game that isn't that
 * activity's. Lists are cut to their caps, texts cleaned, scores kept in
 * step with the players.
 */
export function normalizeGameSession(raw: unknown): GameSession | null {
  const o = obj(raw);
  if (!o || !isIcebreakerGame(o.game) || !isIcebreakerId(o.activityId)) return null;
  if (PLAYABLE[o.activityId] !== o.game) return null;

  const players: string[] = [];
  for (const p of Array.isArray(o.players) ? o.players : []) {
    if (players.length >= C.players) break;
    const name = cleanGameLine(p, C.player);
    if (name && !players.some((x) => x.toLowerCase() === name.toLowerCase())) players.push(name);
  }
  const rawScores = Array.isArray(o.scores) ? o.scores : [];
  const scores = players.map((_, i) => wholeIn(rawScores[i], 0, C.score) ?? 0);

  const bag: string[] = [];
  for (const k of Array.isArray(o.bag) ? o.bag : []) {
    if (bag.length >= C.bag) break;
    if (typeof k === "string" && k && k.length <= C.bagItem) bag.push(k);
  }

  const session: GameSession = {
    game: o.game,
    activityId: o.activityId,
    players,
    scores,
    turn: wholeIn(o.turn, 0, 10_000) ?? 0,
    log: readLog(o.log),
    bag,
  };
  if (isTime(o.startedAt)) session.startedAt = o.startedAt;
  if (session.startedAt && (o.mode === "one-screen" || o.mode === "live")) session.mode = o.mode;
  if (Array.isArray(o.truths)) {
    session.truths = o.truths
      .map(readTeller)
      .filter((t): t is TruthTeller => t !== null)
      .slice(0, C.truths);
  }
  const bingo = readBingo(o.bingo);
  if (bingo) session.bingo = bingo;
  const escape = readEscape(o.escape);
  if (escape) session.escape = escape;
  if ((DRAW_TURN_SECONDS as readonly unknown[]).includes(o.turnSeconds)) {
    session.turnSeconds = o.turnSeconds as DrawTurnSeconds;
  }
  return session;
}

/** The session with one more round in its log (the oldest go past 30). */
export function withRound(
  session: GameSession,
  round: { prompt: string; totals?: readonly number[]; note?: string }
): GameSession {
  const n = (session.log.at(-1)?.n ?? 0) + 1;
  const entry: GameLogRound = {
    n,
    prompt: cutText(cleanGameLine(round.prompt, Infinity), C.logPrompt),
    totals: (round.totals ?? [])
      .slice(0, C.logTotals)
      .map((t) => Math.max(0, Math.min(C.logTotal, Math.floor(Number.isFinite(t) ? t : 0)))),
  };
  const note = round.note ? cleanGameLine(round.note, C.logNote) : "";
  if (note) entry.note = note;
  return { ...session, log: [...session.log, entry].slice(-C.log) };
}
