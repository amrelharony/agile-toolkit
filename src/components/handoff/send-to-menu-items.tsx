"use client";

/**
 * The "Send to…" menu's items: one per route, or "Sent · Open" (a link to
 * the target) for a route the item was already sent on while that target
 * still exists. Sending is undoable: Undo removes the new item and the link.
 *
 * A route the item can't take yet (an unrated risk, a rule the Working
 * Agreement already has) is greyed out with the route's own reason
 * (`HandoffRoute.problem`) under its name. The item is named by its label
 * alone (aria-labelledby), so the reason never changes what it's called; the
 * reason is its description. It stays reachable with the arrow keys
 * (aria-disabled, as the ARIA menu pattern advises for disabled items), so a
 * keyboard or screen reader user hears why too; choosing it sends nothing.
 *
 * This module brings the hand-off registry, every target and the sender, so
 * pages never import it: `SendToMenu` and `SendToMenuItems` in
 * ./send-to-menu load it when a menu first shows its items.
 */

import { useId } from "react";
import Link from "@/components/motion/transition-link";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import { sendHandoff } from "@/lib/handoffs/send";
import type { HandoffLink, HandoffRouteId, HandoffSource } from "@/lib/handoffs/types";

export interface SendToProps {
  /** Routes this item may take, in menu order. */
  routes: readonly HandoffRouteId[];
  /** The item to send. */
  item: HandoffSource;
  /** Where the item was already sent. */
  sentTo: readonly HandoffLink[] | undefined;
  /**
   * Record a change to the item's links (the send, or its Undo). Return false
   * when the write was refused: the send then takes back what it made and
   * says it couldn't send (lib/handoffs/send).
   */
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => unknown;
  /** Read the item's freshest links; defaults to `sentTo`. */
  getLinks?: () => readonly HandoffLink[] | undefined;
  /** Whether the item can hold one more link (asked before anything is made); defaults to yes. */
  canLink?: () => boolean;
  /** Menu item text per route; defaults to the route's name. */
  itemLabels?: Partial<Record<HandoffRouteId, string>>;
}

/** The menu items alone, for an existing DropdownMenuContent. */
export function SendToMenuItems({
  routes,
  item,
  sentTo,
  onLinksChange,
  getLinks,
  canLink,
  itemLabels,
}: SendToProps) {
  // One per menu: a page can show several items' menus, and Kickoff puts
  // several of these in one menu, so each reason's id is its own.
  const uid = useId();
  const blank = !item.title.trim();
  return (
    <>
      {routes.map((id) => {
        const route = getHandoffRoute(id);
        const label = itemLabels?.[id] ?? route.label;
        const link = liveLink(sentTo, id);
        if (link) {
          return (
            <DropdownMenuItem key={id} asChild>
              <Link href={route.targetHref(link.targetId)}>
                <span className="flex-1">{label}</span>
                <span className="text-xs text-success">Sent · Open</span>
              </Link>
            </DropdownMenuItem>
          );
        }
        // A source the route can't take yet (an unrated risk) would send
        // nothing: greyed, with the route's reason under it.
        const reason = blank ? null : route.problem?.(item)?.trim() || null;
        if (reason) {
          const labelId = `${uid}-${id}`;
          const reasonId = `${labelId}-why`;
          return (
            <DropdownMenuItem
              key={id}
              aria-disabled="true"
              aria-labelledby={labelId}
              aria-describedby={reasonId}
              // Typing ahead matches the name, not the reason.
              textValue={label}
              // Nothing to send: the menu stays open on the reason.
              onSelect={(event) => event.preventDefault()}
              // The name greys; the reason under it stays readable.
              className="flex-col items-start gap-0.5"
            >
              <span id={labelId} className="min-w-0 opacity-50">
                {label}
              </span>
              <span id={reasonId} className="min-w-0 text-xs text-sub">
                {reason}
              </span>
            </DropdownMenuItem>
          );
        }
        return (
          <DropdownMenuItem
            key={id}
            // A blank title sends nothing (the menu's trigger is off for one anyway).
            disabled={blank}
            onSelect={() =>
              sendHandoff(id, item, {
                getLinks: getLinks ?? (() => sentTo),
                setLinks: onLinksChange,
                canLink,
              })
            }
          >
            {label}
          </DropdownMenuItem>
        );
      })}
    </>
  );
}
