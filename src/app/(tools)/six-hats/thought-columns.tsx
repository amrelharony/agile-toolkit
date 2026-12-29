"use client";

import { useRef, useState } from "react";
import { ArrowRightLeft, Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InlineItemEditor } from "@/components/shared/inline-item-editor";
import { useReturnFocus, type RefFor } from "@/hooks/use-return-focus";
import type { SixHatsHat, SixHatsThought } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { cutText } from "@/lib/utils/cut-text";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { HatPicture } from "./hat-picture";
import { HATS, hatInfo } from "./hats";
import { THOUGHT_MAX, byHat, hatColumns } from "./session";

/** "Ship behind feature flags so…" for a button's name. */
export function shortText(text: string, max = 40): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/**
 * Thoughts in a column per hat, each on a slip under it, oldest first, each edited in place, moved to
 * another hat from its menu, or deleted (the caller offers Undo). Editing
 * never re-sorts a column: thoughts keep the order they were said in.
 */
export function ThoughtColumns({
  order,
  thoughts,
  currentHat,
  regionPrefix = "",
  onEdit,
  onMove,
  onRemove,
}: {
  /** The session's order; null shows every hat with thoughts. */
  order: readonly SixHatsHat[] | null;
  thoughts: readonly SixHatsThought[];
  currentHat?: SixHatsHat;
  /** Tells two sets of columns apart for screen readers ("Earlier thoughts: "). */
  regionPrefix?: string;
  onEdit: (t: SixHatsThought, text: string) => void;
  onMove: (t: SixHatsThought, hat: SixHatsHat) => void;
  onRemove: (t: SixHatsThought) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const { refFor, returnTo } = useReturnFocus();
  const groups = byHat(thoughts);
  const rootRef = useRef<HTMLDivElement>(null);
  /** With a hat's last thought deleted: on another hat's thought, else on what comes next. */
  const besideColumn = () =>
    rootRef.current?.querySelector<HTMLElement>("[data-remove-row]") ??
    document.querySelector<HTMLElement>('[data-focus="thought"]') ??
    document.querySelector<HTMLElement>('[data-focus="reopen"], [data-focus="session-topic"]');

  return (
    // By its own width: a slip needs room for its words beside three buttons.
    <div ref={rootRef} className="@container">
      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
        {hatColumns(order, thoughts).map((hat) => {
          const info = hatInfo(hat);
          const list = groups[hat];
          const now = hat === currentHat;
          return (
            <section
              key={hat}
              aria-label={`${regionPrefix}${info.name} hat`}
              className={cn(
                "min-w-0 rounded-md border border-border bg-surface-deep p-3",
                info.paint,
                now && "ring-2 ring-accent/40"
              )}
            >
              <div className="flex items-center gap-2.5">
                <HatPicture hat={hat} prints className="-mb-1" />
                <h3 className="min-w-0 flex-1 text-sm">
                  <span className={cn("text-base font-bold", info.text)}>{info.name}</span>
                  <span className="text-sub"> · {info.focus}</span>
                  {now && <span className="ml-2 text-xs font-medium text-accent">Now</span>}
                </h3>
                <span className="text-xs text-sub">
                  {list.length}
                  <span className="sr-only"> {list.length === 1 ? "thought" : "thoughts"}</span>
                </span>
              </div>
              {/* The hat's ribbon, from edge to edge: a tube of paint would read as a full meter. */}
              <span
                className="-mx-3 mb-2.5 block h-2 border-y-[1.5px] border-text bg-[var(--note)] [.hc_&]:bg-card"
                aria-hidden="true"
              />
              {list.length === 0 ? (
                <p className="text-xs text-sub">Nothing under this hat yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {list.map((t) => (
                    <li
                      key={t.id}
                      className={cn(
                        "ink-note px-2.5 py-1 text-sm",
                        // Plain paper while it is edited: Save is too faint on a dark theme's paint.
                        editingId === t.id && "[--note:var(--card)]"
                      )}
                    >
                      {editingId === t.id ? (
                        <InlineItemEditor
                          label="Edit thought"
                          titleLabel="Thought"
                          title={t.text}
                          titleMaxLength={THOUGHT_MAX}
                          multiline
                          onDone={(next, { refocus }) => {
                            setEditingId(null);
                            if (refocus) returnTo(`edit:${t.id}`);
                            if (next) onEdit(t, next.title);
                          }}
                        />
                      ) : (
                        <ThoughtRow
                          thought={t}
                          refFor={refFor}
                          onEdit={() => setEditingId(t.id)}
                          onMove={(to) => {
                            // The thought re-renders in its new column; focus follows it there.
                            returnTo(`move:${t.id}`);
                            onMove(t, to);
                          }}
                          onRemove={(button) =>
                            removeFocusedRow(button, () => onRemove(t), besideColumn)
                          }
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ThoughtRow({
  thought,
  refFor,
  onEdit,
  onMove,
  onRemove,
}: {
  thought: SixHatsThought;
  refFor: RefFor;
  onEdit: () => void;
  onMove: (hat: SixHatsHat) => void;
  onRemove: (button: HTMLElement) => void;
}) {
  const name = shortText(thought.text);
  return (
    // In a narrow slip the buttons go under the words, not beside a sliver of them.
    <div className="flex flex-wrap items-start justify-end gap-x-1">
      <p className="min-w-0 flex-1 basis-40 whitespace-pre-wrap break-words py-1 text-text">
        {thought.text}
      </p>
      <span className="flex shrink-0 items-center">
        <IconButton
          ref={refFor(`edit:${thought.id}`)}
          label={`Edit thought: ${name}`}
          icon={<Pencil className="h-3.5 w-3.5" />}
          className="text-sub hover:text-text"
          onClick={onEdit}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              ref={refFor(`move:${thought.id}`)}
              label={`Move to another hat: ${name}`}
              icon={<ArrowRightLeft className="h-3.5 w-3.5" />}
              className="text-sub hover:text-text"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="text-xs font-medium text-sub">Move to</DropdownMenuLabel>
            {HATS.map((h) => {
              const here = h.id === thought.hat;
              return (
                <DropdownMenuItem
                  key={h.id}
                  disabled={here}
                  aria-label={here ? `${h.name} hat (here now)` : `${h.name} hat`}
                  onSelect={() => onMove(h.id)}
                >
                  <HatPicture hat={h.id} className="h-7 w-7" />
                  <span className={h.text}>{h.name}</span>
                  <span className="text-xs text-sub">{h.focus}</span>
                  {here && <span className="ml-auto text-xs text-sub">here</span>}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <IconButton
          label={`Delete thought: ${name}`}
          icon={<Trash2 className="h-3.5 w-3.5" />}
          className="text-sub hover:text-danger"
          data-remove-row
          onClick={(e) => onRemove(e.currentTarget)}
        />
      </span>
    </div>
  );
}
