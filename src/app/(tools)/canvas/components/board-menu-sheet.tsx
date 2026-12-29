"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  ChevronDown,
  Check,
  Contrast,
  Copy,
  EyeOff,
  Frame,
  Grid3X3,
  History,
  ImagePlus,
  Info,
  Keyboard,
  List,
  Magnet,
  MessageCircle,
  Mic,
  Minus,
  Moon,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Timer,
  Trash2,
  UserRound,
  Vote,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "@/components/motion/transition-link";
import { cn } from "@/lib/utils";
import { openSiteSearch } from "@/lib/layout/site-menu";
import { setThemePreference, useAppliedTheme } from "@/lib/theme/theme";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import type { BoardInsight } from "@/lib/analytics/board-insights";
import { FavoriteButton } from "@/components/tool-frame/favorite-button";
import { SavedChip } from "@/components/data/saved-chip";
import { ToolHistoryDrawer } from "@/components/history/tool-history-drawer";
import { preloadImageExport } from "@/lib/whiteboard/export";
import { startingFrame } from "../lib/starting-frame";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardManagement } from "../hooks/use-board-management";
import {
  setShowAuthors,
  useIsBoardOwner,
  useIsFacilitator,
  useShowAuthorsSetting,
} from "../hooks/use-board-session";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { openDotVoteSheet } from "../hooks/use-dot-vote";
import { openPrivateWritingSheet } from "../hooks/use-private-writing";
import { useAiPanel } from "../hooks/use-ai-panel";
import { useBoardViewApi, useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import type { VoiceInput } from "../hooks/use-voice-input";
import type { BoardAction, BoardActionId } from "../hooks/use-board-actions";
import { BOARD_EXPORT_FORMATS, type BoardExportFormat } from "../lib/export-formats";
import { useBoardTags } from "./tag-filter-row";
import { CanvasSheet } from "./canvas-sheet";
import { DeleteBoardDialog, focusBoard } from "./delete-board-dialog";
import { BoardAbout } from "./board-about";
import { ImagePickerInput } from "./image-picker-input";

/** A 44 px row. */
const ROW =
  "flex w-full min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent";

function Row({
  icon: Icon,
  label,
  onClick,
  disabled,
  pressed,
  name,
  className,
  buttonRef,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** A toggle's state (aria-pressed), shown with a tick. */
  pressed?: boolean;
  /** An accessible name, where the label says less. */
  name?: string;
  className?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={name}
      className={cn(ROW, className)}
    >
      <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {pressed && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-0.5">
      <h3 className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-sub">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A section that opens in place: the export formats, the frames, the comments, About. */
function Disclosure({
  icon: Icon,
  label,
  onOpen,
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** Called each time the section opens. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <details
      className="group rounded-lg"
      onToggle={(e) => {
        if (e.currentTarget.open) onOpen?.();
      }}
    >
      <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronDown
          className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="pl-7">{children}</div>
    </details>
  );
}

export interface BoardMenuSheetProps {
  open: boolean;
  onClose: () => void;
  mode: "editor" | "commenter" | "viewer";
  /** The board's actions (useBoardActions): one list with the board's bars. */
  actions: Record<BoardActionId, BoardAction>;
  onExport: (format: BoardExportFormat) => void;
  objects: readonly WhiteboardObject[];
  comments: readonly WhiteboardCommentThread[];
  /** The board's insights, for About. */
  insights: readonly BoardInsight[];
  toolId: string;
  toolName: string;
  /** The board's dictation, for Dictate on a narrow phone. */
  voice?: VoiceInput;
}

/** A quick tile: what a phone's board is opened for most, two rows of four. */
function Tile({
  icon: Icon,
  label,
  name,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** An accessible name, where the label says less. */
  name?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name}
      className="flex min-h-[4.25rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl bg-surface-deep px-0.5 py-2 text-xs text-text hover:bg-accent/10 disabled:opacity-40 disabled:hover:bg-surface-deep"
    >
      <Icon className="h-5 w-5 text-accent" aria-hidden="true" />
      <span className="line-clamp-2 max-w-full text-center leading-tight">{label}</span>
    </button>
  );
}

/** Zoom out, the zoom (its tap goes to 100%), Zoom in and Fit, in a row. */
function ZoomRow({ fit }: { fit: BoardAction }) {
  const zoom = useCanvasStore((s) => s.camera.zoom);
  const view = useBoardViewApi();
  const step =
    "inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-2 text-text hover:bg-surface-deep disabled:opacity-40";
  return (
    <div role="group" aria-label="Zoom" className="flex min-h-11 items-center gap-1 pl-3 text-sm">
      <Search className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
      <span className="flex-1 pl-2 text-text">Zoom</span>
      <button type="button" aria-label="Zoom out" className={step} onClick={view?.zoomOut}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`Zoom ${Math.round(zoom * 100)}%, back to 100%`}
        className={cn(step, "min-w-14 font-mono text-xs")}
        onClick={view?.resetZoom}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" aria-label="Zoom in" className={step} onClick={view?.zoomIn}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={fit.label}
        title={fit.label}
        disabled={fit.disabled}
        className={step}
        onClick={fit.run}
      >
        <fit.icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

const THEME_NAME = { light: "Light", dark: "Dark", hc: "High contrast" } as const;

/**
 * A compact board's Board menu (the top bar's "..."): everything the page
 * layout spreads over the board's bars, the tag row and the page around
 * the board, in one sheet: what's used most as tiles, the rest in 44 px
 * rows.
 *
 *  - The tiles: AI insights, Templates, a photo or image from the device,
 *    Share; Find, the Frames and Comments panels (frames-panel,
 *    comments-panel) and Present.
 *  - Run a session, for its facilitators: the session timer, the dot vote
 *    and private writing (session-timer-sheet, dot-vote-sheet, private-
 *    writing-sheet), and (the owner's alone) Show who wrote stickies.
 *  - View: the board as a list (board-list-sheet), the zoom, the light board, the grid, snapping, and the keyboard
 *    shortcuts (with a mouse or trackpad). No mini-map: it doesn't show on
 *    a compact board.
 *  - Filter by tag: the tag row's chips.
 *  - Board: Rename, New, Duplicate, Dictate (where the top bar has no room
 *    for its mic), Import, Export, Activity, Delete (asks first).
 *  - Agile Toolkit: search, the theme and the settings, which the site's
 *    header has on every other page; Favorite, Saved, the page's history,
 *    and About (How this works, insights, the next step, related tools).
 *
 * A viewer or commenter gets the tiles that change nothing, View (without
 * the editing toggles), Export and the last section.
 */
export function BoardMenuSheet({
  open,
  onClose,
  mode,
  actions,
  onExport,
  objects,
  comments,
  insights,
  toolId,
  toolName,
  voice,
}: BoardMenuSheetProps) {
  const editor = mode === "editor";
  const { board, createBoard, duplicateBoard, renameBoard, deleteBoard } = useBoardManagement();
  const edit = useOpenCanvasActions();
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const lightBoard = useCanvasStore((s) => s.lightBoard);
  const setLightBoard = useCanvasStore((s) => s.setLightBoard);
  const setSnapToGrid = useCanvasStore((s) => s.setSnapToGrid);
  const snapToObjects = useCanvasStore((s) => s.snapToObjects);
  const setSnapToObjects = useCanvasStore((s) => s.setSnapToObjects);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const setShowGrid = useCanvasStore((s) => s.setShowGrid);
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const { tags, tagFilter, toggleTagFilter, setTagFilter } = useBoardTags(objects);
  const boardOwner = useIsBoardOwner();
  const facilitator = useIsFacilitator();
  const showAuthors = useShowAuthorsSetting();
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  // The board as Rename… opened on it: what the name's saved against.
  const [renamed, setRenamed] = useState(board);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  // A mouse or a trackpad (a narrow window, a tablet's keyboard cover):
  // the board's keys are worth listing, as a finger has none.
  const finePointer = useMediaQuery("(pointer: fine)");
  const ai = useAiPanel();
  const theme = useAppliedTheme();
  const nextTheme = theme === "light" ? "dark" : theme === "dark" ? "hc" : "light";

  const frames = objects.filter((o) => o.type === "frame").length;
  const threads = comments.filter((t) => !t.resolved).length;

  /** Runs `fn` with the sheet closed, so what it opens or shows is in view. */
  const then = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const run = (id: BoardActionId) => then(() => actions[id].run());

  const commitRename = () => {
    renameBoard(nameDraft, renamed);
    setRenaming(false);
  };

  // The name field and its Save and Cancel go as renaming ends (Enter,
  // Escape, Save, Cancel), and focus with them: removing a focused element
  // drops focus on <body>, behind this sheet, with no focus event for its
  // trap to catch. Hand it to Rename… again, unless it went somewhere else.
  const renameRowRef = useRef<HTMLButtonElement | null>(null);
  const wasRenaming = useRef(false);
  useEffect(() => {
    if (wasRenaming.current && !renaming) {
      const active = document.activeElement;
      if (!active || active === document.body) renameRowRef.current?.focus({ preventScroll: true });
    }
    wasRenaming.current = renaming;
  }, [renaming]);

  return (
    <>
      <CanvasSheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        size="full"
        title={<span className="min-w-0 truncate">{board?.name ?? "Board"}</span>}
        label="Board menu"
        closeLabel="Close board menu"
        data-testid="board-menu-sheet"
        bodyClassName="px-2 pb-4"
      >
        <div role="group" aria-label="Quick actions" className="grid grid-cols-4 gap-2 px-1 pt-3">
          {editor && <Tile icon={Sparkles} label="AI insights" onClick={then(ai.toggle)} />}
          {editor && (
            <Tile
              icon={actions.templates.icon}
              label={actions.templates.label}
              onClick={run("templates")}
            />
          )}
          {editor && (
            <Tile
              icon={ImagePlus}
              label="Photo"
              name="Photo or image"
              disabled={!edit}
              onClick={() => fileRef.current?.click()}
            />
          )}
          {editor && (
            <Tile
              icon={actions.share.icon}
              label={actions.share.label}
              disabled={actions.share.disabled}
              onClick={run("share")}
            />
          )}
          <Tile icon={actions.find.icon} label={actions.find.label} onClick={run("find")} />
          <Tile
            icon={Frame}
            label={frames > 0 ? `Frames (${frames})` : "Frames"}
            onClick={then(() => useBoardChromeStore.getState().openSheet("frames"))}
          />
          <Tile
            icon={MessageCircle}
            label={threads > 0 ? `Comments (${threads})` : "Comments"}
            onClick={then(() => useBoardChromeStore.getState().openSheet("commentList"))}
          />
          <Tile
            icon={PlayCircle}
            label="Present"
            name="Present frames"
            disabled={frames === 0}
            onClick={then(() => setPresentationFrameIndex(startingFrame()))}
          />
        </div>
        {editor && (
          <ImagePickerInput ref={fileRef} onPicked={onClose} data-testid="board-menu-image-input" />
        )}

        {(facilitator || (editor && boardOwner)) && (
          <Section title="Run a session">
            {facilitator && (
              <Row
                icon={Timer}
                label="Session timer…"
                onClick={then(() => useBoardChromeStore.getState().openSheet("sessionTimer"))}
              />
            )}
            {facilitator && <Row icon={Vote} label="Dot vote…" onClick={then(openDotVoteSheet)} />}
            {facilitator && (
              <Row icon={EyeOff} label="Private writing…" onClick={then(openPrivateWritingSheet)} />
            )}
            {boardOwner && (
              <Row
                icon={UserRound}
                label="Show who wrote stickies"
                pressed={showAuthors}
                onClick={() => setShowAuthors(!showAuthors)}
              />
            )}
          </Section>
        )}

        <Section title="View">
          <Row
            icon={List}
            label="Board as a list…"
            onClick={then(() => useBoardChromeStore.getState().openSheet("list"))}
          />
          <ZoomRow fit={actions.fit} />
          <Row
            icon={Sun}
            label="Light board"
            pressed={lightBoard}
            onClick={() => setLightBoard(!lightBoard)}
          />
          <Row
            icon={Grid3X3}
            label="Show grid"
            pressed={showGrid}
            onClick={() => setShowGrid(!showGrid)}
          />
          {editor && (
            <>
              <Row
                icon={Grid3X3}
                label="Snap to grid"
                pressed={snapToGrid}
                onClick={() => setSnapToGrid(!snapToGrid)}
              />
              <Row
                icon={Magnet}
                label="Snap to objects"
                pressed={snapToObjects}
                onClick={() => setSnapToObjects(!snapToObjects)}
              />
            </>
          )}
          {finePointer && (
            <Row
              icon={Keyboard}
              label="Keyboard shortcuts"
              onClick={then(() => useBoardChromeStore.getState().openSheet("shortcuts"))}
            />
          )}
          {!editor && <ExportRows onExport={(f) => then(() => onExport(f))()} />}
        </Section>

        {tags.length > 0 && (
          <Section title="Filter by tag">
            <div className="flex flex-wrap gap-2 px-3" role="group" aria-label="Filter by tag">
              {tags.map(([t, n]) => {
                const on = tagFilter.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTagFilter(t)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-mono",
                      on
                        ? "border-accent/50 bg-accent/20 text-accent"
                        : "border-border bg-surface-deep text-sub hover:text-text"
                    )}
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    {t}
                    <span className="text-sub">{n}</span>
                  </button>
                );
              })}
              {tagFilter.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTagFilter([])}
                  className="inline-flex min-h-11 items-center rounded-full px-3 text-xs text-sub hover:text-text"
                >
                  Clear filter
                </button>
              )}
            </div>
          </Section>
        )}

        {editor && (
          <Section title="Board">
            {renaming && board ? (
              <div className="flex min-h-11 items-center gap-2 px-3">
                <input
                  autoFocus
                  aria-label="Board name"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      // Focus is on Rename… by the end of this key, which would press it.
                      e.preventDefault();
                      commitRename();
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setRenaming(false);
                    }
                  }}
                  className="min-h-11 min-w-0 flex-1 rounded border border-border bg-surface-deep px-2 text-sm text-text"
                />
                <button
                  type="button"
                  onClick={commitRename}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-accent hover:bg-accent/10"
                  aria-label="Save the name"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenaming(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sub hover:bg-surface-deep"
                  aria-label="Cancel renaming"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <Row
                icon={Pencil}
                label="Rename…"
                buttonRef={renameRowRef}
                disabled={!board}
                onClick={() => {
                  if (!board) return;
                  setNameDraft(board.name);
                  setRenamed(board);
                  setRenaming(true);
                }}
              />
            )}
            <Row icon={Plus} label="New board" onClick={then(createBoard)} />
            <Row
              icon={Copy}
              label="Duplicate board"
              disabled={!board}
              onClick={then(duplicateBoard)}
            />
            <Row
              icon={History}
              label="Earlier versions…"
              disabled={!board}
              onClick={then(() => useBoardChromeStore.getState().openSheet("versions"))}
            />
            {voice?.supported && (
              // The top bar's mic, for a phone too narrow for it there.
              <div className="xs:hidden">
                <Row icon={Mic} label="Dictate" onClick={then(voice.start)} />
              </div>
            )}
            <Row icon={actions.import.icon} label={actions.import.label} onClick={run("import")} />
            <ExportRows onExport={(f) => then(() => onExport(f))()} />
            <Row
              icon={actions.activity.icon}
              label={actions.activity.label}
              disabled={actions.activity.disabled}
              onClick={run("activity")}
            />
            <Row
              icon={Trash2}
              label="Delete board…"
              disabled={!board}
              className="text-danger"
              onClick={() => setConfirmingDelete(true)}
            />
          </Section>
        )}

        <Section title="Agile Toolkit">
          <Row icon={Search} label="Search tools…" onClick={then(openSiteSearch)} />
          <Row
            icon={theme === "light" ? Sun : theme === "dark" ? Moon : Contrast}
            label={`Theme: ${THEME_NAME[theme]}`}
            name={`Switch to ${THEME_NAME[nextTheme]} theme (currently ${THEME_NAME[theme]})`}
            onClick={() => setThemePreference(nextTheme)}
          />
          <Link href="/settings/appearance" className={ROW}>
            <Settings className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
            Settings
          </Link>
          <div className="flex flex-wrap items-center gap-2 px-3 py-1 [&_button]:min-h-11">
            <FavoriteButton toolId={toolId} toolName={toolName} />
            <SavedChip />
            <ToolHistoryDrawer toolId={toolId} />
          </div>
          <Disclosure icon={Info} label="About this tool">
            <div className="py-2 pr-3">
              <BoardAbout toolId={toolId} insights={insights} />
            </div>
          </Disclosure>
        </Section>
      </CanvasSheet>
      {board && (
        <DeleteBoardDialog
          open={confirmingDelete}
          onOpenChange={setConfirmingDelete}
          boardName={board.name}
          onConfirm={() => {
            deleteBoard();
            onClose();
          }}
          returnFocus={focusBoard}
        />
      )}
    </>
  );
}

/**
 * Export, opening to the formats: the desktop Export menu's own list
 * (BOARD_EXPORT_FORMATS), so the two can't drift apart. Like that menu, it
 * starts fetching the image library as it opens.
 */
function ExportRows({ onExport }: { onExport: (format: BoardExportFormat) => void }) {
  return (
    <Disclosure icon={BOARD_EXPORT_FORMATS[0].icon} label="Export" onOpen={preloadImageExport}>
      <div role="group" aria-label="Export formats" data-testid="board-menu-export-formats">
        {BOARD_EXPORT_FORMATS.map(({ id, label, icon: Icon, hint }) => (
          <button key={id} type="button" title={hint} className={ROW} onClick={() => onExport(id)}>
            <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        ))}
      </div>
    </Disclosure>
  );
}
