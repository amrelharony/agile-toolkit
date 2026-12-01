/**
 * The Hiring Kit's candidates (the tools plan's phase 3, P3.6 chain C2):
 * who is interviewing for a plan's role, their scorecards (one interviewer's
 * scores and evidence for one stage) and the decision with its reason.
 *
 * Candidates are never a workspace entity: they live in the kit's own tool
 * store (lib/hiring/candidates/store.ts), which only the Hiring Kit's page
 * reads. No action file, API route or AI task reaches this module (a test
 * locks it).
 *
 * `readCandidates` is the one reader. It repairs shape only: a candidate
 * whose plan is gone is kept (the page lists it under "Candidates of a
 * removed role"), and a draft keeps its scores for questions the plan no
 * longer has (the scorecard shows only the stage's questions, and saving
 * the draft drops the others, saying how many).
 *
 * Pure and server-safe: no React, no store, no zod, no "use client" module.
 */

import { nanoid } from "nanoid";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  TOOL_LIST_MAX,
  USER_STATE_BLOB_MAX_BYTES,
  type HiringPlan,
  type HiringQuestion,
} from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";

/* ── Types ─────────────────────────────────────────────────────────── */

export const CANDIDATE_STATUSES = [
  "interviewing",
  "offer",
  "hired",
  "not-hired",
  "withdrew",
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const CANDIDATE_OUTCOMES = ["hire", "no-hire"] as const;
export type CandidateOutcome = (typeof CANDIDATE_OUTCOMES)[number];

/** A score on the scoring guide (lib/hiring/model HIRING_SCORE_LABELS). */
export type CandidateScore = 1 | 2 | 3 | 4;

/** One interviewer's scorecard for one stage. */
export interface HiringScorecard {
  id: string;
  /** The plan stage it was filled in for. */
  stageId: string;
  /** Who interviewed, as typed or picked from the stage (≤ 200). */
  interviewer: string;
  /** By question id: a score, or null for "Not asked". A question left out isn't scored yet. */
  scores: Record<string, CandidateScore | null>;
  /** By question id: what the candidate said or did (≤ 250 each). */
  evidence: Record<string, string>;
  /** When it was first submitted; a draft has none. */
  submittedAt?: string;
  /** Changed after it was submitted (the debrief says so). */
  editedAfterSubmit?: true;
  updatedAt: string;
}

/** The lead's decision, with why, in terms of the competencies. */
export interface HiringDecision {
  outcome: CandidateOutcome;
  /** Required, ≤ 500. */
  reason: string;
  at: string;
}

/** One candidate for one plan's role: a code, never a full name. */
export interface HiringCandidate {
  id: string;
  planId: string;
  /** Initials or a code (≤ 60). */
  label: string;
  status: CandidateStatus;
  /** At most CANDIDATE_MAX.scorecards. */
  scorecards: HiringScorecard[];
  /** When the debrief first opened (the gate passed, or "Open the debrief anyway"). */
  debriefOpenedAt?: string;
  decision?: HiringDecision;
  createdAt: string;
  /** The last change: a candidate is removed more than 90 days after it. */
  updatedAt: string;
}

/** What the tool store holds. */
export interface HiringCandidatesState {
  candidates: HiringCandidate[];
}

/* ── Caps and words ────────────────────────────────────────────────── */

/**
 * The candidate store's caps. At every cap in plain ASCII the store is about
 * 485 KB, under USER_STATE_BLOB_MAX_BYTES; with 2- or 3-byte text the byte
 * guard (`candidateStoreProblem`) is what stops it.
 */
export const CANDIDATE_MAX = {
  candidates: 20,
  scorecards: 6,
  label: 60,
  interviewer: 200,
  evidence: 250,
  reason: 500,
  /** An id: a candidate's, a scorecard's, a plan's, a stage's or a question's. */
  id: 64,
  /** Score keys a scorecard keeps (a draft may hold scores for removed questions). */
  scoreKeys: TOOL_LIST_MAX.hiringQuestions,
} as const;

export const CANDIDATE_STATUS_LABEL: Readonly<Record<CandidateStatus, string>> = {
  interviewing: "Interviewing",
  offer: "Offer made",
  hired: "Hired",
  "not-hired": "Not hired",
  withdrew: "Withdrew",
};

export const CANDIDATE_OUTCOME_LABEL: Readonly<Record<CandidateOutcome, string>> = {
  hire: "Hire",
  "no-hire": "No hire",
};

/** The choice beside the four scores for a question the interviewer didn't ask. */
export const NOT_ASKED = "Not asked";

/** The byte guard's refusal. */
export const CANDIDATES_TOO_BIG =
  "There's too much in the Hiring Kit to save. Remove candidates you no longer need. Nothing was saved.";

/** At the cap of 20 candidates. */
export const CANDIDATES_FULL = `The Hiring Kit holds ${CANDIDATE_MAX.candidates} candidates at most. Remove one you no longer need.`;

/** At a candidate's cap of 6 scorecards. */
export const SCORECARDS_FULL = `A candidate has ${CANDIDATE_MAX.scorecards} scorecards at most.`;

/* ── Ids ───────────────────────────────────────────────────────────── */

/** A new candidate's id. */
export const newCandidateId = (): string => `hcand_${nanoid(8)}`;

/** A new scorecard's id. */
export const newScorecardId = (): string => `hsc_${nanoid(8)}`;

/* ── The reader ────────────────────────────────────────────────────── */

type Loose = Record<string, unknown>;
const isRecord = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= CANDIDATE_MAX.id;
const isTime = (v: unknown): v is string =>
  typeof v === "string" && v !== "" && Number.isFinite(Date.parse(v));
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : fallback;

/** Text cut to `max` UTF-16 units, never splitting a character. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  const c = text.slice(0, max);
  const last = c.charCodeAt(c.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? c.slice(0, -1) : c;
}
/** Text that isn't blank, cut to `max`; null when absent or blank. */
function filled(v: unknown, max: number): string | null {
  if (typeof v !== "string" || v.trim() === "") return null;
  return cutText(v.trim(), max);
}

export const isScore = (v: unknown): v is CandidateScore =>
  v === 1 || v === 2 || v === 3 || v === 4;

/** How two interviewer names compare: case and spacing aside. */
export const interviewerKey = (name: string): string =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

function readScores(v: unknown): Record<string, CandidateScore | null> {
  const out: Record<string, CandidateScore | null> = {};
  if (!isRecord(v)) return out;
  let n = 0;
  for (const [id, score] of Object.entries(v)) {
    if (n >= CANDIDATE_MAX.scoreKeys) break;
    if (!isId(id) || !(isScore(score) || score === null)) continue;
    out[id] = score;
    n++;
  }
  return out;
}

function readEvidence(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isRecord(v)) return out;
  let n = 0;
  for (const [id, note] of Object.entries(v)) {
    if (n >= CANDIDATE_MAX.scoreKeys) break;
    const text = isId(id) ? filled(note, CANDIDATE_MAX.evidence) : null;
    if (text === null) continue;
    out[id] = text;
    n++;
  }
  return out;
}

function readScorecard(raw: unknown, fallbackAt: string): HiringScorecard | null {
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.stageId)) return null;
  return {
    id: raw.id,
    stageId: raw.stageId,
    interviewer: filled(raw.interviewer, CANDIDATE_MAX.interviewer) ?? "Unnamed interviewer",
    scores: readScores(raw.scores),
    evidence: readEvidence(raw.evidence),
    ...(isTime(raw.submittedAt) ? { submittedAt: raw.submittedAt } : {}),
    ...(raw.editedAfterSubmit === true && isTime(raw.submittedAt)
      ? { editedAfterSubmit: true as const }
      : {}),
    updatedAt: isTime(raw.updatedAt) ? raw.updatedAt : fallbackAt,
  };
}

function readDecision(raw: unknown, fallbackAt: string): HiringDecision | null {
  if (!isRecord(raw)) return null;
  if (!(CANDIDATE_OUTCOMES as readonly unknown[]).includes(raw.outcome)) return null;
  const reason = filled(raw.reason, CANDIDATE_MAX.reason);
  if (reason === null) return null;
  return {
    outcome: raw.outcome as CandidateOutcome,
    reason,
    at: isTime(raw.at) ? raw.at : fallbackAt,
  };
}

/**
 * A stored candidate's own last change: its updatedAt, else its createdAt,
 * else its latest scorecard's; null when none is a time (the reader then
 * dates it now, and the expiry watcher writes that date back once).
 */
export function candidateTime(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  if (isTime(raw.updatedAt)) return raw.updatedAt;
  if (isTime(raw.createdAt)) return raw.createdAt;
  const times = Array.isArray(raw.scorecards)
    ? raw.scorecards
        .map((s) => (isRecord(s) && isTime(s.updatedAt) ? s.updatedAt : null))
        .filter((t): t is string => t !== null)
    : [];
  return times.length > 0 ? times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)) : null;
}

/**
 * How far past this device's clock a stored time may be and still be
 * taken as it is: clocks a little apart are normal between devices. A time
 * later than that (a clock a year ahead, an edited backup) would keep a
 * candidate past their 90 days, so the reader dates it now instead.
 */
export const CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;

/** Whether a stored time is later than `now` plus CLOCK_SLACK_MS. */
export const isAheadOf = (time: string, now: Date): boolean =>
  Date.parse(time) > now.getTime() + CLOCK_SLACK_MS;

/**
 * One stored candidate, read clean, or null when it has no id or plan. A
 * last change (or creation) dated past `now` beyond CLOCK_SLACK_MS reads
 * as `now`, so the 90 days still run.
 */
export function readCandidate(raw: unknown, now: Date = new Date()): HiringCandidate | null {
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.planId)) return null;
  const stored = candidateTime(raw);
  const updatedAt = stored && !isAheadOf(stored, now) ? stored : now.toISOString();
  const seen = new Set<string>();
  const scorecards = (Array.isArray(raw.scorecards) ? raw.scorecards : [])
    .map((s) => readScorecard(s, updatedAt))
    .filter((s): s is HiringScorecard => {
      if (!s || seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    })
    .slice(0, CANDIDATE_MAX.scorecards);
  const decision = readDecision(raw.decision, updatedAt);
  return {
    id: raw.id,
    planId: raw.planId,
    label: filled(raw.label, CANDIDATE_MAX.label) ?? "Unlabelled candidate",
    status: oneOf(CANDIDATE_STATUSES, raw.status, "interviewing"),
    scorecards,
    ...(isTime(raw.debriefOpenedAt) ? { debriefOpenedAt: raw.debriefOpenedAt } : {}),
    ...(decision ? { decision } : {}),
    createdAt:
      isTime(raw.createdAt) && Date.parse(raw.createdAt) <= Date.parse(updatedAt)
        ? raw.createdAt
        : updatedAt,
    updatedAt,
  };
}

/**
 * Every stored candidate, read clean: a row with no id or plan left out, a
 * repeated id kept once (the first). Candidates whose plan is gone, and a
 * draft's scores for removed questions, are kept.
 */
export function readCandidates(raw: unknown, now: Date = new Date()): HiringCandidate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: HiringCandidate[] = [];
  for (const row of raw) {
    const c = readCandidate(row, now);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

/* ── Reading candidates against plans ──────────────────────────────── */

/** A plan's candidates, in the order they were added. */
export const candidatesOf = (candidates: readonly HiringCandidate[], planId: string) =>
  candidates.filter((c) => c.planId === planId);

/** Candidates whose plan isn't among `plans`: "Candidates of a removed role". */
export function candidatesOfRemovedRoles(
  candidates: readonly HiringCandidate[],
  plans: readonly Pick<HiringPlan, "id">[]
): HiringCandidate[] {
  const ids = new Set(plans.map((p) => p.id));
  return candidates.filter((c) => !ids.has(c.planId));
}

/**
 * Whether a candidate of `plan` has a submitted scorecard: what
 * `unlockedPlan` (lib/hiring/lock) needs. On a real plan only real
 * candidates count; the example plan counts its example candidates, so the
 * example stays locked.
 */
export function hasSubmittedScores(
  candidates: readonly HiringCandidate[],
  plan: Pick<HiringPlan, "id">
): boolean {
  const example = isExampleId(plan.id);
  return candidates.some(
    (c) =>
      c.planId === plan.id &&
      (example || !isExampleId(c.id)) &&
      c.scorecards.some((s) => s.submittedAt)
  );
}

/** A stage's questions, in the stage's order, as the plan has them now. */
export function stageQuestions(plan: HiringPlan, stageId: string): HiringQuestion[] {
  const stage = plan.stages.find((s) => s.id === stageId);
  if (!stage) return [];
  const byId = new Map(plan.questions.map((q) => [q.id, q]));
  return stage.questionIds
    .map((id) => byId.get(id))
    .filter((q): q is HiringQuestion => q !== undefined);
}

/** "Question 3": a question's number in the plan, as the Plan tab numbers it. */
export function questionNumbers(plan: HiringPlan): Map<string, number> {
  return new Map(plan.questions.map((q, i) => [q.id, i + 1]));
}

/** How many questions a scorecard scores from 1 to 4 ("Not asked" aside). */
export const scoredCount = (card: Pick<HiringScorecard, "scores">) =>
  Object.values(card.scores).filter(isScore).length;

/* ── The byte guard ────────────────────────────────────────────────── */

/**
 * Why the store can't take `next`: CANDIDATES_TOO_BIG when it would pass
 * USER_STATE_BLOB_MAX_BYTES and grow beyond what is stored now (a write
 * that shrinks the store always goes through); null otherwise. It measures
 * the store as it syncs: `{ candidates }`.
 */
export function candidateStoreProblem(
  next: readonly HiringCandidate[],
  current: unknown
): string | null {
  const after = jsonBytes({ candidates: next });
  if (after <= USER_STATE_BLOB_MAX_BYTES) return null;
  return after > jsonBytes({ candidates: current ?? [] }) ? CANDIDATES_TOO_BIG : null;
}

/* ── Adding a candidate ────────────────────────────────────────────── */

export interface CandidateDraft {
  label: string;
}

/** The Add a candidate form: a code, not already used for this role. */
export function validateCandidate(
  d: CandidateDraft,
  others: readonly Pick<HiringCandidate, "label">[]
): Validation<{ label: string }, "label"> {
  const label = d.label.replace(/\s+/g, " ").trim();
  if (!label) return { ok: false, errors: { label: "Give the candidate a code." } };
  if (label.length > CANDIDATE_MAX.label) {
    return { ok: false, errors: { label: `Keep it to ${CANDIDATE_MAX.label} characters.` } };
  }
  const key = label.toLowerCase();
  if (others.some((o) => o.label.trim().toLowerCase() === key)) {
    return {
      ok: false,
      errors: { label: `${label} is already a candidate for this role. Use another code.` },
    };
  }
  return { ok: true, values: { label } };
}

/** A new candidate for a plan, interviewing, with no scorecard yet. */
export function newCandidate(
  label: string,
  planId: string,
  id: string,
  now: string
): HiringCandidate {
  return {
    id,
    planId,
    label: cutText(label.trim(), CANDIDATE_MAX.label),
    status: "interviewing",
    scorecards: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** How many candidates aren't the example's. */
const realCount = (list: readonly Pick<HiringCandidate, "id">[]) =>
  list.filter((c) => !isExampleId(c.id)).length;

/**
 * The list with one more candidate, or why not: 20 real candidates at most
 * (the example's two never count; the byte guard still covers them).
 */
export function withCandidate(
  list: readonly HiringCandidate[],
  candidate: HiringCandidate
): HiringCandidate[] | string {
  if (realCount(list) >= CANDIDATE_MAX.candidates) return CANDIDATES_FULL;
  return [...list, candidate];
}

/** What a removal took, with each candidate's place, so Undo puts them back. */
export interface RemovedCandidates {
  items: { candidate: HiringCandidate; index: number }[];
}

/** The list without the candidates `pick` chooses, and what went. */
export function withoutCandidates(
  list: readonly HiringCandidate[],
  pick: (c: HiringCandidate) => boolean
): { list: HiringCandidate[]; removed: RemovedCandidates } {
  const items: RemovedCandidates["items"] = [];
  const kept: HiringCandidate[] = [];
  list.forEach((c, index) => {
    if (pick(c)) items.push({ candidate: c, index });
    else kept.push(c);
  });
  return { list: kept, removed: { items } };
}

/**
 * Undo of a removal: each candidate back in its place, unless it's already
 * there; or CANDIDATES_FULL when that would pass 20 real candidates (the
 * list may have grown since). All or nothing.
 */
export function restoreCandidates(
  list: readonly HiringCandidate[],
  removed: RemovedCandidates
): HiringCandidate[] | string {
  const out = [...list];
  for (const { candidate, index } of removed.items) {
    if (out.some((c) => c.id === candidate.id)) continue;
    out.splice(Math.min(index, out.length), 0, candidate);
  }
  const real = realCount(out);
  if (real > CANDIDATE_MAX.candidates && real > realCount(list)) return CANDIDATES_FULL;
  return out;
}

/** A candidate that went away while it was being changed. */
export const CANDIDATE_GONE = "That candidate isn't here any more.";

/**
 * The list with one candidate changed and its updatedAt stamped, or why
 * not: CANDIDATE_GONE, or the sentence `change` returned.
 */
export function withCandidateChanged(
  list: readonly HiringCandidate[],
  id: string,
  change: (c: HiringCandidate) => HiringCandidate | string,
  now: string
): HiringCandidate[] | string {
  const at = list.findIndex((c) => c.id === id);
  if (at < 0) return CANDIDATE_GONE;
  const next = change(list[at]);
  if (typeof next === "string") return next;
  const out = [...list];
  out[at] = { ...next, updatedAt: now };
  return out;
}

/* ── Scorecards ────────────────────────────────────────────────────── */

/** A score as the form holds it: "1" to "4", or "na" for Not asked. */
export type ScoreChoice = "1" | "2" | "3" | "4" | "na";

export interface ScorecardDraft {
  stageId: string;
  interviewer: string;
  /** By question id; a question not chosen yet has none. */
  choices: Record<string, ScoreChoice | undefined>;
  evidence: Record<string, string>;
}

export interface ScorecardErrors {
  stageId?: string;
  interviewer?: string;
  /** By question id: a question with no score and no Not asked. */
  scores: Record<string, string>;
  /** By question id: a score with no evidence, or a note too long. */
  evidence: Record<string, string>;
  /** About the whole card: nothing scored, or a stage with no question. */
  form?: string;
}

export const hasScorecardErrors = (e: ScorecardErrors) =>
  Boolean(
    e.stageId ||
    e.interviewer ||
    e.form ||
    Object.keys(e.scores).length > 0 ||
    Object.keys(e.evidence).length > 0
  );

/** A stored scorecard as the form starts from it (only the stage's questions). */
export function draftFromScorecard(
  card: HiringScorecard,
  questions: readonly HiringQuestion[]
): ScorecardDraft {
  const choices: ScorecardDraft["choices"] = {};
  const evidence: Record<string, string> = {};
  for (const q of questions) {
    if (q.id in card.scores) {
      const s = card.scores[q.id];
      choices[q.id] = s === null ? "na" : (String(s) as ScoreChoice);
    }
    if (card.evidence[q.id]) evidence[q.id] = card.evidence[q.id];
  }
  return { stageId: card.stageId, interviewer: card.interviewer, choices, evidence };
}

/**
 * Whether the form holds something its starting draft didn't: an
 * interviewer typed, a score chosen or changed, a note written or changed
 * (spacing aside). The stage alone isn't work to lose.
 */
export function draftChanged(from: ScorecardDraft, to: ScorecardDraft): boolean {
  const name = (d: ScorecardDraft) => d.interviewer.replace(/\s+/g, " ").trim();
  if (name(from) !== name(to)) return true;
  const ids = new Set([
    ...Object.keys(from.choices),
    ...Object.keys(to.choices),
    ...Object.keys(from.evidence),
    ...Object.keys(to.evidence),
  ]);
  for (const id of Array.from(ids)) {
    if (from.choices[id] !== to.choices[id]) return true;
    if ((from.evidence[id] ?? "").trim() !== (to.evidence[id] ?? "").trim()) return true;
  }
  return false;
}

/**
 * The checks on a scorecard, for "Save draft" (a stage and an interviewer
 * not already scoring that stage) or "Submit" (also: every question scored
 * or Not asked, evidence for every score from 1 to 4, at least one score).
 * `others` are the candidate's other scorecards.
 */
export function scorecardProblems(
  d: ScorecardDraft,
  questions: readonly HiringQuestion[],
  others: readonly Pick<HiringScorecard, "stageId" | "interviewer">[],
  stageName: string,
  mode: "draft" | "submit"
): ScorecardErrors {
  const errors: ScorecardErrors = { scores: {}, evidence: {} };
  if (!d.stageId) errors.stageId = "Pick the stage.";
  const interviewer = d.interviewer.replace(/\s+/g, " ").trim();
  if (!interviewer) errors.interviewer = "Say who interviewed.";
  else if (interviewer.length > CANDIDATE_MAX.interviewer) {
    errors.interviewer = `Keep it to ${CANDIDATE_MAX.interviewer} characters.`;
  } else if (
    d.stageId &&
    others.some(
      (o) =>
        o.stageId === d.stageId && interviewerKey(o.interviewer) === interviewerKey(interviewer)
    )
  ) {
    errors.interviewer = `${interviewer} already has a scorecard for ${stageName}.`;
  }
  for (const q of questions) {
    const note = (d.evidence[q.id] ?? "").trim();
    if (note.length > CANDIDATE_MAX.evidence) {
      errors.evidence[q.id] = `Keep the evidence to ${CANDIDATE_MAX.evidence} characters.`;
    }
    if (mode !== "submit") continue;
    const choice = d.choices[q.id];
    if (choice === undefined) errors.scores[q.id] = `Pick a score, or ${NOT_ASKED}.`;
    else if (choice !== "na" && !note) {
      errors.evidence[q.id] = "Write down the evidence for this score: what they said or did.";
    }
  }
  if (
    mode === "submit" &&
    questions.length > 0 &&
    Object.keys(errors.scores).length === 0 &&
    !questions.some((q) => {
      const c = d.choices[q.id];
      return c !== undefined && c !== "na";
    })
  ) {
    errors.form = "Score at least one question before you submit.";
  }
  if (mode === "submit" && questions.length === 0) {
    errors.form = "This stage asks no question yet. Add its questions on the Plan tab.";
  }
  return errors;
}

/**
 * Whether `next` scores or notes any of `questions` differently from
 * `prev` (a score added, changed or taken away; a note changed). Scores for
 * questions outside `questions` don't count.
 */
export function answersDiffer(
  prev: Pick<HiringScorecard, "scores" | "evidence">,
  next: Pick<HiringScorecard, "scores" | "evidence">,
  questions: readonly Pick<HiringQuestion, "id">[]
): boolean {
  return questions.some(
    ({ id }) =>
      id in prev.scores !== id in next.scores ||
      prev.scores[id] !== next.scores[id] ||
      (prev.evidence[id] ?? "") !== (next.evidence[id] ?? "")
  );
}

/**
 * The scorecard a form saves: only the stage's questions' scores and notes
 * (blank notes left out). A draft keeps no submittedAt; Submit stamps it the
 * first time, and a later save that changes a score or a note marks it
 * editedAfterSubmit (a mark once set stays; a save that changes nothing
 * adds none). `dropped` counts the stored scores for questions the stage no
 * longer asks, which the save leaves out.
 */
export function scorecardFromDraft(
  d: ScorecardDraft,
  questions: readonly HiringQuestion[],
  prev: HiringScorecard | null,
  id: string,
  now: string,
  submit: boolean
): { card: HiringScorecard; dropped: number } {
  const asked = new Set(questions.map((q) => q.id));
  const scores: Record<string, CandidateScore | null> = {};
  const evidence: Record<string, string> = {};
  for (const q of questions) {
    const c = d.choices[q.id];
    if (c !== undefined) scores[q.id] = c === "na" ? null : (Number(c) as CandidateScore);
    const note = (d.evidence[q.id] ?? "").trim();
    if (note) evidence[q.id] = cutText(note, CANDIDATE_MAX.evidence);
  }
  const dropped = prev ? Object.keys(prev.scores).filter((k) => !asked.has(k)).length : 0;
  const submittedAt = prev?.submittedAt ?? (submit ? now : undefined);
  const edited = Boolean(
    prev?.submittedAt &&
    (prev.editedAfterSubmit || answersDiffer(prev, { scores, evidence }, questions))
  );
  return {
    card: {
      id,
      stageId: prev?.stageId ?? d.stageId,
      interviewer:
        prev?.interviewer ??
        cutText(d.interviewer.replace(/\s+/g, " ").trim(), CANDIDATE_MAX.interviewer),
      scores,
      evidence,
      ...(submittedAt ? { submittedAt } : {}),
      ...(edited ? { editedAfterSubmit: true as const } : {}),
      updatedAt: now,
    },
    dropped,
  };
}

/** The candidate with this scorecard added or replaced (by id), or why not (6 at most). */
export function withScorecard(c: HiringCandidate, card: HiringScorecard): HiringCandidate | string {
  const at = c.scorecards.findIndex((s) => s.id === card.id);
  if (at >= 0) {
    const scorecards = [...c.scorecards];
    scorecards[at] = card;
    return { ...c, scorecards };
  }
  if (c.scorecards.length >= CANDIDATE_MAX.scorecards) return SCORECARDS_FULL;
  return { ...c, scorecards: [...c.scorecards, card] };
}

/** Why a candidate can't take another scorecard, or null. */
export const scorecardRoomProblem = (c: Pick<HiringCandidate, "scorecards">) =>
  c.scorecards.length >= CANDIDATE_MAX.scorecards ? SCORECARDS_FULL : null;

/** Why a submitted scorecard has no Remove once the debrief has opened. */
export const SUBMITTED_SCORECARD_KEPT =
  "Once the debrief has opened, submitted scorecards can't be removed. Edit one to change it, and the debrief shows it was changed after submitting.";

/**
 * Why a scorecard can't be removed, or null: a submitted one stays once
 * the debrief has opened (or a decision is recorded), so nobody can take
 * back their scores and score again, unmarked, after seeing the others'.
 */
export function scorecardRemoveProblem(
  c: Pick<HiringCandidate, "debriefOpenedAt" | "decision">,
  card: Pick<HiringScorecard, "submittedAt">
): string | null {
  return card.submittedAt && (c.debriefOpenedAt || c.decision) ? SUBMITTED_SCORECARD_KEPT : null;
}

/**
 * Undo of a scorecard's removal: the candidate with `card` back at `index`
 * (as it is when it's back already), or why not, with the same checks as
 * adding one, since the candidate may have changed since: 6 at most, and
 * one scorecard per interviewer and stage. `stageName` names the stage.
 */
export function withScorecardRestored(
  c: HiringCandidate,
  card: HiringScorecard,
  index: number,
  stageName: string
): HiringCandidate | string {
  if (c.scorecards.some((s) => s.id === card.id)) return c;
  const room = scorecardRoomProblem(c);
  if (room) return room;
  const key = interviewerKey(card.interviewer);
  if (
    c.scorecards.some((s) => s.stageId === card.stageId && interviewerKey(s.interviewer) === key)
  ) {
    return `${card.interviewer} already has a scorecard for ${stageName}.`;
  }
  const scorecards = [...c.scorecards];
  scorecards.splice(Math.min(index, scorecards.length), 0, card);
  return { ...c, scorecards };
}

/* ── The decision ──────────────────────────────────────────────────── */

export interface DecisionDraft {
  outcome: CandidateOutcome | null;
  reason: string;
}

/** The decision form: hire or no hire, and why (required, ≤ 500). */
export function validateDecision(
  d: DecisionDraft
): Validation<{ outcome: CandidateOutcome; reason: string }, keyof DecisionDraft> {
  const errors: { outcome?: string; reason?: string } = {};
  if (!d.outcome) errors.outcome = "Pick hire or no hire.";
  const reason = d.reason.trim();
  if (!reason) errors.reason = "Say why, in terms of the competencies.";
  else if (reason.length > CANDIDATE_MAX.reason) {
    errors.reason = `Keep it to ${CANDIDATE_MAX.reason} characters.`;
  }
  if (errors.outcome || errors.reason) return { ok: false, errors };
  return { ok: true, values: { outcome: d.outcome!, reason } };
}

/* ── Words ─────────────────────────────────────────────────────────── */

/** "1 candidate", "3 candidates". */
export function countText(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A day in British style: "3 Dec 2026". */
export function dayText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
