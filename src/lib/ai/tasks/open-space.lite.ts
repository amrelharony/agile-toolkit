/**
 * Open Space's AI task, the lite half pages import (no zod; the def, with
 * its schemas, is `open-space.ts` and loads on the first AI use): the
 * proceedings task's caps, its input builder and fitter, the answer's
 * reader, the fallback and the ref.
 *
 *   open-space.proceedings  the theme and each session's title, notes and
 *                           actions (never a convener or an owner) → a
 *                           summary, up to 6 themes and up to 15 actions
 *
 * Sessions travel by short ids ("s1"…), most wanted first, and the answer
 * is read back against the event: unknown ids are dropped, and so is an
 * action its session already holds. Pure: no store, no React.
 */

import { lazyAiTask } from "../task-ref";
import { TOOL_AI_BODY_BUDGET } from "../contract";
import { cutText } from "@/lib/utils/cut-text";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { unitAfter } from "@/lib/utils/unit-after";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import type { ProceedingsInput, ProceedingsOutput } from "./open-space";
export type { ProceedingsInput, ProceedingsOutput } from "./open-space";

/** The task's caps (the def's schemas hold the same numbers). */
export const PROCEEDINGS_MAX = {
  theme: 200,
  sessions: 48,
  id: 16,
  title: 200,
  notes: 6,
  note: 280,
  actions: 5,
  action: 200,
  summary: 800,
  themes: 6,
  themeName: 60,
  suggested: 15,
} as const;

/** The accepted summary's cap: the event's proceedings field ("text"). */
export const PROCEEDINGS_TEXT_MAX = 1000;

/** Why Ask Amr can't run yet. */
export const PROCEEDINGS_NEEDS_NOTES = "Add notes to a session first.";

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const lineKey = (text: string): string => oneLine(text).toLowerCase();
const cutLine = (text: string, max: number): string => cutText(oneLine(text), max).trimEnd();

/** Whether a session is in one of the event's spaces and slots. */
function placed(e: OpenSpaceEvent, s: OpenSpaceSession): boolean {
  return (
    s.col !== null &&
    e.spaces.some((x) => x.id === s.col) &&
    e.slots.some((x) => x.id === (s.row ?? null))
  );
}

/** The task's input for an event, and each short id's session. */
export interface ProceedingsAsk {
  input: ProceedingsInput;
  /** Short id ("s1") → the session's own id, for the sessions the fitted input holds. */
  ids: Record<string, string>;
  /** How many sessions the input holds, and how many could have gone (after the fitter). */
  read: number;
  of: number;
  /** The fitter left out some notes or actions. */
  trimmed: boolean;
}

/**
 * The input for an event, or null when there's nothing to summarise (no
 * theme, or no session with notes). The sessions that ran (placed, or with
 * notes or actions) go most wanted first, ties in agenda order, each with
 * its title, notes and actions' text: never a convener or an owner. Fitted
 * to the request budget (`fitProceedingsInput`).
 */
export function proceedingsAskFor(
  e: OpenSpaceEvent,
  budget: number = TOOL_AI_BODY_BUDGET
): ProceedingsAsk | null {
  const theme = cutLine(e.theme, PROCEEDINGS_MAX.theme);
  const ran = e.sessions
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => placed(e, s) || (s.notes?.length ?? 0) > 0 || (s.actions?.length ?? 0) > 0)
    .sort((a, b) => (b.s.interest ?? 0) - (a.s.interest ?? 0) || a.i - b.i)
    .slice(0, PROCEEDINGS_MAX.sessions);
  if (!theme || !ran.some(({ s }) => (s.notes?.length ?? 0) > 0)) return null;
  const all: Record<string, string> = {};
  const sessions = ran.map(({ s }, i) => {
    const id = `s${i + 1}`;
    all[id] = s.id;
    return {
      id,
      title: cutLine(s.text, PROCEEDINGS_MAX.title) || "Untitled session",
      notes: (s.notes ?? [])
        .map((n) => cutLine(n, PROCEEDINGS_MAX.note))
        .filter(Boolean)
        .slice(0, PROCEEDINGS_MAX.notes),
      actions: (s.actions ?? [])
        .map((a) => cutLine(a.text, PROCEEDINGS_MAX.action))
        .filter(Boolean)
        .slice(0, PROCEEDINGS_MAX.actions),
    };
  });
  const input = fitProceedingsInput({ theme, sessions }, budget);
  // Only the sessions the input holds: an answer naming one the fitter left out is dropped.
  const ids: Record<string, string> = {};
  for (const s of input.sessions) ids[s.id] = all[s.id];
  const lines = (x: ProceedingsInput) =>
    x.sessions.reduce((n, s) => n + s.notes.length + s.actions.length, 0);
  return {
    input,
    ids,
    read: input.sessions.length,
    of: sessions.length,
    trimmed: lines(input) < lines({ theme, sessions }),
  };
}

/**
 * The input trimmed until its request (`{task, input}`) fits `budget`
 * bytes: at its caps (48 sessions, each with 6 notes of 280 characters and
 * 5 actions of 200) it is far past the body budget. First the sessions
 * with no notes go, from the end; then notes and actions are trimmed
 * round-robin from the last session back, an action before a note. The
 * theme and the titles of the sessions with notes always stay (48 titles
 * fit with room to spare). The input as it is when it already fits.
 */
export function fitProceedingsInput(
  input: ProceedingsInput,
  budget: number = TOOL_AI_BODY_BUDGET
): ProceedingsInput {
  const size = (x: ProceedingsInput) => jsonBytes({ task: "open-space.proceedings", input: x });
  if (size(input) <= budget) return input;
  let sessions = input.sessions.map((s) => ({
    ...s,
    notes: [...s.notes],
    actions: [...s.actions],
  }));
  const current = () => ({ theme: input.theme, sessions });
  for (let i = sessions.length - 1; i >= 0 && size(current()) > budget; i -= 1) {
    if (sessions[i].notes.length === 0) sessions = sessions.filter((_, j) => j !== i);
  }
  let trimmed = true;
  while (size(current()) > budget && trimmed) {
    trimmed = false;
    for (let i = sessions.length - 1; i >= 0 && size(current()) > budget; i -= 1) {
      const s = sessions[i];
      if (s.actions.length > 0) s.actions = s.actions.slice(0, -1);
      else if (s.notes.length > 0) s.notes = s.notes.slice(0, -1);
      else continue;
      trimmed = true;
    }
  }
  return current();
}

/** "“A”", "“A” and “B”", "“A”, “B” and “C”". */
function listOf(titles: readonly string[]): string {
  const q = titles.map((t) => `“${t}”`);
  return q.length <= 1 ? q.join("") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
}

/**
 * Without AI: a summary only, "<N> sessions ran. The most wanted were
 * <the first three>." (the input lists them most wanted first). No themes
 * and no actions: every typed action is already on its session. Throws on
 * input the schema refuses (no theme, no session).
 */
export function proceedingsFallback(input: ProceedingsInput): ProceedingsOutput {
  if (!oneLine(input.theme)) throw new Error("Give the event a theme first.");
  if (input.sessions.length === 0) throw new Error(PROCEEDINGS_NEEDS_NOTES);
  const n = input.sessions.length;
  const top = input.sessions.slice(0, 3).map((s) => cutLine(s.title, PROCEEDINGS_MAX.title));
  const ran = `${n} ${unitAfter(n, "sessions")} ran.`;
  const most = `The most wanted ${top.length === 1 ? "was" : "were"} ${listOf(top)}.`;
  return { summary: cutText(`${ran} ${most}`, PROCEEDINGS_MAX.summary), themes: [], actions: [] };
}

/** One suggestion the page lists: the summary (with its themes), or an action for a session. */
export type ProceedingsSuggestion =
  | { kind: "summary"; key: string; text: string; themes: string[] }
  | { kind: "action"; key: string; sessionId: string; session: string; text: string };

/**
 * The answer read against the event: the summary with its themes' names,
 * then each action whose short id names a session the event still holds,
 * leaving out an action that session already has (case and spaces
 * ignored) and repeats. The summary's text is what the event keeps:
 * the summary and "Themes: …", cut to PROCEEDINGS_TEXT_MAX.
 */
export function readProceedings(
  out: ProceedingsOutput,
  ask: Pick<ProceedingsAsk, "ids">,
  e: OpenSpaceEvent
): ProceedingsSuggestion[] {
  const items: ProceedingsSuggestion[] = [];
  const summary = out.summary.trim();
  const themes = (out.themes ?? [])
    .map((t) => cutLine(t.name, PROCEEDINGS_MAX.themeName))
    .filter(Boolean);
  if (summary) {
    items.push({ kind: "summary", key: "summary", text: summary, themes });
  }
  const seen = new Set<string>();
  for (const a of out.actions ?? []) {
    const sessionId = ask.ids[a.sessionId];
    const session = sessionId ? e.sessions.find((s) => s.id === sessionId) : undefined;
    const text = cutLine(a.text, PROCEEDINGS_MAX.action);
    if (!session || !text) continue;
    const key = `${session.id}\u0000${lineKey(text)}`;
    if (seen.has(key) || (session.actions ?? []).some((x) => lineKey(x.text) === lineKey(text))) {
      continue;
    }
    seen.add(key);
    items.push({
      kind: "action",
      key,
      sessionId: session.id,
      session: oneLine(session.text) || "Untitled session",
      text,
    });
  }
  return items;
}

/** The proceedings text a summary suggestion keeps. */
export function proceedingsText(s: { text: string; themes: readonly string[] }): string {
  const themes = s.themes.length > 0 ? `\n\nThemes: ${s.themes.join("; ")}.` : "";
  return cutText(`${s.text.trim()}${themes}`, PROCEEDINGS_TEXT_MAX).trimEnd();
}

/** The task's answer without AI. */
export const openSpaceProceedingsFallback = (input: ProceedingsInput): ProceedingsOutput =>
  proceedingsFallback(input);

export const openSpaceProceedingsTask = lazyAiTask<ProceedingsInput, ProceedingsOutput>(
  {
    id: "open-space.proceedings",
    toolId: "open-space",
    fallback: openSpaceProceedingsFallback,
  },
  () => import("./open-space").then((m) => m.openSpaceProceedingsTask)
);
