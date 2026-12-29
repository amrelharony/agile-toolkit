"use client";

/**
 * How teams work together: the add and edit form (from, how, to, what it's
 * for, until, where it stands) and the list, overdue rows first, each with
 * End, Edit and Delete (Undo is the page's). Collaborating and Facilitating
 * are meant to end, so they ask for an end day ("When should this end?");
 * a missing or past one shows here and under What to look at.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Pencil, Square, Trash2 } from "lucide-react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  TEAM_TOPOLOGY_MAX,
  type OrgTeam,
  type TeamInteraction,
  type TeamInteractionMode,
  type TeamInteractionStatus,
} from "@/lib/stores/workspace-types";
import { TEAM_MODE_INFO, TEAM_STATUS_LABEL } from "@/lib/team-topologies/labels";
import {
  EMPTY_LINK_DRAFT,
  dayText,
  linkDraftOf,
  linkText,
  linksInOrder,
  newLinkId,
  overdueKind,
  validateInteraction,
  type LinkDraft,
  type LinkField,
} from "@/lib/team-topologies/model";
import { cn } from "@/lib/utils";
import { focusInView } from "@/lib/utils/form";
import { LinkPicture } from "./components/link-ink";
import { SELECT_CLASS } from "./fields";
import { MODE_ART } from "./type-art";

/** A link row's element id, for What to look at's links. */
export const linkRowId = (id: string) => `tt-link-${id}`;

export interface InteractionsProps {
  teams: readonly OrgTeam[];
  links: readonly TeamInteraction[];
  /** Local YYYY-MM-DD ("" while prerendering). */
  today: string;
  onSave: (link: TeamInteraction, added: boolean) => void;
  onEnd: (link: TeamInteraction) => void;
  onRemove: (link: TeamInteraction) => void;
}

export function Interactions({ teams, links, today, onSave, onEnd, onRemove }: InteractionsProps) {
  const [editing, setEditing] = useState<TeamInteraction | null>(null);
  const [formKey, setFormKey] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const headRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [focusAfter, setFocusAfter] = useState<number | null>(null);
  const ordered = linksInOrder(links, today);
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "";

  // After a delete, focus the row that took its place (or the list's heading once it empties).
  useEffect(() => {
    if (focusAfter === null) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-link-row]") ?? [];
    const next = rows[Math.min(focusAfter, rows.length - 1)];
    (next ?? headRef.current)?.focus();
    setFocusAfter(null);
  }, [focusAfter, ordered.length]);

  // Add link, Save link and End take away the button pressed (the form
  // starts again; an ended link loses End and moves down): focus that link's
  // row, wherever it is now. Cancel goes back to the row's Edit.
  const [focusLink, setFocusLink] = useState<{ id: string; edit?: true } | null>(null);
  useEffect(() => {
    if (!focusLink) return;
    setFocusLink(null);
    const row = document.getElementById(linkRowId(focusLink.id));
    const target = focusLink.edit ? row?.querySelector<HTMLElement>("[data-link-edit]") : row;
    (target ?? row ?? headRef.current)?.focus();
  }, [focusLink]);

  // Edit opens the form above the list, off a phone's screen from most rows: go to it.
  useEffect(() => {
    const first = editing && formRef.current?.querySelector("select");
    if (first) focusInView(first);
  }, [editing]);

  if (teams.length < 2) {
    return (
      <p className="text-sm text-sub">Add two teams first, then say how they work together.</p>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <div ref={formRef}>
        <LinkForm
          key={`${editing?.id ?? "new"}-${formKey}`}
          // As it is now, not as it was when Edit was pressed.
          link={editing && (links.find((l) => l.id === editing.id) ?? editing)}
          teams={teams}
          links={links}
          onSave={(link, added) => {
            onSave(link, added);
            setEditing(null);
            setFormKey((k) => k + 1);
            setFocusLink({ id: link.id });
          }}
          onCancel={
            editing
              ? () => {
                  setFocusLink({ id: editing.id, edit: true });
                  setEditing(null);
                }
              : undefined
          }
        />
      </div>

      <p
        ref={headRef}
        tabIndex={-1}
        className="text-sm font-semibold text-text outline-none print:break-after-avoid"
      >
        {links.length === 0 ? "No links between teams yet." : "Links between teams"}
      </p>
      {ordered.length > 0 && (
        <ul ref={listRef} className="min-w-0 space-y-2">
          {ordered.map((l, i) => {
            const due = overdueKind(l, today);
            // An ended link can sit beside a live one between the same teams: its controls say so.
            const text = `${linkText(l, nameOf)}${l.status === "ended" ? " (ended)" : ""}`;
            return (
              <li
                key={l.id}
                id={linkRowId(l.id)}
                data-link-row
                tabIndex={-1}
                className={cn(
                  "min-w-0 rounded-lg border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  due ? "border-warning" : "border-border"
                )}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <LinkPicture link={l} teams={teams} />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="break-words font-medium text-text">{linkText(l, nameOf)}</p>
                    <p className="text-xs text-sub">
                      {TEAM_STATUS_LABEL[l.status]}
                      {l.until && TEAM_MODE_INFO[l.mode].ends ? ` · until ${dayText(l.until)}` : ""}
                      {due === "no-end"
                        ? " · no end day"
                        : due === "past"
                          ? " · past its end day"
                          : ""}
                    </p>
                    {l.purpose && <p className="mt-1 break-words text-sub">{l.purpose}</p>}
                  </div>
                  {l.until && TEAM_MODE_INFO[l.mode].ends && (
                    <CalendarLeaf date={l.until} tone={due === "past" ? "warning" : undefined} />
                  )}
                  <div className="flex flex-wrap items-center gap-1">
                    {l.status !== "ended" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1"
                        aria-label={`End: ${text}`}
                        onClick={() => {
                          onEnd(l);
                          setFocusLink({ id: l.id });
                        }}
                      >
                        <Square aria-hidden="true" />
                        End
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-touch-coarse gap-1"
                      aria-label={`Edit: ${text}`}
                      data-link-edit
                      // A copy, so that a second press goes to the form again.
                      onClick={() => setEditing({ ...l })}
                    >
                      <Pencil aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-touch-coarse gap-1 text-sub"
                      aria-label={`Delete: ${text}`}
                      onClick={() => {
                        if (editing?.id === l.id) setEditing(null);
                        onRemove(l);
                        setFocusAfter(i);
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                      Delete
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function LinkForm({
  link,
  teams,
  links,
  onSave,
  onCancel,
}: {
  link: TeamInteraction | null;
  teams: readonly OrgTeam[];
  links: readonly TeamInteraction[];
  onSave: (link: TeamInteraction, added: boolean) => void;
  onCancel?: () => void;
}) {
  const uid = useId();
  const idRef = useRef(link?.id ?? newLinkId());
  const form = useItemForm<LinkDraft, TeamInteraction, LinkField>({
    initial: () => (link ? linkDraftOf(link) : EMPTY_LINK_DRAFT),
    validate: (d) =>
      validateInteraction(d, {
        id: idRef.current,
        teams,
        links,
        at: new Date().toISOString(),
        ...(link ? { current: link } : {}),
      }),
    onSave: (values) => onSave(values, link === null),
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  const ends = TEAM_MODE_INFO[draft.mode].ends;

  return (
    <ItemForm
      form={form}
      submitLabel={link ? "Save link" : "Add link"}
      onCancel={onCancel}
      className="min-w-0 rounded-lg border border-border p-3"
    >
      <p className="text-sm font-medium text-text">
        {link ? "Edit how these teams work together" : "Add how two teams work together"}
      </p>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="From: the team that offers or helps" error={errors.from} required>
          {(c) => (
            <select
              {...c}
              className={SELECT_CLASS}
              value={draft.from}
              onChange={(e) => update({ from: e.target.value })}
            >
              <option value="">Pick a team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="To: the team that uses it or is helped" error={errors.to} required>
          {(c) => (
            <select
              {...c}
              className={SELECT_CLASS}
              value={draft.to}
              onChange={(e) => update({ to: e.target.value })}
            >
              <option value="">Pick a team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="min-w-0 space-y-1">
        <p className="text-sm text-text">How they work together</p>
        <ToggleGroup<TeamInteractionMode>
          label="How they work together"
          aria-describedby={`${uid}-mode-about`}
          options={TEAM_INTERACTION_MODES.map((m) => ({
            value: m,
            label: TEAM_MODE_INFO[m].label,
            description: TEAM_MODE_INFO[m].about,
            art: MODE_ART[m],
          }))}
          value={draft.mode}
          onValueChange={(mode) => update({ mode })}
        />
        <p id={`${uid}-mode-about`} className="text-xs text-sub">
          {TEAM_MODE_INFO[draft.mode].about}
        </p>
      </div>
      <Field label="What it's for" error={errors.purpose}>
        {(c) => (
          <Input
            {...c}
            value={draft.purpose}
            maxLength={TEAM_TOPOLOGY_MAX.interactionPurpose}
            placeholder="e.g. Hosting for the new checkout"
            onChange={(e) => update({ purpose: e.target.value })}
          />
        )}
      </Field>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {ends && (
          <Field label="Until" hint="When should this end?" error={errors.until}>
            {(c) => (
              <Input
                {...c}
                type="date"
                value={draft.until}
                onChange={(e) => update({ until: e.target.value })}
                className="sm:max-w-xs"
              />
            )}
          </Field>
        )}
        <Field label="Where it stands" error={errors.status}>
          {(c) => (
            <select
              {...c}
              className={SELECT_CLASS}
              value={draft.status}
              onChange={(e) => update({ status: e.target.value as TeamInteractionStatus })}
            >
              {TEAM_INTERACTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TEAM_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </ItemForm>
  );
}
