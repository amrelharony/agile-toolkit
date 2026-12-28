"use client";

import { Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { BlurInput } from "@/components/shared/blur-fields";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { PastDayInput } from "@/components/shared/past-day-input";
import { PersonPicker } from "@/components/team/person-picker";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { findRosterMember, useTeamRoster } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { AGENDA_STATUSES, STATUS_LABELS, type AgendaItem, type AgendaStatus } from "./model";

export const STATUS_TONE: Record<AgendaStatus, string> = {
  open: "border-warning/40 bg-warning/5",
  discussed: "border-success/40 bg-success/5",
  action_required: "border-accent/40 bg-accent/5",
  done: "border-border bg-card",
};

/** The longest agenda item. */
export const AGENDA_MAX = 200;

/**
 * The action's owner, picked from the roster. Typing stays in the field;
 * the owner is saved when focus leaves it (not on every keystroke, which
 * wrote the whole 1:1 log to storage per character), or at once when "Add
 * to the team" puts the name on the roster.
 */
function OwnerField({
  value,
  label,
  onCommit,
  offerAddToRoster,
}: {
  value: string;
  label: string;
  onCommit: (owner: string) => void;
  offerAddToRoster: boolean;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  const roster = useTeamRoster();
  const change = (name: string) => {
    setDraft(name);
    // "Add to the team" hands over a name the rendered roster doesn't have
    // yet but the store now does, then unmounts itself (the name is on the
    // team), so no blur follows: save it now.
    const added =
      !findRosterMember(roster, name) &&
      findRosterMember(useWorkspaceStore.getState().teamMembers ?? [], name);
    if (added && name.trim() !== value.trim()) onCommit(name.trim());
  };
  // Focus moving between the input and its "Add to the team" button stays
  // inside the fieldset, so it doesn't save half a name.
  return (
    // Blur only saves what was typed; the input inside is the control.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset
      className="m-0 min-w-0 border-0 p-0"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        if (draft.trim() !== value.trim()) onCommit(draft.trim());
      }}
    >
      <PersonPicker
        label={label}
        hideLabel
        value={draft}
        onChange={change}
        placeholder="Owner"
        offerAddToRoster={offerAddToRoster}
      />
    </fieldset>
  );
}

/**
 * One agenda item of the open 1:1: its status (Open, Discussed, Action,
 * Done — picked, not cycled, so a finished action never jumps back to
 * Open), its text edited in place, an Action's what / who / when, and the
 * day a Done item was done (today by default, backdatable).
 */
export function AgendaItemRow({
  item,
  today,
  offerAddToRoster,
  onStatus,
  onPatch,
  onDelete,
}: {
  item: AgendaItem;
  today: string;
  offerAddToRoster: boolean;
  onStatus: (status: AgendaStatus) => void;
  onPatch: (patch: Partial<AgendaItem>) => void;
  /** `button` is the one pressed, for `removeFocusedRow`. */
  onDelete: (button: HTMLElement) => void;
}) {
  const edit = useInlineEdit();
  const showAction = item.status === "action_required";
  return (
    <li className={cn("rounded-md border p-2 text-xs", STATUS_TONE[item.status])}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1 basis-48">
          {edit.editing ? (
            <InlineItemEditor
              label="Edit agenda item"
              title={item.text}
              titleLabel="Agenda item"
              titleMaxLength={AGENDA_MAX}
              onDone={(next, opts) => {
                if (next) onPatch({ text: next.title });
                edit.stop(opts);
              }}
            />
          ) : (
            <button
              ref={edit.triggerRef}
              type="button"
              onClick={edit.start}
              className={cn(
                "group inline-flex max-w-full items-start gap-1 rounded text-left text-sm text-text break-words",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                item.status === "done" && "text-sub line-through decoration-sub/60"
              )}
              aria-label={`Edit agenda item: ${item.text}`}
            >
              <span className="min-w-0">{item.text}</span>
              <Pencil
                className="mt-0.5 h-3 w-3 shrink-0 text-sub opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden="true"
              />
            </button>
          )}
        </div>
        <ToggleGroup<AgendaStatus>
          label={`Status of ${item.text}`}
          size="sm"
          value={item.status}
          onValueChange={onStatus}
          options={AGENDA_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        />
        <IconButton
          label={`Remove agenda item: ${item.text}`}
          icon={<Trash2 className="h-3.5 w-3.5" />}
          className="h-7 w-7 text-sub hover:text-danger"
          data-remove-row
          onClick={(e) => onDelete(e.currentTarget)}
        />
      </div>
      {showAction && (
        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {/* Each field names its item: a form list of many "Action"s reads as noise. */}
          <BlurInput
            value={item.action ?? ""}
            onCommit={(v) => onPatch({ action: v.trim() || undefined })}
            placeholder="Action..."
            className="h-8 border-border bg-bg text-xs"
            aria-label={`Action for ${item.text}`}
          />
          <OwnerField
            value={item.owner ?? ""}
            label={`Owner of ${item.text}`}
            onCommit={(owner) => onPatch({ owner: owner || undefined })}
            offerAddToRoster={offerAddToRoster}
          />
          <Input
            type="date"
            value={item.dueDate ?? ""}
            onChange={(e) => onPatch({ dueDate: e.target.value || undefined })}
            className="h-8 border-border bg-bg text-xs"
            aria-label={`Due date of ${item.text}`}
          />
        </div>
      )}
      {item.status === "done" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sub">
          {item.action && <span className="min-w-0 break-words">→ {item.action}</span>}
          <label className="inline-flex items-center gap-1.5">
            Done on
            {/* A day can be backdated, not emptied or moved past today. */}
            <PastDayInput
              value={item.doneAt ?? ""}
              max={today}
              label={`${item.text} done on`}
              onCommit={(doneAt) => onPatch({ doneAt })}
              className="h-8 w-auto border-border bg-bg text-xs"
            />
          </label>
        </div>
      )}
    </li>
  );
}
