/**
 * A Scrum of Scrums entry and its edge on the Dependency Map. Pure, so the
 * page (app/(tools)/scrum-of-scrums/links.ts, which re-exports these) and
 * Amr's actions, in the tab and on the server, agree on where a dependency
 * stands.
 */

import { meetingDay } from "@/app/(tools)/scrum-of-scrums/agenda";
import { localDay } from "@/lib/sprints/series";
import { exampleId, isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import type { DependencyEdge, HandoffRef, SosEntry } from "@/lib/stores/workspace-types";
import { edgeStatus, withEdgeStatus } from "./edges";
import { findLinkedEdge, sameRef, type MapGraph, type WaitSides } from "./linked-edge";

/**
 * Nodes and edges that example entries put on the Dependency Map ("Add
 * dependency" on one of them) have ids starting with this, and example
 * entries find teams only among those nodes, never the user's own.
 */
export const SOS_EXAMPLE_MAP_PREFIX = exampleId("sos-map-");

export const entryRef = (e: Pick<SosEntry, "id">): HandoffRef => ({
  tool: "scrum-of-scrums",
  id: e.id,
});

/** Example entries see and draw only the example's own map nodes, never the user's. */
export const scopeOf = (e: Pick<SosEntry, "id">): string | undefined =>
  isExampleId(e.id) ? SOS_EXAMPLE_MAP_PREFIX : undefined;

/** When the entry was raised: an edge resolved before then isn't what it waits on. */
const raisedAt = (e: SosEntry): string | undefined => e.loggedAt || meetingDay(e) || undefined;

/**
 * The edge a dependency entry shows: the one it drew, else one another tool
 * drew for the same wait (`findLinkedEdge`: unresolved, or resolved since
 * the entry was raised).
 *
 * An entry resolved in its own data stays resolved: no borrowed edge is
 * matched to it, so a later dependency between the same two teams can't
 * drag it back onto the agenda. `asOpen` asks which edge it would show once
 * reopened, so Reopen can reopen that one too: also one resolved with the
 * entry on a day before it was logged, which holds that very day (`stampOf`).
 * One that only happens to be resolved around then was delivered earlier.
 */
export function edgeForEntry(
  map: MapGraph,
  entry: SosEntry,
  { asOpen = false }: { asOpen?: boolean } = {}
): DependencyEdge | undefined {
  if (entry.kind !== "dependency") return undefined;
  const linked = (on: MapGraph, sides?: WaitSides) =>
    findLinkedEdge(on, entryRef(entry), sides, scopeOf(entry));
  if (!asOpen && entry.status === "resolved") return linked(map);
  const sides = { from: entry.team, to: entry.blockedBy ?? "" };
  const day = asOpen ? localDay(entry.resolvedAt) : null;
  return (
    linked(map, { ...sides, since: raisedAt(entry) }) ??
    (day
      ? linked({ ...map, edges: map.edges.filter(withIt(day)) }, { ...sides, since: day })
      : undefined)
  );
}

/** Whether an edge was resolved together with an entry on `day`: none that another entry drew. */
const withIt = (day: string) => (e: DependencyEdge) =>
  e.resolvedAt === day && e.sourceRef?.tool !== "scrum-of-scrums";

/**
 * What an edge resolved on `day` stores: an earlier day as YYYY-MM-DD, which
 * is that day in every time zone; now for today, for no day and for one that
 * can't be read.
 */
function stampOf(day: string | undefined): string {
  const given = localDay(day);
  return given && given !== todayLocalISO() ? given : new Date().toISOString();
}

/**
 * The map once `entry` is resolved, on the day `on` when that is known, or
 * reopened: its edge follows, as on the page, and one it drew that is
 * resolved already takes the day given. Null when nothing on the map
 * changes. `entry` is the row as it was before: one already resolved closes
 * only an edge it drew itself, never a later dependency between the same two
 * teams.
 */
export function mapWithEntry<M extends MapGraph>(
  map: M | null | undefined,
  entry: SosEntry,
  resolved: boolean,
  on?: string
): M | null {
  const edge = map && edgeForEntry(map, entry, { asOpen: !resolved });
  if (!map || !edge) return null;
  if ((edgeStatus(edge) === "resolved") === resolved) {
    const day = localDay(on);
    const moves = resolved && day && day !== localDay(edge.resolvedAt);
    if (!moves || !sameRef(edge.sourceRef, entryRef(entry))) return null;
  }
  const next: DependencyEdge = resolved
    ? { ...edge, status: "resolved", resolvedAt: stampOf(on) }
    : withEdgeStatus(edge, "open");
  return { ...map, edges: map.edges.map((e) => (e.id === edge.id ? next : e)) };
}
