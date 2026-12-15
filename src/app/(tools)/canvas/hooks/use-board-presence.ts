"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import { safeRectToWorld } from "../lib/board-safe-rect";

/** Someone else on the board, as their presence chip shows them. */
export interface BoardPeer {
  id: string;
  name: string;
  color: string;
  /** The id their patches carry (the board session names people by it), when it isn't `id`. */
  roomId?: string;
}

/** Who is on the open board, read-only. */
export interface BoardPresenceSnapshot {
  /** Everyone else on the board (not this tab), in the room's order. */
  readonly peers: readonly BoardPeer[];
  /** This tab's presence id. */
  readonly selfId: string;
  /** The peer whose view this camera follows, if any. */
  readonly followUserId: string | null;
}

/** What can be done with the people on the board. */
export interface BoardPresenceActions {
  /** Follow a peer's view; null stops following. */
  follow: (id: string | null) => void;
  /** Fits every peer's camera to this view. */
  bringAllHere: () => void;
  /** Spotlights the selection (or this view) on every peer's screen. */
  spotlight: () => void;
}

export interface OpenBoardPresence {
  snapshot: BoardPresenceSnapshot;
  actions: BoardPresenceActions;
}

type BroadcastFocus = (kind: "snap" | "spotlight", rect: Rect) => void;
type LogActivity = (kind: string, summary: string) => void;

/** This camera's view, in world units. */
function viewRect(camera: Camera, size: { w: number; h: number }, safe?: Rect): Rect {
  // What this screen shows of the board: its safe rect where one is
  // given (a compact board's bars cover the rest), else the viewport.
  if (safe) return safeRectToWorld(safe, camera);
  return {
    x: camera.x,
    y: camera.y,
    w: size.w / Math.max(0.001, camera.zoom),
    h: size.h / Math.max(0.001, camera.zoom),
  };
}

/**
 * Bring all: broadcasts this camera's world rect, and every peer fits
 * their camera to it. Nothing before the viewport is measured.
 */
export function bringPeersToView(
  camera: Camera,
  size: { w: number; h: number },
  broadcastFocus: BroadcastFocus,
  logActivity: LogActivity,
  safe?: Rect
): void {
  if (size.w === 0) return;
  broadcastFocus("snap", viewRect(camera, size, safe));
  logActivity("focus", "Brought peers to my view");
}

/**
 * Spotlight: broadcasts the selection's bbox (or this view when nothing
 * is selected), and every peer's screen dims around it for 8 s.
 */
export function spotlightForPeers(
  camera: Camera,
  size: { w: number; h: number },
  selectionBbox: Rect | null,
  selectionCount: number,
  broadcastFocus: BroadcastFocus,
  logActivity: LogActivity,
  safe?: Rect
): void {
  broadcastFocus("spotlight", selectionBbox ?? viewRect(camera, size, safe));
  logActivity(
    "spotlight",
    selectionBbox
      ? `Spotlighted ${selectionCount} object${selectionCount === 1 ? "" : "s"}`
      : "Spotlighted my view"
  );
}

// The open board's presence, for controls rendered outside
// WhiteboardCanvas (the phone's top bar and People sheet). The board owns
// the realtime channel; nothing else opens one to learn who is here. Like
// useOpenCanvasActions, the newest mount wins and only it can clear it.
let openPresence: OpenBoardPresence | null = null;
const listeners = new Set<() => void>();

function setOpenPresence(next: OpenBoardPresence | null) {
  openPresence = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The open board's presence and its actions, or null while no board is open. */
export function useOpenBoardPresence(): OpenBoardPresence | null {
  return useSyncExternalStore(
    subscribe,
    () => openPresence,
    () => null
  );
}

/**
 * Publishes the board's presence while it is mounted (WhiteboardCanvas).
 * The snapshot changes only when someone joins, leaves, is renamed or
 * recoloured, or the followed peer changes: cursor and viewport updates,
 * which arrive many times a second, don't republish it. The actions are
 * stable and read the latest camera and selection when called.
 */
export function usePublishBoardPresence(params: {
  members: readonly BoardPeer[];
  selfId: string;
  followUserId: string | null;
  setFollowUserId: (id: string | null) => void;
  camera: Camera;
  size: { w: number; h: number };
  broadcastFocus: BroadcastFocus;
  selectionBbox: Rect | null;
  selection: readonly string[];
  logActivity: LogActivity;
  /** The part of the viewport nothing covers (lib/board-safe-rect). */
  getSafeRect?: () => Rect;
}): void {
  const { members, selfId, followUserId } = params;
  const latest = useRef(params);
  latest.current = params;

  const actions = useMemo<BoardPresenceActions>(
    () => ({
      follow: (id) => latest.current.setFollowUserId(id),
      bringAllHere: () => {
        const p = latest.current;
        bringPeersToView(p.camera, p.size, p.broadcastFocus, p.logActivity, p.getSafeRect?.());
      },
      spotlight: () => {
        const p = latest.current;
        spotlightForPeers(
          p.camera,
          p.size,
          p.selectionBbox,
          p.selection.length,
          p.broadcastFocus,
          p.logActivity,
          p.getSafeRect?.()
        );
      },
    }),
    []
  );

  // Only who is here: a member's record also carries its cursor, viewport
  // and reactions, which change far more often than the list.
  const peersJson = JSON.stringify(
    members
      .filter((m) => m.id !== selfId)
      .map(({ id, name, color, roomId }) => ({ id, name, color, ...(roomId ? { roomId } : {}) }))
  );
  const peers = useMemo<BoardPeer[]>(() => JSON.parse(peersJson), [peersJson]);
  const snapshot = useMemo<BoardPresenceSnapshot>(
    () => ({ peers, selfId, followUserId }),
    [peers, selfId, followUserId]
  );

  useEffect(() => {
    const next: OpenBoardPresence = { snapshot, actions };
    setOpenPresence(next);
    return () => {
      if (openPresence === next) setOpenPresence(null);
    };
  }, [snapshot, actions]);
}
