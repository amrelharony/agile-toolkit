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
 * items now, the fixed date whose latest start comes first (or is already
 * past), then the highest CD3 of the rest, a tie named whole; and what
 * still waits for a duration or a profile. Lanes, CD3 and ranks are the
 * registry's.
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

  // The rows come in the registry's order, so the first fixed date with a
  // start is the one that must start soonest; any that tie with it (the
  // same latest start and CD3: the same rank) are named with it.
  const dated = scored.flatMap((r) => {
    const s = fixedDateStart(r, today);
    return s ? [{ r, s }] : [];
  });
  const { lead: fixed } = leaders(dated, (a, b) => sameRank(a.r, b.r));
  if (fixed.length > 0) {
    const { late, latestStart } = fixed[0].s;
    const start = dayText(latestStart, today);
    const landOf = (x: (typeof fixed)[number]) => dayText(x.s.fixedDate, today);
    // Tied rows share a latest start, not always a landing day: then each names its own.
    const oneLand = new Set(fixed.map((x) => x.s.fixedDate)).size === 1;
    const who = listAnd(
      fixed.map((x) => (oneLand ? quoted(x.r) : `${quoted(x.r)} (to land by ${landOf(x)})`))
    );
    const land = oneLand ? ` to land by ${landOf(fixed[0])}` : "";
    const many = fixed.length > 1;
    parts.push(
      late
        ? `${who} ${many ? "are" : "is"} late: ${many ? "they" : "it"} had to start by ${start}${land}.`
        : `${who} must start by ${start}${land}.`
    );
  }

  // The highest CD3 of the rest, every one that ties with it (the same lane
  // and CD3: the same rank) named, never just the first one stored.
  const rest = scored.filter((r) => laneOf(r) !== "expedite" && laneOf(r) !== "fixed_date");
  const { lead } = leaders(rest, sameRank);
  if (lead.length > 0) {
    const names = listAnd(lead.map(quoted));
    const cd3 = cd3Of(lead[0]);
    parts.push(
      lead.length === 1
        ? parts.length > 0
          ? `Of the rest, do ${names} first (CD3 ${cd3}).`
          : `Do first: ${names} (CD3 ${cd3}).`
        : parts.length > 0
          ? `Of the rest, ${names} tie for first at CD3 ${cd3}.`
          : `Do first: ${names} tie at CD3 ${cd3}.`
    );
  }

  const noLane = scored.filter((r) => laneOf(r) === "none").length;
  const lanes =
    noLane > 0
      ? ` ${plural(noLane, "initiative has", "initiatives have")} no urgency profile yet.`
      : "";
  return `${parts.join(" ")}${lanes}${waiting}`;
}
