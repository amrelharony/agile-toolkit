"use client";

/**
 * "Send to…": hand an item to another tool (a retro action to the Kanban
 * backlog, a premortem cause to the Risk Register, …).
 *
 * `SendToMenu` is the trigger plus menu. `SendToMenuItems` renders just the
 * items, for a tool that already has a menu on the item (Story Mapper).
 * A route the item was already sent on shows "Sent · Open", a link to the
 * target, while that target still exists. Sending is undoable: Undo removes
 * the new item and the link.
 *
 * Nothing is greyed out without saying why: a send that can't happen at all
 * (an example row) passes `disabledReason`, shown beside the off trigger,
 * and a route the item can't take yet shows its own reason under its name
 * inside the menu (./send-to-menu-items).
 *
 * The items need the hand-off registry, every target and the sender, which
 * no page needs to draw the trigger. They load (./send-to-menu-items) the
 * first time a pointer or focus reaches a trigger, so they are usually in by
 * the time the menu opens; until then the menu says it is loading.
 */

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Check, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { SendToProps } from "./send-to-menu-items";

export type { SendToProps } from "./send-to-menu-items";

type ItemsModule = typeof import("./send-to-menu-items");

let itemsModule: ItemsModule | null = null;
let itemsLoad: Promise<ItemsModule> | null = null;
const itemsListeners = new Set<() => void>();

/**
 * Loads the menu items (once), resolving when they can draw; every menu
 * waiting on them draws them then. A failed load is tried again on the next
 * call. A test that opens a menu and picks an item at once awaits this first.
 */
export function loadSendToMenuItems(): Promise<ItemsModule> {
  itemsLoad ??= import("./send-to-menu-items").then(
    (mod) => {
      itemsModule = mod;
      itemsListeners.forEach((listener) => listener());
      return mod;
    },
    (error: unknown) => {
      itemsLoad = null;
      throw error;
    }
  );
  return itemsLoad;
}

/** Starts the load early (a pointer or focus on a trigger); a failure waits for the menu's own try. */
export function preloadSendToMenuItems() {
  loadSendToMenuItems().catch(() => {});
}

const subscribeItems = (listener: () => void) => {
  itemsListeners.add(listener);
  return () => {
    itemsListeners.delete(listener);
  };
};
const loadedItems = () => itemsModule;

/** The menu items alone, for an existing DropdownMenuContent. */
export function SendToMenuItems(props: SendToProps) {
  const mod = useSyncExternalStore(subscribeItems, loadedItems, () => null);
  const [failed, setFailed] = useState(false);
  // The menu's content mounts as it opens: an earlier failed load is tried again then.
  useEffect(() => {
    if (mod) return;
    let live = true;
    loadSendToMenuItems().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [mod]);
  if (mod) return <mod.SendToMenuItems {...props} />;
  return (
    <DropdownMenuItem disabled>
      {failed ? "Couldn't load where to send it. Close and try again." : "Loading…"}
    </DropdownMenuItem>
  );
}

export function SendToMenu({
  className,
  disabled,
  disabledReason,
  ...props
}: SendToProps & {
  className?: string;
  disabled?: boolean;
  /**
   * Why this item can't be sent at all ("Example rounds can't be sent."):
   * turns the trigger off and shows the reason beside it, as the trigger's
   * description, so nobody is left wondering why it's grey. Pass it only
   * while it stops the send: an off trigger hides "Sent · Open" too. A route
   * the item can't take yet says why inside the menu by itself.
   */
  disabledReason?: string | null;
}) {
  const reasonId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState(false);
  const DateReview = review ? loadedItems()?.ReviewDue : null;
  const canReview = props.item.sourceRef.tool === "retro" && props.routes.includes("impediment");
  const title = props.item.title.trim();
  const sent = (props.sentTo ?? []).length > 0;
  const reason = disabledReason?.trim() || null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || reason !== null || !title}
            // Rows repeat this button, so its name says which item (and starts
            // with the visible text).
            aria-label={`Send to… ${title}${sent ? " (sent)" : ""}`.trim()}
            aria-describedby={reason ? reasonId : undefined}
            className={cn(
              "min-touch-coarse h-7 gap-1.5 px-2 text-xs text-sub hover:text-accent",
              className
            )}
            onPointerEnter={preloadSendToMenuItems}
            onFocus={preloadSendToMenuItems}
          >
            {sent ? (
              <Check className="text-success" aria-hidden="true" />
            ) : (
              <Send aria-hidden="true" />
            )}
            Send to…
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(e) => {
            if (review) e.preventDefault();
          }}
        >
          <DropdownMenuLabel className="text-xs font-medium text-sub">Send to</DropdownMenuLabel>
          <SendToMenuItems {...props} reviewDue={canReview ? () => setReview(true) : undefined} />
        </DropdownMenuContent>
      </DropdownMenu>
      {DateReview && !disabled && (
        <DateReview
          {...props}
          onClose={() => setReview(false)}
          restoreFocus={() => trigger.current?.focus()}
        />
      )}
      {/* Beside the trigger, in the caller's row; nothing at all without a reason. */}
      {reason && (
        <span id={reasonId} className="min-w-0 text-xs text-sub">
          {reason}
        </span>
      )}
    </>
  );
}
