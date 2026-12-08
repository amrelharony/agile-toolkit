/**
 * Quiz's team results: a live game's result (`QuizRoundResult`, from the
 * base's room) or a game played together on one screen, as a `QuizRun`;
 * the teams a one-screen game keeps score for; and the questions most of
 * the team missed, to practise again.
 *
 * A run holds counts only: per question its prompt, topic, how many
 * answered and how many got it right, and for the whole run how many
 * played (live) or how many teams (one screen). Never a player's or a
 * team's name, a pick or an option. Polls have no right answer, so a run
 * leaves them out (they play only live).
 *
 * Pure and server-safe: no React, no store, no zod.
 */

import type { QuizRun, QuizRunQuestion } from "@/lib/stores/workspace-types";
import { lineKey } from "@/lib/quiz/bank";
import { QUIZ_CAPS, type QuizItemKind } from "@/lib/quiz/limits";
import type { PracticeState } from "@/lib/quiz/practice";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { QUIZ_POINTS } from "@/lib/quiz/score";
import { cleanName } from "@/lib/realtime/sanitize";
import { cutText } from "@/lib/utils/cut-text";
import {
  QUIZ_RUN_COUNT_MAX,
  QUIZ_RUN_GUIDE_REF_MAX,
  QUIZ_RUN_PLAYERS_MAX,
  type RunQuestionMeta,
} from "./runs";

/** The fewest playable questions a live quiz runs with. */
export const LIVE_MIN_QUESTIONS = 3;

/** Why a quiz or set can't go live: `blockedReason` below `LIVE_MIN_QUESTIONS`. */
export const LIVE_TOO_FEW = "A live quiz needs at least 3 checked questions.";

/** Why nothing was saved when only polls were played. */
export const ONLY_POLLS_PLAYED = "Only polls were played, so there are no scores to save.";

/**
 * The points a team gets for each question it got right on one screen: the
 * engine's own for a right answer (`QUIZ_POINTS.base`), so the board counts
 * on the same scale as the runner's "Right. Plus 1,000 points." above it.
 */
export const TEAM_POINTS = QUIZ_POINTS.base;

/** How many teams a one-screen game keeps score for. */
export const SCREEN_TEAMS = { min: 2, max: 8 } as const;

/** The most characters of a team's name. */
export const TEAM_NAME_MAX = 40;

/** Why the teams can't play: two share a name. */
export const TEAMS_SAME_NAME = "Give each team a name of its own.";

const whole = (v: number, max: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;

/** "Team 3": a team's default name (1-based). */
export function defaultTeamName(n: number): string {
  return `Team ${n}`;
}

/**
 * A default name no other team has: "Team <prefer>" when it's free, else
 * the lowest "Team <n>" that is. `taken` holds the other teams' names
 * (case and spaces don't count). What "Add a team" puts in its new box,
 * and how a blank box reads.
 */
export function freeTeamName(taken: readonly string[], prefer: number): string {
  const keys = new Set(taken.map(lineKey));
  const free = (n: number) => !keys.has(lineKey(defaultTeamName(n)));
  if (prefer >= 1 && free(prefer)) return defaultTeamName(prefer);
  let n = 1;
  while (!free(n)) n++;
  return defaultTeamName(n);
}

/**
 * The teams' names as they'll show: each typed name cleaned (one line, at
 * most `TEAM_NAME_MAX`), a blank one read as "Team <its place>" or, when
 * another team has that name, the lowest "Team <n>" nobody has; cut to
 * `SCREEN_TEAMS.max`. Refused when two typed names read the same (case
 * and spaces don't count), or when there are fewer than `SCREEN_TEAMS.min`.
 */
export function teamNames(
  raw: readonly string[]
): { ok: true; names: string[] } | { ok: false; reason: string } {
  const typed = raw.slice(0, SCREEN_TEAMS.max).map((r) => cleanName(r, TEAM_NAME_MAX));
  const used = typed.filter((t): t is string => t !== null);
  const names = typed.map((t, i) => {
    if (t !== null) return t;
    const name = freeTeamName(used, i + 1);
    used.push(name);
    return name;
  });
  if (names.length < SCREEN_TEAMS.min) {
    return { ok: false, reason: `Add at least ${SCREEN_TEAMS.min} teams.` };
  }
  const keys = new Set(names.map(lineKey));
  if (keys.size !== names.length) return { ok: false, reason: TEAMS_SAME_NAME };
  return { ok: true, names };
}

/** One team's line on the board. */
export interface TeamRow {
  /** The team's place in the list as typed (0-based), its stable key. */
  team: number;
  name: string;
  /** Questions it got right. */
  right: number;
  points: number;
}

/**
 * The board: each team's right answers and points (`TEAM_POINTS` each),
 * most points first, then in the order the teams were typed. `marks` holds,
 * per question id, the teams marked right.
 */
export function teamBoard(
  names: readonly string[],
  marks: ReadonlyMap<string, ReadonlySet<number>>
): TeamRow[] {
  const right = names.map(() => 0);
  marks.forEach((teams) => {
    teams.forEach((t) => {
      if (t >= 0 && t < right.length) right[t]++;
    });
  });
  return names
    .map((name, team) => ({ team, name, right: right[team], points: right[team] * TEAM_POINTS }))
    .sort((a, b) => b.points - a.points || a.team - b.team);
}

/** A run question's topic and Guide part, from what the page knows of the question. */
function withMeta(row: QuizRunQuestion, meta: RunQuestionMeta | undefined): QuizRunQuestion {
  if (meta?.topic?.trim()) row.topic = cutText(meta.topic.trim(), QUIZ_CAPS.tag);
  if (meta?.guideRef && meta.guideRef.length <= QUIZ_RUN_GUIDE_REF_MAX)
    row.guideRef = meta.guideRef;
  return row;
}

/** One of a live game's questions, as the page knows it: what `runFromRoom` reads besides the result. */
export interface PlayedQuestion {
  prompt: string;
  /** Polls never go into a run; without a kind, the question counts as graded. */
  kind?: QuizItemKind;
  meta?: RunQuestionMeta;
}

/**
 * A live game's result as a run (mode "live"): per graded question its
 * prompt, how many answered and how many got it fully right, a skipped one
 * marked skipped with no scores, polls left out; `players` from the
 * result. Each question's topic comes from `meta`, matched by its prompt
 * among the questions the game played (the room plays them in order, but
 * may leave one out). A graded question of the game the room never
 * reached (the host ended it early) follows, marked skipped, as on one
 * screen: so a game with a graded question always gives a run, even when
 * only a poll was played before it ended. Null when the game had no
 * graded question at all.
 */
export function runFromRoom(
  r: Pick<QuizRoundResult, "players" | "questions">,
  opts: {
    id: string;
    source: QuizRun["source"];
    title: string;
    /** When the game ended (ISO). */
    finishedAt: string;
    /** That day, on the host's calendar. */
    day: string;
    /** Now (ISO): the run's createdAt and updatedAt. */
    at: string;
    /** The game's questions in play order, with what the page knows of each. */
    played?: readonly PlayedQuestion[];
  }
): QuizRun | null {
  const played = opts.played ?? [];
  // Per prompt, the places in `played` not yet matched to a result's question.
  const byPrompt = new Map<string, number[]>();
  played.forEach((p, i) => {
    const key = lineKey(p.prompt);
    byPrompt.set(key, [...(byPrompt.get(key) ?? []), i]);
  });
  const reached = new Set<number>();
  const questions: QuizRunQuestion[] = [];
  for (const q of r.questions) {
    const at = byPrompt.get(lineKey(q.prompt))?.shift();
    if (at !== undefined) reached.add(at);
    if (q.kind === "poll" || questions.length >= QUIZ_CAPS.gameItems) continue;
    const prompt = cutText(q.prompt, QUIZ_CAPS.prompt);
    if (!prompt.trim()) continue;
    const answered = q.skipped ? 0 : whole(q.answered, QUIZ_RUN_COUNT_MAX);
    const row: QuizRunQuestion = {
      prompt,
      answered,
      right: q.skipped ? 0 : Math.min(answered, whole(q.right, QUIZ_RUN_COUNT_MAX)),
    };
    if (q.skipped) row.skipped = true;
    questions.push(withMeta(row, at !== undefined ? played[at].meta : undefined));
  }
  played.forEach((p, i) => {
    if (reached.has(i) || p.kind === "poll" || questions.length >= QUIZ_CAPS.gameItems) return;
    const prompt = cutText(p.prompt, QUIZ_CAPS.prompt);
    if (!prompt.trim()) return;
    questions.push(withMeta({ prompt, answered: 0, right: 0, skipped: true }, p.meta));
  });
  if (questions.length === 0) return null;
  const run: QuizRun = {
    id: opts.id,
    source: opts.source,
    title: cutText(opts.title, QUIZ_CAPS.title) || "Live quiz",
    mode: "live",
    day: opts.day,
    finishedAt: opts.finishedAt,
    questions,
    createdAt: opts.at,
    updatedAt: opts.at,
  };
  const players = whole(r.players, QUIZ_RUN_PLAYERS_MAX);
  if (players >= 1) run.players = players;
  return run;
}

/**
 * A game played together on one screen as a run (mode "screen"). With
 * teams, each question put to the group counts every team as answering it
 * and the teams marked right as right (`rightTeams`), and `players` is the
 * team count. Without teams, the group is one player: answered and right
 * are 0 or 1 from its answer, and there is no `players`. Questions never
 * reached are marked skipped; polls never play here. Null when nothing was
 * put to the group (it finished straight away).
 */
export function runFromScreen(
  s: PracticeState,
  opts: {
    id: string;
    source: QuizRun["source"];
    title: string;
    finishedAt: string;
    day: string;
    /** How many teams kept score; 0 for none. */
    teams: number;
    /** How many teams were marked right on this question. */
    rightTeams?: (questionId: string) => number;
    meta?: (questionId: string) => RunQuestionMeta | undefined;
  }
): QuizRun | null {
  const teams = whole(opts.teams, QUIZ_RUN_PLAYERS_MAX);
  const byId = new Map(s.answers.map((a) => [a.id, a]));
  const questions: QuizRunQuestion[] = [];
  let asked = 0;
  for (const q of s.game.questions) {
    if (q.kind === "poll" || questions.length >= QUIZ_CAPS.gameItems) continue;
    const a = byId.get(q.id);
    const row: QuizRunQuestion = {
      prompt: cutText(q.prompt, QUIZ_CAPS.prompt),
      answered: 0,
      right: 0,
    };
    if (!a) row.skipped = true;
    else {
      asked++;
      if (teams > 0) {
        row.answered = teams;
        row.right = Math.min(teams, whole(opts.rightTeams?.(q.id) ?? 0, teams));
      } else if (!a.timedOut) {
        row.answered = 1;
        row.right = a.right ? 1 : 0;
      }
    }
    questions.push(withMeta(row, opts.meta?.(q.id)));
  }
  if (asked === 0) return null;
  const run: QuizRun = {
    id: opts.id,
    source: opts.source,
    title: cutText(opts.title, QUIZ_CAPS.title) || "Quiz",
    mode: "screen",
    day: opts.day,
    finishedAt: opts.finishedAt,
    questions,
    createdAt: opts.finishedAt,
    updatedAt: opts.finishedAt,
  };
  if (teams > 0) run.players = teams;
  return run;
}

/**
 * The prompts most of the team missed in a run: questions answered at
 * least once with under half the answers right (skipped ones left out),
 * each once, in the order played. What "Practise the missed ones" plays.
 */
export function missedPrompts(run: Pick<QuizRun, "questions">): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const q of run.questions) {
    if (q.skipped || q.answered <= 0 || q.right / q.answered >= 0.5) continue;
    const key = lineKey(q.prompt);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(q.prompt);
  }
  return out;
}

/** "The first 50 questions play; 12 more are left out." when a quiz holds more than a game takes, else "". */
export function leftOutLine(playable: number): string {
  const extra = playable - QUIZ_CAPS.gameItems;
  if (extra <= 0) return "";
  return `The first ${QUIZ_CAPS.gameItems} questions play; ${extra} more ${extra === 1 ? "is" : "are"} left out.`;
}
