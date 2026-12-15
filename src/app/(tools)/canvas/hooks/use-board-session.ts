"use client";

import { useEffect, useLayoutEffect } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Whiteboard } from "@/lib/stores/workspace-types";
import {
  authorsShown,
  isFacilitator,
  restoreSession,
  sameSaved,
  savedSession,
  sessionOwner,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import {
  adoptSavedSession,
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  ownsBoardSession,
  useBoardSessionStore,
  type BoardSessionState,
} from "@/lib/whiteboard/session-store";
import type { TemplateDefaults } from "@/lib/whiteboard/templates";

/**
 * The open board's session (lib/whiteboard/session) for the canvas: who
 * runs the board (its owner and co-facilitators, starred on the presence
 * chips and in the People sheet), and its settings ("Show who wrote
 * stickies"). Each reader takes one value through a selector, so a
 * record's change re-renders only what reads what changed.
 */

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const NO_ONE: readonly string[] = [];

/**
 * Opens the board's session while the board is mounted (WhiteboardCanvas),
 * before the room's effects run: who this client is (its room id) and who
 * owns the board where that's known (`anchorOwnerId`: the owner's own id
 * on /canvas, an invite's owner on a guest's board; null to trust the
 * first record the room sends). The owner's board opens with the record
 * it saved, and saves the record's lasting part (savedSession) as it
 * changes: never the live run, never on anyone else's client.
 */
export function useBoardSessionHost(opts: {
  boardId: string;
  selfId: string;
  anchorOwnerId: string | null;
}): void {
  const { boardId, selfId, anchorOwnerId } = opts;
  const mine = anchorOwnerId !== null && anchorOwnerId === selfId;
  useIsomorphicLayoutEffect(() => {
    const board = (useWorkspaceStore.getState().whiteboards ?? []).find((b) => b.id === boardId);
    openBoardSession({
      boardId,
      selfId,
      anchorOwnerId,
      restored: mine ? restoreSession(board?.session, boardId) : null,
    });
  }, [boardId, selfId, anchorOwnerId, mine]);
  useEffect(() => () => closeBoardSession(boardId), [boardId]);
  useEffect(() => {
    if (!mine) return;
    const save = (session: WhiteboardSession | null) => {
      if (!session || session.boardId !== boardId || session.ownerId !== selfId) return;
      const ws = useWorkspaceStore.getState();
      const board = (ws.whiteboards ?? []).find((b) => b.id === boardId);
      if (!board) return;
      const next = savedSession(session);
      // Nothing set yet, or only the live run changed: nothing to save.
      if (!board.session && session.epoch === 0) return;
      if (sameSaved(board.session, next)) return;
      ws.upsertWhiteboard({ ...board, session: next, updatedAt: new Date().toISOString() });
    };
    return useBoardSessionStore.subscribe((st, prev) => {
      if (st.session !== prev.session) save(st.session);
    });
  }, [boardId, selfId, mine]);
  // The board's saved record changing under the open one (the owner's
  // change on another device, pulled after this one opened the board):
  // a newer one is taken, or this device's next change would save its
  // older settings over it.
  useEffect(() => {
    if (!mine) return;
    const savedOf = (boards: readonly Whiteboard[] | undefined) =>
      (boards ?? []).find((b) => b.id === boardId)?.session;
    return useWorkspaceStore.subscribe((ws, prev) => {
      if (ws.whiteboards === prev.whiteboards) return;
      const saved = savedOf(ws.whiteboards);
      if (!saved || saved === savedOf(prev.whiteboards)) return;
      const restored = restoreSession(saved, boardId);
      if (restored) adoptSavedSession(restored);
    });
  }, [boardId, mine]);
}

/** One value of the open board's session. */
export function useBoardSession<T>(selector: (st: BoardSessionState) => T): T {
  return useBoardSessionStore(selector);
}

/** The board's co-facilitators, by room id. */
export function useFacilitatorIds(): readonly string[] {
  return useBoardSessionStore((st) => st.session?.facilitators ?? NO_ONE);
}

/** The board's owner, by room id, where known. */
export function useBoardOwnerId(): string | null {
  return useBoardSessionStore((st) => sessionOwner(st.session, st.anchorOwnerId));
}

/** Whether this client owns the board: it alone names co-facilitators and sets the board. */
export function useIsBoardOwner(): boolean {
  return useBoardSessionStore(
    (st) => st.selfId !== null && sessionOwner(st.session, st.anchorOwnerId) === st.selfId
  );
}

/** Whether this client runs the board: its owner or a co-facilitator. */
export function useIsFacilitator(): boolean {
  return useBoardSessionStore(
    (st) => st.selfId !== null && isFacilitator(st.session, st.selfId, st.anchorOwnerId)
  );
}

/**
 * Whether stickies say who wrote them (the hover tag with a mouse, the
 * selection's status on a phone): the owner's setting, on unless set,
 * and never while private writing is on (PR 16's slot: session's
 * authorsShown is the one place that decides).
 */
export function useAuthorsShown(): boolean {
  return useBoardSessionStore((st) => authorsShown(st.session));
}

/** The "Show who wrote stickies" setting as the owner's menu shows it (on unless set). */
export function useShowAuthorsSetting(): boolean {
  return useBoardSessionStore((st) => st.session?.settings.showAuthors ?? true);
}

/** Sets "Show who wrote stickies" (the owner's alone). */
export function setShowAuthors(on: boolean): boolean {
  return changeBoardSession((s) => ({ settings: { ...s.settings, showAuthors: on } }));
}

/** Makes `roomId` a co-facilitator, or no longer one (the owner's alone). */
export function setCoFacilitator(roomId: string, on: boolean): boolean {
  return changeBoardSession((s) => ({
    facilitators: on
      ? s.facilitators.includes(roomId)
        ? s.facilitators
        : [...s.facilitators, roomId]
      : s.facilitators.filter((id) => id !== roomId),
  }));
}

/** Whether `boardId`'s session is open here and hasn't set "Show who wrote stickies". */
function authorsUnset(boardId: string): boolean {
  const st = useBoardSessionStore.getState();
  return st.boardId === boardId && st.session?.settings.showAuthors === undefined;
}

/**
 * A template's board settings (TemplateDef.defaults) as a board made from
 * it starts, as one undo step's change (the template gallery's, with the
 * template's objects): `redo` sets only what the board hasn't set (a
 * retro's anonymous notes on a fresh board, never over the owner's own
 * choice), and `undo` unsets it again if it still stands, so the board
 * goes back to "on unless set" and the next template's defaults apply.
 * Null when there is nothing to set, or the board isn't this client's.
 */
export function templateDefaultsStep(
  boardId: string,
  defaults?: TemplateDefaults
): { undo: () => void; redo: () => void } | null {
  const value = defaults?.showAuthors;
  if (value === undefined || !authorsUnset(boardId) || !ownsBoardSession()) return null;
  return {
    redo: () => {
      if (authorsUnset(boardId)) setShowAuthors(value);
    },
    undo: () => {
      const st = useBoardSessionStore.getState();
      if (st.boardId !== boardId || st.session?.settings.showAuthors !== value) return;
      changeBoardSession((s) => {
        const settings = { ...s.settings };
        delete settings.showAuthors;
        return { settings };
      });
    },
  };
}

/** A template's board settings, set now (templateDefaultsStep's redo): whether any were. */
export function applyTemplateDefaults(boardId: string, defaults?: TemplateDefaults): boolean {
  const step = templateDefaultsStep(boardId, defaults);
  step?.redo();
  return step !== null;
}
