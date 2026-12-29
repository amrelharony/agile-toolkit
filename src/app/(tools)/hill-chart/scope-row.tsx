"use client";

/**
 * One scope under the hill: its token (the hill's), title and position (a
 * box that moves it, the keyboard and screen-reader path) with its place on a
 * small hill beside it, the side it is on, the story it follows with that story's status (or an epic with its
 * roll-up), its note, when it last moved, and the words "Stuck" or "Check".
 * A stuck scope offers "Raise as an impediment". Edit in place; delete has
 * Undo (the page's).
 */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "@/components/motion/transition-link";
import { Pencil, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Badge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { HandoffLink, HandoffSource } from "@/lib/handoffs/types";
import type { HillScope } from "@/lib/stores/workspace-types";
import {
  MISMATCH_TEXT,
  SIDE_LABEL,
  SIDE_WORD,
  movedAgoText,
  sideOf,
  type ScopeMismatch,
  type ScopeValues,
} from "@/lib/hill-chart/model";
import { typedNumber } from "@/lib/utils/typed-number";
import { ScopeFields, type LinkOption } from "./fields";
import { ScopeToken, SmallHill } from "./hill-art";
import {
  positionError,
  scopeDraftFrom,
  validateScope,
  type ScopeDraft,
  type ScopeField,
} from "./form";

const SIDE_BADGE: Record<ReturnType<typeof sideOf>, string> = {
  uphill: "border-accent/30 bg-accent/10 text-text",
  downhill: "border-success/30 bg-success/10 text-text",
  done: "border-success/30 bg-success/10 text-success",
};

export interface ScopeRowProps {
  scope: HillScope;
  /** Its number on the hill (1-based). */
  number: number;
  daysSinceMove: number;
  stuck: boolean;
  mismatch: ScopeMismatch | null;
  /** The story it follows: its title, status and link. */
  story?: { title: string; status: string; href: string };
  /** The epic it follows: its title and roll-up. */
  epic?: { title: string; progress: string; href: string };
  /** How it moved since the check-in compared against ("forward 20"). */
  since?: string;
  /** Where it was at that check-in, when it was on the chart then. */
  from?: number | null;
  stories: readonly LinkOption[];
  epics: readonly LinkOption[];
  editing: boolean;
  /** Why it can't be sent (the example), or null. */
  sendBlocked: string | null;
  source: HandoffSource;
  getLinks: () => readonly HandoffLink[] | undefined;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  onMove: (position: number) => void;
  onEdit: (editing: boolean) => void;
  onSave: (values: ScopeValues) => void;
  onRemove: () => void;
}

export function ScopeRow(props: ScopeRowProps) {
  if (props.editing) return <ScopeEditor {...props} />;
  return <ScopeView {...props} />;
}

function ScopeView({
  scope,
  number,
  daysSinceMove,
  stuck,
  mismatch,
  story,
  epic,
  since,
  from,
  sendBlocked,
  source,
  getLinks,
  onLinksChange,
  onMove,
  onEdit,
  onRemove,
}: ScopeRowProps) {
  const [typed, setTyped] = useState(String(scope.position));
  const [error, setError] = useState<string | null>(null);
  // The box follows the dot. The row stays as it is, so focus stays in the box (or where Tab took it).
  const [shown, setShown] = useState(scope.position);
  if (shown !== scope.position) {
    setShown(scope.position);
    setTyped(String(scope.position));
    setError(null);
  }
  const inputId = useId();
  const errorId = useId();
  const side = sideOf(scope.position);
  const place = useMemo(
    () => [{ id: scope.id, from, to: scope.position }],
    [scope.id, from, scope.position]
  );

  const save = () => {
    const problem = positionError(typed);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const n = typedNumber(typed);
    if (n !== scope.position) onMove(n);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      setTyped(String(scope.position));
      setError(null);
    }
  };

  return (
    <li
      className={cn(
        "space-y-2 rounded-lg border bg-card p-3",
        stuck ? "border-warning" : "border-border"
      )}
      data-scope-row={scope.id}
    >
      <div className="flex items-start gap-2">
        <ScopeToken number={number} side={side} className="mt-0.5 h-7 w-7" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium text-text" data-scope-title={scope.id}>
            {scope.title}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <Badge variant="outline" className={SIDE_BADGE[side]}>
              {SIDE_LABEL[side]}
            </Badge>
            {stuck && (
              <Badge variant="outline" className="border-warning/30 bg-warning/10 text-text">
                Stuck
              </Badge>
            )}
            {mismatch && (
              <Badge
                variant="outline"
                className="border-info/30 bg-info/10 text-text"
                title={MISMATCH_TEXT[mismatch]}
              >
                Check
              </Badge>
            )}
            <span className="text-sub">
              Moved {movedAgoText(daysSinceMove)}
              {since ? `; ${since}` : ""}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton
            label={`Edit ${scope.title}`}
            icon={<Pencil className="h-4 w-4" />}
            className="text-sub hover:text-text"
            data-scope-edit={scope.id}
            onClick={() => onEdit(true)}
          />
          <IconButton
            label={`Delete ${scope.title}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            data-scope-delete={scope.id}
            onClick={onRemove}
          />
        </div>
      </div>

      {mismatch && <p className="text-xs text-text">{MISMATCH_TEXT[mismatch]}</p>}

      {/* The label on its own line, so the readout sits right beside the box
          on every scope, however long the scope's name. */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor={inputId} className="block text-xs text-sub">
            Position of {scope.title}
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              id={inputId}
              inputMode="numeric"
              className="w-24"
              value={typed}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={save}
              onKeyDown={onKeyDown}
            />
            <span className="text-xs text-sub" aria-hidden="true">
              {scope.position}, {SIDE_WORD[side]}
            </span>
            {stuck && (
              <SendToMenu
                routes={["impediment"]}
                disabled={Boolean(sendBlocked)}
                item={source}
                sentTo={scope.sentTo}
                getLinks={getLinks}
                onLinksChange={onLinksChange}
                itemLabels={{ impediment: "Raise as an impediment" }}
                className="h-8"
              />
            )}
          </div>
        </div>
        <SmallHill marks={place} />
      </div>
      {error && (
        <p id={errorId} className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      {stuck && sendBlocked && <p className="text-xs text-sub">{sendBlocked}</p>}

      {(story || epic || scope.note) && (
        <div className="space-y-1 text-xs text-sub">
          {story && (
            <p>
              Story:{" "}
              <Link href={story.href} className="text-accent underline-offset-2 hover:underline">
                {story.title}
              </Link>{" "}
              <span className="text-text">({story.status})</span>
            </p>
          )}
          {epic && (
            <p>
              Epic:{" "}
              <Link href={epic.href} className="text-accent underline-offset-2 hover:underline">
                {epic.title}
              </Link>{" "}
              <span className="text-text">({epic.progress})</span>
            </p>
          )}
          {scope.note && <p className="whitespace-pre-wrap break-words">{scope.note}</p>}
        </div>
      )}
    </li>
  );
}

function ScopeEditor({ scope, stories, epics, onSave, onEdit }: ScopeRowProps) {
  const form = useItemForm<ScopeDraft, ScopeValues, ScopeField>({
    initial: () => scopeDraftFrom(scope),
    validate: validateScope,
    onSave: (values) => {
      onSave(values);
      onEdit(false);
    },
    resetOnSave: false,
  });
  // A box nobody touched follows the scope: its dot can be moved on the hill
  // while this form is open, and saving a new title must not send it back.
  const shown = useRef(scopeDraftFrom(scope));
  const latest = useRef(form);
  latest.current = form;
  useEffect(() => {
    const before = shown.current;
    const now = scopeDraftFrom(scope);
    shown.current = now;
    const { draft, update } = latest.current;
    const patch: Partial<ScopeDraft> = {};
    for (const key of Object.keys(now) as ScopeField[]) {
      if (now[key] !== before[key] && draft[key] === before[key]) patch[key] = now[key];
    }
    if (Object.keys(patch).length > 0) update(patch);
  }, [scope]);
  const { formRef } = form;
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current) return;
    focused.current = true;
    formRef.current?.querySelector<HTMLElement>("input")?.focus();
  }, [formRef]);
  return (
    <li className="rounded-lg border border-accent/40 bg-card p-3">
      <ItemForm form={form} submitLabel="Save scope" onCancel={() => onEdit(false)}>
        <ScopeFields form={form} stories={stories} epics={epics} />
      </ItemForm>
    </li>
  );
}
