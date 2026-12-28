/**
 * The community pulse: five statements on a 1–5 agreement scale, asked of the
 * members now and then, so the coordinators see how the community is going.
 * The statements and the scale's labels are our own words. Psych Safety's
 * instrument isn't imported for them.
 *
 * The pulse runs as a scale round in Quick Vote's room (the kit borrows it)
 * or from counted paper slips, never a show of hands, since its answers stay
 * anonymous: `pulseRound` builds the questionnaire, whose id
 * names the community it was opened on, so Save round writes to that one
 * (`communityFromRoundId`) whatever the page shows by then. A saved pulse
 * keeps totals only, never anyone's answers, and a statement's mean shows
 * only from PULSE_MIN_N answers.
 *
 * Pure: types only from the vote kit, so the page, the next steps, the
 * Markdown and Amr's verbs read it without loading the vote protocol.
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  type CommunityPulse,
  type CommunityPulseQuestionId,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import type { Questionnaire, VoteScale } from "@/lib/realtime/vote-room/protocol";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { cutText } from "@/lib/utils/cut-text";

/** The five pulse statements, by id, in the order they're asked. */
export const COMMUNITY_PULSE_QUESTIONS: Readonly<Record<CommunityPulseQuestionId, string>> = {
  value: "Our sessions are worth the time I give them.",
  voice: "I can bring a topic, and it gets heard.",
  use: "I've used something from here in my own team's work.",
  people: "I know who in the community to ask when I'm stuck.",
  invite: "I'd ask a colleague to join us.",
};

/** The agreement scale, 1 first: its labels are what each phone shows. */
export const PULSE_SCALE_LABELS = [
  "Strongly disagree",
  "Disagree",
  "Neither agree nor disagree",
  "Agree",
  "Strongly agree",
] as const;

/** Answers needed before a statement's mean shows, and before two pulses are compared. */
export const PULSE_MIN_N = MIN_SAMPLE.anonymous;

/** A drop this big (or more) on one statement since the last pulse is worth a look. */
export const PULSE_DROP = 0.5;

/** The scale the round asks on. */
export const PULSE_SCALE: VoteScale = {
  id: "cop-agree",
  points: PULSE_SCALE_LABELS.map((label, i) => ({ value: i + 1, label })),
};

/** The vote kit's id shape (lib/realtime/vote-room/wire's ID_RE; a test pins it). */
export const PULSE_ID_RE = /^[A-Za-z0-9:_-]{1,64}$/;

const ROUND_PREFIX = "cop-pulse:";

/** The vote kit's cap on a round's title. */
const TITLE_MAX = 120;

/** The pulse round's questionnaire id for a community; null when its id can't name one. */
export function pulseRoundId(communityId: string): string | null {
  const id = `${ROUND_PREFIX}${communityId}`;
  return PULSE_ID_RE.test(id) ? id : null;
}

/** The community a pulse round was opened on, from its questionnaire id; null for any other round. */
export function communityFromRoundId(id: string): string | null {
  return id.startsWith(ROUND_PREFIX) ? id.slice(ROUND_PREFIX.length) || null : null;
}

/**
 * The pulse round for a community: its five statements on the agreement
 * scale, every one asked, titled "Community pulse: <name>". Null when the
 * community's id can't name a round.
 */
export function pulseRound(
  c: Pick<PracticeCommunity, "id" | "name">
): { questionnaire: Questionnaire; minN: number } | null {
  const id = pulseRoundId(c.id);
  if (!id) return null;
  const title = cutText(`Community pulse: ${c.name.replace(/\s+/g, " ").trim()}`, TITLE_MAX);
  return {
    questionnaire: {
      id,
      title: title.trimEnd(),
      scale: PULSE_SCALE,
      questions: COMMUNITY_PULSE_QUESTION_IDS.map((q) => ({
        id: q,
        text: COMMUNITY_PULSE_QUESTIONS[q],
      })),
    },
    minN: PULSE_MIN_N,
  };
}

const clamp999 = (n: number) => Math.min(999, Math.max(0, Math.round(n)));

/**
 * The pulse to save from a revealed round: its totals per statement and how
 * many answered. Null when any statement was held back (fewer than the
 * round's minN answered), so nothing partial is kept.
 */
export function pulseFromResult(
  result: Pick<VoteRoundResult, "questions" | "ballots" | "source">,
  id: string,
  at: string
): CommunityPulse | null {
  const counts = {} as Record<CommunityPulseQuestionId, number[]>;
  let most = 0;
  for (const q of COMMUNITY_PULSE_QUESTION_IDS) {
    const found = result.questions.find((x) => x.id === q);
    const d = found?.distribution;
    if (!found || !d || d.length !== PULSE_SCALE_LABELS.length) return null;
    counts[q] = d.map(clamp999);
    most = Math.max(
      most,
      found.responses,
      counts[q].reduce((a, b) => a + b, 0)
    );
  }
  return {
    id,
    at,
    source: result.source === "live" ? "room" : "count",
    responses: clamp999(Math.max(result.ballots, most)),
    counts,
  };
}

/** A statement's answers and mean in one pulse; the mean is null under PULSE_MIN_N answers. */
export interface PulseLine {
  id: CommunityPulseQuestionId;
  text: string;
  answers: number;
  mean: number | null;
}

/** Each statement's answers and mean (1–5, one decimal), held back under PULSE_MIN_N answers. */
export function pulseLines(p: Pick<CommunityPulse, "counts">): PulseLine[] {
  return COMMUNITY_PULSE_QUESTION_IDS.map((q) => {
    const c = p.counts[q] ?? [];
    const answers = c.reduce((a, b) => a + b, 0);
    const sum = c.reduce((a, n, i) => a + n * (i + 1), 0);
    return {
      id: q,
      text: COMMUNITY_PULSE_QUESTIONS[q],
      answers,
      mean: answers >= PULSE_MIN_N ? Math.round((sum / answers) * 10) / 10 : null,
    };
  });
}

/** A community's pulses, newest first (by day; the later saved first on the same day). */
export function orderedPulses(c: Pick<PracticeCommunity, "pulses">): CommunityPulse[] {
  return (c.pulses ?? [])
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p.at.localeCompare(a.p.at) || b.i - a.i)
    .map((x) => x.p);
}

/** One statement's move between two pulses. */
export interface PulseMove {
  id: CommunityPulseQuestionId;
  text: string;
  from: number;
  to: number;
  /** `to - from`, one decimal. */
  change: number;
  /** The answers behind `from` and `to`. */
  answers: [number, number];
  /**
   * More than who happened to answer explains: at least CLEAR_ERRORS
   * standard errors. Members come and go between two pulses, and with five
   * answers one person's can move a mean by half a point. When every member
   * answered both times nobody was missing, so any move is their own.
   */
  clear: boolean;
}

/** How many standard errors a move needs before it is called one. */
const CLEAR_ERRORS = 2;
/** Answers are taken to vary at least this much: three equal ones don't make a mean certain. */
const LEAST_VARIANCE = 0.5;

/** A statement's mean, not rounded, and its squared standard error. */
function meanAndError(counts: readonly number[]): { mean: number; error2: number } {
  const n = counts.reduce((a, b) => a + b, 0);
  const mean = counts.reduce((a, c, i) => a + c * (i + 1), 0) / n;
  const squares = counts.reduce((a, c, i) => a + c * (i + 1 - mean) ** 2, 0);
  return { mean, error2: Math.max(LEAST_VARIANCE, squares / (n - 1)) / n };
}

/**
 * How far an average of `n` answers can be from the earlier ones while no
 * member changed their view: those who didn't answer before all sit at the
 * end of the scale, and with them the answers from before nearest to it.
 */
function furthestUnchanged(
  before: readonly number[],
  n: number,
  members: number,
  lower: boolean
): number {
  const steps = before.map((count, i) => ({ step: i + 1, count }));
  if (!lower) steps.reverse();
  let left = n;
  let sum = 0;
  const take = (step: number, count: number) => {
    const taken = Math.min(left, Math.max(0, count));
    left -= taken;
    sum += taken * step;
  };
  take(steps[0].step, members - before.reduce((a, b) => a + b, 0));
  for (const { step, count } of steps) take(step, count);
  return sum / n;
}

/**
 * How each statement moved from `earlier` to `later`, or null when either
 * pulse had fewer than PULSE_MIN_N answers (then no change line shows).
 * `members` is how many the community has. While there are no more answers
 * than that, a move is clear when no choice of who answered can explain it:
 * with 8 members, 7 of the 8 earlier answers can't average less than their
 * lowest seven.
 */
export function pulseMoves(
  earlier: CommunityPulse,
  later: CommunityPulse,
  members: number
): PulseMove[] | null {
  if (earlier.responses < PULSE_MIN_N || later.responses < PULSE_MIN_N) return null;
  const before = pulseLines(earlier);
  const after = pulseLines(later);
  const out: PulseMove[] = [];
  for (const a of after) {
    const b = before.find((x) => x.id === a.id);
    if (!b || a.mean === null || b.mean === null) continue;
    const was = meanAndError(earlier.counts[a.id]);
    const is = meanAndError(later.counts[a.id]);
    const lower = is.mean < was.mean;
    const furthest = furthestUnchanged(earlier.counts[a.id], a.answers, members, lower);
    const beyondWhoAnswered =
      Math.max(b.answers, a.answers) <= members &&
      (lower ? is.mean < furthest - 1e-9 : is.mean > furthest + 1e-9);
    out.push({
      id: a.id,
      text: a.text,
      from: b.mean,
      to: a.mean,
      change: Math.round((a.mean - b.mean) * 10) / 10,
      answers: [b.answers, a.answers],
      clear:
        beyondWhoAnswered ||
        Math.abs(is.mean - was.mean) >= CLEAR_ERRORS * Math.sqrt(is.error2 + was.error2),
    });
  }
  return out;
}

/** The community with `pulse` saved; past the cap, the oldest pulses go (and come back on Undo). */
export function withPulse(
  c: PracticeCommunity,
  pulse: CommunityPulse,
  max: number,
  now: string
): { community: PracticeCommunity; dropped: CommunityPulse[] } {
  const list = [...(c.pulses ?? []), pulse];
  const dropped = list.length > max ? list.splice(0, list.length - max) : [];
  return { community: { ...c, pulses: list, updatedAt: now }, dropped };
}

/** A save's Undo: that pulse out, the ones the cap dropped back at the front. */
export function withoutPulse(
  c: PracticeCommunity,
  pulseId: string,
  dropped: readonly CommunityPulse[],
  max: number,
  now: string
): PracticeCommunity {
  const kept = (c.pulses ?? []).filter((p) => p.id !== pulseId);
  const back = dropped.filter((d) => !kept.some((p) => p.id === d.id));
  return { ...c, pulses: [...back, ...kept].slice(-max), updatedAt: now };
}
