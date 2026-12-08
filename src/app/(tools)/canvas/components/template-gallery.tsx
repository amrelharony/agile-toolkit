"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { X, Sparkles, Search } from "lucide-react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardSavedTemplate } from "@/lib/stores/workspace-types";
import { TEMPLATES } from "@/lib/whiteboard/templates";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { wbId } from "@/lib/whiteboard/clipboard";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import type { Rect } from "@/lib/geometry/bbox";
import { withoutLiveChildren } from "../lib/live-boards";
import { LiveBoardTemplates, matchingLiveBoards } from "./live-board-templates";
import { BOARD_Z } from "../lib/layers";

interface Props {
  boardId: string;
  onClose: () => void;
  /** Called with a live board's rect after it is added, so the canvas can bring it into view. */
  onApplied?: (rect: Rect) => void;
}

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
  const upsertMany = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  // R9: previously `useWorkspaceStore((s) => (...).filter(...))` returned
  // a FRESH array per snapshot — Zustand's default equality check sees
  // identity change and re-renders this gallery on EVERY whiteboard
  // mutation, even ones from peers on this board. Select the raw array
  // (reference-stable across unrelated changes) then filter in useMemo.
  const allObjects = useWorkspaceStore((s) => s.whiteboardObjects);
  const objects = useMemo(
    () => (allObjects ?? []).filter((o) => o.boardId === boardId),
    [allObjects, boardId]
  );
  // Saved templates from the workspace (Phase 31). These appear in a
  // "Custom" category alongside the 11 built-ins.
  const savedTemplates = useWorkspaceStore((s) => s.whiteboardSavedTemplates ?? []);
  const { log } = useHistoryLogger("canvas");
  const [confirm, setConfirm] = useState<string | null>(null);
  // Phase 31 — search + category filter for the gallery.
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<
    "all" | "custom" | "retro" | "planning" | "strategy" | "brainstorm"
  >("all");

  // Combine built-ins + saved templates into a single filterable list.
  const allTemplates = useMemo(() => {
    type GalleryEntry = {
      id: string;
      name: string;
      description: string;
      category?: string;
      kind: "builtin" | "saved";
      saved?: WhiteboardSavedTemplate;
    };
    const builtins: GalleryEntry[] = TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      kind: "builtin" as const,
    }));
    const saved: GalleryEntry[] = savedTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description ?? "Saved by your team.",
      category: t.category ?? "custom",
      kind: "saved" as const,
      saved: t,
    }));
    return [...builtins, ...saved];
  }, [savedTemplates]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (category !== "all") {
        const c = t.category ?? "builtin";
        if (category === "custom" && t.kind !== "saved") return false;
        if (category !== "custom" && c !== category) return false;
      }
      if (q.length === 0) return true;
      return t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
    });
  }, [allTemplates, search, category]);
  // The live boards are planning boards, listed above the templates.
  const showLive = category === "all" || category === "planning";
  const liveMatches = showLive ? matchingLiveBoards(search).length : 0;

  const apply = (id: string) => {
    if (objects.length > 0 && confirm !== id) {
      setConfirm(id);
      return;
    }
    // Z-baseline: templates emit z-values starting at 1. Offset every
    // template object's z by max(existing.z) + 1 so applied templates
    // land visibly on top.
    let zBase = 0;
    for (const o of objects) if (o.z > zBase) zBase = o.z;
    // Look up the template in the combined list — handles both
    // built-ins (id matches TEMPLATES) and saved workspace templates.
    let seeded: WhiteboardObject[] = [];
    const builtIn = TEMPLATES.find((x) => x.id === id);
    if (builtIn) {
      seeded = builtIn.build().map((o) => ({ ...o, boardId, z: o.z + zBase }) as WhiteboardObject);
    } else {
      const saved = savedTemplates.find((x) => x.id === id);
      if (!saved) return;
      // A live board in the template fills itself from the sprint or the
      // map once applied: its saved cards would be a second, stale set
      // under the new ones (saving leaves them out; a template saved
      // before that may still hold them).
      const source = withoutLiveChildren(saved.objects);
      // Saved templates carry their own objects array. Assign fresh
      // ids + boardId so they don't collide with the source board.
      const remap: Record<string, string> = {};
      const freshId = () => wbId("wb");
      for (const o of source) remap[o.id] = freshId();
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
      const now = new Date().toISOString();
      seeded = source
        .map((o) => {
          const next: WhiteboardObject = {
            ...o,
            id: remap[o.id],
            boardId,
            z: o.z + zBase,
            version: 1,
            createdAt: now,
            updatedAt: now,
          } as WhiteboardObject;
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
          return next;
        })
        .filter((x): x is WhiteboardObject => x !== null);
    }
    if (seeded.length > 0) {
      upsertMany(seeded);
      log(CANVAS_ACTIONS.TEMPLATE_APPLIED, { template: id, count: seeded.length });
      emitSignal({
        kind: "whiteboard.templateApplied",
        at: new Date().toISOString(),
        toolId: "canvas",
        payload: { template: id, boardId },
      });
    }
    onClose();
  };

  // R10-deferred: focus-trap so Tab cycles inside the dialog (WCAG 2.4.3).
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, { active: true });

  return (
    // Backdrop: clicking outside the panel closes (Esc does the same from
    // the keyboard). The dialog role sits on the panel itself.
    <div
      role="presentation"
      className={`fixed inset-0 ${BOARD_Z.modal} flex items-center justify-center bg-bg/80 backdrop-blur-sm p-3`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Template gallery"
        ref={dialogRef}
        className="relative bg-surface border border-border rounded-xl p-4 sm:p-6 w-[min(48rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain-strict"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close template gallery"
          className="absolute top-3 right-3 text-sub hover:text-text min-touch-coarse inline-flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-semibold text-text flex items-center gap-2 mb-1">
          <Sparkles className="w-5 h-5 text-accent" />
          Templates
        </h2>
        <p className="text-sm text-sub mb-3">
          Click a template to add it to the active board.{" "}
          {objects.length > 0 && (
            <span className="text-warning">
              {" "}
              The board has content, so a template asks for a second click: it adds to the board,
              never replaces. Live boards go beside your content, with Undo.
            </span>
          )}
        </p>

        {/* Search + category filter (Phase 31). */}
        <div className="flex items-center gap-2 mb-3">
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
              className="w-full bg-surface-deep border border-border rounded pl-7 pr-2 py-1.5 text-xs text-text focus:outline-none focus:border-accent"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
            aria-label="Filter by category"
            className="bg-surface-deep border border-border rounded px-2 py-1.5 text-xs text-text focus:outline-none focus:border-accent"
          >
            <option value="all">All ({allTemplates.length})</option>
            <option value="custom">Custom ({savedTemplates.length})</option>
            <option value="retro">Retro</option>
            <option value="planning">Planning</option>
            <option value="strategy">Strategy</option>
            <option value="brainstorm">Brainstorm</option>
          </select>
        </div>

        {showLive && (
          <LiveBoardTemplates
            boardId={boardId}
            query={search}
            onAdded={(rect) => {
              onApplied?.(rect);
              onClose();
            }}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {/* Only when the live boards above don't match either. */}
          {filteredTemplates.length === 0 && liveMatches === 0 && (
            <div className="col-span-full text-xs text-sub italic py-4 text-center">
              No templates match your search.
            </div>
          )}
          {filteredTemplates.map((t) => {
            const armed = confirm === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => apply(t.id)}
                className={`text-left border rounded-lg p-4 transition-colors relative ${
                  armed
                    ? "border-warning bg-warning/10"
                    : "border-border bg-surface-deep hover:border-accent/40 hover:bg-accent/5"
                }`}
              >
                {t.kind === "saved" && (
                  <span className="absolute top-2 right-2 text-xs uppercase font-bold text-accent bg-accent/10 px-1.5 py-0.5 rounded">
                    Custom
                  </span>
                )}
                <div className="font-semibold text-sm text-text mb-1 pr-12">{t.name}</div>
                <div className="text-xs text-sub line-clamp-3">{t.description}</div>
                {armed && (
                  <div className="text-xs text-warning mt-2">
                    Click again to confirm — will add to existing content
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
