import type { RetroActionSummary, RatedRetro } from "@/lib/retro/actions";
import { fisherMidP } from "@/lib/analytics/fisher";
import { enoughData } from "@/lib/analytics/min-sample";
import { pct, ratedRetros, totals } from "./follow-through";

/** How many recent retros the verdict sums: one retro's count is noise, a quarter's is history. */
export const VERDICT_RETROS = 3;

/** A difference this unlikely between two equal shares is called a change (Fisher's mid-P). */
const CHANGE_P = 0.1;

const DAY_MS = 86_400_000;

interface Counted {
  agreed: number;
  done: number;
}

/**
 * The recent retros against the ones before, each older retro counted when
 * it was as many days old as its newer counterpart is now. An action keeps
 * getting done for months, so today's counts give older retros a head start
 * and a steady team would read as slipping every time. Null when a retro has
 * no date, or an action done on a day nobody kept: it can't be placed, and
 * without it the counts here wouldn't match the share said beside them.
 */
function atSamePoint(
  recent: readonly RatedRetro[],
  before: readonly RatedRetro[],
  now: number
): { recent: Counted; before: Counted } | null {
  const out = { recent: { agreed: 0, done: 0 }, before: { agreed: 0, done: 0 } };
  for (let i = 0; i < recent.length; i++) {
    const age = (now - Date.parse(recent[i].archivedAt ?? "")) / DAY_MS;
    if (!before[i] || !Number.isFinite(age)) return null;
    if (recent[i].undated > 0 || before[i].undated > 0) return null;
    out.recent.agreed += recent[i].agreed;
    out.recent.done += recent[i].done;
    out.before.agreed += before[i].agreed;
    out.before.done += before[i].doneAfter.filter((days) => days <= age).length;
  }
  return out;
}

/** "5 actions open, 1 overdue", or that nothing is open. */
function openPart(summary: RetroActionSummary): string {
  const total = summary.open + summary.done;
  if (summary.open === 0) {
    return total === 1
      ? "Nothing open: the one action is done"
      : `Nothing open: all ${total} actions are done`;
  }
  const open = `${summary.open} ${summary.open === 1 ? "action" : "actions"} open`;
  return summary.overdue > 0 ? `${open}, ${summary.overdue} overdue` : open;
}

/**
 * "the last 3 retros got 7 of 12 actions done (58%)": the recent retros'
 * follow-through so far. The percentage needs MIN_SAMPLE.average actions
 * behind it. The comparison with the retros before needs MIN_SAMPLE.trend
 * rated retros, is made at the same point (atSamePoint), and is called up
 * or down only when it is more than chance would give; otherwise both
 * counts are there to read.
 */
function followThroughPart(rows: readonly RatedRetro[], now: number): string | null {
  const rated = ratedRetros(rows);
  if (rated.length === 0) return null;
  const recent = rated.slice(-VERDICT_RETROS);
  const { agreed, done } = totals(recent);
  const who = recent.length === 1 ? "the last retro" : `the last ${recent.length} retros`;
  let part = `${who} got ${done} of ${agreed} ${agreed === 1 ? "action" : "actions"} done`;
  if (!enoughData(agreed, "average")) return part;
  part += ` (${pct(done / agreed)})`;
  if (!enoughData(rated.length, "trend")) return part;
  const same = atSamePoint(recent, rated.slice(-2 * VERDICT_RETROS, -VERDICT_RETROS), now);
  if (!same || !enoughData(same.before.agreed, "average")) return part;
  const { recent: last, before } = same;
  if (fisherMidP(last.done, last.agreed, before.done, before.agreed) < CHANGE_P) {
    const up = last.done / last.agreed > before.done / before.agreed;
    return `${part}, ${up ? "up" : "down"} from ${pct(before.done / before.agreed)} at the same point in the ${VERDICT_RETROS} before`;
  }
  return `${part}; the ${VERDICT_RETROS} before had ${before.done} of ${before.agreed} at the same point`;
}

/**
 * The one-sentence answer above the list: what is still open, and whether
 * the team does what it agrees in its retros. `followThrough` is rateRetros'
 * settled rows.
 */
export function retroActionsVerdict(
  summary: RetroActionSummary,
  followThrough: readonly RatedRetro[],
  now: number = Date.now()
): string {
  if (summary.open + summary.done === 0) return "No action items yet.";
  const rate = followThroughPart(followThrough, now);
  return rate ? `${openPart(summary)}; ${rate}.` : `${openPart(summary)}.`;
}
