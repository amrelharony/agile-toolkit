"use client";

/**
 * Guest-mode canvas renderer.
 *
 * Why this exists separately from canvas-client.tsx: the owner-side
 * canvas pulls in 30+ chrome components (template gallery, AI panels,
 * activity stream, import/export, etc.) that either don't apply or
 * actively leak owner-only data. This thin wrapper mounts only the
 * `WhiteboardCanvas` surface itself, with role-based read-only gating.
 *
 * Identity threading:
 *   * The (guest)/layout.tsx mounts a `<PresenceIdentityProvider>` with
 *     the guest profile, which `useRoom` reads when no explicit identity
 *     is passed. No localStorage clobbering of the shared
 *     `agile-toolkit:user` slot — that would contaminate any other tab
 *     on the same browser (e.g. the owner signed in elsewhere).
 *
 * Initial sync:
 *   * Whiteboard objects never persist to Supabase — they live purely
 *     in the realtime channel. The board joins as it connects
 *     (`whiteboard:request {all: true}`, answered by one peer), and says
 *     "Syncing board…" until the board comes, then "Waiting for the
 *     host…" if nobody answers (WhiteboardCanvas's guest first run).
 *
 * Persistence isolation:
 *   * The workspace store's persist slot (`agile-toolkit:workspace`) is
 *     shared with every owner-mode tab on the same browser. Before the
 *     guest seeds board metadata we swap the persist storage to an
 *     in-memory no-op so the seeded row, inbound activity events, and
 *     any guest-side workspace mutations never leak to localStorage.
 *     The original storage is restored on unmount.
 */

import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Users, AlertTriangle } from "lucide-react";
import { hydrateWorkspace, useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ZoomControls } from "@/app/(tools)/canvas/components/zoom-controls";
import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import { useFitToContent } from "@/app/(tools)/canvas/hooks/use-fit-to-content";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import {
  BoardPortalHost,
  TOUCH_INPUT_FONT_FLOOR,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_SIZE_CONTAINER, BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { UndoRedo } from "@/app/(tools)/canvas/components/undo-redo";
import { FramePager } from "@/app/(tools)/canvas/components/frame-pager";
import { ZoomChip } from "@/app/(tools)/canvas/components/zoom-chip";
import { useBoardBottomRow } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { isRealtimeAvailable } from "@/lib/realtime/supabase-client";
import { cn } from "@/lib/utils";

/**
 * The room the "Realtime is not configured" alert takes from the board's
 * bottom edge: its own offset (its `bottom-[…]`) and its height, one line
 * of text (two below sm, where it wraps). It sits bottom-centre, where the
 * connector banner goes too: the banner keeps above it
 * (BOARD_BOTTOM_NOTE_VAR).
 */
const REALTIME_ALERT_ROOM =
  "[--board-bottom-note:calc(max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))+1.875rem)] max-sm:[--board-bottom-note:calc(max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))+2.875rem)]";

/**
 * The alert on a compact board: over its bottom row (the thumb dock and
 * the status slot, whose room the board's box publishes as
 * --board-chrome-bottom), not under it.
 */
const REALTIME_ALERT_COMPACT =
  "compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+0.5rem)]";

/**
 * The compact bottom row's box on this page, the screen's safe areas
 * counted once. The page is fixed to the whole screen, so the board's box
 * runs under the home indicator and, held sideways, the notch; /canvas's
 * stage stops short of them (its fill height, the page's side padding). On
 * a landscape board the dock's column takes the left (use-board-bottom-row's
 * DOCK_COLUMN_VAR, unset otherwise).
 */
const GUEST_ROW_BOX = {
  "--board-row-left": "calc(0.5rem + env(safe-area-inset-left, 0px) + var(--board-dock-col, 0px))",
  "--board-row-right": "calc(0.5rem + env(safe-area-inset-right, 0px))",
  "--board-row-bottom": "calc(0.5rem + env(safe-area-inset-bottom, 0px))",
} as CSSProperties;

/**
 * The chrome's box over the board. `board-stage`, as /canvas has its own
 * inside the stage: on the board's ground, the board's colours, whatever
 * the page's theme.
 */
const GUEST_CHROME = `board-stage pointer-events-none absolute inset-0 ${BOARD_Z.guestChrome}`;

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface Props {
  boardId: string;
  role: "editor" | "viewer" | "commenter";
  profile: { id: string; displayName: string; color: string };
  /** The board's owner (the invite's): the board session's anchor. */
  ownerId?: string;
}

export function GuestCanvasClient({ boardId, role, profile, ownerId }: Props) {
  const [ready, setReady] = useState(false);
  const [realtimeOn, setRealtimeOn] = useState(false);
  const readOnly = role !== "editor";
  const canComment = role !== "viewer";
  // ZoomControls' Fit and its zoom steps need the board's objects and size,
  // as on /canvas. Without them the guest board had no Fit button, and
  // zoom in / out pivoted on its top-left corner instead of its centre.
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const allObjects = useWorkspaceStore((s) => s.whiteboardObjects);
  const objects = useMemo(
    () => (allObjects ?? []).filter((o) => o.boardId === boardId),
    [allObjects, boardId]
  );
  const onFit = useFitToContent(objects, viewportSize);
  // The board's chrome isn't rendered while presenting, as on /canvas:
  // the presentation is a lightbox inside the board, under it.
  const presenting = useCanvasStore((s) => s.presentationFrameIndex !== null);
  // A compact board's bottom row, as on /canvas (Amr isn't on this bare
  // route, nor in its dock). The board's box mounts once
  // the session is ready, so it's held in state for the row's measures.
  const compact = useCompactBoard();
  const [boardBox, setBoardBox] = useState<HTMLDivElement | null>(null);
  const boardBoxRef = useMemo(() => ({ current: boardBox }), [boardBox]);
  const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
  // The edit bar takes the row's place while an object's text is edited.
  const editingText = useCanvasStore((s) => s.editingObjectId !== null);
  const bottomRow = useBoardBottomRow(boardBoxRef, {
    compact,
    active: !presenting,
  });
  // No app header here: the board's sheets, which stop under the header
  // elsewhere (--header-h), start at the top.
  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    const prev = root.style.getPropertyValue("--header-h");
    root.style.setProperty("--header-h", "0px");
    return () => {
      if (prev) root.style.setProperty("--header-h", prev);
      else root.style.removeProperty("--header-h");
    };
  }, []);

  useEffect(() => {
    // Rehydrate persisted stores (workspace + canvas UI). On a fresh
    // guest tab these are no-ops, but we still need to trigger them
    // once because both opt out of automatic hydration. Once: this runs
    // again when the guest's name changes, and a second read of the
    // workspace would put its saved copy over the board in memory.
    //
    // Capture the original persist storage BEFORE rehydrate so the
    // cleanup can put it back. We swap to a no-op storage immediately
    // after rehydrate so the board-metadata seed below (and any
    // subsequent guest-side writes — inbound activity events, etc.)
    // never touch the shared `agile-toolkit:workspace` localStorage
    // slot. Without this the seeded `"Shared board"` row appears in the
    // owner's dashboard the next time they open a tab on this browser.
    const originalStorage = useWorkspaceStore.persist.getOptions().storage;
    // PersistStorage<S> shape — getItem returns StorageValue<S> | null,
    // not a raw string (createJSONStorage wraps a StateStorage into this
    // higher-level interface). A no-op getItem returning null leaves the
    // store at its in-memory defaults; setItem / removeItem are inert.
    const noopStorage: NonNullable<typeof originalStorage> = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };

    void hydrateWorkspace()
      .catch(() => {})
      .finally(() => {
        useWorkspaceStore.persist.setOptions({ storage: noopStorage });
        // Seed the board metadata so WhiteboardCanvas can find it.
        // Whiteboard objects are NOT seeded — they arrive via the
        // realtime room's drift-recovery heartbeat (≤10 s). With the
        // no-op storage installed above, this write is in-memory only.
        const st = useWorkspaceStore.getState();
        const existing = (st.whiteboards ?? []).some((b) => b.id === boardId);
        if (!existing) {
          const now = new Date().toISOString();
          st.upsertWhiteboard({
            id: boardId,
            name: "Shared board",
            createdAt: now,
            updatedAt: now,
          });
        }
        void Promise.resolve(useCanvasStore.persist.rehydrate())
          .catch(() => {})
          .finally(() => setReady(true));
      });

    setRealtimeOn(isRealtimeAvailable());

    return () => {
      // Restore the original storage so subsequent (non-guest) tabs on
      // the same module instance — e.g. HMR reloads in dev — see their
      // real persist storage again.
      useWorkspaceStore.persist.setOptions({ storage: originalStorage });
    };
  }, [boardId, profile.id, profile.displayName]);

  if (!ready) {
    return (
      <main className="min-h-screen-dvh flex items-center justify-center">
        <div className="flex items-center gap-2 text-sub text-sm">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          Loading session…
        </div>
      </main>
    );
  }

  return (
    // The board's sheets, menus and dialogs portal into its host (with the
    // board's theme and the touch input-size floor), as on /canvas.
    <BoardPortalHost>
      <div className="fixed inset-0 flex flex-col bg-bg">
        <header className="flex items-center justify-between gap-3 px-3 py-2 border-b border-border bg-surface/80 backdrop-blur">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/guest"
              className="min-touch-coarse inline-flex shrink-0 items-center gap-1 -mx-1 px-1 rounded text-xs text-sub hover:text-text"
              aria-label="Back to guest home"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </Link>
            <span className="text-sub">·</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: profile.color }}
                aria-hidden="true"
              />
              <span className="text-xs text-text truncate">{profile.displayName}</span>
              <span
                className={`text-xs uppercase font-bold ${
                  role === "editor"
                    ? "text-warning"
                    : role === "commenter"
                      ? "text-success"
                      : "text-accent"
                }`}
              >
                {role}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-sub">
            {compact && !presenting && <UndoRedo boardId={boardId} className="-my-2" />}
            <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
            {realtimeOn ? "Live" : "Local-only"}
          </div>
        </header>

        <div
          ref={setBoardBox}
          className={cn(
            "relative flex-1 min-h-0",
            BOARD_SIZE_CONTAINER,
            !realtimeOn && REALTIME_ALERT_ROOM
          )}
          style={{ ...bottomRow.vars, ...GUEST_ROW_BOX }}
        >
          {/* A full-size box, like the zoom controls' below, so the rail
            places itself against the board as it does on /canvas. A 0x0
            box at left-2 top-2 offset it twice and gave its height (a
            bottom-2 on phones, a 100% cap from sm) nothing to measure, so
            the rail collapsed. Presses pass through to the board. */}
          {!readOnly && !presenting && (
            <div className={GUEST_CHROME}>
              <ToolbarLeft />
            </div>
          )}
          {/* A full-size box so ZoomControls (absolute right-3 bottom-3)
            sits at the board's bottom-right. The old 0x0 top-right box
            put it above the board, over the header, and the touch Undo /
            Redo bar stacked over it landed off-screen. Clicks pass
            through: ZoomControls only takes them on its own bars. */}
          {!presenting && (
            <div className={GUEST_CHROME}>
              <ZoomControls
                undoRedo
                onFit={onFit}
                viewportSize={viewportSize}
                commenter={role === "commenter"}
              />
            </div>
          )}
          {/* A compact board's thumb dock (the selection bar while a guest
            editor has something selected) and its zoom, in place of
            the rail and the zoom bars (hidden there by CSS). The
            selection's Style peek takes the row's place, and the edit bar
            while an object's text is edited. */}
          {compact && !presenting && (
            <div className={GUEST_CHROME}>
              <BoardBottomRow column={bottomRow.column} hidden={styleOpen || editingText}>
                <BottomRowBar role={role} />
              </BoardBottomRow>
              {!editingText && (
                <>
                  <FramePager objects={objects} viewportSize={viewportSize} />
                  <ZoomChip objects={objects} viewportSize={viewportSize} />
                </>
              )}
            </div>
          )}
          {/* The touch floor, as /canvas's stage has it: an object's editor
            set at 16 px or more on touch, so iOS doesn't zoom in. */}
          <div className={cn("board-stage absolute inset-0 bg-bg", TOUCH_INPUT_FONT_FLOOR)}>
            <WhiteboardCanvas
              boardId={boardId}
              onViewportSize={setViewportSize}
              readOnly={readOnly}
              canComment={canComment}
              presenceName={profile.displayName}
              presenceColor={profile.color}
              isGuest
              ownerId={ownerId}
            />
          </div>
          {!realtimeOn && (
            <div
              role="alert"
              className={`board-stage absolute left-1/2 bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] ${REALTIME_ALERT_COMPACT} -translate-x-1/2 flex w-max items-center gap-2 border border-warning/40 bg-surface rounded px-3 py-1.5 text-xs text-warning shadow-lg max-w-[calc(100vw-1rem)]`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Realtime is not configured. You won&apos;t see other participants&apos; edits.
            </div>
          )}
        </div>
      </div>
    </BoardPortalHost>
  );
}
