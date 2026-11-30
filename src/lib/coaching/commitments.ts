/**
 * Coaching actions for the 1:1 Meeting Tracker's "From coaching": the
 * action items (each model's commitment step, `ACTION_STEPS`) of open
 * coaching sessions with the 1:1's report. A session matches by team
 * member id when both sides have one, else by name (trimmed, any case).
 * Example sessions, sessions about your own situation and done sessions
 * are left out, and so is an action already on the meeting's agenda as
 * Add to agenda would put it there (one line, cut to the agenda's cap), so
 * a long action cut on add isn't offered again. Two actions that would
 * read the same on the agenda are offered once.
 *
 * It reads the stored rows through lib/coaching/rows.ts and never loads
 * the talk models, so the question banks stay off the 1:1 page. Pure and
 * server-safe.
 */

import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { nameKey } from "@/lib/team/names";
import type { CoachingSession } from "@/lib/stores/workspace-types";
import { ACTION_STEPS, readCoachingSessions } from "./rows";

/** What the panel needs of a 1:1. */
export interface CommitmentMeeting {
  report: string;
  reportMemberId?: string;
  agenda: readonly { text: string }[];
}

/** One coaching action the 1:1 can take. */
export interface OpenCommitment {
  sessionId: string;
  itemId: string;
  /** The action as the session holds it. */
  text: string;
  /** The text Add to agenda writes: one line, cut to the agenda's cap. */
  agendaText: string;
  /** Its day, YYYY-MM-DD, when it has one. */
  due?: string;
  /** The session's title (a topic). */
  title: string;
}

/** One line: line breaks and runs of spaces become one space. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A line's text for comparing: case and spaces don't count (the sectioned kit's `lineKey`, copied so the 1:1 page doesn't load the kit). */
const lineKey = (text: string): string => oneLine(text).toLowerCase();

/** The text Add to agenda writes for an action: one line, cut to `max` characters. */
export const agendaTextOf = (text: string, max: number): string =>
  cutText(oneLine(text), max).trimEnd();

/** Whether a session is with the 1:1's report: by member id when both have one, else by name. */
export function sessionIsWith(s: CoachingSession, meeting: CommitmentMeeting): boolean {
  if (s.self) return false;
  if (s.whoMemberId && meeting.reportMemberId) return s.whoMemberId === meeting.reportMemberId;
  const who = nameKey(s.who);
  return who !== "" && who === nameKey(meeting.report);
}

/**
 * The open coaching actions for a 1:1, earliest due first (undated last,
 * then by the session's day), from the stored session rows. `max` is the
 * agenda's cap (the 1:1's AGENDA_MAX).
 */
export function openCommitmentsFor(
  sessions: unknown,
  meeting: CommitmentMeeting,
  max: number
): OpenCommitment[] {
  const onAgenda = new Set(meeting.agenda.map((a) => lineKey(a.text)));
  const out: { item: OpenCommitment; day: string }[] = [];
  for (const s of readCoachingSessions(sessions)) {
    if (isExampleId(s.id) || s.status !== "open" || !sessionIsWith(s, meeting)) continue;
    for (const item of s.sections[ACTION_STEPS[s.model]] ?? []) {
      const agendaText = agendaTextOf(item.text, max);
      const key = lineKey(agendaText);
      if (!agendaText || onAgenda.has(key)) continue;
      onAgenda.add(key);
      out.push({
        item: {
          sessionId: s.id,
          itemId: item.id,
          text: item.text,
          agendaText,
          ...(item.due ? { due: item.due } : {}),
          title: s.title,
        },
        day: s.date,
      });
    }
  }
  const undated = "9999-12-31";
  return out
    .sort(
      (a, b) =>
        (a.item.due ?? undated).localeCompare(b.item.due ?? undated) || a.day.localeCompare(b.day)
    )
    .map((x) => x.item);
}
