import type { ISODateString, SosEntry } from "@/lib/stores/workspace-types";
import { listAnd } from "@/lib/charts/chart-text";
import {
  STALE_DAYS,
  ageDays,
  asOfMeeting,
  carriedForward,
  meetingDay,
  resolvedDay,
  type ResolvedDay,
  type TrackedStatus,
} from "./agenda";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The one-sentence state of a meeting's agenda: what's still open (its own
 * entries plus what carried forward), how much of it is stale, and what
 * the meeting recorded. A past meeting is told as it was: what has been
 * resolved since still counts, and the sentence says so.
 *
 *   "2 open blockers (1 raised 3 or more days ago) and 2 open dependencies
 *    on the agenda; 1 decision recorded."
 *   "1 open blocker on the agenda, resolved since."
 */
export function meetingVerdict(
  entries: readonly SosEntry[],
  date: ISODateString,
  today: ISODateString,
  status: (e: SosEntry) => TrackedStatus | null,
  resolvedOn: ResolvedDay = (e) => resolvedDay(e)
): string {
  const own = entries.filter((e) => meetingDay(e) === date);
  const agenda = [...carriedForward(entries, date, status, resolvedOn), ...own];
  if (agenda.length === 0) return "Nothing logged for this meeting yet.";

  const since = agenda.filter((e) => (resolvedOn(e) ?? "") > date);
  const open = agenda.filter((e) => status(e) === "open" || since.includes(e));
  const blockers = open.filter((e) => e.kind === "blocker");
  const deps = open.filter((e) => e.kind === "dependency");
  const asOf = asOfMeeting(date, today);
  const stale = blockers.filter((e) => (ageDays(e, asOf) ?? 0) >= STALE_DAYS).length;
  const ago = date < today ? "earlier" : "ago";

  const tracked: string[] = [];
  if (blockers.length > 0) {
    tracked.push(
      `${count(blockers.length, "open blocker", "open blockers")}${
        stale > 0 ? ` (${stale} raised ${STALE_DAYS} or more days ${ago})` : ""
      }`
    );
  }
  if (deps.length > 0) tracked.push(count(deps.length, "open dependency", "open dependencies"));

  const decisions = own.filter((e) => e.kind === "decision").length;
  const updates = own.filter((e) => e.kind === "update").length;
  const records = [
    ...(decisions > 0 ? [count(decisions, "decision", "decisions")] : []),
    ...(updates > 0 ? [count(updates, "update", "updates")] : []),
  ];
  const recorded = records.length > 0 ? `${listAnd(records)} recorded` : "";

  if (tracked.length === 0) {
    return `No open blockers or dependencies${recorded ? `; ${recorded}` : ""}.`;
  }
  let done = "";
  if (since.length > 0) {
    if (since.length < open.length) done = `; ${since.length} of them resolved since`;
    else done = since.length === 1 ? ", resolved since" : ", all resolved since";
  }
  return `${listAnd(tracked)} on the agenda${done}${recorded ? `; ${recorded}` : ""}.`;
}
