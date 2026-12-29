"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { InkSpinner } from "@/components/ink/ink-spinner";
import { AmrStill } from "@/components/shared/amr-still";
import { GUEST_ROLE_ART } from "@/lib/ink/drawings/options/canvas-people";
import { AMR_WAITING_FOR_HOST } from "@/lib/mascot/pictures/waiting-for-host";
import { CANVAS_BOARD_ATTR, claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { BOARD_Z } from "../lib/layers";
import { BOARD_PANEL_ATTR } from "../hooks/use-tab-navigation";
import { BAR_CORNERS, BOARD_PAPER, PILL_CORNERS } from "./bar-parts";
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
 *   status slot, clear of the corners: a non-modal dialog that takes the
 *   board's focus as it comes, and closes on Escape.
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
  return (
    <div
      role="status"
      data-testid="guest-sync-state"
      data-state={waiting ? "waiting" : "syncing"}
      data-canvas-export-ignore="true"
      className={`pointer-events-none absolute inset-0 flex items-center justify-center p-4 ${BOARD_Z.syncState}`}
    >
      <div
        className={`flex items-center gap-2 px-4 py-2 text-sm text-text ${BOARD_PAPER} ${PILL_CORNERS}`}
      >
        {waiting ? (
          <AmrStill picture={AMR_WAITING_FOR_HOST} size="sm" decorative />
        ) : (
          <InkSpinner />
        )}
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
 * `onOpenChange` says whether it is up (the board holds its touch tips
 * meanwhile, which a phone's card would cover).
 */
export function GuestRoleCard(props: {
  boardId: string;
  role: GuestRole;
  compact: boolean;
  onFollow: (() => void) | null;
  onOpenChange?: (open: boolean) => void;
}) {
  const { boardId, role, compact, onFollow, onOpenChange } = props;
  const key = roleCardKey(boardId, role);
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const bodyId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const gotItRef = useRef<HTMLButtonElement>(null);
  // After mount: the server can't read the mark, and the card isn't the
  // board's first paint.
  useEffect(() => {
    setOpen(!seen(key));
  }, [key]);
  const openChange = useRef(onOpenChange);
  openChange.current = onOpenChange;
  useEffect(() => {
    openChange.current?.(open);
  }, [open]);
  useEffect(() => () => openChange.current?.(false), []);

  const desktop = open && !compact;
  const closeRef = useRef<() => void>(() => {});
  closeRef.current = () => {
    // Focus in the card goes back to the board, not to the page's top.
    const card = cardRef.current;
    const board = card?.closest<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
    if (card?.contains(document.activeElement)) board?.focus({ preventScroll: true });
    markSeen(key);
    setOpen(false);
  };
  // With a mouse and a keyboard, the card takes the board's focus as it
  // comes (on "Got it"): inside the board's application, Tab goes round
  // its objects, so a card reached by Tab was a lap of the board away,
  // and a screen reader never heard it came. Never from a field on the
  // page. Escape there, or on the board, puts it away.
  useEffect(() => {
    if (!desktop) return;
    const card = cardRef.current;
    const board = card?.closest<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
    const active = document.activeElement;
    if (!active || active === document.body || active === board) {
      gotItRef.current?.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      const t = e.target as Node | null;
      if (!t || !(card?.contains(t) || t === board || t === document.body)) return;
      claimPanelEscape(e);
      closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [desktop]);

  if (!open) return null;
  const { title, body } = ROLE_CARD[role];
  const close = () => closeRef.current();
  const picture = (
    <InkArt drawing={GUEST_ROLE_ART[role]} still rich className="h-16 w-16 shrink-0" />
  );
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
        ref={gotItRef}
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
        bodyClassName="px-3 pb-3 pt-3"
      >
        <div className="flex items-center gap-3">
          {picture}
          <p className="text-sm text-sub">{body}</p>
        </div>
        {buttons}
      </CanvasSheet>
    );
  }
  return (
    <section
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      aria-describedby={bodyId}
      data-testid="guest-role-card"
      data-canvas-export-ignore="true"
      className={`absolute bottom-[calc(4rem+var(--board-bottom-note,0px))] left-1/2 w-[min(22rem,calc(100%-2rem))] -translate-x-1/2 p-4 pointer-coarse:bottom-[calc(8rem+var(--board-bottom-note,0px))] ${BOARD_PAPER} ${BAR_CORNERS}`}
      style={{ zIndex: BOARD_Z.roleCard }}
      // Tab goes from one of its buttons to the next, not round the board.
      {...{ [BOARD_PANEL_ATTR]: "" }}
    >
      <div className="flex items-center gap-3">
        {picture}
        <div className="min-w-0">
          <h2 id={headingId} className="text-sm font-semibold text-text">
            {title}
          </h2>
          <p id={bodyId} className="mt-1 text-sm text-sub">
            {body}
          </p>
        </div>
      </div>
      {buttons}
    </section>
  );
}
