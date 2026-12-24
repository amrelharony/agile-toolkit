"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { LayoutTemplate, FileInput, Sparkles } from "lucide-react";
import { hydrateWorkspace, useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { Button } from "@/components/ui/button";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { generateCanvasPrompts } from "@/lib/ai-prompts/canvas";
import { boardInsights, boardInsightsCross } from "@/lib/analytics/board-insights";
import { clusterObjects } from "@/lib/whiteboard/cluster-bridge";
import { resolveShareToken } from "@/lib/whiteboard/share-link";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { toast } from "@/lib/utils/toast";
import { wbId } from "@/lib/whiteboard/clipboard";
import { stickyContent } from "@/lib/whiteboard/paste-text";
import { emitSignal, subscribeSignals } from "@/lib/signals/signal-bus";
import type { WhiteboardCard, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "./use-canvas-store";
import { WhiteboardCanvas } from "./components/whiteboard-canvas";
import { ToolbarLeft } from "./components/toolbar-left";
import { BoardBar } from "./components/board-bar";
import { PRESENT_BUTTON_ATTR, SessionBar } from "./components/session-bar";
import { ViewMenu } from "./components/view-menu";
import { HelpMenu, HelpSheets } from "./components/help-menu";
import { AskAmr } from "./components/ask-amr";
import { ZoomControls } from "./components/zoom-controls";
import { orderedFrames } from "@/lib/whiteboard/frame-order";
import { firstFrameToRead } from "./lib/frame-to-read";
import { FramePager } from "./components/frame-pager";
import { TemplateGallery } from "./components/template-gallery";
import { ImportModal } from "./components/import-modal";
import { FindBar } from "./components/find-bar";
import { ShareModal } from "./components/share-modal";
import { ActivityStream } from "./components/activity-stream";
import { CommentsPanel } from "./components/comments-panel";
import { TagFilterRow } from "./components/tag-filter-row";
import { VoiceStatus } from "./components/voice-input-button";
import { BoardTopBar } from "./components/board-top-bar";
import { BoardsSheet } from "./components/boards-sheet";
import { PeopleSheet } from "./components/people-sheet";
import { SharedInSheet } from "./components/shared-in-sheet";
import { BoardMenuSheet } from "./components/board-menu-sheet";
import { BOARD_SIZE_CONTAINER, BoardBottomRow } from "./components/thumb-dock";
import { BottomRowBar } from "./components/selection-action-bar";
import { ZoomChip } from "./components/zoom-chip";
import { useBoardBottomRow } from "./hooks/use-board-bottom-row";
import { useBoardChromeStore } from "./hooks/use-board-chrome-store";
import { useBoardViewApi } from "./hooks/use-canvas-shortcuts";
import { useLiveBoards } from "./hooks/use-live-boards";
import { useFitToContent } from "./hooks/use-fit-to-content";
import { useBoardActions } from "./hooks/use-board-actions";
import { useAiPanel } from "./hooks/use-ai-panel";
import { BoardPortalHost, TOUCH_INPUT_FONT_FLOOR } from "./components/board-portal-host";
import { useBoardExport, type ExportBoard } from "./hooks/use-board-export";
import { useBoardVersions } from "./hooks/use-board-versions";
import { useSettled } from "./hooks/use-settled";
import { useStillObjects } from "./hooks/use-still-objects";
import { useVoiceInput } from "./hooks/use-voice-input";
import { BOARD_FILL_H, BOARD_VH, useBoardFillScreen } from "./hooks/use-board-fill-screen";
import { liveContainerOf } from "./lib/live-board-ids";
import { BOARD_Z } from "./lib/layers";
import { cn } from "@/lib/utils";

/**
 * The stage: the board is the whole page, so it fills the screen under the
 * app header (BOARD_FILL_H, as --board-fill-h) from the first paint, at
 * every width, with the page held still (use-board-fill-screen).
 */
const STAGE = "relative h-[var(--board-fill-h)] w-full overflow-hidden bg-bg board-stage";

/**
 * With a mouse, the lines at the board's bottom centre (the empty board's
 * hint, the connector's banner) have the bottom row to themselves only
 * where the bottom-right bar leaves them the middle. On a narrower window
 * they stand above it (BOARD_BOTTOM_NOTE_VAR). Touch and compact boards
 * have their own places for them.
 */
const BOTTOM_LINES_CLEAR =
  "[@media(min-width:640px)_and_(max-width:1340px)_and_(pointer:fine)]:[--board-bottom-note:3.375rem]";

/** On <html> while a compact board is the page: the app's sidebar hides (globals.css). */
export const BOARD_COMPACT_ATTR = "data-board-compact";

/**
 * The empty-board card keeps clear of the bars over the board: the top row
 * (ends by 66 px), the bottom one, and, on a short tablet, the tool rail
 * (ends 66 px in). It loses its decorative icon on a touch screen, and some
 * padding on short (landscape) ones.
 *
 * A compact board has neither rail nor view bar: the card centres between
 * its top bar (8 px in, 44 px tall) and its bottom row (the dock and the
 * status slot, as the stage publishes their room in
 * --board-chrome-bottom), across the board's width.
 */
const EMPTY_CARD_ROOM =
  "px-[4.75rem] pt-[4.5rem] pb-[5.5rem] compact-board:!pt-[3.75rem] compact-board:!pb-[calc(var(--board-chrome-bottom,0px)+0.5rem)] compact-board:!px-0";

/** Per-board access mode. Resolved from the URL with `?share=<token>`
 * winning over `?view=<role>` — the token's role is the source of
 * truth (it's signed-into-localStorage and validated). The `?view=`
 * param is consulted only when no token is present (preserves
 * permalink shares that pre-date the token system AND lets developers
 * test viewer/commenter modes without minting a token).
 *
 * Without this token check, a user handed a `?view=readonly&share=…`
 * link could simply delete `&view=readonly` from the address bar to
 * escape into editor mode — the share-link's role was never
 * consulted.
 *
 * Tiers:
 *   - `editor`    (default): full read + write
 *   - `commenter`: read-only objects, can drop new comment threads
 *   - `viewer`   : pure read-only
 */
type CanvasMode = "editor" | "commenter" | "viewer";

// Its sortable list comes with it, when it opens.
const FramesPanel = dynamic(() => import("./components/frames-panel"), { ssr: false });
const BoardListSheet = dynamic(() => import("./components/board-list-sheet"), { ssr: false });
const VersionsSheet = dynamic(() => import("./components/versions-sheet"), { ssr: false });

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Resolve the canvas mode from the URL synchronously, WITHOUT calling
 * the (now async) `resolveShareToken`. This is the initial state used
 * before the async token validation lands — it ignores `?share=` so a
 * malicious crafted URL can't grant editor before the server confirms
 * the role. The async effect below upgrades the mode once the token
 * is validated.
 *
 *   * If `?share=` is present, default to VIEWER. Editor / commenter
 *     can only be granted after the async lookup succeeds.
 *   * Otherwise honour `?view=readonly|commenter` literally.
 */
function getInitialCanvasMode(): CanvasMode {
  if (typeof window === "undefined") return "editor";
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("share")) {
      // Demote to viewer until the async lookup elevates us. Principle
      // of least privilege during the validation window — a forged
      // `?share=…` shouldn't grant editor on first paint.
      return "viewer";
    }
    const v = params.get("view");
    if (v === "readonly") return "viewer";
    if (v === "commenter") return "commenter";
    return "editor";
  } catch {
    return "editor";
  }
}

/**
 * Async mode resolver — calls `resolveShareToken` against Supabase
 * (with localStorage fallback for legacy tokens) and returns the
 * appropriate mode. Used by an effect on mount + popstate.
 *
 * `honourShare` is false for public visitors: share links belong to the
 * owner's boards, which a visitor's browser never loads (their realtime
 * stays local), so only `?view=` applies to them.
 */
async function resolveCanvasMode(honourShare: boolean): Promise<CanvasMode> {
  if (typeof window === "undefined") return "editor";
  try {
    const params = new URLSearchParams(window.location.search);
    const token = honourShare ? params.get("share") : null;
    if (token) {
      const hit = await resolveShareToken(token);
      if (hit) {
        if (hit.role === "viewer") return "viewer";
        if (hit.role === "commenter") return "commenter";
        return "editor";
      }
      // Token present but invalid — stay at viewer (no escalation).
      return "viewer";
    }
    const v = params.get("view");
    if (v === "readonly") return "viewer";
    if (v === "commenter") return "commenter";
    return "editor";
  } catch {
    return "editor";
  }
}

/**
 * Drop `share` / `board` from the address bar so a visitor's own board
 * isn't shown under someone else's link. `view` goes too: the role it
 * names (`readonly` / `commenter`) belonged to the owner's link, and left
 * behind it would lock the visitor's OWN browser-local board read-only.
 * A bare `?view=` with no share/board stays (a dev/test affordance).
 * Passes `null` state on purpose:
 * Next's patched replaceState then copies its own router state over and
 * records the new URL, whereas passing `history.state` (which carries
 * `__NA`) skips that sync and a later router update would restore the
 * old `?share=` URL. Returns true when a share token was dropped.
 */
function stripShareParams(): boolean {
  try {
    const url = new URL(window.location.href);
    const hadShare = url.searchParams.has("share");
    if (!hadShare && !url.searchParams.has("board")) return false;
    url.searchParams.delete("share");
    url.searchParams.delete("board");
    url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
    return hadShare;
  } catch {
    return false;
  }
}

export function CanvasClient() {
  // Initial mode is the URL-driven mode WITHOUT the share-token lookup
  // (synchronous). The async effect below validates the token against
  // Supabase + localStorage and upgrades the mode when it resolves.
  // We deliberately START as viewer when `?share=` is present so a
  // brief render window can't grant editor on a forged URL.
  //
  // The page is prerendered with no URL (mode "editor"), so the hydrating
  // render must say "editor" too or React throws a hydration mismatch
  // (#418/#423) on every `?share=` / `?view=` link. The URL mode is applied
  // in a layout effect instead: it commits before the first paint, so the
  // viewer floor still holds for anything the user can see or click.
  const [mode, setMode] = useState<CanvasMode>("editor");
  useIsomorphicLayoutEffect(() => {
    setMode(getInitialCanvasMode());
  }, []);
  // Whether `?share=` applies depends on who is looking, so the mode is
  // only resolved once auth settles (until then a share link stays at the
  // viewer floor from getInitialCanvasMode). A session whose owner check
  // is still unanswered counts as neither owner nor visitor: it keeps the
  // floor and its link until the check lands, instead of having the
  // (probably the owner's) `?share=` stripped as a visitor's.
  const { isOwner, visitor } = useOwnerState();
  const shareNoticeShownRef = useRef(false);
  useEffect(() => {
    if (!isOwner && !visitor) return;
    let cancelled = false;
    if (visitor && stripShareParams() && !shareNoticeShownRef.current) {
      shareNoticeShownRef.current = true;
      toast.info("Share links open for the board owner. Ask for a squad invite to collaborate.");
    }
    const refresh = () => {
      void resolveCanvasMode(isOwner).then((next) => {
        if (!cancelled) setMode(next);
      });
    };
    refresh();
    const onPop = () => refresh();
    window.addEventListener("popstate", onPop);
    return () => {
      cancelled = true;
      window.removeEventListener("popstate", onPop);
    };
  }, [isOwner, visitor]);
  const readOnly = mode !== "editor";
  const canComment = mode !== "viewer";
  // Subscribe to AI panel visibility so we only run the expensive
  // TF-IDF clusterObjects call when the user actually has the panel
  // open. Solo edit sessions with the panel closed pay nothing. (On a
  // compact board that's its sheet, not the synced flag: use-ai-panel.)
  const showAIPanel = useAiPanel().open;
  // Presentation mode is a lightbox inside the board's viewport, an
  // isolated layer under the stage's chrome (lib/layers.ts): the chrome
  // isn't rendered while presenting, or it would paint over the slides.
  const presenting = useCanvasStore((s) => s.presentationFrameIndex !== null);
  // That takes the Present button with it: a keyboard user who started
  // the slides from it is left on <body>. When they end, focus goes back
  // to the button (or the board), unless it has found a place of its own.
  const wasPresentingRef = useRef(presenting);
  useEffect(() => {
    const ended = wasPresentingRef.current && !presenting;
    wasPresentingRef.current = presenting;
    if (!ended) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const back =
      document.querySelector<HTMLElement>(`[${PRESENT_BUTTON_ATTR}]`) ??
      document.querySelector<HTMLElement>("[data-canvas-board]");
    back?.focus({ preventScroll: true });
  }, [presenting]);
  const boards = useWorkspaceStore((s) => s.whiteboards ?? []);
  const upsertBoard = useWorkspaceStore((s) => s.upsertWhiteboard);
  const activeBoardId = useCanvasStore((s) => s.activeBoardId);
  const setActiveBoard = useCanvasStore((s) => s.setActiveBoard);
  const setCamera = useCanvasStore((s) => s.setCamera);
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });

  // The workspace store uses skipHydration so we kick rehydration here and
  // track when it's done. Without this guard the lazy-create useEffect below
  // would fire BEFORE rehydration finishes — see an empty boards array,
  // create "My first board", and then rehydration restores the user's
  // actual boards, leaving them with a phantom extra board on every reload.
  const [hydrated, setHydrated] = useState(() =>
    typeof window === "undefined" ? false : useWorkspaceStore.persist.hasHydrated()
  );
  useEffect(() => {
    if (hydrated) return;
    let cancelled = false;
    // onFinishHydration fires when the rehydrate promise resolves —
    // including the success path where some keys were missing in storage.
    const off = useWorkspaceStore.persist.onFinishHydration(() => {
      if (!cancelled) setHydrated(true);
    });
    // Kick rehydration in case nobody else has yet (the app-shell does it,
    // but the canvas page may load before that mounts in some flows).
    void hydrateWorkspace()
      .then(() => {
        if (!cancelled) setHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setHydrated(true); /* still unblock UI */
      });
    return () => {
      cancelled = true;
      off();
    };
  }, [hydrated]);

  // Ensure at least one board exists, and one is active. Lazy-create on
  // mount — but only AFTER rehydration so we don't double-create.
  //
  // R5: a per-tab ref latches the lazy-create so two tabs of the same
  // browser don't BOTH hit `boards.length === 0` and both create a
  // distinct "My first board" entry. Also re-check via getState()
  // before upserting in case a peer broadcast just landed.
  const lazyCreatedRef = useRef(false);
  useEffect(() => {
    if (!hydrated) return;
    if (boards.length === 0) {
      if (lazyCreatedRef.current) return;
      // Final guard: re-read the workspace store synchronously. If
      // a parallel tab raced ahead and seeded a board between our
      // boards-selector re-render and this effect, skip lazy-create.
      const liveBoards = useWorkspaceStore.getState().whiteboards ?? [];
      if (liveBoards.length > 0) {
        setActiveBoard(liveBoards[0].id);
        return;
      }
      lazyCreatedRef.current = true;
      const now = new Date().toISOString();
      const id = wbId("wb_board");
      upsertBoard({ id, name: "My first board", createdAt: now, updatedAt: now });
      setActiveBoard(id);
      emitSignal({
        kind: "whiteboard.boardCreated",
        at: now,
        toolId: "canvas",
        payload: { boardId: id, source: "lazy-create" },
      });
      return;
    }
    if (!activeBoardId || !boards.some((b) => b.id === activeBoardId)) {
      setActiveBoard(boards[0].id);
    }
  }, [hydrated, boards, activeBoardId, upsertBoard, setActiveBoard]);

  // R9: memoise activeBoard so unrelated workspace mutations don't
  // produce a new reference and cascade into `promptConfig`'s deps.
  const activeBoard = useMemo(
    () => boards.find((b) => b.id === activeBoardId),
    [boards, activeBoardId]
  );

  // R10: drop the `o.type === "card"` filter — `importFromStories` in
  // cross-tool-import.ts emits STICKIES (not cards) with
  // `sourceRef.tool: "story"`. The previous filter missed sticky
  // updates when a backlog story was renamed, so the canvas kept
  // showing the stale title. Both types are now refreshed.
  // ─── Card ↔ Story bidirectional sync (Phase 26) ──────────────────────
  // When a Story changes in another tool (status / title / points),
  // sync the change down to any Card on the canvas whose sourceRef
  // points at that Story. We subscribe to the cross-tool signal bus
  // for the events declared in tools.ts.crossToolSubscriptions — the
  // subscription was previously declared but never wired.
  const upsertWhiteboardObjects = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  useEffect(() => {
    if (!hydrated) return;
    const unsub = subscribeSignals(
      // R10: extended kinds — risk.closed AND the four DACI/RAPID/
      // weighted/cynefin/stacey/polarity flavours; previously, closing
      // a risk or making a decision via any of those tools left the
      // canvas card showing the old title/status indefinitely.
      [
        "story.statusChanged",
        "risk.opened",
        "risk.closed",
        "okr.kr.updated",
        "decision.recorded",
        "decision.daciCreated",
        "decision.rapidCreated",
        "decision.weightedScored",
        "decision.cynefinClassified",
        "decision.staceyClassified",
        "decision.polarityMapped",
      ],
      (signal) => {
        try {
          // Each signal kind carries its id under a different field
          // name (storyId, riskId, krId, decisionId — set by
          // signal-bridge.ts when it diffs the workspace store).
          // A single generic ?? chain silently dropped sync for every
          // kind except stories, because the others don't pass
          // `storyId` / `id` / `entityId`. Resolve per-kind below.
          //
          // Runtime-validate the payload shape before reading it. A
          // hostile or buggy emitter could send wrong types; doing
          // typeof checks here means a malformed signal degrades to
          // a no-op rather than throwing inside the try/catch (which
          // would still surface in the console under NODE_ENV=dev).
          const raw: unknown = signal.payload;
          if (!raw || typeof raw !== "object") return;
          const p = raw as Record<string, unknown>;
          const pickStr = (k: string): string | undefined =>
            typeof p[k] === "string" ? (p[k] as string) : undefined;
          const payload = {
            storyId: pickStr("storyId"),
            riskId: pickStr("riskId"),
            okrId: pickStr("okrId"),
            krId: pickStr("krId"),
            decisionId: pickStr("decisionId"),
            entityId: pickStr("entityId"),
            id: pickStr("id"),
          };
          const state = useWorkspaceStore.getState();
          const now = new Date().toISOString();
          const updates: WhiteboardObject[] = [];

          // Helper — filter cards whose sourceRef points at a given
          // entity. Inline to avoid closing over stale state.
          //
          // R10: importFromStories/Risks/Okrs/Decisions all emit
          // STICKIES with `sourceRef`, NOT cards. The previous
          // `o.type === "card"` gate meant updates to imported
          // stickies never propagated. We still narrow to `card`
          // here because the card-specific spreads below assume
          // card fields (title/points/status). For stickies we
          // add a parallel updater.
          //
          // A live board's cards (Sprint board, Story map) are skipped:
          // the live-board reconcile is their one writer, and it shows a
          // sprint story still marked "backlog" in To do, where this would
          // write the raw status and cost a version bump per change.
          const all = state.whiteboardObjects ?? [];
          let byId: Map<string, WhiteboardObject> | null = null;
          const isLive = (o: WhiteboardObject) => {
            byId ??= new Map(all.map((x) => [x.id, x]));
            return liveContainerOf(o.id, byId) !== null;
          };
          const cardsFor = (entityId: string): WhiteboardCard[] =>
            all.filter(
              (o): o is WhiteboardCard =>
                o.type === "card" && o.sourceRef?.entityId === entityId && !isLive(o)
            );
          // R10: sticky updater — content lives in `content` on
          // WhiteboardSticky. Syncs the displayed text only (stickies
          // have no points/status fields).
          const updateStickyContent = (entityId: string, newContent: string) => {
            for (const s of state.whiteboardObjects ?? []) {
              if (s.type !== "sticky" || s.sourceRef?.entityId !== entityId) continue;
              updates.push({
                ...s,
                content: stickyContent(newContent),
                version: s.version + 1,
                updatedAt: now,
              });
            }
          };

          if (signal.kind === "story.statusChanged") {
            const id = payload.storyId ?? payload.entityId ?? payload.id;
            if (!id) return;
            const story = state.stories.find((s) => s.id === id);
            if (!story) return;
            for (const card of cardsFor(id)) {
              updates.push({
                ...card,
                title: story.title,
                points: story.points,
                status: story.status,
                version: card.version + 1,
                updatedAt: now,
              });
            }
            // R10: also refresh stickies (imported via importFromStories
            // with tool="story"). Display the same title + optional pts.
            const stickyText =
              story.points != null ? `${story.title} · ${story.points}pt` : story.title;
            updateStickyContent(id, stickyText);
          } else if (signal.kind === "risk.opened" || signal.kind === "risk.closed") {
            const id = payload.riskId ?? payload.entityId ?? payload.id;
            if (!id) return;
            const risk = state.risks.find((r) => r.id === id);
            if (!risk) return;
            for (const card of cardsFor(id)) {
              updates.push({
                ...card,
                title: risk.title,
                version: card.version + 1,
                updatedAt: now,
              });
            }
            updateStickyContent(id, risk.title);
          } else if (signal.kind === "okr.kr.updated") {
            // Cards link to KRs by KR id (not the parent OKR id),
            // so match `krId` first, not `okrId`.
            const krId = payload.krId ?? payload.entityId ?? payload.id;
            if (!krId) return;
            const okr = state.okrs.find((o) => o.keyResults.some((k) => k.id === krId));
            const kr = okr?.keyResults.find((k) => k.id === krId);
            if (!kr) return;
            for (const card of cardsFor(krId)) {
              updates.push({
                ...card,
                title: kr.title,
                version: card.version + 1,
                updatedAt: now,
              });
            }
          } else if (signal.kind === "decision.recorded") {
            const id = payload.decisionId ?? payload.entityId ?? payload.id;
            if (!id) return;
            const decision = state.decisions.find((d) => d.id === id);
            if (!decision) return;
            for (const card of cardsFor(id)) {
              updates.push({
                ...card,
                title: decision.title,
                version: card.version + 1,
                updatedAt: now,
              });
            }
          }
          if (updates.length > 0) upsertWhiteboardObjects(updates);
        } catch (err) {
          // Belt-and-braces: signal-bus already wraps dispatch in a
          // try/catch so a throw here won't break the bus, but log
          // in dev so the failure is visible during local testing.
          if (process.env.NODE_ENV !== "production") {
            // eslint-disable-next-line no-console
            console.warn("[canvas] card sync handler failed:", err);
          }
        }
      }
    );
    return unsub;
  }, [hydrated, upsertWhiteboardObjects]);

  // Select the array reference (stable across non-whiteboard mutations), then
  // filter inside useMemo. Doing the filter inline in the Zustand selector
  // would build a fresh array on every snapshot — including snapshots
  // triggered by unrelated tools updating the store — and Zustand's default
  // Object.is would treat that as a state change, re-rendering the canvas
  // on every team-member add, story update, etc.
  const allObjects = useStillObjects();
  const allComments = useWorkspaceStore((s) => s.whiteboardCommentThreads);
  const objects = useMemo(
    () => (allObjects ?? []).filter((o) => o.boardId === activeBoardId),
    [allObjects, activeBoardId]
  );
  const comments = useMemo(
    () => (allComments ?? []).filter((c) => c.boardId === activeBoardId),
    [allComments, activeBoardId]
  );
  // Its earlier versions, kept as it's worked on.
  const boardIds = useMemo(() => boards.map((b) => b.id), [boards]);
  useBoardVersions({
    boardId: activeBoardId,
    boardIds,
    objects,
    enabled: hydrated && !readOnly,
  });
  // Sprint boards and story maps on this board follow the workspace.
  useLiveBoards({ boardId: activeBoardId, objects, readOnly });

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );

  // Merge baseline anti-patterns with cross-tool rules (card-disconnected,
  // tag-mismatch). Cross-tool rules need the workspace state — pass
  // through the same snapshot the AI prompts use so both surfaces stay
  // in sync.
  // Everything below reads the whole board, so it waits for a drag to end.
  const settled = useSettled(objects, activeBoardId ?? "");
  const insights = useMemo(
    () => [...boardInsights(settled), ...boardInsightsCross(settled, workspace)],
    [settled, workspace]
  );
  // Use content-aware (TF-IDF bag-of-words) clustering by default —
  // semantic clusters tend to be more useful than positional clusters
  // on brainstorm boards where users rarely arrange by topic from the
  // start. clusterObjects falls back to spatial mode when there's not
  // enough text to compute meaningful TF-IDF.
  //
  // Gate on `showAIPanel` so we don't run TF-IDF on every object-array
  // mutation (which is, during a drag, every single pointer-move) when
  // the AI panel isn't even open. The WhiteboardCanvas computes its own
  // gated clusters for the overlay; this copy feeds the AI prompt
  // generator and is only meaningful while the user is looking at it.
  const clusters = useMemo(
    () => (showAIPanel ? clusterObjects(settled, { mode: "content" }) : []),
    [showAIPanel, settled]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Canvas",
      prompts: activeBoard
        ? generateCanvasPrompts(
            { board: activeBoard, objects: settled, comments, insights, clusters },
            workspace
          )
        : [],
    }),
    [activeBoard, settled, comments, insights, clusters, workspace]
  );

  const onFit = useFitToContent(objects, viewportSize);

  // World-space centre of the current viewport — passed into the voice
  // input so dictated stickies land where the user is looking when they
  // tapped the mic. Memoised so the identity stays stable across renders
  // that don't change viewport size (otherwise useVoiceInput's `start`
  // callback re-creates on every render, invalidating refs the
  // recognizer's lifetime handlers rely on).
  const voiceWorldCenter = useCallback(() => {
    const camera = useCanvasStore.getState().camera;
    return {
      x: viewportSize.w > 0 ? camera.x + viewportSize.w / 2 / camera.zoom : camera.x + 400,
      y: viewportSize.h > 0 ? camera.y + viewportSize.h / 2 / camera.zoom : camera.y + 300,
    };
  }, [viewportSize.w, viewportSize.h]);
  // The board's one dictation; the mic button is a view of it. Only the
  // views subscribe to its live state, so talking never re-renders this
  // page (and the board inside it).
  const voice = useVoiceInput({
    boardId: activeBoardId,
    worldCenter: voiceWorldCenter,
    readOnly,
  });

  // ─── Template / Import / Share / Activity / Find wiring ──────────────
  const { panels, openPanel, closePanel, actions } = useBoardActions({
    hasBoard: !!activeBoardId,
    objectCount: objects.length,
    onFit,
  });
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  useBoardFillScreen(canvasViewportRef);
  const compact = useCompactBoard();
  // The app's sidebar hides while it is (globals.css): a landscape phone
  // at md and wider would otherwise keep a rail beside the board.
  useEffect(() => {
    if (!compact) return;
    const root = document.documentElement;
    root.setAttribute(BOARD_COMPACT_ATTR, "");
    return () => root.removeAttribute(BOARD_COMPACT_ATTR);
  }, [compact]);
  const bottomRow = useBoardBottomRow(canvasViewportRef, {
    compact,
    active: !presenting && !!activeBoardId,
  });
  const sheet = useBoardChromeStore((s) => s.sheet);
  // While an object's text is edited, the board's edit bar has the bottom
  // row's place (edit-accessory-bar).
  const editingText = useCanvasStore((s) => s.editingObjectId !== null);
  // A tool that does something where it's put (not Select or Pan) is on.
  const toolArmed = useCanvasStore((s) => s.tool !== "select" && s.tool !== "hand");
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const boardView = useBoardViewApi();

  // Selection setter pulled from canvas store so the find-bar can
  // select an object after panning to it.
  const setSelection = useCanvasStore((s) => s.setSelection);

  const exportBoard = useBoardExport({
    board: activeBoard,
    objects,
    comments,
    viewportSize,
    viewportRef: canvasViewportRef,
  });
  // One that stays the same, for the board: it's a new one each render here.
  const exportRef = useRef(exportBoard);
  exportRef.current = exportBoard;
  const exportFromBoard = useCallback<ExportBoard>(
    (format, scope) => exportRef.current(format, scope),
    []
  );

  return (
    <ToolPageWrapper
      toolId="canvas"
      title="Canvas"
      description="Infinite collaborative whiteboard with smart connectors, AI clusters, and cross-tool import."
      layout="board"
    >
      {/* The board's sheets, menus and dialogs portal into its host. */}
      <BoardPortalHost>
        <div
          ref={canvasViewportRef}
          // BOARD_VH gives the height 100vh where 100dvh is unknown, so the
          // board can't collapse there. --board-row-*: a compact board's
          // bottom row's box, from useBoardBottomRow. A compact board's
          // stage is the `board` size container (BOARD_SIZE_CONTAINER) its
          // dock and edit bar follow.
          className={cn(
            STAGE,
            BOTTOM_LINES_CLEAR,
            BOARD_VH,
            TOUCH_INPUT_FONT_FLOOR,
            BOARD_SIZE_CONTAINER
          )}
          style={
            {
              "--board-fill-h": BOARD_FILL_H,
              ...bottomRow.vars,
            } as CSSProperties
          }
        >
          {activeBoardId ? (
            <WhiteboardCanvas
              boardId={activeBoardId}
              onViewportSize={setViewportSize}
              readOnly={readOnly}
              canComment={canComment}
              voice={voice}
              pagePresence
              aiPrompts={promptConfig}
              onExport={exportFromBoard}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sub text-sm">
              Pick or create a board to start.
            </div>
          )}
          {!readOnly && !presenting && <ToolbarLeft />}
          {/* The bars over a wider board: the board's card and the
            session's, in one row so each knows the room it has, and a
            compact board's one top bar, each hidden by CSS on the other
            layout. Each layout has the board's one mic (Phase 33): the
            dictation lives in useVoiceInput, so a trigger coming or
            going (presenting, a phone turned) never ends it. */}
          {!presenting && (
            <div
              className={cn(
                "pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2 @container compact-board:!hidden",
                BOARD_Z.boardToolbar
              )}
            >
              <BoardBar mode={mode} actions={actions} onExport={exportBoard} />
              <SessionBar mode={mode} voice={voice} share={actions.share} />
            </div>
          )}
          {!presenting && <BoardTopBar voice={voice} mode={mode} />}
          {!readOnly && !presenting && <TagFilterRow objects={objects} />}
          {/* An open mic's Listening pill, live region and errors: one
            place for every layout, on show over the slides and the
            board's sheets too (it renders into the portal host). */}
          {!readOnly && activeBoardId && <VoiceStatus voice={voice} stageRef={canvasViewportRef} />}
          {!presenting && (
            <ZoomControls
              onFit={onFit}
              viewportSize={viewportSize}
              commenter={mode === "commenter"}
              start={<ViewMenu editor={!readOnly} />}
              end={
                <>
                  <HelpMenu />
                  <AskAmr />
                </>
              }
            />
          )}
          {/* A compact board's bottom row, in place of the tool rail and
            the zoom bars: the thumb dock, or the selection bar while an
            editor has something selected (none for a viewer). The
            selection's Style peek takes its place, and the edit bar while
            an object's text is edited. The zoom shows over it as it
            changes. */}
          {compact && !presenting && activeBoardId && (
            <BoardBottomRow column={bottomRow.column} hidden={sheet === "style" || editingText}>
              <BottomRowBar role={mode} amr />
            </BoardBottomRow>
          )}
          {compact && !presenting && activeBoardId && !editingText && (
            <>
              <FramePager objects={objects} viewportSize={viewportSize} />
              <ZoomChip objects={objects} viewportSize={viewportSize} />
            </>
          )}
          {panels.find && !presenting && (
            <FindBar
              objects={objects}
              viewportSize={viewportSize}
              onPanToRect={setCamera}
              onSelect={setSelection}
              onClose={() => closePanel("find")}
            />
          )}
          {/* Empty-state — only on an editor's first encounter with an
            empty board. The board grid + toolbars by themselves give no
            indication of what to do next, which is a high-friction
            opening moment for a creative tool. Routes the user to the
            two highest-value entry points (Templates + Import); the
            keyboard-shortcut hint sits inline next to a sticky icon so
            the user can still see "I can also just press N". Hidden in
            read-only and commenter modes since those viewers can't
            create objects anyway.
            It leaves while a tool is armed: the next press places
            something, wherever on the board it lands. */}
          {!readOnly && !presenting && activeBoardId && objects.length === 0 && !toolArmed && (
            <div
              className={cn(
                "absolute inset-0 flex items-center justify-center pointer-events-none",
                BOARD_Z.emptyCard,
                EMPTY_CARD_ROOM
              )}
            >
              <div
                className="text-center w-[min(360px,calc(100%-2rem))] px-5 py-5 rounded-xl bg-surface/90 border border-border backdrop-blur-md shadow-xl pointer-coarse:w-[min(420px,calc(100%-2rem))] pointer-coarse:[@media(max-height:480px)]:py-3"
                data-canvas-export-ignore="true"
              >
                <Sparkles
                  className="w-7 h-7 text-accent mx-auto mb-2 opacity-70 pointer-coarse:hidden"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-text mb-1">Start your board</h3>
                <p className="text-xs text-sub mb-3">
                  Pick a template or import
                  <span className="pointer-coarse:hidden">
                    {" "}
                    — or press{" "}
                    <kbd className="font-mono text-xs bg-surface-deep border border-border rounded px-1 py-0.5">
                      N
                    </kbd>{" "}
                    for a sticky.
                  </span>
                  {/* No N key on a touch screen. */}
                  <span className="hidden pointer-coarse:inline">
                    {" "}
                    — or tap a tool, then the board.
                  </span>
                </p>
                <div className="flex items-center justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => openPanel("templates")}
                    className="pointer-events-auto gap-1.5 bg-accent text-bg hover:bg-accent/90 font-semibold"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    Templates
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openPanel("import")}
                    className="pointer-events-auto gap-1.5"
                  >
                    <FileInput className="w-3.5 h-3.5" />
                    Import
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* No box of its own (the dialogs are fixed overlays); it only
          carries the touch input-size floor to their fields. */}
        <div className={cn("contents", TOUCH_INPUT_FONT_FLOOR)}>
          {panels.templates && activeBoardId && (
            <TemplateGallery
              boardId={activeBoardId}
              onClose={() => closePanel("templates")}
              // Into the board's safe rect (lib/board-safe-rect), at 100% at
              // most: a small saved template isn't blown up past it. A phone
              // opens a retro on its first column, large enough to write
              // in, with the pager to the rest (FramePager).
              onApplied={(rect) => {
                const all = useWorkspaceStore.getState().whiteboardObjects ?? [];
                const first = compact
                  ? firstFrameToRead(
                      orderedFrames(all.filter((o) => o.boardId === activeBoardId)),
                      rect
                    )
                  : null;
                boardView?.fitRect(first ?? rect, first ? 0.05 : 0.1, 1);
              }}
            />
          )}
          {panels.import && activeBoardId && (
            <ImportModal boardId={activeBoardId} onClose={() => closePanel("import")} />
          )}
          {panels.share && activeBoardId && activeBoard && (
            <ShareModal
              boardId={activeBoardId}
              boardName={activeBoard.name}
              onClose={() => closePanel("share")}
            />
          )}
          {panels.activity && activeBoardId && (
            <ActivityStream boardId={activeBoardId} onClose={() => closePanel("activity")} />
          )}
          {sheet === "frames" && activeBoardId && (
            <FramesPanel
              objects={objects}
              onExport={exportBoard}
              onClose={() => closeSheet("frames")}
            />
          )}
          <SharedInSheet ready={hydrated && activeBoardId !== null && !readOnly} />
          {sheet === "list" && activeBoardId && (
            <BoardListSheet
              key={activeBoardId}
              objects={objects}
              threads={comments}
              onClose={() => closeSheet("list")}
            />
          )}
          {sheet === "versions" && activeBoardId && !readOnly && (
            <VersionsSheet
              key={activeBoardId}
              boardId={activeBoardId}
              objects={objects}
              onClose={() => closeSheet("versions")}
            />
          )}
          {sheet === "commentList" && activeBoardId && (
            <CommentsPanel
              threads={comments}
              objects={objects}
              canComment={mode !== "viewer"}
              onClose={() => closeSheet("commentList")}
            />
          )}
          {/* A compact board's own sheets, from its top bar, and a wider one's Help panels and People. */}
          {sheet === "boards" && <BoardsSheet open onClose={() => closeSheet("boards")} />}
          <HelpSheets />
          {sheet === "people" && <PeopleSheet open onClose={() => closeSheet("people")} />}
          {sheet === "board" && (
            <BoardMenuSheet
              open
              onClose={() => closeSheet("board")}
              mode={mode}
              actions={actions}
              onExport={exportBoard}
              objects={objects}
              comments={comments}
              insights={insights}
              toolId="canvas"
              toolName="Canvas"
              voice={voice}
            />
          )}
        </div>
      </BoardPortalHost>
    </ToolPageWrapper>
  );
}
