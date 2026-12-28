import type { DependencyEdge, DependencyMap, ISODateString } from "@/lib/stores/workspace-types";
import { edgeStatus, edgeSummary, isOverdue } from "@/lib/dependencies/edges";
import { plural } from "@/lib/charts/chart-text";
import { dayLabel, dayNear } from "./format";
import { cleanEdges, dateClashes, flow, lastDue, type DateClash } from "./graph";

type Graph = Pick<DependencyMap, "nodes" | "edges">;

const dependencies = (n: number) => `${n} open ${n === 1 ? "dependency" : "dependencies"}`;

/** "Payments API → Checkout": who delivers, then who waits. */
export function flowText(map: Graph, e: DependencyEdge): string {
  const label = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? id;
  const { provider, consumer } = flow(e);
  return `${label(provider)} → ${label(consumer)}`;
}

/** Due date first; undated last. */
const byDue = (a: DependencyEdge, b: DependencyEdge) =>
  (a.due ?? "9999").localeCompare(b.due ?? "9999");

/**
 * "Profile → App is due 10 Mar but waits on Auth → Profile, due 30 Mar", with
 * the years when they differ: "due 30 Dec but waits on …, due 8 Jan" reads
 * the wrong way round.
 */
export function clashText(
  map: Graph,
  { edge, waitsOn }: DateClash,
  withYear = edge.due?.slice(0, 4) !== waitsOn.due?.slice(0, 4)
): string {
  return `${flowText(map, edge)} is due ${dayLabel(edge.due, withYear)} but waits on ${flowText(map, waitsOn)}, due ${dayLabel(waitsOn.due, withYear)}`;
}

/** The dates to look at again, as a second sentence; empty when none clash. */
function clashSentence(map: Graph, clashes: readonly DateClash[]): string {
  if (clashes.length === 0) return "";
  const more = clashes.length > 1 ? `, and ${clashes.length - 1} more like it` : "";
  return ` Check ${plural(clashes.length, "date")}: ${clashText(map, clashes[0])}${more}.`;
}

/**
 * "Last due date on the whole map: Profile → App, 24 Nov 2026, already past.
 * 2 open links have no date.": the end of what is planned, never the day
 * everything is clear.
 */
export function lastDueText(
  map: Graph,
  edges: readonly DependencyEdge[],
  today: ISODateString
): string {
  const { last, undated } = lastDue(edges);
  if (!last?.due) return "No link has a due date, so the map can't say when it is all clear.";
  const past = last.due < today ? ", already past" : "";
  const more =
    undated > 0
      ? ` ${plural(undated, "open link")} ${undated === 1 ? "has" : "have"} no date.`
      : "";
  return `Last due date on the whole map: ${flowText(map, last)}, ${dayLabel(last.due, true)}${past}.${more}`;
}

/**
 * The answer above the map: how much is still open, the dependency to chase
 * first (the most overdue, else the next one due), and any date that comes
 * before a link it waits on.
 *
 *   "3 open dependencies (1 at risk), 1 overdue: Payments API → Checkout, due 2 Nov."
 */
export function dependencyVerdict(map: Graph, today: ISODateString): string {
  if (map.nodes.length === 0) return "Nothing on the map yet.";
  const edges = cleanEdges(map);
  if (edges.length === 0) {
    return `${plural(map.nodes.length, "node")} on the map, with no dependencies between them yet.`;
  }
  const open = edges.filter((e) => edgeStatus(e) !== "resolved");
  if (open.length === 0) {
    return edges.length === 1
      ? "The one dependency on the map is resolved."
      : `All ${edges.length} dependencies on the map are resolved.`;
  }
  const s = edgeSummary(edges, today);
  const lead = `${dependencies(open.length)}${s.atRisk > 0 ? ` (${s.atRisk} at risk)` : ""}`;
  const check = clashSentence(map, dateClashes(edges));
  const overdue = open.filter((e) => isOverdue(e, today)).sort(byDue);
  if (overdue.length > 0) {
    const first = overdue[0];
    const which = overdue.length > 1 ? ", the oldest" : "";
    return `${lead}, ${overdue.length} overdue${which}: ${flowText(map, first)}, due ${dayNear(first.due, today)}.${check}`;
  }
  const next = open.filter((e) => e.due).sort(byDue)[0];
  if (!next) return `${lead}, none with a due date yet.`;
  return `${lead}, none overdue; next due: ${flowText(map, next)}, ${dayNear(next.due, today)}.${check}`;
}
