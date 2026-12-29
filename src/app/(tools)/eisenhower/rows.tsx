"use client";

import { Pencil, Trash2 } from "lucide-react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { PersonBadge } from "@/components/ink/person-badge";
import { IconButton } from "@/components/ui/icon-button";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { URGENT_WITHIN_DAYS, dueText } from "@/lib/prioritization/methods/eisenhower";
import { urgentReason, type TaskView } from "./model";

/** A due day's tone: overdue in danger, urgent-soon in warning, later muted. */
function dueTone(days: number): { words: string; leaf: InkTone; hang?: string } {
  // An overdue leaf hangs by a corner.
  if (days < 0) return { words: "font-medium text-danger", leaf: "danger", hang: "-rotate-[7deg]" };
  if (days <= URGENT_WITHIN_DAYS) return { words: "font-medium text-warning", leaf: "warning" };
  return { words: "text-sub", leaf: "info" };
}

/**
 * One task's slip in its pane: its due day on a calendar leaf, the title,
 * how far off that is ("2 days overdue", "due in 3 days"), why the date
 * made it urgent, who takes it ("Nobody yet" in Delegate), and Edit and Delete. `editRef` takes the Edit button, where
 * focus comes back after the task's editor closes.
 */
export function TaskRow({
  task,
  inDelegate,
  onEdit,
  onRemove,
  editRef,
}: {
  task: TaskView;
  inDelegate: boolean;
  onEdit: () => void;
  onRemove: () => void;
  editRef?: (el: HTMLElement | null) => void;
}) {
  const { row } = task.ranked;
  const days = task.urgency.daysToDue;
  const reason = urgentReason(task.urgency);
  const due = days !== null && task.dueAt ? dueTone(days) : null;
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
      {due && task.dueAt && <CalendarLeaf date={task.dueAt} tone={due.leaf} className={due.hang} />}
      <div className="min-w-0 flex-1 basis-32 space-y-1">
        <p className="break-words text-sm text-text">{row.title}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {due && days !== null && task.dueAt && (
            <span className={due.words} title={task.dueAt}>
              {dueText(days)}
            </span>
          )}
          {(inDelegate || task.delegateTo) && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 [overflow-wrap:anywhere]",
                task.delegateTo ? "text-text" : "font-medium text-warning"
              )}
            >
              {task.delegateTo ? (
                <PersonBadge name={task.delegateTo} className="h-7 w-7" />
              ) : (
                // A place nobody has taken.
                <span
                  className="h-7 w-7 shrink-0 rounded-full border-2 border-dashed border-warning"
                  aria-hidden="true"
                />
              )}
              <span className="sr-only">Who takes it: </span>
              {task.delegateTo ?? "Nobody yet"}
            </span>
          )}
        </div>
        {reason && <p className="text-xs text-sub">{reason}.</p>}
      </div>
      <span className="-my-1.5 ml-auto flex shrink-0 items-center">
        <IconButton
          ref={editRef}
          label={`Edit ${row.title}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          onClick={onEdit}
        />
        <IconButton
          label={`Delete ${row.title}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          onClick={onRemove}
        />
      </span>
    </div>
  );
}
