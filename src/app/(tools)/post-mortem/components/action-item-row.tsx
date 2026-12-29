"use client";

/**
 * One action-item row inside a post-mortem editor: done checkbox, editable
 * text, status badge, and owner/due/status controls. Edits commit on blur;
 * unchecking "done" falls back to in_progress rather than open.
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trash2 } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { TickBox } from "@/components/ink/tick-box";
import { useStoredBox } from "@/hooks/use-stored-box";
import { unreadableMessage } from "@/lib/utils/form";
import type { ActionItem, ActionStatus } from "../types";
import { ACTION_STATUS_BADGE } from "../constants";

export function ActionItemRow({
  action,
  overdue,
  onUpdate,
  onRemove,
}: {
  action: ActionItem;
  overdue: boolean;
  onUpdate: (patch: Partial<ActionItem>) => void;
  /** Takes the row away; the button that was pressed goes with it. */
  onRemove: (button: HTMLElement) => void;
}) {
  // An edit made elsewhere shows here, but not over what is being typed.
  const [textDraft, setTextDraft] = useStoredBox(action.text);
  const [ownerDraft, setOwnerDraft] = useStoredBox(action.owner ?? "");
  const [dueDraft, setDueDraft] = useStoredBox(action.dueDate ?? "");
  const [dueError, setDueError] = useState<string | null>(null);
  const fieldId = useId();

  return (
    <li
      className={`p-2 rounded-md border ${
        overdue ? "border-danger/40 bg-danger/5" : "border-border bg-bg"
      } space-y-2`}
    >
      {/* On a phone the status and the bin go under the text, which had two words a line beside them. */}
      <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
        {/* The browser's own checkbox, seen as a drawn one. */}
        <span className="relative inline-flex shrink-0 items-center justify-center rounded min-touch-coarse has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
          <input
            type="checkbox"
            checked={action.status === "done"}
            onChange={(e) => {
              // Unchecking from done shouldn't drop work back to "open" — if
              // it had been in_progress before, prefer that. Use in_progress
              // as the safer fallback for "uncheck after marking done".
              if (e.target.checked) {
                onUpdate({ status: "done" });
              } else {
                onUpdate({
                  status: action.status === "done" ? "in_progress" : "open",
                });
              }
            }}
            aria-label={`Toggle done for ${action.text}`}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
          />
          <TickBox state={action.status === "done" ? "done" : overdue ? "late" : "open"} />
        </span>
        <Textarea
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          onBlur={() => {
            const next = textDraft.trim();
            setTextDraft(next || action.text);
            if (next && next !== action.text) onUpdate({ text: next });
          }}
          rows={2}
          className="bg-surface border-border resize-y text-xs flex-1 basis-[calc(100%-3.5rem)] sm:basis-0 min-h-[44px]"
          aria-label="Action text"
        />
        <Badge variant="outline" className={ACTION_STATUS_BADGE[action.status]}>
          {action.status === "in_progress" ? "wip" : action.status}
        </Badge>
        <Button
          variant="ghost"
          size="sm"
          data-remove-row=""
          onClick={(e) => onRemove(e.currentTarget)}
          className="h-6 w-6 p-0 text-sub hover:text-danger min-touch-coarse"
          aria-label="Remove action"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <Label htmlFor={`${fieldId}-owner`} className="text-xs uppercase tracking-wider text-sub">
            Owner
          </Label>
          <div className="flex items-center gap-2">
            {action.owner && (
              <PersonBadge name={action.owner.replace(/^@/, "")} className="h-7 w-7" />
            )}
            <Input
              id={`${fieldId}-owner`}
              value={ownerDraft}
              onChange={(e) => setOwnerDraft(e.target.value)}
              onBlur={() => {
                const next = ownerDraft.trim();
                setOwnerDraft(next);
                if (next !== (action.owner ?? "")) {
                  onUpdate({ owner: next || undefined });
                }
              }}
              placeholder="@owner"
              className="bg-surface border-border h-8 text-xs"
              aria-label="Owner"
            />
          </div>
        </div>
        <div>
          <Label htmlFor={`${fieldId}-due`} className="text-xs uppercase tracking-wider text-sub">
            Due
          </Label>
          <Input
            id={`${fieldId}-due`}
            type="date"
            value={dueDraft}
            onChange={(e) => setDueDraft(e.target.value)}
            onBlur={(e) => {
              // A half-typed day reads as "": the saved one stays, never cleared.
              const unread = e.currentTarget.validity?.badInput;
              setDueError(unread ? unreadableMessage(e.currentTarget) : null);
              if (unread) return;
              if (dueDraft !== (action.dueDate ?? "")) {
                onUpdate({ dueDate: dueDraft || undefined });
              }
            }}
            className="bg-surface border-border font-data h-8 text-xs"
            aria-label="Due date"
            aria-invalid={dueError ? true : undefined}
            aria-describedby={dueError ? `${fieldId}-due-error` : undefined}
          />
          {dueError && (
            <p id={`${fieldId}-due-error`} role="alert" className="mt-1 text-xs text-danger">
              {dueError}
            </p>
          )}
        </div>
        <div>
          <Label
            htmlFor={`${fieldId}-status`}
            className="text-xs uppercase tracking-wider text-sub"
          >
            Status
          </Label>
          <Select
            value={action.status}
            onValueChange={(v) => onUpdate({ status: v as ActionStatus })}
          >
            <SelectTrigger
              id={`${fieldId}-status`}
              className="h-8 text-xs bg-surface border-border"
              aria-label="Action status"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
              <SelectItem value="done">Done</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </li>
  );
}
