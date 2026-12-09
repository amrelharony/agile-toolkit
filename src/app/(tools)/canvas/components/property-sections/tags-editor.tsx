"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Tag, X } from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BOARD_Z } from "../../lib/layers";
import { useBoardPortal } from "../board-portal-host";
import { TOUCH, type PatchStyles } from "./shared";

/** Inline tag chip editor. Shows union of selected objects' tags as
 * removable chips, plus an inline input for adding a new tag.
 *
 * Add behaviour: appends to every selected object's tags array
 * (deduped). Remove behaviour: strips the tag from every object that
 * has it.
 *
 * The chips and the input are a popover in the board's portal host, so
 * the bar's sideways scroll no longer cuts it off and it stands over the
 * board's chrome. A press outside closes it; so does Escape, marked
 * handled (preventDefault) so the board keeps its selection and Find and
 * the drawers stay open, with focus back on the Tags button. */
export function TagsEditor({
  selection,
  onPatch,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
}) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [capWarning, setCapWarning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const host = useBoardPortal();

  // Union of all tags currently on the selection — sorted for stable
  // chip order regardless of selection order. Memoised so we don't
  // rebuild the Set on every parent re-render.
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const o of selection) for (const t of o.tags ?? []) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selection]);

  // Auto-clear cap warning after 3 s.
  useEffect(() => {
    if (!capWarning) return;
    const h = setTimeout(() => setCapWarning(false), 3000);
    return () => clearTimeout(h);
  }, [capWarning]);

  const addTag = (raw: string) => {
    // Strip zero-width / invisible chars before normalisation so users
    // can't bypass dedupe by pasting "blocker​" as a "new" tag. Covers
    // ZWSP, ZWNJ, ZWJ, Word Joiner (U+2060), ZWNBSP/BOM, soft hyphen,
    // and emoji Variation Selector-16 (U+FE0F).
    const t = raw
      .trim()
      .toLowerCase()
      .replace(/[​-‍⁠﻿­️]/g, "")
      .slice(0, 24);
    if (!t) return;
    const updates: { id: string; patch: Partial<WhiteboardObject> }[] = [];
    let anyAtCap = false;
    for (const o of selection) {
      const existing = o.tags ?? [];
      if (existing.includes(t)) continue;
      // Cap at 8 tags per object — keeps chip overflow predictable.
      if (existing.length >= 8) {
        anyAtCap = true;
        continue;
      }
      updates.push({ id: o.id, patch: { tags: [...existing, t] } });
    }
    if (updates.length > 0) {
      onPatch(updates);
      setCapWarning(false);
    } else if (anyAtCap) {
      // Nothing got added AND at least one object was at the cap —
      // surface a visible notice so users don't think the add silently
      // succeeded.
      setCapWarning(true);
    }
    setInput("");
  };

  const removeTag = (t: string) => {
    const updates: { id: string; patch: Partial<WhiteboardObject> }[] = [];
    for (const o of selection) {
      if (!o.tags?.includes(t)) continue;
      updates.push({ id: o.id, patch: { tags: o.tags.filter((x) => x !== t) } });
    }
    if (updates.length > 0) onPatch(updates);
  };

  return (
    <div className="flex items-center gap-1">
      <div className="w-px h-5 bg-border mx-1" />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label="Tags"
            title="Tags"
            className={`${TOUCH} w-7 h-7 rounded flex items-center justify-center transition-colors ${
              tags.length > 0 || open
                ? "text-accent bg-accent/10"
                : "text-sub hover:text-text hover:bg-surface-deep"
            }`}
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            {tags.length > 0 && <span className="text-xs font-mono ml-0.5">{tags.length}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent
          container={host}
          side="bottom"
          align="end"
          sideOffset={4}
          collisionPadding={8}
          aria-label="Tags"
          data-testid="tags-popover"
          data-canvas-export-ignore="true"
          // The input, as before: the chips' remove buttons come after it
          // in use, not before.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          // Back to the button at once, not a tick later as the popover
          // leaves: the focused chip goes with it, and the board's Escape
          // listeners, after this one, would find focus on <body>.
          onEscapeKeyDown={() => triggerRef.current?.focus()}
          className="w-[min(17.5rem,calc(100vw-1.5rem))] max-w-none rounded-lg border-border bg-surface p-2 shadow-lg"
          style={{ zIndex: BOARD_Z.tagsPopover }}
        >
          {tags.length > 0 ? (
            <div className="flex flex-wrap gap-1 mb-2">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 bg-accent/15 text-accent border border-accent/30 rounded-full px-2 py-0.5 text-xs font-mono"
                >
                  {t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => removeTag(t)}
                    className="min-touch-coarse -m-1 p-1 text-accent hover:text-accent"
                  >
                    <X className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-sub italic mb-2">No tags yet.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addTag(input);
            }}
            className="flex items-center gap-1"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Comma also commits — Miro / Linear convention.
                if (e.key === ",") {
                  e.preventDefault();
                  addTag(input);
                }
              }}
              maxLength={24}
              placeholder="Add tag…"
              aria-label="Add tag"
              className="flex-1 bg-surface-deep border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className={`${TOUCH} text-xs uppercase font-mono text-sub hover:text-accent px-2 py-1 disabled:opacity-30`}
            >
              Add
            </button>
            {capWarning && (
              <span role="status" className="text-xs font-mono text-warning ml-1">
                ⚠ Some objects at 8-tag limit
              </span>
            )}
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
