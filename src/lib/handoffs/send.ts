/**
 * Send an item to another tool, with Undo.
 *
 * Creates the target through its route and records a HandoffLink on the
 * source item, inside `undoable()`: Undo removes the target and the link
 * (and puts back an older link the send replaced). A route the item was
 * already sent on, whose target still exists, is refused, so a double click
 * or a second menu can't make a duplicate; so is an item the route says it
 * can't take yet (HandoffRoute.problem: an unrated risk), and one whose own
 * store says it can't hold another link (HandoffLinkStore.canLink: a row at
 * its size limit), before anything is made. Should the store still refuse
 * the link when it is written (setLinks returns false), what was made is
 * taken back and the send says it couldn't, rather than report a success
 * with no link back (audit V3 FLOW-02).
 */

import { undoable } from "@/lib/utils/undoable";
import { undoNote } from "@/lib/utils/undo-note";
import { sameJson } from "@/lib/sync/merge-changes";
import { toast } from "@/lib/utils/toast";
import { findLink, getHandoffRoute, liveLink, withLink, withoutLink } from "./registry";
import type { HandoffLink, HandoffRoute, HandoffRouteId, HandoffSource } from "./types";

export interface HandoffLinkStore {
  /** The source item's current links (read fresh). */
  getLinks: () => readonly HandoffLink[] | undefined;
  /**
   * Replace the source item's links. Return false when the write was
   * refused (the item is gone, or its row is at its size limit): a send then
   * takes back what it made. Any other result, or none, counts as saved, so
   * a store whose write helper returns something else needs no change.
   */
  setLinks: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => unknown;
  /**
   * Whether the source item can hold one more link now. Asked before the
   * target is made: false sends nothing, so no target is left without its
   * link and no success toast shows. Left out, every send may go ahead.
   */
  canLink?: () => boolean;
}

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * A fresh toast id for each send. A hand-off is a success (it destroys
 * nothing) that keeps its Undo, and an id of its own keeps two sends apart:
 * one built from the title would merge two items that share a name ("Fix
 * CI" twice) into one toast whose Undo takes back only the second.
 */
let handoffToastSeq = 0;
const nextHandoffToastId = (routeId: HandoffRouteId) => `handoff:${routeId}:${++handoffToastSeq}`;

/**
 * Thrown inside `apply` when the source refused its link, after what was
 * made is taken back: undoable() then shows no success toast or Undo.
 */
class LinkRefused extends Error {}

const LINK_REFUSED =
  "It couldn't keep a link to the new item (it may be at its size limit, or gone), so nothing was made.";

/** Whether `route` can take `src` now: a title, and nothing the route's own check refuses. */
const sendable = (route: HandoffRoute, src: HandoffSource): boolean =>
  Boolean(src.title.trim()) && !route.problem?.(src);

/**
 * Returns the new link, or null when nothing was sent (a blank title, a
 * source the route can't take yet, a live link on this route already, or a
 * source that can't hold the link, or refused it when it was written).
 */
export function sendHandoff(
  routeId: HandoffRouteId,
  src: HandoffSource,
  links: HandoffLinkStore
): HandoffLink | null {
  const route = getHandoffRoute(routeId);
  if (!sendable(route, src)) return null;
  if (liveLink(links.getLinks(), routeId)) return null;
  if (links.canLink && !links.canLink()) return null;
  // A dead link (its target is gone) is replaced, and comes back on Undo.
  const previous = findLink(links.getLinks(), routeId);
  let sent: HandoffLink | null = null;
  let original: unknown;
  try {
    undoable({
      label: route.doneLabel,
      description: `“${shortName(src.title)}”`,
      // Sending makes something new and destroys nothing: a success, with Undo.
      kind: "success",
      id: nextHandoffToastId(routeId),
      apply: () => {
        const link: HandoffLink = {
          route: routeId,
          targetId: route.send(src),
          at: new Date().toISOString(),
        };
        if (links.setLinks((cur) => withLink(cur, link)) === false) {
          // Left in place, it would have no link back, and a second send
          // would make it again.
          route.remove(link.targetId);
          throw new LinkRefused();
        }
        original = route.snapshot(link.targetId);
        sent = link;
      },
      revert: () => {
        const link = sent;
        if (!link) return;
        if (route.exists(link.targetId) && !sameJson(original, route.snapshot(link.targetId))) {
          undoNote(
            `Kept “${shortName(src.title)}” and its link because it changed after being sent.`
          );
          return;
        }
        route.remove(link.targetId);
        links.setLinks((cur) => {
          const rest = withoutLink(cur, link);
          return previous && !findLink(rest, routeId) ? [...rest, previous] : rest;
        });
      },
    });
  } catch (err) {
    if (!(err instanceof LinkRefused)) throw err;
    toast.error(`Couldn't send “${shortName(src.title)}”`, { description: LINK_REFUSED });
    return null;
  }
  return sent;
}

export interface HandoffBatchItem {
  src: HandoffSource;
  links: HandoffLinkStore;
}

/**
 * Send several items on one route with one toast and one Undo ("Sent 3
 * to the Risk Register"). Items with a blank title, a source the route
 * can't take yet, a live link on the route or no room for the link are
 * skipped, as `sendHandoff` would skip them. Undo removes every target and link this send made, and
 * puts back any dead link a send replaced. Should a send still throw, the
 * ones made before it are taken back first, so none is left with no Undo;
 * so are they when an item's store refuses its link, and nothing is sent.
 * Returns the new links, in the items' order.
 */
export function sendHandoffBatch(
  routeId: HandoffRouteId,
  items: readonly HandoffBatchItem[],
  label?: string
): HandoffLink[] {
  const route = getHandoffRoute(routeId);
  const todo = items.filter(
    (item) =>
      sendable(route, item.src) &&
      !liveLink(item.links.getLinks(), routeId) &&
      (item.links.canLink?.() ?? true)
  );
  if (todo.length === 0) return [];
  const previous = todo.map((item) => findLink(item.links.getLinks(), routeId));
  const sent: (HandoffLink | null)[] = todo.map(() => null);
  const originals: unknown[] = [];
  // Newest first, the way they were made in reverse: a target whose send
  // made a place for the rest (a retro action that started the current
  // retro) goes last, when that place is empty again and can go with it.
  const takeBack = (userUndo: boolean) => {
    let kept = 0;
    for (let i = todo.length - 1; i >= 0; i--) {
      const link = sent[i];
      if (!link) continue;
      // A failed send rolls back atomically. A later user Undo must keep any
      // work already begun at the destination, together with its source link.
      if (
        userUndo &&
        route.exists(link.targetId) &&
        !sameJson(originals[i], route.snapshot(link.targetId))
      ) {
        kept++;
        continue;
      }
      route.remove(link.targetId);
      const prior = previous[i];
      todo[i].links.setLinks((cur) => {
        const rest = withoutLink(cur, link);
        return prior && !findLink(rest, routeId) ? [...rest, prior] : rest;
      });
      sent[i] = null;
    }
    if (kept)
      undoNote(
        `Kept ${kept} changed ${kept === 1 ? "item and its link" : "items and their links"}.`
      );
  };
  try {
    undoable({
      label: label ?? route.doneLabel,
      description: todo.length === 1 ? `“${shortName(todo[0].src.title)}”` : `${todo.length} items`,
      kind: "success",
      id: nextHandoffToastId(routeId),
      apply: () => {
        try {
          todo.forEach((item, i) => {
            const link: HandoffLink = {
              route: routeId,
              targetId: route.send(item.src),
              at: new Date().toISOString(),
            };
            sent[i] = link;
            if (item.links.setLinks((cur) => withLink(cur, link)) === false) {
              throw new LinkRefused();
            }
            originals[i] = route.snapshot(link.targetId);
          });
        } catch (err) {
          // undoable() makes its toast only after apply: without this, the
          // targets sent so far would stay with no toast and no Undo.
          takeBack(false);
          throw err;
        }
      },
      revert: () => takeBack(true),
    });
  } catch (err) {
    if (!(err instanceof LinkRefused)) throw err;
    toast.error(
      todo.length === 1
        ? `Couldn't send “${shortName(todo[0].src.title)}”`
        : `Couldn't send ${todo.length} items`,
      {
        description:
          todo.length === 1
            ? LINK_REFUSED
            : "One of them couldn't keep a link to its new item (it may be at its size limit, or gone), so nothing was made.",
      }
    );
    return [];
  }
  return sent.filter((l): l is HandoffLink => l !== null);
}
