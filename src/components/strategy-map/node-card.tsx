"use client";

/**
 * One part of a strategy map: its level, text, detail, measure, owner and
 * (on a strategy tree) status and note, edited in place; an "Add <next
 * level>" button while the map has room; Edit and Delete. The page passes
 * what is its own: the actions row (send, focus, test), chips (a persona,
 * a test's state) and extra form fields. Delete calls `onDelete`, which
 * asks first for a part with anything under it and offers Undo. Its
 * controls (Edit and Delete, the actions row, the add form) are marked
 * EXPORT_SKIP, so the page's PNG shows the parts and not the buttons.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { StrategyMapFormat, StrategyMapNode } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { STATUS_LABEL, hasStatus, levelOf } from "@/lib/strategy-map/formats";
import {
  childLevel,
  emptyNodeDraft,
  nodeDraftFrom,
  nodeTitle,
  type NodeDraft,
  type NodeField,
  type NodeValues,
} from "@/lib/strategy-map/model";
import { dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { EXPORT_SKIP } from "@/lib/utils/export-skip";
import { levelArt } from "./level-art";
import { NodeForm, type NodeFormState } from "./node-form";

/** Theme tones per level, for its chip. The chip's text names the level too. */
const LEVEL_TONE = [
  "bg-accent/10 text-accent",
  "bg-info/10 text-info",
  "bg-success/10 text-success",
  "bg-warning/10 text-warning",
] as const;

/**
 * A part is proposed in plain words; what was decided about it is stamped on. The plain
 * word stands on a line as tall as a stamp, so the card keeps its height. A stamp's rim
 * reaches past its box: the note after it, and that note's next line, start clear of it.
 */
const STATUS_TONE = {
  proposed: "mb-1.5 mt-1 inline-block border-y-2 border-transparent py-px leading-5",
  agreed: "ink-stamp mb-1.5 mr-1.5 text-success",
  questioned: "ink-stamp mb-1.5 mr-1.5 text-warning",
  dropped: "ink-stamp mb-1.5 mr-1.5 text-sub",
} as const;

const TARGET = ring(7.2, 8.8, 5.8, 5.8, -2.2, 0.3);

/** The little target in front of a part's measure. */
function MeasureMark() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="mr-1 inline-block h-3.5 w-3.5 align-[-0.1875rem]"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-rule ink-tone-ink" d={TARGET} strokeWidth={1.5} />
      <path className="ink-rule ink-tone-danger" d={dot(7, 8.8)} strokeWidth={4.4} />
      <path className="ink-rule ink-tone-ink" d="M7.6 8.4L14.4 1.8" strokeWidth={1.5} />
    </svg>
  );
}

export interface NodeCardProps {
  format: StrategyMapFormat;
  node: StrategyMapNode;
  /** Whether a part can go under it now (not the last level, the map not full). */
  canAdd: boolean;
  /** An example part takes nothing new: "Clear example" would leave it orphaned. */
  example: boolean;
  validate: (draft: NodeDraft, level: number) => Validation<NodeValues, NodeField>;
  /** `node` is the part as its form shows it: the form follows a change made elsewhere. */
  onSave: (node: StrategyMapNode, values: NodeValues) => void;
  onAdd: (parent: StrategyMapNode, values: NodeValues) => void;
  onDelete: (node: StrategyMapNode) => void;
  /** The page's own buttons for this part. */
  actions?: ReactNode;
  /** Chips beside the title (a focus mark, a persona). */
  badges?: ReactNode;
  /** Lines under the text (where it went, a test's state). */
  footer?: ReactNode;
  /** A tool's own fields in the add and edit forms, by the form's level. */
  extraFields?: (form: NodeFormState, level: number) => ReactNode;
  /** Marks the card as the map's focus path. */
  highlight?: boolean;
  /** The label of the "Add …" button when it should differ from "Add <next level>". */
  addLabel?: string;
  /**
   * Opens the add form with this text in it (Impact Map's "Use" on a
   * suggested deliverable); `n` changes on each use. Nothing is saved until Add.
   */
  addDraft?: { text: string; n: number } | null;
  /**
   * The add form closed (added or cancelled). A page that passes `addDraft`
   * drops it here: the card opens its form from a draft on mount too, so a
   * draft kept after Cancel would open the form again when the card is
   * drawn again (another view, another map and back).
   */
  onAddClose?: () => void;
}

type Mode = "view" | "edit" | "add";

export function NodeCard({
  format,
  node,
  canAdd,
  example,
  validate,
  onSave,
  onAdd,
  onDelete,
  actions,
  badges,
  footer,
  extraFields,
  highlight,
  addLabel,
  addDraft,
  onAddClose,
}: NodeCardProps) {
  const [mode, setMode] = useState<Mode>("view");
  const [prefill, setPrefill] = useState<{ text: string; n: number } | null>(null);
  const titleId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<"edit" | "add" | null>(null);
  const lvl = levelOf(format, node.level);
  const next = childLevel(node);
  const nextLabel = next !== null ? levelOf(format, next).label : "";
  const title = nodeTitle(node, format);
  const tone = LEVEL_TONE[Math.min(Math.max(node.level, 0), 3)];
  const stamped = (node.status ?? "proposed") !== "proposed";

  // Back to the control that opened the editor or the add form.
  useEffect(() => {
    if (mode !== "view" || !returnTo.current) return;
    const to = returnTo.current;
    returnTo.current = null;
    (to === "edit" ? editRef.current : addRef.current)?.focus();
  }, [mode]);

  // A suggestion's "Use": the add form opens (again) with its text.
  const draftN = addDraft?.n;
  useEffect(() => {
    if (!addDraft) return;
    setPrefill(addDraft);
    setMode("add");
    // Only a new use (its n) opens the form again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftN]);

  const close = (to: "edit" | "add") => {
    returnTo.current = to;
    setPrefill(null);
    setMode("view");
    if (to === "add") onAddClose?.();
  };

  if (mode === "edit") {
    return (
      <NodeForm
        format={format}
        level={node.level}
        initial={() => nodeDraftFrom(node)}
        validate={(d) => validate(d, node.level)}
        onSave={(values) => {
          onSave(node, values);
          close("edit");
        }}
        onCancel={() => close("edit")}
        submitLabel="Save"
        label={`Edit ${lvl.label.toLowerCase()} “${title}”`}
        extraFields={extraFields ? (f) => extraFields(f, node.level) : undefined}
      />
    );
  }

  const add = addLabel ?? `Add ${nextLabel.toLowerCase()}`;
  return (
    <>
      <article
        aria-labelledby={titleId}
        data-node={node.id}
        className={cn(
          "ink-box relative min-w-0 space-y-2 p-3",
          highlight && "border-[2.5px] border-accent"
        )}
      >
        {/* The drawing and the level's chip stand on the first line, with Edit and Delete
            at its other end; the words follow under them, or beside the drawing in a wide
            card. @4xl: the map has its four columns (level-tree), so a card is narrow.
            On paper the drawing stays off, and so does the column it stood in. */}
        <div className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2.5 @4xl:grid-cols-1 print:block">
          <InkArt
            drawing={levelArt(format, node.level)}
            still
            rich
            className="h-12 w-12 @md:row-span-2 @4xl:row-span-1"
          />
          <div className="min-w-0 self-center pr-20 @4xl:mt-1.5 @4xl:pr-0">
            {/* The level's chip sits on its own line above the title: beside it, a long
                level ("Improvement priority") left the title a few characters wide on a phone. */}
            <span
              className={cn(
                "inline-block max-w-full break-words rounded px-1.5 py-0.5 font-data text-xs uppercase",
                tone
              )}
            >
              {lvl.label}
            </span>
          </div>
          <div className="col-span-2 mt-1 min-w-0 @md:col-span-1 @md:pr-20 @4xl:pr-0">
            <h3 id={titleId} className="break-words text-sm font-medium text-text">
              {node.status === "dropped" && hasStatus(format) ? (
                <span className="text-sub line-through">{title}</span>
              ) : (
                title
              )}
              {badges}
            </h3>
            {node.measure && (
              <p className="mt-0.5 break-words text-xs text-sub">
                <MeasureMark />
                <span className="text-text">Measure: </span>
                {node.measure}
              </p>
            )}
            {node.owner && (
              <p className="mt-0.5 break-words text-xs text-sub">
                <span className="text-text">Owner: </span>
                {node.owner}
              </p>
            )}
            {node.detail && (
              <p className="mt-0.5 whitespace-pre-line break-words text-xs text-sub">
                {node.detail}
              </p>
            )}
            {hasStatus(format) && (
              <p className="mt-1 break-words text-xs text-sub">
                <span className={STATUS_TONE[node.status ?? "proposed"]}>
                  {STATUS_LABEL[node.status ?? "proposed"]}
                </span>
                {/* After a stamp the note starts its own line: a colon there hangs loose. */}
                {node.note && (
                  <span className={stamped ? "block" : undefined}>
                    <span className={stamped ? "sr-only" : undefined}>: </span>
                    {node.note}
                  </span>
                )}
              </p>
            )}
            {footer}
          </div>
          <div {...EXPORT_SKIP} className="absolute right-1.5 top-1.5 flex items-center">
            <IconButton
              ref={editRef}
              label={`Edit ${title}`}
              icon={<Pencil className="h-4 w-4" />}
              className="text-sub hover:text-text"
              data-node-edit={node.id}
              onClick={() => setMode("edit")}
            />
            <IconButton
              label={`Delete ${title}`}
              icon={<Trash2 className="h-4 w-4" />}
              className="text-sub hover:text-danger"
              onClick={() => onDelete(node)}
            />
          </div>
        </div>
        {(next !== null || actions) && (
          <div {...EXPORT_SKIP} className="flex flex-wrap items-center gap-1.5">
            {next !== null && (
              <Button
                ref={addRef}
                type="button"
                size="sm"
                variant="ghost"
                className="min-touch-coarse gap-1 text-xs text-sub hover:bg-accent/10 hover:text-text"
                disabled={!canAdd || example}
                aria-label={`${add} under ${title}`}
                onClick={() => setMode("add")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {add}
              </Button>
            )}
            {actions}
          </div>
        )}
      </article>
      {mode === "add" && next !== null && (
        <div {...EXPORT_SKIP}>
          <NodeForm
            key={prefill?.n ?? "add"}
            format={format}
            level={next}
            initial={() => ({ ...emptyNodeDraft(format), text: prefill?.text ?? "" })}
            validate={(d) => validate(d, next)}
            onSave={(values) => {
              onAdd(node, values);
              close("add");
            }}
            onCancel={() => close("add")}
            submitLabel={`Add ${nextLabel.toLowerCase()}`}
            label={`New ${nextLabel.toLowerCase()} under “${title}”`}
            extraFields={extraFields ? (f) => extraFields(f, next) : undefined}
          />
        </div>
      )}
    </>
  );
}
