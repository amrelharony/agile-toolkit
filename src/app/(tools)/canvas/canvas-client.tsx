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
import { useShallow } from "zustand/react/shallow";
import { LayoutTemplate, FileInput, MoreHorizontal, Sparkles } from "lucide-react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { generateCanvasPrompts } from "@/lib/ai-prompts/canvas";
import { boardInsights, boardInsightsCross } from "@/lib/analytics/board-insights";
import { clusterObjects } from "@/lib/whiteboard/cluster-bridge";
import { resolveShareToken } from "@/lib/whiteboard/share-link";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { toast } from "@/lib/utils/toast";
import { wbId } from "@/lib/whiteboard/clipboard";
import { emitSignal, subscribeSignals } from "@/lib/signals/signal-bus";
import type { WhiteboardCard, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "./use-canvas-store";
import { WhiteboardCanvas } from "./components/whiteboard-canvas";
import { ToolbarLeft } from "./components/toolbar-left";
import { ToolbarTop } from "./components/toolbar-top";
import { ZoomControls } from "./components/zoom-controls";
import { TemplateGallery } from "./components/template-gallery";
import { ImportModal } from "./components/import-modal";
import { FindBar } from "./components/find-bar";
import { ShareModal } from "./components/share-modal";
import { ActivityStream } from "./components/activity-stream";
import { TagFilterRow } from "./components/tag-filter-row";
import { VoiceStatus } from "./components/voice-input-button";
import { ExportMenu } from "./components/export-menu";
import { BoardTopBar } from "./components/board-top-bar";
import { BoardsSheet } from "./components/boards-sheet";
import { PeopleSheet } from "./components/people-sheet";
import { BoardMenuSheet } from "./components/board-menu-sheet";
import { BOARD_SIZE_CONTAINER, BoardBottomRow } from "./components/thumb-dock";
import { BottomRowBar } from "./components/selection-action-bar";
import { UtilityPill } from "./components/utility-pill";
import { useBoardBottomRow } from "./hooks/use-board-bottom-row";
import { BoardInsightsList } from "./components/board-insights-list";
import { useBoardChromeStore } from "./hooks/use-board-chrome-store";
import { useBoardViewApi } from "./hooks/use-canvas-shortcuts";
import { useLiveBoards } from "./hooks/use-live-boards";
import { useFitToContent } from "./hooks/use-fit-to-content";
import { useBoardActions, type BoardAction } from "./hooks/use-board-actions";
import { useAiPanel } from "./hooks/use-ai-panel";
import { BoardPortalHost, TOUCH_INPUT_FONT_FLOOR } from "./components/board-portal-host";
import { useBoardExport } from "./hooks/use-board-export";
import { useVoiceInput } from "./hooks/use-voice-input";
import {
  BOARD_FILL_H,
  BOARD_MAX_H,
  BOARD_VH,
  useBoardFillScreen,
} from "./hooks/use-board-fill-screen";
import { liveContainerOf } from "./lib/live-board-ids";
import { BOARD_Z } from "./lib/layers";
import { cn } from "@/lib/utils";

/**
 * The stage on a compact board, where the board is the whole page: it
 * fills the screen under the header (--board-fill-h, BOARD_FILL_H) with
 * no rounding, border or floor. `!`: STAGE_HEIGHT's sm: floor sorts after
 * the compact-board: variant.
 */
const COMPACT_STAGE =
  "compact-board:!h-[var(--board-fill-h)] compact-board:!min-h-0 compact-board:!max-h-none compact-board:rounded-none compact-board:border-0";

/** On <html> while a compact board is the page: the app's sidebar hides (globals.css). */
export const BOARD_COMPACT_ATTR = "data-board-compact";

/**
 * The board stage's height. It used to be a 100dvh calc with a 440 /
 * 520 px floor, and the floor won on short screens: a landscape phone
 * (812x375) got a 520 px board, taller than the screen, with its zoom
 * controls below the fold. The floor now gives way to BOARD_MAX_H, so
 * the board never outgrows the screen (desktop heights are unchanged).
 */
const STAGE_HEIGHT =
  "h-[calc(100dvh-220px)] min-h-[min(440px,var(--board-max-h))] sm:min-h-[min(520px,var(--board-max-h))] max-h-[var(--board-max-h)]";

/**
 * The empty-board card on a touch screen keeps clear of the board
 * toolbar (top, ends by 68 px) and of the bottom-left zoom controls with
 * the hint above them (EMPTY_HINT_TOUCH_PLACE): 136 px + two hint lines
 * + a gap on phones, 76 px + one line + a gap from sm up. It loses its
 * decorative icon there, and some padding on short (landscape) screens.
 *
 * From sm up the mini-map (mini-map.tsx: right-3 bottom-14, 200x140)
 * shows too, and on a short board it reaches up beside the card: at
 * 812x375 it covered the end of the card's sentence. There the card
 * centres between the tool rail (ends 59 px in) and the map (216 px with
 * its margin and a gap), narrowing and wrapping as it needs to. Taller
 * boards keep the card centred, well above the map.
 *
 * A compact board has neither rail nor map: the card centres between its
 * top bar (8 px in, 44 px tall) and its bottom row (the dock, the pill and
 * the status slot, as the stage publishes their room in
 * --board-chrome-bottom), across the board's width.
 */
const EMPTY_CARD_TOUCH_ROOM =
  "pointer-coarse:pt-[4.5rem] pointer-coarse:pb-[11rem] sm:pointer-coarse:pb-[6.25rem] sm:pointer-coarse:[@media(max-height:600px)]:pl-[4.5rem] sm:pointer-coarse:[@media(max-height:600px)]:pr-[13.5rem] compact-board:!pt-[3.75rem] compact-board:!pb-[calc(var(--board-chrome-bottom,0px)+0.5rem)] compact-board:!px-0";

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

/**
 * One of the board's actions in the action bar: icon-only below md,
 * where the bar is short of room (a tablet in portrait), labelled from md.
 */
function BoardActionButton({
  action,
  className = "gap-1.5",
}: {
  action: BoardAction;
  className?: string;
}) {
  const Icon = action.icon;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={action.run}
      disabled={action.disabled}
      className={className}
      title={action.hint}
      aria-label={action.name}
    >
      <Icon className="w-4 h-4" />
      <span className="hidden md:inline">{action.label}</span>
    </Button>
  );
}

/**
 * The action bar's last three (Share, Activity, Fit) in a "More" menu
 * while the bar is narrower than 44rem (a container query on the bar):
 * they wrapped to a second row there.
 *
 * A pick runs once the menu has closed, with focus back on More: run
 * from the item, Share's dialog took focus and then lost it to the menu
 * handing focus back to its button after its exit animation, and the
 * dialog's close had the gone item to return to.
 */
export function MoreBoardActions({ actions }: { actions: readonly BoardAction[] }) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pendingRef = useRef<BoardAction | null>(null);
  return (
    <div className="ml-auto @[44rem]:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            variant="outline"
            size="sm"
            className="gap-1.5"
            aria-label="More board actions"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            <span className="hidden md:inline">More</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-[180px] bg-surface border-border"
          onCloseAutoFocus={(e) => {
            const picked = pendingRef.current;
            pendingRef.current = null;
            if (!picked) return;
            e.preventDefault();
            triggerRef.current?.focus({ preventScroll: true });
            picked.run();
          }}
        >
          {actions.map((a) => {
            const Icon = a.icon;
            return (
              <DropdownMenuItem
                key={a.id}
                disabled={a.disabled}
                onSelect={() => {
                  pendingRef.current = a;
                }}
                title={a.hint}
                className="cursor-pointer text-text"
              >
                <Icon className="text-sub" aria-hidden="true" />
                {a.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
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
      document.querySelector<HTMLElement>('[aria-label="Enter presentation mode"]') ??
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
    void Promise.resolve(useWorkspaceStore.persist.rehydrate())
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
                content: newContent,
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
  const allObjects = useWorkspaceStore((s) => s.whiteboardObjects);
  const allComments = useWorkspaceStore((s) => s.whiteboardCommentThreads);
  const objects = useMemo(
    () => (allObjects ?? []).filter((o) => o.boardId === activeBoardId),
    [allObjects, activeBoardId]
  );
  const comments = useMemo(
    () => (allComments ?? []).filter((c) => c.boardId === activeBoardId),
    [allComments, activeBoardId]
  );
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
  const insights = useMemo(
    () => [...boardInsights(objects), ...boardInsightsCross(objects, workspace)],
    [objects, workspace]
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
    () => (showAIPanel ? clusterObjects(objects, { mode: "content" }) : []),
    [showAIPanel, objects]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Canvas",
      prompts: activeBoard
        ? generateCanvasPrompts(
            { board: activeBoard, objects, comments, insights, clusters },
            workspace
          )
        : [],
    }),
    [activeBoard, objects, comments, insights, clusters, workspace]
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
  // A compact board is the page: it fills the screen for as long as it
  // stays compact. Elsewhere it's the touch toggle's (ZoomControls).
  const compact = useCompactBoard();
  const fillScreen = useBoardFillScreen(canvasViewportRef, { forced: compact });
  // The app's sidebar hides while it is (globals.css): a landscape phone
  // at md and wider would otherwise keep a rail beside the board.
  useEffect(() => {
    if (!compact) return;
    const root = document.documentElement;
    root.setAttribute(BOARD_COMPACT_ATTR, "");
    return () => root.removeAttribute(BOARD_COMPACT_ATTR);
  }, [compact]);
  // Amr's parked corner: a compact board's bottom row (the thumb dock and
  // the utility pill) stops short of him on his side (lib/amr-reserve).
  const amrCorner = useMascotStore((s) => s.corner);
  const bottomRow = useBoardBottomRow(canvasViewportRef, {
    compact,
    active: !presenting && !!activeBoardId,
    corner: amrCorner,
    mounted: true,
  });
  // A compact board's own sheets, from its top bar.
  const sheet = useBoardChromeStore((s) => s.sheet);
  // While an object's text is edited, the board's edit bar has the bottom
  // row's place (edit-accessory-bar).
  const editingText = useCanvasStore((s) => s.editingObjectId !== null);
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

  return (
    <ToolPageWrapper
      toolId="canvas"
      title="Canvas"
      description="Infinite collaborative whiteboard with smart connectors, AI clusters, and cross-tool import."
      layout="board"
    >
      {/* The board's sheets, menus and dialogs portal into its host. */}
      <BoardPortalHost>
        {/* Action bar — grouped into three clusters with subtle dividers so
          the eye can read it as
            [content actions] | [share/observe] | [view utility]
          instead of a single long row where Fit-to-content drifted to the
          far right edge disconnected from everything else. Left-aligned
          (was justify-end) so the leftmost cluster sits where the user's
          eye lands first.

          Responsive behaviour: button labels show from md (icons only
          below, so the bar fits a tablet in portrait in one row), and
          below a 44rem bar Share, Activity and Fit go into a More menu.
          The tooltip + aria-label preserve the affordance for keyboard
          and screen-reader users. A compact board has none of it: its
          Board menu holds the lot (board-menu-sheet). */}
        <div className="@container mb-3 compact-board:hidden">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* Cluster 1 — content actions (create / fill the board) */}
            <AiPromptGenerator config={promptConfig} />
            <BoardActionButton action={actions.templates} />
            <BoardActionButton action={actions.import} />
            <ExportMenu onExport={exportBoard} />
            {/* Cluster 2 — share + observe (less-frequent ops) */}
            <div className="w-px h-5 bg-border mx-1 hidden @[44rem]:block" aria-hidden="true" />
            <div className="hidden @[44rem]:contents">
              <BoardActionButton action={actions.share} />
              <BoardActionButton action={actions.activity} />
              {/* Cluster 3 — view utility, pushed right (auto-spaced from
                the cluster above by `ml-auto` so it sits on the opposite
                edge of the action bar — natural home for view-control
                actions). */}
              <BoardActionButton action={actions.fit} className="ml-auto gap-1.5" />
            </div>
            <MoreBoardActions actions={[actions.share, actions.activity, actions.fit]} />
          </div>
        </div>

        <div
          ref={canvasViewportRef}
          // Responsive viewport height:
          //   - 100dvh (dynamic viewport height): on mobile browsers,
          //     adjusts to the *currently-visible* viewport — so when the
          //     address bar collapses on scroll, the canvas reclaims that
          //     space without us having to listen for resize events.
          //     Plain `100vh` is the *largest* possible viewport on iOS
          //     Safari, which means the canvas extends BELOW the address
          //     bar and the user can't reach the bottom toolbar/hint.
          //   - 220px reserved chrome: app header + page title + action
          //     bar + a comfortable bottom gutter. On <sm screens the
          //     action bar wraps to 2 rows so we add a tighter floor
          //     via min-h.
          //   - min-h falls from 520px (desktop) to 440px (small) so the
          //     board stays usable on a 667px-tall portrait phone where
          //     220px of chrome leaves only 447px for the canvas — but
          //     never past BOARD_MAX_H (see STAGE_HEIGHT), so the board
          //     always fits the screen and the page around it scrolls.
          //   - Full screen (touch): BOARD_FILL_H, everything under the
          //     app header (useBoardFillScreen).
          //   - BOARD_VH gives both heights 100vh where 100dvh is unknown,
          //     so the board can't collapse there.
          //   - A compact board (COMPACT_STAGE): the whole screen under
          //     the header from the first paint, as --board-fill-h; once
          //     hydrated the same height comes inline, with the page
          //     held still (useBoardFillScreen's `forced`).
          //   - --board-amr-reserve: the room a compact board's bottom row
          //     keeps for Amr on his side, and the row's box
          //     (--board-row-*), from useBoardBottomRow; none elsewhere.
          //     His corner is data-amr-corner.
          //   - A compact board's stage is the `board` size container
          //     (BOARD_SIZE_CONTAINER) its dock and edit bar follow.
          className={cn(
            "relative w-full rounded-lg border border-border overflow-hidden bg-bg board-stage",
            BOARD_VH,
            TOUCH_INPUT_FONT_FLOOR,
            !fillScreen.on && STAGE_HEIGHT,
            COMPACT_STAGE,
            BOARD_SIZE_CONTAINER
          )}
          style={
            {
              "--board-max-h": BOARD_MAX_H,
              "--board-fill-h": BOARD_FILL_H,
              ...bottomRow.vars,
              ...(fillScreen.on ? { height: BOARD_FILL_H } : null),
            } as CSSProperties
          }
          data-fill-screen={fillScreen.on ? "true" : undefined}
          data-amr-corner={amrCorner}
        >
          {activeBoardId ? (
            <WhiteboardCanvas
              boardId={activeBoardId}
              onViewportSize={setViewportSize}
              readOnly={readOnly}
              canComment={canComment}
              voice={voice}
              compactPresence
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sub text-sm">
              Pick or create a board to start.
            </div>
          )}
          {!readOnly && !presenting && <ToolbarLeft clearBoardBar />}
          {/* The board toolbar on wider screens and the top bar on a
            compact board, each hidden by CSS on the other layout. Each
            has the board's one mic (Phase 33) for its layout: the
            dictation lives in useVoiceInput, so a trigger coming or
            going (presenting, a phone turned) never ends it. */}
          {!readOnly && !presenting && <ToolbarTop voice={voice} />}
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
              fillScreen={fillScreen}
              commenter={mode === "commenter"}
            />
          )}
          {/* A compact board's bottom row, in place of the tool rail and
            the zoom bars: the thumb dock, or the selection bar while an
            editor has something selected (none for a viewer), and the
            utility pill. The selection's Style peek takes its place, and
            the edit bar while an object's text is edited. */}
          {compact && !presenting && activeBoardId && (
            <BoardBottomRow
              side={bottomRow.side}
              column={bottomRow.column}
              hidden={sheet === "style" || editingText}
            >
              <BottomRowBar role={mode} />
              <UtilityPill
                boardId={activeBoardId}
                className={bottomRow.side === "left" ? "mr-auto" : "ml-auto"}
              />
            </BoardBottomRow>
          )}
          {readOnly && !presenting && (
            <div
              data-canvas-export-ignore="true"
              data-board-chrome="top"
              // The top bar shows the role on a compact board.
              className={`absolute top-3 left-3 ${BOARD_Z.roleBadge} compact-board:hidden text-xs uppercase font-bold tracking-wider px-2 py-1 rounded ${
                mode === "commenter" ? "bg-accent/10 text-accent" : "bg-warning/10 text-warning"
              }`}
            >
              {mode === "commenter" ? "Commenter view — drop comments only" : "Read-only view"}
            </div>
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
            Only its two buttons take touches: the rest of the card lets a
            tap through to the board, so an armed tool (Sticky, say) still
            places its object under the card's middle. */}
          {!readOnly && !presenting && activeBoardId && objects.length === 0 && (
            <div
              className={cn(
                "absolute inset-0 flex items-center justify-center pointer-events-none",
                BOARD_Z.emptyCard,
                EMPTY_CARD_TOUCH_ROOM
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

        {/* Under the board on the page layout; in the Board menu's About
          on a compact board (hidden from the first paint, then gone). */}
        {!compact && insights.length > 0 && (
          <div className="mt-4 compact-board:hidden">
            <BoardInsightsList insights={insights} />
          </div>
        )}

        {/* No box of its own (the dialogs are fixed overlays); it only
          carries the touch input-size floor to their fields. */}
        <div className={cn("contents", TOUCH_INPUT_FONT_FLOOR)}>
          {panels.templates && activeBoardId && (
            <TemplateGallery
              boardId={activeBoardId}
              onClose={() => closePanel("templates")}
              // Into the board's safe rect (lib/board-safe-rect).
              onApplied={(rect) => boardView?.fitRect(rect, 0.1)}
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
          {/* A compact board's own sheets, from its top bar. */}
          {sheet === "boards" && <BoardsSheet open onClose={() => closeSheet("boards")} />}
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
            />
          )}
        </div>
      </BoardPortalHost>
    </ToolPageWrapper>
  );
}
