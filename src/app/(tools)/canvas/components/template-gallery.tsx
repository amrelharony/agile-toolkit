"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { Pencil, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { InkArt } from "@/components/ink/ink-art";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { FRAME_ROUND, TEMPLATE_KINDS } from "@/lib/ink/drawings/options/canvas-tools";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardSavedTemplate } from "@/lib/stores/workspace-types";
import {
  TEMPLATE_CATEGORIES,
  placeTemplate,
  savedTemplateCategory,
  templatePreview,
  type TemplateCategory,
  type TemplateDef,
} from "@/lib/whiteboard/templates";
import { ALL_TEMPLATES } from "@/lib/whiteboard/template-pack";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { wbId } from "@/lib/whiteboard/clipboard";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import type { ObjectAuthor } from "@/lib/whiteboard/object-author";
import type { Rect } from "@/lib/geometry/bbox";
import { cn } from "@/lib/utils";
import { focusBeside } from "@/lib/utils/focus-soon";
import { removeWithUndo } from "@/lib/utils/undoable";
import {
  isLiveContainer,
  liveChildrenOf,
  livePlacement,
  withoutLiveChildren,
} from "../lib/live-boards";
import { canvasAuthorInPublic } from "../lib/canvas-author";
import { asNewObject } from "../lib/create-object";
import { askTextHeights } from "../lib/text-height";
import { templateDefaultsStep } from "../hooks/use-board-session";
import { boardUndoable } from "../lib/board-undoable";
import { pushBoardSnapshot, takeBackBoardStep } from "../use-undo-stack";
import { LiveBoardTemplates, matchingLiveBoards } from "./live-board-templates";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { BOARD_PAPER, DOCK_CORNERS, PAPER_CARD, PILL_CORNERS } from "./bar-parts";
import { BoardDialogFrame } from "./board-dialog-frame";
import { TemplateThumbnail } from "./template-thumbnail";
import { restickCopy } from "@/lib/whiteboard/stuck-line";

interface Props {
  boardId: string;
  onClose: () => void;
  /**
   * Called with the box of what was added (a template or a live board),
   * so the canvas can fit it into view: into the board's safe rect, clear
   * of a phone's bars and Amr, and never past 100% (a saved template can
   * be one small note).
   */
  onApplied?: (rect: Rect) => void;
}

/** What the category filter shows: everything, the team's saved templates, or one category. */
type Filter = "all" | "custom" | TemplateCategory;

/** A card in the gallery: a built-in template or one the team saved. */
interface GalleryEntry {
  id: string;
  name: string;
  description: string;
  /** Its category; a saved one under none shows under All and Custom only. */
  category: TemplateCategory | null;
  kind: "builtin" | "saved";
  def?: TemplateDef;
  saved?: WhiteboardSavedTemplate;
}

/** Each category's label, lower case, for the search. */
const CATEGORY_LABEL: Readonly<Record<TemplateCategory, string>> = Object.fromEntries(
  TEMPLATE_CATEGORIES.map((c) => [c.id, c.label.toLowerCase()])
) as Record<TemplateCategory, string>;

/**
 * Whether a search (lower case) names a category: part of its label
 * ("retr"), or longer words that start with it ("retrospective",
 * "planning poker").
 */
function searchNamesCategory(q: string, category: TemplateCategory): boolean {
  const label = CATEGORY_LABEL[category];
  return label.includes(q) || q.startsWith(label);
}

const BUILT_INS: readonly GalleryEntry[] = ALL_TEMPLATES.map((def) => ({
  id: def.id,
  name: def.name,
  description: def.description,
  category: def.category,
  kind: "builtin",
  def,
}));

/**
 * A saved template's objects as new ones on `boardId`: fresh ids, every
 * link between them (a connector's ends, a group, a frame, a mind map)
 * following the copies, stamped as `author`'s and stacked from `zBase`.
 */
function savedTemplateObjects(
  saved: WhiteboardSavedTemplate,
  ctx: { boardId: string; zBase: number; author: ObjectAuthor | null; now: string }
): WhiteboardObject[] {
  // A live board in the template fills itself from the sprint or the
  // map once applied: its saved cards would be a second, stale set
  // under the new ones (saving leaves them out; a template saved
  // before that may still hold them).
  const source = withoutLiveChildren(saved.objects);
  const remap: Record<string, string> = {};
  for (const o of source) remap[o.id] = wbId("wb");
  // `groupId` / `mindMapId` are grouping keys, not always object
  // ids (a group id is minted as `wbg_…`; a mindMapId is normally
  // the root node's id, which IS in `remap`). Mint one fresh value
  // per distinct old key so members of the same group/map stay
  // together within this apply, while a SECOND apply of the same
  // template gets its own keys — otherwise both copies shared one
  // groupId and selecting a member of one selected the other too.
  const keyRemap: Record<string, string> = {};
  const remapKey = (old: string): string => {
    const mapped = remap[old];
    if (mapped) return mapped;
    keyRemap[old] ??= wbId("wbg");
    return keyRemap[old];
  };
  return source
    .map((o) => {
      const next = asNewObject(o, {
        id: remap[o.id],
        boardId: ctx.boardId,
        z: o.z + ctx.zBase,
        author: ctx.author,
        now: ctx.now,
      });
      restickCopy(next, (id) => remap[id]);
      // Remap connector endpoints so they continue to land on the
      // cloned objects rather than the original ids.
      if (next.type === "connector") {
        next.fromId = remap[next.fromId] ?? next.fromId;
        next.toId = remap[next.toId] ?? next.toId;
        // If an endpoint isn't in the saved set, drop the connector.
        if (!remap[(o as { fromId: string }).fromId] || !remap[(o as { toId: string }).toId]) {
          return null;
        }
      }
      // Every OTHER structural back-reference needs the same
      // treatment — remapping connectors alone left these pointing
      // at ids that no longer exist, so a saved mind map re-applied
      // as disconnected bubbles (`mind-map-edges` skips a child
      // whose parent id is missing) and frame membership dangled.
      if (next.groupId) next.groupId = remapKey(next.groupId);
      // A frame that wasn't part of the saved set can't be cloned —
      // drop the membership rather than leave a dangling id.
      if (next.frameId) next.frameId = remap[next.frameId];
      if (next.type === "mindMapNode") {
        next.mindMapId = remapKey(next.mindMapId);
        // Undefined parent = root node, which is the correct
        // fallback when the parent wasn't saved with the template.
        if (next.parentNodeId) next.parentNodeId = remap[next.parentNodeId];
      }
      // A widget comes back new: a timer stopped with all of its length
      // left, a vote with nobody's votes in. Saved as they stood, a timer
      // that was running came back long past its end (time's up), and a
      // vote came back with the last session's votes, revealed.
      if (next.type === "timer") {
        next.running = false;
        delete next.startedAt;
        next.remainingSec = next.durationSec;
      }
      if (next.type === "voting") {
        next.votes = {};
        next.revealed = false;
        delete next.round;
      }
      return next;
    })
    .filter((x): x is WhiteboardObject => x !== null);
}

/** As long as Save as template lets a name be (share-modal). */
const NAME_MAX = 80;

/**
 * Renames a saved template, and nothing else of it: read as it is now, as
 * another tab may have changed it. One deleted there stays deleted.
 */
function renameSaved(id: string, name: string) {
  const ws = useWorkspaceStore.getState();
  const saved = (ws.whiteboardSavedTemplates ?? []).find((t) => t.id === id);
  if (saved) ws.upsertWhiteboardSavedTemplate({ ...saved, name });
}

/** Deletes a saved template, with Undo. Boards made from it keep what it gave them. */
function deleteSaved({ id, name }: WhiteboardSavedTemplate) {
  removeWithUndo<WhiteboardSavedTemplate>({
    label: `Deleted “${name}”`,
    update: (fn) =>
      useWorkspaceStore.setState((s) => ({
        whiteboardSavedTemplates: fn(s.whiteboardSavedTemplates ?? []),
      })),
    match: (t) => t.id === id,
  });
}

/**
 * A saved template's card (`children`, the button that adds it) with its
 * Rename and Delete at its foot. Renaming turns the name into a field.
 */
function SavedCard({
  template,
  children,
}: {
  template: WhiteboardSavedTemplate;
  children: ReactNode;
}) {
  const { editing, start, stop, triggerRef } = useInlineEdit();
  const cardRef = useRef<HTMLDivElement>(null);
  const remove = () => {
    // Focus goes to the card beside it, or, with its section gone too, to the
    // last control above it (the category picker, for Custom's last one).
    const above = cardRef.current?.closest("section")?.previousElementSibling;
    focusBeside(cardRef.current, () => {
      const controls = above?.querySelectorAll<HTMLElement>("button, select");
      return controls?.[controls.length - 1];
    });
    deleteSaved(template);
  };
  if (editing) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-surface-deep p-3 compact-board:p-2">
        <TemplateThumbnail objects={template.objects} className="w-full h-24 shrink-0" />
        <InlineItemEditor
          label="Rename template"
          titleLabel="Template name"
          title={template.name}
          // A longer one from before isn't cut by opening it.
          titleMaxLength={Math.max(NAME_MAX, template.name.length)}
          // 44 px tall for a finger.
          className="pointer-coarse:[&_textarea]:py-2.5"
          onDone={(next, opts) => {
            if (next) renameSaved(template.id, next.title);
            stop(opts);
          }}
        />
      </div>
    );
  }
  return (
    <div ref={cardRef} className="relative grid">
      {children}
      <div className="absolute bottom-1 right-1 flex">
        <Button
          ref={triggerRef}
          type="button"
          variant="ghost"
          size="icon"
          onClick={start}
          aria-label={`Rename ${template.name}`}
          title="Rename"
          className="text-sub"
        >
          <Pencil aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="danger-ghost"
          size="icon"
          onClick={remove}
          aria-label={`Delete ${template.name}`}
          title="Delete"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/** A phone's category filter: a line of 44 px chips, scrolled sideways, in place of the menu. */
function CategoryChips({
  value,
  onPick,
  custom,
}: {
  value: Filter;
  onPick: (f: Filter) => void;
  /** The team has saved templates, or deleted its last with Custom picked. */
  custom: boolean;
}) {
  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    ...TEMPLATE_CATEGORIES,
    ...(custom ? [{ id: "custom" as const, label: "Custom" }] : []),
  ];
  return (
    <div
      role="group"
      aria-label="Category"
      className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={value === c.id}
          onClick={() => onPick(c.id)}
          className={cn(
            "min-h-11 shrink-0 border-[1.5px] text-sm flex items-center gap-1.5",
            PILL_CORNERS,
            TEMPLATE_KINDS[c.id] ? "pl-2 pr-4" : "px-4",
            value === c.id
              ? "border-accent bg-accent/15 text-accent"
              : "border-border text-text hover:bg-surface-deep"
          )}
        >
          {TEMPLATE_KINDS[c.id] && (
            <InkArt drawing={TEMPLATE_KINDS[c.id]} still className="h-7 w-7 shrink-0" />
          )}
          {c.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The template gallery: the built-in templates by category (Retro,
 * Planning, Refinement, Discovery, Diagrams), each with a thumbnail drawn
 * from what it builds, the team's saved templates, and the live boards. A
 * saved one can be renamed, and deleted with Undo.
 *
 * Applying one adds it beside what the board already has (livePlacement,
 * as a live board goes), as one step Cmd+Z takes back, with an
 * "Added Starfish · Undo" toast, and the canvas fits the view to it. A
 * compact board shows it as a full sheet, two across by their pictures,
 * with the categories as chips and the live boards last.
 */
export function TemplateGallery({ boardId, onClose, onApplied }: Props) {
  // Stable callback ref so the keydown effect doesn't re-register on
  // every parent render (the canvas typically passes an inline
  // `onClose={() => setShowTemplates(false)}`).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Esc closes the modal — standard a11y pattern. Bubble phase so the
  // search input gets first crack at Esc (browsers commonly use Esc to
  // clear the IME composition / native autocomplete dropdown). It marks
  // the key handled, so the canvas-level Esc handler doesn't ALSO clear
  // the selection at the same time. INPUT/TEXTAREA guard avoids eating
  // an in-progress search query.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // An open menu inside the gallery (the live Sprint board's sprint
      // picker) closes itself on Esc and marks the event handled; that Esc
      // must not take the whole gallery with it.
      if (escapeTakenAbove(e)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      claimPanelEscape(e);
      onCloseRef.current();
    };
    // On document, not window: document's listeners run before window's,
    // where the board's shortcuts listen, so the Escape is marked handled
    // in time whichever mounted first.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  // Saved templates from the workspace (Phase 31), filed by the category
  // they were saved under, and all of them under Custom.
  const savedTemplates = useWorkspaceStore((s) => s.whiteboardSavedTemplates);
  const { log } = useHistoryLogger("canvas");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const cardId = useId();

  const allTemplates = useMemo<GalleryEntry[]>(() => {
    const saved: GalleryEntry[] = (savedTemplates ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description ?? "Saved by your team.",
      category: savedTemplateCategory(t.category),
      kind: "saved",
      saved: t,
    }));
    return [...BUILT_INS, ...saved];
  }, [savedTemplates]);

  const counts = useMemo(() => {
    const out = new Map<Filter, number>([
      ["all", allTemplates.length],
      ["custom", 0],
    ]);
    for (const t of allTemplates) {
      if (t.kind === "saved") out.set("custom", (out.get("custom") ?? 0) + 1);
      if (t.category) out.set(t.category, (out.get(t.category) ?? 0) + 1);
    }
    return out;
  }, [allTemplates]);

  // The cards to show, in sections: by category for All (saved ones with
  // no category of the gallery's last, as Custom), or the one filter's.
  const sections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const shown = allTemplates.filter((t) => {
      if (filter === "custom" && t.kind !== "saved") return false;
      if (filter !== "all" && filter !== "custom" && t.category !== filter) return false;
      return (
        q.length === 0 ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.category !== null && searchNamesCategory(q, t.category))
      );
    });
    if (filter === "custom") {
      return shown.length > 0 ? [{ id: "custom", label: "Custom", entries: shown }] : [];
    }
    const out = TEMPLATE_CATEGORIES.map((c) => ({
      id: c.id as string,
      label: c.label,
      entries: shown.filter((t) => t.category === c.id),
    }));
    if (filter === "all") {
      out.push({ id: "custom", label: "Custom", entries: shown.filter((t) => !t.category) });
    }
    return out.filter((s) => s.entries.length > 0);
  }, [allTemplates, search, filter]);

  // The live boards are planning boards, listed above the templates.
  const showLive = filter === "all" || filter === "planning";
  const liveMatches = showLive ? matchingLiveBoards(search).length : 0;
  const noneSaved = filter === "custom" && counts.get("custom") === 0 && !search.trim();

  const apply = (entry: GalleryEntry) => {
    const ws = useWorkspaceStore.getState();
    const onBoard = (ws.whiteboardObjects ?? []).filter((o) => o.boardId === boardId);
    // On top of everything the board has, made by whoever applies it, in
    // public: its starter notes are the room's to write in, private
    // writing or not.
    const zBase = onBoard.reduce((top, o) => Math.max(top, o.z), 0);
    const author = canvasAuthorInPublic();
    const now = new Date().toISOString();
    const built = entry.def
      ? entry.def.build({ boardId, author, z: zBase + 1, now })
      : entry.saved
        ? savedTemplateObjects(entry.saved, { boardId, zBase, author, now })
        : [];
    if (built.length === 0) {
      onClose();
      return;
    }
    // Beside the board's content, never over it: the template's top-left
    // where a live board would go.
    const { objects, bounds } = placeTemplate(built, livePlacement(onBoard));
    const ids = objects.map((o) => o.id);
    const liveIds = objects.filter(isLiveContainer).map((o) => o.id);
    // A board made from it (it was empty) starts with its settings: a
    // retro's notes say nobody's name. Never over the owner's own choice,
    // and part of the template's step: its undo unsets them again.
    const settings =
      onBoard.length === 0 ? templateDefaultsStep(boardId, entry.def?.defaults) : null;
    // The canvas's Cmd+Z takes the template away too (and only it), and
    // the toast's Undo is that same step.
    const token = pushBoardSnapshot(boardId, settings ?? undefined);
    boardUndoable({
      label: `Added ${entry.name}`,
      apply: () => {
        // Its text boxes take the height their text sets on this screen
        // (lib/text-height): a template's box can end above its last line.
        // One the team saved is a copy of a board's: it only grows, so a
        // box saved with room under its text keeps it.
        askTextHeights(objects, entry.saved ? "grow" : "fit");
        useWorkspaceStore.getState().upsertWhiteboardObjects(objects);
        settings?.redo();
      },
      // What it added, and every card a live board in it (a saved Sprint
      // board or Story map) has filled itself with since: with the board
      // gone, nothing would take those away.
      revert: () => {
        takeBackBoardStep(boardId, token, () => {
          const st = useWorkspaceStore.getState();
          const all = st.whiteboardObjects ?? [];
          const cards = liveIds.flatMap((id) => liveChildrenOf(id, all).map((o) => o.id));
          st.removeWhiteboardObjects([...ids, ...cards]);
          settings?.undo();
        });
      },
    });
    log(CANVAS_ACTIONS.TEMPLATE_APPLIED, { template: entry.id, count: objects.length });
    emitSignal({
      kind: "whiteboard.templateApplied",
      at: now,
      toolId: "canvas",
      payload: { template: entry.id, boardId },
    });
    if (bounds) onApplied?.(bounds);
    onClose();
  };

  // R10-deferred: focus-trap so Tab cycles inside the dialog (WCAG 2.4.3).
  const compact = useCompactBoard();
  const dialogRef = useRef<HTMLDivElement>(null);
  // On wider screens; a compact board's sheet has a trap of its own.
  useFocusTrap(dialogRef, { active: !compact });

  // First on wider screens; last on a phone, where its pickers and notes
  // would take the whole first screen, and nothing to add for most boards.
  const live = showLive ? (
    <LiveBoardTemplates
      boardId={boardId}
      query={search}
      onAdded={(rect) => {
        onApplied?.(rect);
        onClose();
      }}
    />
  ) : null;

  const optionLabel = (f: Filter, label: string) => `${label} (${counts.get(f) ?? 0})`;

  return (
    <BoardDialogFrame
      label="Template gallery"
      title="Templates"
      closeLabel="Close templates"
      onClose={onClose}
      dialogRef={dialogRef}
      className={cn(
        "relative p-4 sm:p-6 w-[min(48rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain-strict",
        DOCK_CORNERS,
        BOARD_PAPER
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close template gallery"
        className="compact-board:hidden absolute top-3 right-3 text-sub hover:text-text min-touch-coarse inline-flex items-center justify-center"
      >
        <X className="w-5 h-5" />
      </button>
      <h2 className="text-lg font-semibold text-text flex items-center gap-2 mb-1 compact-board:hidden">
        <InkArt drawing={FRAME_ROUND} still className="-my-1 h-9 w-9 shrink-0" />
        Templates
      </h2>
      <p className="text-sm text-sub mb-3 compact-board:hidden">
        Pick a template to add it to the board. It goes beside anything already there, and Undo
        takes it back.
      </p>

      {/* Search + category filter (Phase 31). 44 px on a touch screen. */}
      <div className="flex items-center gap-2 mb-3 compact-board:flex-col compact-board:items-stretch">
        <div className="relative flex-1">
          <Search
            className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-sub"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates…"
            aria-label="Search templates"
            className="w-full bg-surface-deep border border-border rounded pl-7 pr-2 py-1.5 pointer-coarse:min-h-11 text-xs text-text focus:outline-none focus:border-accent"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
          aria-label="Filter by category"
          className="compact-board:hidden bg-surface-deep border border-border rounded px-2 py-1.5 pointer-coarse:min-h-11 text-xs text-text focus:outline-none focus:border-accent"
        >
          <option value="all">{optionLabel("all", "All")}</option>
          {TEMPLATE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {optionLabel(c.id, c.label)}
            </option>
          ))}
          <option value="custom">{optionLabel("custom", "Custom")}</option>
        </select>
        {compact && (
          <CategoryChips
            value={filter}
            onPick={setFilter}
            custom={filter === "custom" || (counts.get("custom") ?? 0) > 0}
          />
        )}
      </div>

      {!compact && live}

      {/* Only when the live boards above don't match either. */}
      {sections.length === 0 && liveMatches === 0 && (
        <AmrBeside
          picture={noneSaved ? AMR_NOTHING_YET : AMR_NO_MATCH_SEARCH}
          className="mx-auto w-fit py-4"
        >
          <p className="text-xs text-sub italic">
            {noneSaved
              ? "No saved templates yet. Save a board as one from Share, Save as template."
              : "No templates match your search."}
          </p>
        </AmrBeside>
      )}
      {sections.map((section) => {
        const headingId = `${cardId}-${section.id}`;
        return (
          <section key={section.id} aria-labelledby={headingId} className="mb-4 last:mb-0">
            <h3
              id={headingId}
              className="text-sm font-semibold text-text mb-2 flex items-center gap-2"
            >
              {TEMPLATE_KINDS[section.id] && (
                <InkArt
                  drawing={TEMPLATE_KINDS[section.id]}
                  still
                  className="-my-1 h-9 w-9 shrink-0"
                />
              )}
              {section.label}
            </h3>
            {/* Two across on a phone held upright, by what they look like; as
              many as fit on its side. */}
            <div
              data-template-grid=""
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 compact-board:!grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))] gap-3"
            >
              {section.entries.map((t) => {
                const descId = `${cardId}-${section.id}-${t.id}`;
                const card = (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => apply(t)}
                    aria-label={t.kind === "saved" ? `${t.name} (custom)` : t.name}
                    aria-describedby={descId}
                    // The whole description on hover, past its clamp.
                    title={t.description}
                    className={cn(
                      "text-left p-3 min-h-11 hover:border-accent hover:bg-accent/5 transition-colors flex flex-col gap-2 compact-board:p-2",
                      PAPER_CARD,
                      t.saved && "pb-12 compact-board:pb-12"
                    )}
                  >
                    <TemplateThumbnail
                      objects={t.def ? templatePreview(t.def) : (t.saved?.objects ?? [])}
                      className="w-full h-24 shrink-0"
                    />
                    <span className="flex flex-col gap-1 min-w-0">
                      <span className="font-semibold text-sm text-text flex items-center gap-1.5 min-w-0">
                        <span className="truncate compact-board:whitespace-normal compact-board:line-clamp-2">
                          {t.name}
                        </span>
                        {t.kind === "saved" && (
                          <span className="text-xs font-semibold text-accent bg-accent/10 border-[1.25px] border-accent px-1.5 rounded-[5px_4px_6px_4px/4px_6px_4px_5px] shrink-0">
                            Custom
                          </span>
                        )}
                      </span>
                      <span
                        id={descId}
                        className="text-xs text-sub line-clamp-3 compact-board:sr-only"
                      >
                        {t.description}
                      </span>
                    </span>
                  </button>
                );
                return t.saved ? (
                  <SavedCard key={t.id} template={t.saved}>
                    {card}
                  </SavedCard>
                ) : (
                  card
                );
              })}
            </div>
          </section>
        );
      })}
      {compact && live}
    </BoardDialogFrame>
  );
}
