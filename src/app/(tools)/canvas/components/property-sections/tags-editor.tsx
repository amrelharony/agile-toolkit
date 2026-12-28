"use client";

import { useEffect, useId, useMemo, useState, type RefObject } from "react";
import { Tag, X } from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { latinCommas } from "@/lib/utils/typed-list";
import { TAGS_MAX, TAG_MAX, TAG_TOO_LONG, cleanTag } from "../../lib/word-limits";
import { TOUCH, type PatchStyles } from "./shared";
import { BarPopover, ChipButton } from "./primitives";

/** The union of `selection`'s tags, sorted so the chips keep their order. */
function useTagUnion(selection: readonly WhiteboardObject[]): string[] {
  // Memoised so we don't rebuild the Set on every parent re-render.
  return useMemo(() => {
    const set = new Set<string>();
    for (const o of selection) for (const t of o.tags ?? []) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selection]);
}

/** Inline tag chip editor. Shows union of selected objects' tags as
 * removable chips, plus an inline input for adding a new tag.
 *
 * Add behaviour: appends to every selected object's tags array
 * (deduped). Remove behaviour: strips the tag from every object that
 * has it.
 *
 * The chips and the input are a popover in the board's portal host
 * (BarPopover), so the bar's sideways scroll no longer cuts it off and it
 * stands over the board's chrome. A press outside closes it; so does
 * Escape, marked handled (preventDefault) so the board keeps its
 * selection and Find and the drawers stay open, with focus back on the
 * Tags button. The input takes focus as it opens: the chips' remove
 * buttons come after it in use, not before. */
export function TagsEditor({
  selection,
  onPatch,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
}) {
  const [open, setOpen] = useState(false);
  const tags = useTagUnion(selection);
  return (
    <BarPopover
      label="Tags"
      open={open}
      onOpenChange={setOpen}
      initialFocus={focusTagInput}
      data-testid="tags-popover"
      className="w-[min(17.5rem,calc(100vw-1.5rem))] max-w-none"
      trigger={
        <ChipButton
          label="Tags"
          chevron={false}
          className={tags.length > 0 ? "text-accent bg-accent/10" : undefined}
        >
          <Tag className="w-3.5 h-3.5" aria-hidden="true" />
          {tags.length > 0 && <span className="text-xs font-mono ml-0.5">{tags.length}</span>}
        </ChipButton>
      }
    >
      <TagsPanel selection={selection} onPatch={onPatch} />
    </BarPopover>
  );
}

/**
 * The same popover opened from a row of the bar's ⋯ menu (a sticky's
 * compact bar), beside the ⋯ button, which takes focus back as it closes.
 */
export function TagsPopover({
  selection,
  onPatch,
  open,
  onOpenChange,
  anchorRef,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<HTMLButtonElement>;
}) {
  return (
    <BarPopover
      label="Tags"
      open={open}
      onOpenChange={onOpenChange}
      anchorRef={anchorRef}
      initialFocus={focusTagInput}
      data-testid="tags-popover"
      className="w-[min(17.5rem,calc(100vw-1.5rem))] max-w-none"
    >
      <TagsPanel selection={selection} onPatch={onPatch} />
    </BarPopover>
  );
}

/** The ⋯ menu's Tags row, with the count of tags on the selection. */
export function TagsMenuRow({
  selection,
  onOpen,
}: {
  selection: readonly WhiteboardObject[];
  onOpen: () => void;
}) {
  const tags = useTagUnion(selection);
  return (
    <DropdownMenuItem onSelect={onOpen}>
      <Tag aria-hidden="true" />
      Tags…
      {tags.length > 0 && <span className="ml-auto text-xs font-mono text-sub">{tags.length}</span>}
    </DropdownMenuItem>
  );
}

const focusTagInput = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>('input[aria-label="Add tag"]') ?? null;

/** The chips and the Add field. */
function TagsPanel({
  selection,
  onPatch,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
}) {
  const [input, setInput] = useState("");
  const [capWarning, setCapWarning] = useState(false);
  // An Add stopped at a tag that is too long: said until it is cut.
  const [refused, setRefused] = useState(false);
  const tooLong = refused && cleanTag(input).length > TAG_MAX;
  const errorId = useId();
  const tags = useTagUnion(selection);

  // Auto-clear cap warning after 3 s.
  useEffect(() => {
    if (!capWarning) return;
    const h = setTimeout(() => setCapWarning(false), 3000);
    return () => clearTimeout(h);
  }, [capWarning]);

  const addTag = (raw: string) => {
    const t = cleanTag(raw);
    if (!t) return;
    if (t.length > TAG_MAX) {
      setRefused(true);
      return;
    }
    const updates: { id: string; patch: Partial<WhiteboardObject> }[] = [];
    let anyAtCap = false;
    for (const o of selection) {
      const existing = o.tags ?? [];
      if (existing.includes(t)) continue;
      if (existing.length >= TAGS_MAX) {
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
    setRefused(false);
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
    <>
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
        className="flex flex-wrap items-center gap-1"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Comma also commits — Miro / Linear convention.
            if (latinCommas(e.key) === ",") {
              e.preventDefault();
              addTag(input);
            }
          }}
          placeholder="Add tag…"
          aria-label="Add tag"
          aria-invalid={tooLong || undefined}
          aria-describedby={tooLong ? errorId : undefined}
          className="min-w-0 flex-1 bg-surface-deep border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          className={`${TOUCH} text-xs uppercase font-mono text-sub hover:text-accent px-2 py-1 disabled:opacity-30`}
        >
          Add
        </button>
        {tooLong && (
          <p id={errorId} role="alert" className="basis-full text-xs text-danger">
            {TAG_TOO_LONG}
          </p>
        )}
        {capWarning && (
          <span role="status" className="basis-full text-xs font-mono text-warning">
            ⚠ Some objects at 8-tag limit
          </span>
        )}
      </form>
    </>
  );
}
