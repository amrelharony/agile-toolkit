/**
 * Quiz rooms: the host's model of the game, and the rules every answer
 * meets. Pure: every function returns the next quiz and never mutates its
 * input (a refused move returns the same object), so the room hook keeps
 * the quiz in a ref and the tests can drive it without a channel.
 *
 * The game, step by step:
 *  - `startGame` takes a snapshot of the tool's game (its texts made safe
 *    to share, a question whose text has nothing left dropped) with fresh
 *    wire ids, and opens its first question; scores start from nothing;
 *  - `openQuestion` opens the next one (after a reveal or the leaderboard),
 *    with a timer when the question has a time limit;
 *  - `closeQuestion` stops taking answers; `revealQuestion` closes it if
 *    needed, scores every pick (`scoreAnswer`), sets each player's `gain`,
 *    and keeps the question's totals in bank order for the result;
 *  - `skipQuestion` moves on with no scores (the result says "skipped");
 *  - `openBoard` shows the leaderboard after a reveal, only in "each" mode;
 *  - `finishGame` ends the game (an open question counts as skipped).
 * A game that ends (finished, or skipped past its last question) keeps when
 * it ended, so a result saved later still carries the time it was played.
 *
 * Rules for an answer (`applyAnswer`), in order:
 *  1. the sender must not have been removed, and must hold a seat;
 *  2. the same sender's request id is applied once (a resend changes
 *     nothing; the hook sends the acks again);
 *  3. the secret inside the answer (its tab's) must be the one the host
 *     first saw from that id: the first answer ties the id to it, and an
 *     answer under that id with another secret is refused as "not-yours"
 *     (the id-grab: the room tells its victim);
 *  4. it must name the question open now: another id, or a question that
 *     isn't open, is "closed"; past the timer's end plus `graceMs` it is
 *     "late";
 *  5. the first answer to a question is final ("already" for a second);
 *  6. the pick must fit the question ("bad-answer");
 *  7. a new player once `maxPlayers` rows exist is "full".
 * Elapsed time is the host's own: from its open to its receipt.
 *
 * A player's row starts with their first answer, named from presence
 * (`cleanName`, then `boardName` so no two rows share a name). Kicking
 * someone takes their row away; their id stays tied. Who picked what lives
 * here only, in the host's memory: `quizView` shares counts and the board,
 * and `quizResult` keeps no name and no member id.
 */

import { cleanName, shareableText } from "../sanitize";
import { sealOf, tieSender } from "../sender-tie";
import { addRoomTimerSeconds, startRoomTimer, type RoomTimer } from "../room-timer";
import type { SignedRoomHead } from "../signed-room";
import { VISITOR_LIMITS } from "../visitor-rooms";
import { ROUND_ID_RE } from "../vote-room/wire";
import {
  bankPick,
  displayAnswer,
  isValidPick,
  shownQuestion,
  type QuizGame,
  type QuizPlayQuestion,
} from "@/lib/quiz/game";
import { boardName, rankRows, scoreAnswer } from "@/lib/quiz/score";
import { QUIZ_CAPS, QUIZ_POLL_MIN_ANSWERS, type QuizPhase } from "@/lib/quiz/limits";
import type { QuizResultQuestion, QuizRoundResult } from "@/lib/quiz/result";
import {
  QUIZ_ROOM_LIMITS,
  boardShows,
  questionShows,
  type QuizAnswerIntent,
  type QuizBoardRow,
  type QuizRefusal,
  type QuizRevealWire,
  type QuizRoomTool,
  type QuizStateBody,
} from "./protocol";

// ── Shapes ───────────────────────────────────────────────────────────

/** Member ids the host ties to a tab's secret, at most (old ones are never dropped). */
export const QUIZ_MAX_SENDERS = 1_000;

/** A name for a player whose presence name can't be used. */
export const QUIZ_UNNAMED_PLAYER = "Player";

export interface HostPlayer {
  id: string;
  name: string;
  points: number;
  /** Questions fully right. */
  right: number;
  /** Points from the last revealed question. */
  gain: number;
}

export interface HostAnswer {
  /** Display indexes, as sent. */
  pick: readonly number[];
  /** From the question opening to the answer arriving, on the host's clock. */
  elapsedMs: number;
}

export interface HostQuiz {
  phase: QuizPhase;
  /** The game being played, its texts as the room sees them; null before one starts. */
  game: QuizGame | null;
  /** The game's wire id (nanoid(12)). */
  gameId: string | null;
  /** Each question's wire id, in play order. */
  questionIds: readonly string[];
  /** The question on screen, 0-based; -1 before the first. */
  index: number;
  /** When the question on screen opened, on the host's clock. */
  openedAt: number | null;
  timer: RoomTimer | null;
  /** Answers to the question on screen. In memory only. */
  answers: ReadonlyMap<string, HostAnswer>;
  /** The leaderboard's rows, in the order players first answered. */
  players: ReadonlyMap<string, HostPlayer>;
  reveal: QuizRevealWire | null;
  /** Every question played so far, in play order, its options and counts in bank order. */
  results: readonly QuizResultQuestion[];
  /** Recent `<sender>:<request id>` keys, oldest first. */
  recent: readonly string[];
  /** When the game ended (finished, or skipped past its last question), on the host's clock; null until then. */
  endedAt: number | null;
  /**
   * Member id → the seal of the tab secret its first answer carried. In
   * memory only; it lasts as long as the room, so an id can't be taken
   * over later.
   */
  senders?: ReadonlyMap<string, string>;
}

export interface QuizAnswerContext {
  by: string;
  iid: string;
  intent: QuizAnswerIntent;
  /** The secret inside the answer (its sender's tab's). */
  secret: string;
  /** The sender's presence name. */
  name: string | null;
  /** Epoch ms on the host's clock. */
  now: number;
  /** Members holding a seat now (the host included). */
  admitted: ReadonlySet<string>;
  /** Members the host removed. */
  removed?: ReadonlySet<string>;
}

export type QuizAnswerOutcome =
  | { quiz: HostQuiz; ack: string }
  | { quiz: HostQuiz; nack: { iid: string; why: QuizRefusal } }
  /** The same request again: nothing changes. */
  | { quiz: HostQuiz; duplicate: true };

export function emptyQuiz(): HostQuiz {
  return {
    phase: "lobby",
    game: null,
    gameId: null,
    questionIds: [],
    index: -1,
    openedAt: null,
    timer: null,
    answers: new Map(),
    players: new Map(),
    reveal: null,
    results: [],
    recent: [],
    endedAt: null,
  };
}

/** The question on screen, or null. */
export function currentQuestion(h: HostQuiz): QuizPlayQuestion | null {
  return h.game && h.index >= 0 ? (h.game.questions[h.index] ?? null) : null;
}

/** The question on screen's wire id, or null. */
export function currentQuestionId(h: HostQuiz): string | null {
  return h.index >= 0 ? (h.questionIds[h.index] ?? null) : null;
}

/** Whether another question follows the one on screen. */
export function hasNextQuestion(h: HostQuiz): boolean {
  return h.game !== null && h.index + 1 < h.game.questions.length;
}

// ── Starting ─────────────────────────────────────────────────────────

/** A question with its texts made safe to share, or null when its prompt or an option has none left. */
function shareQuestion(q: QuizPlayQuestion): QuizPlayQuestion | null {
  const prompt = shareableText(q.prompt, QUIZ_CAPS.prompt);
  const options = q.options.map((o) => shareableText(o, QUIZ_CAPS.option));
  if (!prompt || options.some((o) => !o)) return null;
  const explain = q.explain ? shareableText(q.explain, QUIZ_CAPS.explain) : "";
  const shared: QuizPlayQuestion = { ...q, prompt, options };
  if (explain) shared.explain = explain;
  else delete shared.explain;
  return shared;
}

/**
 * The game's snapshot for the room, its first question open: the texts the
 * room will see (one line each, hidden characters stripped, cut to the
 * caps), a question with nothing left in its prompt or an option dropped.
 * `ids` are the wire ids, one for the game and one per question (more are
 * ignored). Starts again from nothing after a finished game; refused (the
 * same quiz) mid-game, without a question, or with too few ids.
 */
export function startGame(
  h: HostQuiz,
  game: QuizGame,
  ids: { game: string; questions: readonly string[] },
  now: number
): HostQuiz {
  if (h.phase !== "lobby" && h.phase !== "done") return h;
  const questions = game.questions
    .slice(0, QUIZ_CAPS.gameItems)
    .map(shareQuestion)
    .filter((q): q is QuizPlayQuestion => q !== null);
  if (questions.length === 0) return h;
  if (!ROUND_ID_RE.test(ids.game)) return h;
  const qids = ids.questions.slice(0, questions.length);
  if (qids.length !== questions.length || !qids.every((id) => ROUND_ID_RE.test(id))) return h;
  if (new Set([ids.game, ...qids]).size !== qids.length + 1) return h;
  const title = shareableText(game.title, QUIZ_CAPS.title) || "Quiz";
  const started: HostQuiz = {
    ...emptyQuiz(),
    recent: h.recent,
    ...(h.senders ? { senders: h.senders } : {}),
    game: { ...game, title, questions },
    gameId: ids.game,
    questionIds: qids,
  };
  return openAt(started, 0, now);
}

function openAt(h: HostQuiz, index: number, now: number): HostQuiz {
  const q = h.game?.questions[index];
  if (!h.game || !q) return h;
  return {
    ...h,
    phase: "question",
    index,
    openedAt: now,
    timer: q.seconds > 0 ? startRoomTimer(q.seconds, now, { autoReveal: h.game.autoReveal }) : null,
    answers: new Map(),
    reveal: null,
  };
}

// ── Moving through the game ──────────────────────────────────────────

/** The next question, after a reveal or the leaderboard. Refused anywhere else, or after the last. */
export function openQuestion(h: HostQuiz, now: number): HostQuiz {
  if (h.phase !== "reveal" && h.phase !== "board") return h;
  if (!hasNextQuestion(h)) return h;
  return openAt(h, h.index + 1, now);
}

/** Stop taking answers to the question on screen. */
export function closeQuestion(h: HostQuiz): HostQuiz {
  if (h.phase !== "question") return h;
  return { ...h, phase: "closed", timer: null };
}

/** Players' gains back to nothing (a new question's reveal sets them again). */
function zeroGains(players: ReadonlyMap<string, HostPlayer>): Map<string, HostPlayer> {
  const out = new Map<string, HostPlayer>();
  players.forEach((p, id) => out.set(id, p.gain === 0 ? p : { ...p, gain: 0 }));
  return out;
}

/**
 * Show the answer: close the question if it's still open, score every
 * pick, set each player's gain, and keep the totals in bank order for the
 * result. A poll answered by fewer than QUIZ_POLL_MIN_ANSWERS shows and
 * keeps no counts.
 */
export function revealQuestion(h: HostQuiz): HostQuiz {
  if (h.phase !== "question" && h.phase !== "closed") return h;
  const q = currentQuestion(h);
  if (!h.game || !q) return h;
  const n = q.options.length;
  const correct = displayAnswer(q);
  const shownCounts = new Array<number>(n).fill(0);
  const players = zeroGains(h.players);
  let right = 0;
  h.answers.forEach((a, by) => {
    const bank = bankPick(q, a.pick);
    if (!bank) return;
    const s = scoreAnswer(q, bank, {
      speed: h.game!.speed,
      elapsedMs: a.elapsedMs,
      limitMs: q.seconds * 1000,
    });
    if (s.right) right++;
    if (q.kind === "order") {
      a.pick.forEach((d, place) => {
        if (correct[place] === d) shownCounts[d]++;
      });
    } else {
      a.pick.forEach((d) => shownCounts[d]++);
    }
    const p = players.get(by);
    if (p) {
      players.set(by, {
        ...p,
        points: p.points + s.points,
        right: p.right + (s.right ? 1 : 0),
        gain: s.points,
      });
    }
  });
  const answered = h.answers.size;
  const withheld = q.kind === "poll" && answered < QUIZ_POLL_MIN_ANSWERS;
  const bankCounts = new Array<number>(n).fill(0);
  q.order.forEach((b, d) => {
    bankCounts[b] = shownCounts[d];
  });
  const reveal: QuizRevealWire = {
    correct,
    counts: withheld ? null : shownCounts,
    answered,
    right,
    ...(q.explain ? { explain: q.explain } : {}),
  };
  const result: QuizResultQuestion = {
    prompt: q.prompt,
    kind: q.kind,
    options: [...q.options],
    answer: [...q.answer],
    answered,
    right,
    counts: withheld ? null : bankCounts,
  };
  return {
    ...h,
    phase: "reveal",
    timer: null,
    players,
    reveal,
    results: [...h.results, result],
  };
}

function skippedResult(h: HostQuiz): QuizResultQuestion | null {
  const q = currentQuestion(h);
  if (!q) return null;
  return {
    prompt: q.prompt,
    kind: q.kind,
    options: [...q.options],
    answer: [...q.answer],
    answered: h.answers.size,
    right: 0,
    counts: null,
    skipped: true,
  };
}

/**
 * Move past the question on screen with no scores: the next one opens, or
 * the game ends after the last. Only while it's open or closed (a revealed
 * question has its scores).
 */
export function skipQuestion(h: HostQuiz, now: number): HostQuiz {
  if (h.phase !== "question" && h.phase !== "closed") return h;
  const skipped = skippedResult(h);
  if (!skipped) return h;
  const next: HostQuiz = {
    ...h,
    timer: null,
    players: zeroGains(h.players),
    reveal: null,
    results: [...h.results, skipped],
  };
  if (!hasNextQuestion(h)) return { ...next, phase: "done", answers: new Map(), endedAt: now };
  return openAt(next, h.index + 1, now);
}

/** The leaderboard after a reveal: only when the game shows it after each question. */
export function openBoard(h: HostQuiz): HostQuiz {
  if (h.phase !== "reveal" || h.game?.board !== "each") return h;
  return { ...h, phase: "board" };
}

/** End the game at `now`: a question still open or closed counts as skipped. */
export function finishGame(h: HostQuiz, now: number): HostQuiz {
  if (!h.game || h.phase === "done" || h.phase === "lobby") return h;
  const skipped = h.phase === "question" || h.phase === "closed" ? skippedResult(h) : null;
  return {
    ...h,
    phase: "done",
    timer: null,
    reveal: null,
    answers: new Map(),
    endedAt: now,
    ...(skipped ? { results: [...h.results, skipped], players: zeroGains(h.players) } : {}),
  };
}

/** More time on the question on screen; refused without a time limit, or once it's closed. */
export function addSeconds(h: HostQuiz, seconds: number, now: number): HostQuiz {
  if (h.phase !== "question" || !h.timer) return h;
  const timer = addRoomTimerSeconds(h.timer, seconds, now);
  return timer === h.timer ? h : { ...h, timer };
}

/** The question's time is up: past its end plus the grace. The hook closes it then. */
export function timeIsUp(h: HostQuiz, now: number): boolean {
  return (
    h.phase === "question" &&
    h.timer !== null &&
    h.timer.endsAt !== null &&
    now > h.timer.endsAt + QUIZ_ROOM_LIMITS.graceMs
  );
}

// ── Answers and players ──────────────────────────────────────────────

/** Apply one participant's answer. Never mutates `h`. */
export function applyAnswer(h: HostQuiz, ctx: QuizAnswerContext): QuizAnswerOutcome {
  const { by, iid, intent } = ctx;
  const nack = (quiz: HostQuiz, why: QuizRefusal): QuizAnswerOutcome => ({
    quiz,
    nack: { iid, why },
  });
  if (ctx.removed?.has(by) || !ctx.admitted.has(by)) return nack(h, "not-admitted");
  const key = `${by}:${iid}`;
  if (h.recent.includes(key)) return { quiz: h, duplicate: true };
  // `by` is self-declared: the id's first answer ties it to its tab's
  // secret, and an answer under that id with another secret is someone
  // else's (`sender-tie.ts`, shared with the vote and wall rooms).
  const tie = tieSender(h.senders, by, sealOf(ctx.secret), QUIZ_MAX_SENDERS);
  if (!tie.ok) return nack(h, tie.why === "full" ? "full" : "not-yours");
  const seen: HostQuiz = {
    ...h,
    recent: [...h.recent, key].slice(-QUIZ_ROOM_LIMITS.recentRing),
    senders: tie.senders,
  };

  const q = currentQuestion(h);
  const qid = currentQuestionId(h);
  if (h.phase !== "question" || !q || intent.q !== qid) {
    // An answer to the question on screen that missed its time is late; anything else is closed.
    return nack(seen, intent.q === qid && h.phase !== "question" ? "late" : "closed");
  }
  if (timeIsUp(h, ctx.now)) return nack(seen, "late");
  if (h.answers.has(by)) return nack(seen, "already");
  if (!isValidPick(q, intent.pick)) return nack(seen, "bad-answer");

  let players = h.players;
  if (!players.has(by)) {
    if (players.size >= QUIZ_ROOM_LIMITS.maxPlayers) return nack(seen, "full");
    const base = cleanName(ctx.name, VISITOR_LIMITS.maxNameChars) ?? QUIZ_UNNAMED_PLAYER;
    const taken = Array.from(players.values(), (p) => p.name);
    players = new Map(players).set(by, {
      id: by,
      name: boardName(base, taken),
      points: 0,
      right: 0,
      gain: 0,
    });
  }
  const answers = new Map(h.answers).set(by, {
    pick: [...intent.pick],
    elapsedMs: Math.max(0, ctx.now - (h.openedAt ?? ctx.now)),
  });
  return { quiz: { ...seen, answers, players }, ack: iid };
}

/** Take a removed player off the board and out of the question on screen. Their id stays tied. */
export function dropPlayer(h: HostQuiz, id: string): HostQuiz {
  if (!h.players.has(id) && !h.answers.has(id)) return h;
  const players = new Map(h.players);
  players.delete(id);
  const answers = new Map(h.answers);
  answers.delete(id);
  return { ...h, players, answers };
}

// ── What the room sees, and what a tool may keep ─────────────────────

/** The leaderboard, best first (`rankRows`), at most `maxPlayers` rows. */
export function boardRows(h: HostQuiz): QuizBoardRow[] {
  return rankRows(Array.from(h.players.values()))
    .slice(0, QUIZ_ROOM_LIMITS.maxPlayers)
    .map((p) => ({ id: p.id, name: p.name, points: p.points, gain: p.gain, rank: p.rank }));
}

/** The members who answered the question on screen (the host's screen ticks them; never sent). */
export function answeredIds(h: HostQuiz): ReadonlySet<string> {
  return new Set(h.answers.keys());
}

/** The part of a state `quizView` makes: everything but the head, `at` and the acks. */
export type QuizViewBody = Omit<QuizStateBody, keyof SignedRoomHead | "at" | "acks" | "nacks">;

/**
 * The state's own part, as the room may see it (the hook adds the head,
 * `at` and the acks): the game, the phase, the question without its
 * answer, the timer, how many are `here` and how many answered, the reveal
 * and the board where the phase and board mode allow them.
 */
export function quizView(h: HostQuiz, here: number): QuizViewBody {
  const game = h.game;
  const q = currentQuestion(h);
  const qid = currentQuestionId(h);
  const showQuestion = questionShows(h.phase) && game !== null && q !== null && qid !== null;
  const shown = showQuestion ? shownQuestion(q, h.index + 1, game.questions.length) : null;
  return {
    game:
      game && h.gameId
        ? {
            id: h.gameId,
            title: game.title,
            of: game.questions.length,
            speed: game.speed,
            board: game.board,
          }
        : null,
    phase: h.phase,
    question: shown ? { ...shown, id: qid as string } : null,
    timer: h.phase === "question" ? h.timer : null,
    here: Math.max(0, Math.min(QUIZ_ROOM_LIMITS.maxPlayers, Math.floor(here))),
    answered: showQuestion ? Math.min(h.answers.size, QUIZ_ROOM_LIMITS.maxPlayers) : 0,
    reveal: h.phase === "reveal" ? h.reveal : null,
    board: game && boardShows(game.board, h.phase) ? boardRows(h) : null,
  };
}

/**
 * The game's result for the tool to save: per question played, how many
 * answered and got it right, and the counts in bank order. No names and no
 * member ids. Null before any question was played. Its `closedAt` is when
 * the game ended; `fallbackAt` (ISO) stands in only for a game that hasn't
 * (a room that closed mid-game, say).
 */
export function quizResult(
  h: HostQuiz,
  tool: QuizRoomTool,
  fallbackAt: string
): QuizRoundResult | null {
  if (!h.game || h.results.length === 0) return null;
  return {
    gameId: h.game.id,
    tool,
    title: h.game.title,
    closedAt: h.endedAt !== null ? new Date(h.endedAt).toISOString() : fallbackAt,
    players: h.players.size,
    questions: h.results.map((r) => ({
      ...r,
      options: [...r.options],
      answer: [...r.answer],
      counts: r.counts ? [...r.counts] : null,
    })),
  };
}
