import type { HealthCheck } from "@/lib/stores/workspace-types";
import { listAnd } from "@/lib/charts/chart-text";
import {
  activeDimensions,
  allDimensions,
  checkLabel,
  draftLight,
  draftShare,
  entryShare,
  hiddenRedText,
  hiddenReds,
  latestSavedCheck,
  moveSince,
  previousSavedCheck,
  scoreOf,
  sharePct,
  storedLight,
  type CheckOptions,
} from "@/lib/health-check/score";

const are = (names: string[]) => `${listAnd(names)} ${names.length === 1 ? "is" : "are"}`;

/**
 * The health check in one sentence: the check in progress once something
 * is rated, else the latest saved one. Health (yellow counts half), what is
 * red, the red votes behind other lights, and what moved since the check
 * before, slips first. A light that changed on a vote or two is said to be
 * that, not a slip.
 *
 *   "Health 69% (yellow counts half): Health of Codebase is red, and 3 of 8
 *    voted red on Speed; Fun slipped, Easy to Release improved since
 *    Sprint 14."
 */
export function healthVerdict(
  doc: HealthCheck,
  { today, ...opts }: CheckOptions & { today: string }
): string {
  const dims = activeDimensions(doc);
  const draftRated = dims.filter((d) => draftLight(doc.current, d.key) !== null);
  const latest = latestSavedCheck(doc, opts);

  if (draftRated.length === 0 && !latest) {
    return "No health check yet: rate each dimension below, or run an anonymous round.";
  }

  const fromDraft = draftRated.length > 0;
  const lightOf = (key: string) =>
    fromDraft ? draftLight(doc.current, key) : storedLight(latest ?? undefined, key);
  const keys = fromDraft ? draftRated : allDimensions(doc).filter((d) => lightOf(d.key) !== null);
  const pct = fromDraft ? sharePct(draftShare(doc)) : sharePct(entryShare(latest ?? undefined));
  const prev = fromDraft
    ? previousSavedCheck(doc, { date: doc.current.date ?? today }, opts)
    : latest
      ? previousSavedCheck(doc, { date: latest.date, id: latest.id }, opts)
      : null;

  const scores = fromDraft ? doc.current : (latest ?? undefined);
  const reds = keys.filter((d) => lightOf(d.key) === "red").map((d) => d.name);
  const behind = keys.flatMap((d) => {
    const hidden = hiddenReds(scoreOf(scores, d.key));
    return hidden ? [{ name: d.name, hidden }] : [];
  });
  const moves = keys.flatMap((d) => {
    const light = lightOf(d.key);
    const move = moveSince(prev, d.key, light, scoreOf(scores, d.key)?.votes);
    return move && light && move.trend !== "same" ? [{ name: d.name, light, ...move }] : [];
  });
  const named = (list: { name: string }[], what: string) =>
    list.length > 0 ? [`${listAnd(list.map((m) => m.name))} ${what}`] : [];

  const lead = fromDraft
    ? draftRated.length < dims.length
      ? `So far (${draftRated.length} of ${dims.length} rated), health ${pct}%`
      : `Health ${pct}%`
    : `The last saved check, ${checkLabel(latest!)}, read health ${pct}%`;
  const red =
    (reds.length > 0 ? `${are(reds)} red` : "nothing is red") +
    (behind.length > 0 ? `${reds.length > 0 ? ", and" : ", but"} ${hiddenRedText(behind)}` : "");
  const since = prev ? ` since ${checkLabel(prev)}` : "";
  // Slips first: a gain elsewhere never hides one.
  const clear = moves.filter((m) => !m.slight);
  const parts = [
    ...named(
      clear.filter((m) => m.trend === "down"),
      "slipped"
    ),
    ...named(
      clear.filter((m) => m.trend === "up"),
      "improved"
    ),
    ...(["red", "yellow", "green"] as const).flatMap((light) =>
      named(
        moves.filter((m) => m.slight && m.light === light),
        `turned ${light} on a vote or two`
      )
    ),
  ];
  const trend = parts.length > 0 ? `; ${parts.join(", ")}${since}` : "";
  return `${lead} (yellow counts half): ${red}${trend}.`;
}
