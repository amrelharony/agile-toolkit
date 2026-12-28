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
 * reopened, so Reopen can reopen that one too: first the one that resolving
 * the entry closed (`closedWith`), whoever drew it and on whatever day.
 * Edges resolved before that was kept are told by their day (`withIt`). One
 * that only happens to be resolved around then was delivered earlier.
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
    linked(map) ??
    (asOpen ? closedWith(map, entry) : undefined) ??
    linked(map, { ...sides, since: raisedAt(entry) }) ??
    (day
      ? linked({ ...map, edges: map.edges.filter(withIt(day)) }, { ...sides, since: day })
      : undefined)
  );
}

/**
 * The edge that resolving `entry` closed, whoever drew it, while both are
 * still resolved and it joins the two teams the entry names: an entry edited
 * to wait on another team has let it go.
 */
function closedWith(map: MapGraph, entry: SosEntry): DependencyEdge | undefined {
  if (entry.kind !== "dependency" || entry.status !== "resolved") return undefined;
  const ref = entryRef(entry);
  const sides = { from: entry.team, to: entry.blockedBy ?? "" };
  // As it was found when it was closed: open, by its two teams.
  const joins = (e: DependencyEdge) =>
    findLinkedEdge({ ...map, edges: [{ ...e, status: "open" }] }, ref, sides, scopeOf(entry));
  return map.edges.find(
    (e) => edgeStatus(e) === "resolved" && sameRef(e.resolvedWith, ref) && Boolean(joins(e))
  );
}

/**
 * Whether an edge that doesn't say what it was resolved with looks resolved
 * together with an entry on `day`: it holds that very day (`stampOf`). None
 * that another entry drew.
 */
const withIt = (day: string) => (e: DependencyEdge) =>
  e.resolvedAt === day && !e.resolvedWith && e.sourceRef?.tool !== "scrum-of-scrums";

/** A time of day followed by its zone: "2027-01-14T23:30:00Z", "… 01:30+02:00", "… GMT". */
const ZONED = /\d:\d\d.*(?:z|gmt|utc|[+-]\d\d:?\d\d)$/i;

/** A date and time that names its zone, as an ISO moment; null for anything else. */
function momentOf(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  const at = ZONED.test(text) ? Date.parse(text) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

/**
 * What an edge resolved on `day` stores: an earlier day as YYYY-MM-DD, which
 * is that day in every time zone; now for today, for no day and for one that
 * can't be read. A moment stays that moment: cut to the server's day, one
 * near midnight showed a day off the entry's own to a reader elsewhere.
 */
function stampOf(day: string | undefined): string {
  const given = momentOf(day) ?? localDay(day);
  return given && given !== todayLocalISO() ? given : new Date().toISOString();
}

/** Whether `on` gives a day, or a moment, that an edge resolved already doesn't have. */
function movesTo(edge: DependencyEdge, on: string | undefined): boolean {
  const moment = momentOf(on);
  if (moment) return moment !== edge.resolvedAt;
  const day = localDay(on);
  return day !== null && day !== localDay(edge.resolvedAt);
}

/**
 * The map once `entry` is resolved, on the day `on` when that is known, or
 * reopened: its edge follows, as on the page, and one resolved already that
 * it drew, or that was resolved with it, takes the day given. Null when
 * nothing on the map changes. `entry` is the row as it was before: one
 * already resolved closes only an edge it drew itself, never a later
 * dependency between the same two teams.
 */
export function mapWithEntry<M extends MapGraph>(
  map: M | null | undefined,
  entry: SosEntry,
  resolved: boolean,
  on?: string
): M | null {
  const ref = entryRef(entry);
  const edge = map && (edgeForEntry(map, entry, { asOpen: !resolved }) ?? closedWith(map, entry));
  if (!map || !edge) return null;
  const done = edgeStatus(edge) === "resolved";
  if (done === resolved) {
    const follows = sameRef(edge.sourceRef, ref) || sameRef(edge.resolvedWith, ref);
    if (!resolved || !follows || !movesTo(edge, on)) return null;
  }
  const next: DependencyEdge = resolved
    ? {
        ...edge,
        status: "resolved",
        resolvedAt: stampOf(on),
        ...(done ? {} : { resolvedWith: ref }),
      }
    : withEdgeStatus(edge, "open");
  return { ...map, edges: map.edges.map((e) => (e.id === edge.id ? next : e)) };
}
