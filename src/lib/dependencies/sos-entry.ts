/**
 * A Scrum of Scrums entry and its edge on the Dependency Map. Pure, so the
 * page (app/(tools)/scrum-of-scrums/links.ts, which re-exports these) and
 * Amr's actions, in the tab and on the server, agree on where a dependency
 * stands.
 */

import { meetingDay } from "@/app/(tools)/scrum-of-scrums/agenda";
import { exampleId, isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import type { DependencyEdge, HandoffRef, SosEntry } from "@/lib/stores/workspace-types";
import { edgeStatus, withEdgeStatus } from "./edges";
import { findLinkedEdge, type MapGraph } from "./linked-edge";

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
 * reopened, so Reopen can reopen that one too.
 */
export function edgeForEntry(
  map: MapGraph,
  entry: SosEntry,
  { asOpen = false }: { asOpen?: boolean } = {}
): DependencyEdge | undefined {
  if (entry.kind !== "dependency") return undefined;
  const borrow = asOpen || entry.status !== "resolved";
  return findLinkedEdge(
    map,
    entryRef(entry),
    borrow ? { from: entry.team, to: entry.blockedBy ?? "", since: raisedAt(entry) } : undefined,
    scopeOf(entry)
  );
}

/**
 * When a dependency said to be resolved on `day` was: noon of an earlier
 * day, which is that day in the time zones around too; now for today, for no
 * day and for one that can't be read.
 */
function momentOf(day: string | undefined): Date {
  const now = new Date();
  if (!day || day === todayLocalISO(now)) return now;
  const at = new Date(/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T12:00:00` : day);
  return Number.isNaN(at.getTime()) ? now : at;
}

/**
 * The map once `entry` is resolved, on the day `on` when that is known, or
 * reopened: its edge follows, as on the page. Null when nothing on the map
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
  if (!map || !edge || (edgeStatus(edge) === "resolved") === resolved) return null;
  const next = withEdgeStatus(edge, resolved ? "resolved" : "open", momentOf(on));
  return { ...map, edges: map.edges.map((e) => (e.id === edge.id ? next : e)) };
}
