/**
 * Quiz rooms (Quiz, Know Each Other's Guess the teammate, Ice Breaker's
 * games): the host puts a question on everyone's phone, each person picks
 * among its 2 to 6 options, and the host's browser scores the picks under
 * the name each person gave. The wire protocol, version 1.
 *
 *   host → everyone      "quiz:state"   Signed<QuizStateBody>  (throttled
 *                                       400 ms, 500 ms after a join, 30 s
 *                                       keepalive)
 *   participant → host   "quiz:answer"  QuizAnswerEnvelope     (encrypted
 *                                       to the host; re-sent unchanged
 *                                       until acknowledged)
 *   host → everyone      "quiz:kick"    Signed<RoomKickBody>
 *   host → everyone      "quiz:end"     Signed<RoomEndBody>
 *
 * Why a room kind of its own: a vote room promises totals only, a wall
 * post carries no name, and a show room takes nothing from anyone. A quiz
 * scores named picks, so it makes its own promises (QUIZ_ROOM_CONSENT_TEXT).
 *
 * Security model (RUNBOOK "Quiz rooms"):
 *  - the host signs every message with its room key; participants pin it
 *    through the link's `#k=` (`signed-room.ts`), so nobody else can show
 *    them a question, a reveal or a leaderboard, kick them or end the room;
 *  - an answer is a pick among the host's options and nothing else (display
 *    indexes, 1 to 6 whole numbers from 0 to 5). It is encrypted in the
 *    participant's browser to the host's ECDH key, bound to its sender and
 *    request id (`quizAnswerAad`), and padded to one size
 *    (`QUIZ_ROOM_LIMITS.answerBytes`), so other members see that someone
 *    answered, never what;
 *  - the sender's id is self-declared, so every answer also carries, inside
 *    the encryption, a secret only the sender's tab holds (`s`, kept for the
 *    tab's session). The host ties a member id to the first secret it sees
 *    and refuses that id's answers with any other ("not-yours"), so once
 *    someone has answered, nobody else can answer under their name;
 *  - a question in the state never carries its answer: the right answer
 *    travels only in the reveal, after the question has closed;
 *  - the state carries counts of who is here and who answered, never who;
 *    the leaderboard (names and points) shows only as the host's board mode
 *    allows: after each question ("each"), at the end ("end", the default)
 *    or never ("never");
 *  - nothing here is saved: a tool saves `QuizRoundResult` (quiz/result.ts),
 *    how many got each question right, with no names and no member ids.
 * What it doesn't cover: counts are per option, so in a small room they can
 * show who picked what (a poll's picks wait for QUIZ_POLL_MIN_ANSWERS
 * answers; the consent says so for graded questions); a leaderboard shows
 * who got a question right, by design; and the tie between an id and a
 * secret is made on first use, so someone who answers under a newcomer's id
 * before the newcomer does takes that id (the newcomer is told, and so is
 * the host).
 *
 * The question's timer rides in the state itself (`timer`, anchored with
 * `at`), so the quiz components turn the room-extras timer off: one timer
 * per room.
 *
 * Every reader treats its input as hostile: size first, then a strict
 * shape, rebuilt field by field, then the phase rules. Pure and
 * server-safe: no React, no browser globals, no AI.
 */

import { isWithinJsonSize } from "../sanitize";
import { isSenderSecret } from "../sender-tie";
import { readRoomTimer, type RoomTimer } from "../room-timer";
import { VISITOR_LIMITS, isVisitorMemberId, type VisitorTool } from "../visitor-rooms";
import {
  SIGNED_ROOM_VERSION,
  controlInput,
  headTuple,
  readSignedHead,
  type RoomEndBody,
  type RoomKickBody,
  type Signed,
  type SignedRoomHead,
} from "../signed-room";
import {
  B64URL_RE,
  IV_RE,
  KEY_RE,
  ROUND_ID_RE,
  b64urlChars,
  isCleanText,
  isCount,
  obj,
} from "../vote-room/wire";
import {
  QUIZ_BOARD_MODES,
  QUIZ_CAPS,
  QUIZ_ITEM_KINDS,
  QUIZ_POLL_MIN_ANSWERS,
  type QuizBoardMode,
  type QuizItemKind,
  type QuizPhase,
} from "@/lib/quiz/limits";

// ── Tools, events, limits ────────────────────────────────────────────

/**
 * The tools that run quiz rooms (their `VISITOR_ROOM_KIND` is "quiz"). The
 * lead's list (a hot line): a room tool added later joins it with its
 * migration.
 */
export const QUIZ_ROOM_TOOLS = [
  "know-each-other",
  "quiz",
  "icebreaker",
] as const satisfies readonly VisitorTool[];
export type QuizRoomTool = (typeof QUIZ_ROOM_TOOLS)[number];

export function isQuizRoomTool(v: unknown): v is QuizRoomTool {
  return typeof v === "string" && (QUIZ_ROOM_TOOLS as readonly string[]).includes(v);
}

export const QUIZ_ROOM_EVENTS = {
  state: "quiz:state",
  answer: "quiz:answer",
  kick: "quiz:kick",
  end: "quiz:end",
} as const;

export const QUIZ_SIGNING_DOMAIN = "agile-toolkit:quiz-room:v1";

export const QUIZ_ROOM_LIMITS = {
  /** The host takes an answer this long after the timer reaches zero (the network's share). */
  graceMs: 1_500,
  /** Rows on the leaderboard: two per seat, so people who rejoin from a new tab still have one. */
  maxPlayers: VISITOR_LIMITS.maxMembers * 2,
  /** Every answer's plaintext is padded to this many UTF-8 bytes. */
  answerBytes: 256,
  /** Request ids the host acknowledges in one state. */
  maxAcks: 64,
  /** Refused request ids (with why) in one state. */
  maxNacks: 32,
  /** Answers whose ids the host remembers, to apply each once. */
  recentRing: 512,
  /** Largest quiz message accepted or sent, in JSON characters. */
  maxStateChars: 16_000,
  /** Shortest gap between two states from the host. */
  stateThrottleMs: 400,
} as const;

/** A name on the leaderboard: a presence name, with " (2)" … when it's taken (score.ts `boardName`). */
export const QUIZ_BOARD_NAME_MAX = VISITOR_LIMITS.maxNameChars + 5;

/** The most points one game can give one player (every question fully right and fast). */
export const QUIZ_MAX_POINTS = QUIZ_CAPS.gameItems * 1_500;

// ── Shapes ───────────────────────────────────────────────────────────

/** A question as the room shows it: its options in display order, never its answer. */
export interface QuizQuestionWire {
  /** nanoid(12), made by the host for this game's question (not the quiz's own id). */
  id: string;
  /** 1-based. */
  n: number;
  of: number;
  kind: QuizItemKind;
  prompt: string;
  /** Display order. */
  options: string[];
  /** Multi only: the most options a player may pick. */
  pickMax?: number;
}

/** A question's answer and totals, once the host reveals it. */
export interface QuizRevealWire {
  /** Display indexes: the right options lowest first; order: the right order; poll: []. */
  correct: number[];
  /**
   * Per display option: how many picked it; order: how many put it in its
   * right place. Null only for a poll with fewer than QUIZ_POLL_MIN_ANSWERS
   * answers.
   */
  counts: number[] | null;
  answered: number;
  /** Fully right (0 for a poll). */
  right: number;
  /** The question's explanation, the host's own text. */
  explain?: string;
}

/** One row of the leaderboard. */
export interface QuizBoardRow {
  /** The player's member id. */
  id: string;
  name: string;
  points: number;
  /** Points from the last revealed question. */
  gain: number;
  /** 1-based; players level on points and right answers share one. */
  rank: number;
}

/** The game as the room shows it. */
export interface QuizGameWire {
  /** nanoid(12), new every game (not the tool's own id). */
  id: string;
  title: string;
  /** Questions in the game. */
  of: number;
  /** Faster answers score more. */
  speed: boolean;
  board: QuizBoardMode;
}

/** Why the host refused an answer. */
export type QuizRefusal =
  | "closed"
  | "late"
  | "already"
  | "bad-answer"
  | "not-yours"
  | "not-admitted"
  | "full";

export const QUIZ_REFUSALS = [
  "closed",
  "late",
  "already",
  "bad-answer",
  "not-yours",
  "not-admitted",
  "full",
] as const satisfies readonly QuizRefusal[];

export interface QuizStateBody extends SignedRoomHead {
  tool: QuizRoomTool;
  /** The host's clock when it sent this (epoch ms): anchors the timer (`anchorRoomTimer`). */
  at: number;
  /** The game being played; null before the host starts one. */
  game: QuizGameWire | null;
  phase: QuizPhase;
  /** In "question", "closed" and "reveal" only. It never carries the answer. */
  question: QuizQuestionWire | null;
  /** In "question" only, for a question with a time limit; on the host's clock at `at`. */
  timer: RoomTimer | null;
  /** Players here now (the host not counted). Counts only, never who. */
  here: number;
  /** Answers to the question on screen. */
  answered: number;
  /** In "reveal" only. */
  reveal: QuizRevealWire | null;
  /** "each": in "board" and "done"; "end": in "done" only; "never": never. At most `maxPlayers`. */
  board: QuizBoardRow[] | null;
  /** Request ids the host applied, oldest first. */
  acks: string[];
  /** Request ids the host refused, with why. */
  nacks: { iid: string; why: QuizRefusal }[];
}

export type QuizStateMessage = Signed<QuizStateBody>;

/** What a participant sends, inside the encryption: a pick for question `q`. */
export interface QuizAnswerIntent {
  t: "answer";
  /** The question's wire id. */
  q: string;
  /** Display indexes; for an order question, in the player's order. */
  pick: number[];
}

/** One answer, encrypted to the host's ECDH key. Its size says nothing of the pick. */
export interface QuizAnswerEnvelope {
  v: typeof SIGNED_ROOM_VERSION;
  /** The sender's presence key. */
  by: string;
  /** Request id, nanoid(12): the host acknowledges it in `acks`. */
  iid: string;
  /** The sender's ephemeral ECDH public key (87 characters). */
  epk: string;
  /** AES-GCM nonce (16 characters). */
  iv: string;
  /** AES-GCM ciphertext plus tag of the padded answer. */
  ct: string;
}

// ── Where a board shows ──────────────────────────────────────────────

/** Whether the state carries the leaderboard in `phase` under `mode`. */
export function boardShows(mode: QuizBoardMode, phase: QuizPhase): boolean {
  if (mode === "never") return false;
  if (mode === "end") return phase === "done";
  return phase === "board" || phase === "done";
}

/** Whether the state carries the question in `phase`. */
export function questionShows(phase: QuizPhase): boolean {
  return phase === "question" || phase === "closed" || phase === "reveal";
}

// ── Signing ──────────────────────────────────────────────────────────

function gameTuple(g: QuizGameWire | null): unknown {
  return g === null ? null : [g.id, g.title, g.of, g.speed, g.board];
}

function questionTuple(q: QuizQuestionWire | null): unknown {
  return q === null ? null : [q.id, q.n, q.of, q.kind, q.prompt, q.options, q.pickMax ?? null];
}

function timerTuple(t: RoomTimer | null): unknown {
  return t === null ? null : [t.endsAt, t.pausedSeconds, t.totalSeconds, t.label, t.autoReveal];
}

function revealTuple(r: QuizRevealWire | null): unknown {
  return r === null ? null : [r.correct, r.counts, r.answered, r.right, r.explain ?? null];
}

function boardTuple(rows: QuizBoardRow[] | null): unknown {
  return rows === null ? null : rows.map((r) => [r.id, r.name, r.points, r.gain, r.rank]);
}

/**
 * The text the host signs for a state: the domain, the event, the head,
 * then every field in a fixed order, so a signature never depends on key
 * order and can't pass for another room kind's or event's.
 */
export function quizStateInput(body: QuizStateBody): string {
  return JSON.stringify([
    QUIZ_SIGNING_DOMAIN,
    QUIZ_ROOM_EVENTS.state,
    ...headTuple(body),
    body.at,
    gameTuple(body.game),
    body.phase,
    questionTuple(body.question),
    timerTuple(body.timer),
    body.here,
    body.answered,
    revealTuple(body.reveal),
    boardTuple(body.board),
    body.acks,
    body.nacks.map((n) => [n.iid, n.why]),
  ]);
}

/** The text the host signs for a kick or an end. */
export function quizControlInput(event: string, body: RoomKickBody | RoomEndBody): string {
  return controlInput(QUIZ_SIGNING_DOMAIN, event, body);
}

/** The AAD every answer is sealed under: it can't be replayed under another sender or id. */
export function quizAnswerAad(by: string, iid: string): string {
  return `agile-toolkit:quiz-answer:v1|${by}|${iid}`;
}

// ── Answers: padding and reading ─────────────────────────────────────

const utf8Length = (s: string) => new TextEncoder().encode(s).length;

/** The most options a question has, so the highest index a pick can name is one less. */
const MAX_OPTION_INDEX = QUIZ_CAPS.maxOptions - 1;

/** A pick as an answer may carry it: 1 to 6 whole numbers from 0 to 5, none twice. */
export function isQuizPick(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= QUIZ_CAPS.maxOptions &&
    v.every((d) => Number.isInteger(d) && d >= 0 && d <= MAX_OPTION_INDEX) &&
    new Set(v).size === v.length
  );
}

/**
 * The answer as it is sealed: its JSON with the sender's tab secret as `s`,
 * padded with spaces to exactly `QUIZ_ROOM_LIMITS.answerBytes` UTF-8 bytes,
 * so every answer is the same size. Null when the secret or the pick is
 * malformed (a well-formed answer always fits).
 */
export function padQuizAnswer(intent: QuizAnswerIntent, secret: string): string | null {
  if (!isSenderSecret(secret)) return null;
  if (intent.t !== "answer" || !ROUND_ID_RE.test(intent.q) || !isQuizPick(intent.pick)) {
    return null;
  }
  const json = JSON.stringify({ t: "answer", q: intent.q, pick: intent.pick, s: secret });
  const len = utf8Length(json);
  if (len > QUIZ_ROOM_LIMITS.answerBytes) return null;
  return json + " ".repeat(QUIZ_ROOM_LIMITS.answerBytes - len);
}

/** The exact ciphertext length (base64url) of every answer: the padded bytes plus the tag. */
export function quizAnswerCiphertextChars(): number {
  return b64urlChars(QUIZ_ROOM_LIMITS.answerBytes + 16);
}

/** An answer's envelope, or null. Its contents are read after decryption (`readSealedQuizAnswer`). */
export function readQuizAnswerEnvelope(raw: unknown): QuizAnswerEnvelope | null {
  if (!isWithinJsonSize(raw, 1_000)) return null;
  const m = obj(raw);
  if (!m || m.v !== SIGNED_ROOM_VERSION || !isVisitorMemberId(m.by)) return null;
  if (typeof m.iid !== "string" || !ROUND_ID_RE.test(m.iid)) return null;
  if (typeof m.epk !== "string" || !KEY_RE.test(m.epk)) return null;
  if (typeof m.iv !== "string" || !IV_RE.test(m.iv)) return null;
  if (
    typeof m.ct !== "string" ||
    m.ct.length !== quizAnswerCiphertextChars() ||
    !B64URL_RE.test(m.ct)
  ) {
    return null;
  }
  return { v: SIGNED_ROOM_VERSION, by: m.by, iid: m.iid, epk: m.epk, iv: m.iv, ct: m.ct };
}

/**
 * A decrypted answer and the sender's tab secret inside it, or null: not
 * the padded size, not JSON, not exactly an answer's shape, or without a
 * well-formed secret. Whether the pick fits the question is the host's
 * check (`bad-answer`).
 */
export function readSealedQuizAnswer(
  plain: string
): { intent: QuizAnswerIntent; secret: string } | null {
  if (typeof plain !== "string" || utf8Length(plain) !== QUIZ_ROOM_LIMITS.answerBytes) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(plain);
  } catch {
    return null;
  }
  const m = obj(raw);
  if (!m || m.t !== "answer" || !isSenderSecret(m.s)) return null;
  if (typeof m.q !== "string" || !ROUND_ID_RE.test(m.q) || !isQuizPick(m.pick)) return null;
  if (Object.keys(m).some((k) => k !== "t" && k !== "q" && k !== "pick" && k !== "s")) return null;
  return { intent: { t: "answer", q: m.q, pick: [...m.pick] }, secret: m.s };
}

// ── States ───────────────────────────────────────────────────────────

const isKind = (v: unknown): v is QuizItemKind =>
  typeof v === "string" && (QUIZ_ITEM_KINDS as readonly string[]).includes(v);

const isBoardMode = (v: unknown): v is QuizBoardMode =>
  typeof v === "string" && (QUIZ_BOARD_MODES as readonly string[]).includes(v);

const PHASES: readonly QuizPhase[] = ["lobby", "question", "closed", "reveal", "board", "done"];
const isPhase = (v: unknown): v is QuizPhase =>
  typeof v === "string" && (PHASES as readonly string[]).includes(v);

const isWhole = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function readGame(raw: unknown): QuizGameWire | null {
  const g = obj(raw);
  if (!g || typeof g.id !== "string" || !ROUND_ID_RE.test(g.id)) return null;
  if (!isCleanText(g.title, QUIZ_CAPS.title)) return null;
  if (!isWhole(g.of, 1, QUIZ_CAPS.gameItems)) return null;
  if (typeof g.speed !== "boolean" || !isBoardMode(g.board)) return null;
  return { id: g.id, title: g.title, of: g.of, speed: g.speed, board: g.board };
}

function readQuestion(raw: unknown, of: number): QuizQuestionWire | null {
  const q = obj(raw);
  if (!q || typeof q.id !== "string" || !ROUND_ID_RE.test(q.id)) return null;
  if (!isWhole(q.n, 1, of) || q.of !== of || !isKind(q.kind)) return null;
  if (!isCleanText(q.prompt, QUIZ_CAPS.prompt)) return null;
  if (
    !Array.isArray(q.options) ||
    q.options.length < QUIZ_CAPS.minOptions ||
    q.options.length > QUIZ_CAPS.maxOptions
  ) {
    return null;
  }
  const options: string[] = [];
  for (const o of q.options) {
    if (!isCleanText(o, QUIZ_CAPS.option)) return null;
    options.push(o);
  }
  if (q.kind === "truefalse" && options.length !== 2) return null;
  const question: QuizQuestionWire = {
    id: q.id,
    n: q.n,
    of,
    kind: q.kind,
    prompt: q.prompt,
    options,
  };
  if (q.kind === "multi") {
    if (!isWhole(q.pickMax, 1, options.length - 1)) return null;
    question.pickMax = q.pickMax;
  } else if (q.pickMax !== undefined) {
    return null;
  }
  return question;
}

/** The right answer, valid for the question's kind: the reveal's `correct`. */
function isCorrectFor(q: QuizQuestionWire, correct: unknown): correct is number[] {
  const n = q.options.length;
  if (!Array.isArray(correct)) return false;
  if (q.kind === "poll") return correct.length === 0;
  if (!correct.every((d) => isWhole(d, 0, n - 1))) return false;
  if (new Set(correct).size !== correct.length) return false;
  if (q.kind === "order") return correct.length === n;
  const sorted = correct.every((d, i) => i === 0 || (correct[i - 1] as number) < d);
  if (!sorted) return false;
  if (q.kind === "multi") return correct.length >= 1 && correct.length <= n - 1;
  return correct.length === 1;
}

function readReveal(raw: unknown, q: QuizQuestionWire): QuizRevealWire | null {
  const r = obj(raw);
  if (!r || !isCorrectFor(q, r.correct)) return null;
  const max = QUIZ_ROOM_LIMITS.maxPlayers;
  if (!isCount(r.answered, max) || !isCount(r.right, r.answered)) return null;
  if (q.kind === "poll" && r.right !== 0) return null;
  let counts: number[] | null = null;
  if (r.counts === null) {
    // Withheld only for a small poll.
    if (q.kind !== "poll" || r.answered >= QUIZ_POLL_MIN_ANSWERS) return null;
  } else {
    if (!Array.isArray(r.counts) || r.counts.length !== q.options.length) return null;
    counts = [];
    for (const c of r.counts) {
      if (!isCount(c, r.answered)) return null;
      counts.push(c);
    }
  }
  const reveal: QuizRevealWire = {
    correct: [...r.correct],
    counts,
    answered: r.answered,
    right: r.right,
  };
  if (r.explain !== undefined) {
    if (!isCleanText(r.explain, QUIZ_CAPS.explain)) return null;
    reveal.explain = r.explain;
  }
  return reveal;
}

function readBoard(raw: unknown): QuizBoardRow[] | null {
  if (!Array.isArray(raw) || raw.length > QUIZ_ROOM_LIMITS.maxPlayers) return null;
  const ids = new Set<string>();
  const rows: QuizBoardRow[] = [];
  for (const rawRow of raw) {
    const r = obj(rawRow);
    if (!r || !isVisitorMemberId(r.id) || ids.has(r.id)) return null;
    if (!isCleanText(r.name, QUIZ_BOARD_NAME_MAX)) return null;
    if (!isCount(r.points, QUIZ_MAX_POINTS) || !isCount(r.gain, 1_500)) return null;
    if (!isWhole(r.rank, 1, QUIZ_ROOM_LIMITS.maxPlayers)) return null;
    ids.add(r.id);
    rows.push({ id: r.id, name: r.name, points: r.points, gain: r.gain, rank: r.rank });
  }
  return rows;
}

/**
 * A host state for this page's `tool`, or null. Checks size, the signed
 * head's shape, every field and the phase rules: a question only in
 * question, closed and reveal; a reveal only in reveal; a timer only in
 * question; a board only as the board mode allows; counts as long as the
 * options, null only for a small poll; a right answer valid for the kind.
 * Whether the signature is the pinned host's is the hook's call.
 */
export function readQuizState(raw: unknown, tool: QuizRoomTool): QuizStateMessage | null {
  if (!isWithinJsonSize(raw, QUIZ_ROOM_LIMITS.maxStateChars)) return null;
  const m = obj(raw);
  if (!m || !isQuizRoomTool(tool)) return null;
  const head = readSignedHead(m, tool);
  if (!head) return null;
  if (typeof m.at !== "number" || !Number.isFinite(m.at) || m.at <= 0) return null;
  if (!isPhase(m.phase)) return null;
  const phase = m.phase;

  let game: QuizGameWire | null = null;
  if (m.game !== null) {
    game = readGame(m.game);
    if (!game) return null;
  } else if (phase !== "lobby") {
    return null;
  }

  let question: QuizQuestionWire | null = null;
  if (questionShows(phase)) {
    if (!game) return null;
    question = readQuestion(m.question, game.of);
    if (!question) return null;
  } else if (m.question !== null) {
    return null;
  }

  let timer: RoomTimer | null = null;
  if (m.timer !== null) {
    if (phase !== "question") return null;
    timer = readRoomTimer(m.timer, m.at);
    if (!timer) return null;
  }

  const max = QUIZ_ROOM_LIMITS.maxPlayers;
  if (!isCount(m.here, max) || !isCount(m.answered, max)) return null;

  let reveal: QuizRevealWire | null = null;
  if (phase === "reveal") {
    if (!question) return null;
    reveal = readReveal(m.reveal, question);
    if (!reveal) return null;
  } else if (m.reveal !== null) {
    return null;
  }

  let board: QuizBoardRow[] | null = null;
  if (game && boardShows(game.board, phase)) {
    board = readBoard(m.board);
    if (!board) return null;
  } else if (m.board !== null) {
    return null;
  }

  if (!Array.isArray(m.acks) || m.acks.length > QUIZ_ROOM_LIMITS.maxAcks) return null;
  const acks: string[] = [];
  for (const a of m.acks) {
    if (typeof a !== "string" || !ROUND_ID_RE.test(a)) return null;
    acks.push(a);
  }
  if (!Array.isArray(m.nacks) || m.nacks.length > QUIZ_ROOM_LIMITS.maxNacks) return null;
  const nacks: { iid: string; why: QuizRefusal }[] = [];
  for (const rawNack of m.nacks) {
    const n = obj(rawNack);
    if (!n || typeof n.iid !== "string" || !ROUND_ID_RE.test(n.iid)) return null;
    if (!(QUIZ_REFUSALS as readonly unknown[]).includes(n.why)) return null;
    nacks.push({ iid: n.iid, why: n.why as QuizRefusal });
  }

  return {
    ...head,
    tool,
    at: m.at,
    game,
    phase,
    question,
    timer,
    here: m.here,
    answered: m.answered,
    reveal,
    board,
    acks,
    nacks,
  };
}
