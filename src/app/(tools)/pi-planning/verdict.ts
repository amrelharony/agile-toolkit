import type { DependencyMap, ISODateString } from "@/lib/stores/workspace-types";
import { fmt, listAnd, plural } from "@/lib/charts/chart-text";
import { dependencyViews, ipLoad, overloads, teamLoad, tidyPoints } from "./load";
import type { PiState } from "./store";

type Graph = Pick<DependencyMap, "nodes" | "edges">;

/**
 * The one-sentence answer above the board: planned against capacity, the
 * features not sized yet (their points aren't in the total), which cells
 * are over, and how many dependencies are still open.
 *
 *   "3 teams plan 120 feature points against a capacity of 375 (32%), not
 *    counting 1 feature that isn't sized yet; over capacity: Checkout in
 *    iteration 2; 2 open dependencies (1 overdue)."
 *   "1 team plans 125 feature points against a capacity of 100 (125%); 25
 *    points sit in the IP iteration."
 */
export function piVerdict(state: PiState, map: Graph, today: ISODateString): string {
  const teams = state.teams;
  if (teams.length === 0) return "No teams on the board yet.";
  const loads = teams.map((t) => teamLoad(state, t));
  const planned = tidyPoints(loads.reduce((a, l) => a + l.planned, 0));
  const withCapacity = loads.filter((l) => l.capacity !== null);
  const capacity = withCapacity.reduce((a, l) => a + (l.capacity as number), 0);

  let text = `${plural(teams.length, "team")} ${teams.length === 1 ? "plans" : "plan"} ${fmt(planned)} feature ${planned === 1 ? "point" : "points"}`;
  if (withCapacity.length === teams.length) {
    text += ` against a capacity of ${fmt(capacity)} (${Math.round((planned / capacity) * 100)}%)`;
  } else if (withCapacity.length === 0) {
    text += ", with no velocity set yet";
  } else {
    const missing = teams.length - withCapacity.length;
    text += ` (${plural(missing, "team")} without a velocity yet)`;
  }
  const unsized = loads.reduce((a, l) => a + l.unsized, 0);
  if (unsized > 0) {
    text += `, not counting ${plural(unsized, "feature")} that ${unsized === 1 ? "isn't" : "aren't"} sized yet`;
  }

  // The IP iteration gets its own words: it is over with any feature in it.
  const over = overloads(state).filter((o) => !o.ip);
  const ip = ipLoad(state);
  if (over.length > 0) {
    const name = (id: string) => teams.find((t) => t.id === id)?.name ?? "A team";
    const named = over.slice(0, 2).map((o) => `${name(o.teamId)} in iteration ${o.iteration + 1}`);
    if (over.length > 2) named.push(`${over.length - 2} more`);
    text += `; over capacity: ${listAnd(named)}`;
  } else if (withCapacity.length > 0 && ip.features === 0) {
    text += "; no team is over capacity";
  }

  if (ip.features > 0) {
    text +=
      ip.planned > 0
        ? `; ${fmt(ip.planned)} ${ip.planned === 1 ? "point sits" : "points sit"} in the IP iteration`
        : `; ${plural(ip.features, "feature")} ${ip.features === 1 ? "sits" : "sit"} in the IP iteration`;
  }

  const deps = dependencyViews(state, map, today);
  const open = deps.filter((d) => d.status !== "resolved");
  const late = deps.filter((d) => d.overdue).length;
  if (open.length > 0) {
    text += `; ${open.length} open ${open.length === 1 ? "dependency" : "dependencies"}${
      late > 0 ? ` (${late} overdue)` : ""
    }`;
  } else if (deps.length > 0) {
    text += "; every dependency is resolved";
  }
  return `${text}.`;
}
