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

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { isIsoDate } from "@/lib/sprints/calendar";
import { useId, useState } from "react";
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
  /** The standalone menu can keep its review dialog mounted after the menu closes. */
  reviewDue?: () => void;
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
  reviewDue,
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
              id === "impediment" && reviewDue
                ? reviewDue()
                : sendHandoff(id, item, {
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

/** Only the receiving impediment gets a date. Re-read the source and links at
 * confirmation, since another tab can edit an action while this is open. */
export function ReviewDue({
  item,
  sentTo,
  getLinks,
  canLink,
  onLinksChange,
  onClose,
  restoreFocus,
}: SendToProps & { onClose: () => void; restoreFocus: () => void }) {
  const copyable = item.due?.length === 10 && isIsoDate(item.due);
  const [choice, setChoice] = useState<"copy" | "change" | "omit">(copyable ? "copy" : "omit");
  const [custom, setCustom] = useState(copyable ? item.due! : "");
  const [message, setMessage] = useState("");
  const due = choice === "copy" ? item.due : choice === "change" ? custom : undefined;
  const ready = choice === "omit" || (due?.length === 10 && isIsoDate(due));
  const send = () => {
    if (!ready) return;
    const link = sendHandoff(
      "impediment",
      { ...item, due },
      { getLinks: getLinks ?? (() => sentTo), setLinks: onLinksChange, canLink }
    );
    if (link) onClose();
    else
      setMessage(
        "The action or its links changed. Close this preview and check the action before trying again."
      );
  };
  const group = useId();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          restoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Raise an impediment</DialogTitle>
          <DialogDescription>
            The retro action keeps its own date. Later changes to either copy stay separate.
          </DialogDescription>
        </DialogHeader>
        <p className="break-words text-sm font-medium text-text">{item.title}</p>
        <p className="text-sm text-sub">
          Action due date · {copyable ? item.due : item.due ? "Invalid date" : "None set"}
        </p>
        <fieldset className="space-y-1">
          <legend className="mb-2 text-sm font-semibold">Impediment due date</legend>
          {(["copy", "change", "omit"] as const).map((id) =>
            id === "copy" && !copyable ? null : (
              <label key={id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={group}
                  value={id}
                  checked={choice === id}
                  onChange={() => setChoice(id)}
                />
                {id === "copy"
                  ? "Use the action date"
                  : id === "change"
                    ? "Choose another date"
                    : "Send without a date"}
              </label>
            )
          )}
          {choice === "change" && (
            <Input
              aria-label="New impediment date"
              type="date"
              value={custom}
              required
              aria-invalid={!ready}
              onChange={(e) => setCustom(e.target.value)}
            />
          )}
        </fieldset>
        {!ready && (
          <p role="alert" className="text-sm text-danger">
            Choose a valid calendar day.
          </p>
        )}
        {message && (
          <p role="alert" className="text-sm text-danger">
            {message}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!ready} onClick={send}>
            Create impediment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
