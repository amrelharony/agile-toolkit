import { shortName } from "@/components/prioritization/method-tool";
import { COST_OF_DELAY } from "@/lib/prioritization/methods";
import type { RankedRow } from "@/lib/prioritization/rank";
import { leaders, sameRank } from "@/lib/prioritization/ties";
import { todayIso } from "@/lib/sprints/series";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { dayText, fixedDateStart, laneOf } from "./lanes";

const quoted = (r: RankedRow) => `“${shortName(r.row.title)}”`;
const cd3Of = (r: RankedRow) => COST_OF_DELAY.format(r.result.score as number, r.extraPlaces);

/**
 * The answer over the lanes, in the order work should start: expedite
 * items now, the next fixed date (first when it has to start, after the
 * standard work while that fits in before it), the highest CD3 of the rest,
 * and a date the team can't make one item at a time, a tie named whole;
 * then a date nothing can save any more, and what still waits for a
 * duration or a profile. The order, CD3 and ranks are the registry's.
 */
export function codVerdict(rows: readonly RankedRow[], today: string = todayIso()): string {
  if (rows.length === 0) return "No initiatives yet.";
  const scored = rows.filter((r) => r.result.score !== null);
  const unscored = rows.length - scored.length;
  const waiting =
    unscored > 0 ? ` ${plural(unscored, "initiative")} not scored yet: add a duration.` : "";
  if (scored.length === 0) {
    return `None of the ${plural(rows.length, "initiative")} is scored yet: add a duration.`;
  }

  const parts: string[] = [];
  const expedite = scored.filter((r) => laneOf(r) === "expedite");
  if (expedite.length > 0) parts.push(`Expedite ${listAnd(expedite.map(quoted))} now.`);

  // The rows come in the registry's order, so the first of each is the one to
  // start next, and all that tie with it are named, never just the first one
  // stored. A date that has passed, or can't be made any more, is ordered by
  // CD3 with the rest.
  const starts = new Map(scored.map((r) => [r, fixedDateStart(r, today)]));
  const dates = scored.flatMap((r) => {
    const s = starts.get(r);
    return s && !s.missed ? [{ r, s }] : [];
  });
  const dated = dates.filter(({ s }) => !s.late);
  const late = dates.filter(({ s }) => s.late);
  // Dates that tie land on the same day after the same weeks of work.
  const { lead: fixed } = leaders(dated, (a, b) => sameRank(a.r, b.r));
  const byCost = (r: RankedRow) => starts.get(r)?.missed === true || starts.get(r)?.late === true;
  const pool = (r: RankedRow) => (byCost(r) ? "standard" : laneOf(r));
  const { lead: top } = leaders(
    scored.filter((r) => byCost(r) || !["expedite", "fixed_date"].includes(laneOf(r))),
    (a, b) => pool(a) === pool(b) && a.result.score === b.result.score
  );
  const sayTop = () => {
    // A late date on its own needs no order, only the news.
    if (top.length === 0 || (scored.length === 1 && late.length === 1)) return;
    const names = listAnd(top.map(quoted));
    const cd3 = cd3Of(top[0]);
    parts.push(
      top.length === 1
        ? parts.length > 0
          ? `Of the rest, do ${names} first (CD3 ${cd3}).`
          : `Do first: ${names} (CD3 ${cd3}).`
        : parts.length > 0
          ? `Of the rest, ${names} tie for first at CD3 ${cd3}.`
          : `Do first: ${names} tie at CD3 ${cd3}.`
    );
  };
  const waits = fixed[0]?.s.waits === true;
  if (waits) sayTop();
  if (fixed.length > 0) {
    const { s } = fixed[0];
    const who = listAnd(fixed.map((x) => quoted(x.r)));
    const many = fixed.length > 1;
    const land = dayText(s.fixedDate, today);
    const start = dayText(s.startBy, today);
    // Earlier than its own weeks ask for: the date after it needs them.
    const { s: last } = fixed[fixed.length - 1];
    const after = last.startBy < last.latestStart ? dated[fixed.length] : undefined;
    const leave = after ? ` and leave time for ${quoted(after.r)}` : "";
    parts.push(
      s.waits
        ? `${who} can wait: start ${many ? "the first" : "it"} by ${start} to land ${many ? "them " : ""}by ${land}${leave}.`
        : many
          ? `${who} must land by ${land}: start the first by ${start}${leave}.`
          : `${who} must start by ${start} to land by ${land}${leave}.`
    );
  }
  // In time on its own, but not after the work before it.
  const squeezed = dated.find(({ s }) => s.daysLate > 0);
  if (squeezed?.s.doneOn) {
    parts.push(
      `One at a time, ${quoted(squeezed.r)} would land on ${dayText(squeezed.s.doneOn, today)}, ${plural(squeezed.s.daysLate, "day")} after its date: work on two at once, or agree a new date.`
    );
  }
  if (!waits) sayTop();
  if (late.length > 0) {
    const { r, s } = late[0];
    const more =
      late.length === 1
        ? ""
        : late.length === 2
          ? `, and ${quoted(late[1].r)} is late too`
          : `, and ${late.length - 1} more are late too`;
    parts.push(
      `${quoted(r)} is late: it had to start by ${dayText(s.latestStart, today)} to land by ${dayText(s.fixedDate, today)}${more}.`
    );
  }

  const noLane = scored.filter((r) => laneOf(r) === "none").length;
  const lanes =
    noLane > 0
      ? ` ${plural(noLane, "initiative has", "initiatives have")} no urgency profile yet.`
      : "";
  return `${parts.join(" ")}${lanes}${waiting}`;
}
