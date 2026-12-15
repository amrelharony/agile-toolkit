"use client";

import { useEffect, useId, useState } from "react";
import { Eye, Hourglass, Loader2 } from "lucide-react";
import { BOARD_Z } from "../lib/layers";
import { CanvasSheet } from "./canvas-sheet";

/**
 * A guest's first moments on a board (Canvas round 2, PR 13).
 *
 * - GuestSyncState: the board's own word while it comes from the room,
 *   in place of an empty board with a pan tip (the room's join answers in
 *   well under a second when someone is there): "Syncing board…", then
 *   "Waiting for the host…" once WAITING_FOR_HOST_MS pass with nobody to
 *   answer. A board state, not a toast.
 * - GuestRoleCard: what this guest can do here, once per board and role:
 *   edit, comment or look. "Follow facilitator" takes their view (the
 *   board's Follow), once one is on the board; "Got it" puts the card
 *   away. A peek sheet on a phone (above Amr's band, as every board sheet
 *   keeps); with a mouse, a card at the board's bottom centre, over the
 *   status slot, clear of the corners.
 */

/** How long the board says it is syncing before it says it waits for the host, ms. */
export const WAITING_FOR_HOST_MS = 6000;

export function GuestSyncState({ synced }: { synced: boolean }) {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    setWaiting(false);
    if (synced) return;
    const timer = setTimeout(() => setWaiting(true), WAITING_FOR_HOST_MS);
    return () => clearTimeout(timer);
  }, [synced]);
  if (synced) return null;
  const Icon = waiting ? Hourglass : Loader2;
  return (
    <div
      role="status"
      data-testid="guest-sync-state"
      data-state={waiting ? "waiting" : "syncing"}
      data-canvas-export-ignore="true"
      className={`pointer-events-none absolute inset-0 flex items-center justify-center p-4 ${BOARD_Z.syncState}`}
    >
      <div className="flex items-center gap-2 rounded-full border border-border bg-card/95 px-4 py-2 text-sm text-sub shadow-lg backdrop-blur-sm">
        <Icon
          className={`h-4 w-4 shrink-0 ${waiting ? "" : "motion-safe:animate-spin"}`}
          aria-hidden="true"
        />
        {waiting ? "Waiting for the host…" : "Syncing board…"}
      </div>
    </div>
  );
}

export type GuestRole = "editor" | "commenter" | "viewer";

/** The role card's words for each role: who they are here, and what they can do, in a line. */
export const ROLE_CARD: Record<GuestRole, { title: string; body: string }> = {
  editor: { title: "You're an editor", body: "Add stickies, vote and react." },
  commenter: { title: "You're a commenter", body: "Pin a comment anywhere on the board." },
  viewer: { title: "You're a viewer", body: "Look around, or follow the facilitator." },
};

/** What the card says in Follow facilitator's place while no facilitator is on the board. */
export const NO_FACILITATOR_YET = "No facilitator here yet";

/** Where the card's "seen" mark is kept, per board and role. */
export function roleCardKey(boardId: string, role: GuestRole): string {
  return `agile-toolkit:canvas-role-card:${boardId}:${role}`;
}

function seen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Private mode: it shows again next time, which is no harm.
  }
}

/**
 * The guest's role card, once per board and role. `onFollow` follows the
 * facilitator (the owner, else the first co-facilitator here); null while
 * none is on the board, when the card says so in the button's place (a
 * disabled button's reason, in a title, never reaches a finger).
 */
export function GuestRoleCard(props: {
  boardId: string;
  role: GuestRole;
  compact: boolean;
  onFollow: (() => void) | null;
}) {
  const { boardId, role, compact, onFollow } = props;
  const key = roleCardKey(boardId, role);
  const [open, setOpen] = useState(false);
  const headingId = useId();
  // After mount: the server can't read the mark, and the card isn't the
  // board's first paint.
  useEffect(() => {
    setOpen(!seen(key));
  }, [key]);
  if (!open) return null;
  const { title, body } = ROLE_CARD[role];
  const close = () => {
    markSeen(key);
    setOpen(false);
  };
  const buttons = (
    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
      {onFollow ? (
        <button
          type="button"
          onClick={() => {
            onFollow();
            close();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-text hover:bg-surface-deep"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Follow facilitator
        </button>
      ) : (
        <p data-testid="no-facilitator" className="mr-auto text-xs text-sub">
          {NO_FACILITATOR_YET}
        </p>
      )}
      <button
        type="button"
        onClick={close}
        className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90"
      >
        Got it
      </button>
    </div>
  );

  if (compact) {
    return (
      <CanvasSheet
        open
        onOpenChange={(next) => {
          if (!next) close();
        }}
        size="peek"
        title={title}
        label="Your role on this board"
        closeLabel="Close, got it"
        data-testid="guest-role-card"
        bodyClassName="px-3 pb-3"
      >
        <p className="text-sm text-sub">{body}</p>
        {buttons}
      </CanvasSheet>
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      data-testid="guest-role-card"
      data-canvas-export-ignore="true"
      className="absolute bottom-[calc(4rem+var(--board-bottom-note,0px))] left-1/2 w-[min(22rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-border bg-card/95 p-4 shadow-lg backdrop-blur-sm pointer-coarse:bottom-[calc(8rem+var(--board-bottom-note,0px))]"
      style={{ zIndex: BOARD_Z.roleCard }}
    >
      <h2 id={headingId} className="text-sm font-semibold text-text">
        {title}
      </h2>
      <p className="mt-1 text-sm text-sub">{body}</p>
      {buttons}
    </section>
  );
}
