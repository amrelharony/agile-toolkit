"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { ToolPicture } from "@/components/ink/tool-picture";
import Link from "@/components/motion/transition-link";
import { Pencil, Share2, Trash2, UserPlus, Users } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { TOUCH_ROW, TOUCH_ROW_LINK } from "@/components/ui/touch-target";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { getToolById } from "@/lib/constants/tools";
import { useFollowedDraft } from "@/hooks/use-followed-draft";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TeamMember } from "@/lib/stores/workspace-types";
import {
  handOver,
  ownedWork,
  renameOwner,
  undoOwners,
  type Handover,
  type OwnedWork,
  type OwnerMoves,
} from "@/lib/team/owned-work";
import { nameKey, useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { latinCommas } from "@/lib/utils/typed-list";
import { firstChars } from "@/lib/utils/first-chars";
import { cn } from "@/lib/utils";
import { ROSTER_TOOLS } from "./roster-tools";
import { TeamCharter } from "./charter";
import { LeaveDialog, RenameWorkDialog, items } from "./work-questions";
import { teamArt } from "@/lib/ink/drawings/sections/team";
import { AMR_NO_TEAM } from "@/lib/mascot/pictures/no-team";

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

/** What the form produces: a member without its id. */
type MemberValues = Pick<TeamMember, "name" | "role" | "capacityPct" | "skills">;

interface Draft {
  name: string;
  role: string;
  capacity: string;
  skills: string;
}

const EMPTY_DRAFT: Draft = { name: "", role: "", capacity: "", skills: "" };

function toDraft(m: TeamMember): Draft {
  return {
    name: m.name,
    role: m.role ?? "",
    capacity: typeof m.capacityPct === "number" ? String(m.capacityPct) : "",
    skills: (m.skills ?? []).join(", "),
  };
}

function parseSkills(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of latinCommas(raw).split(",")) {
    const skill = part.trim();
    if (skill && !seen.has(skill.toLowerCase())) {
      seen.add(skill.toLowerCase());
      out.push(skill);
    }
  }
  return out;
}

function validate(draft: Draft, takenNames: ReadonlySet<string>, unread: boolean) {
  const key = nameKey(draft.name);
  const name = !key
    ? "Enter a name."
    : takenNames.has(key)
      ? `${draft.name.trim()} is already on the team.`
      : undefined;
  const raw = draft.capacity.trim();
  const n = Number(raw);
  const capacity =
    unread || (raw && (!Number.isFinite(n) || n < 0 || n > 100))
      ? "Use a number from 0 to 100."
      : undefined;
  return { name, capacity };
}

function fromDraft(draft: Draft): MemberValues {
  const role = draft.role.trim();
  const capacity = draft.capacity.trim();
  const skills = parseSkills(draft.skills);
  return {
    name: draft.name.trim(),
    role: role || undefined,
    capacityPct: capacity ? Number(capacity) : undefined,
    skills: skills.length > 0 ? skills : undefined,
  };
}

/** The member with the form's values; cleared optional fields are dropped. */
function withValues(member: TeamMember, values: MemberValues): TeamMember {
  const next: TeamMember = { ...member, ...values };
  if (values.role === undefined) delete next.role;
  if (values.capacityPct === undefined) delete next.capacityPct;
  if (values.skills === undefined) delete next.skills;
  return next;
}

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((w) => firstChars(w))
      .join("")
      .toUpperCase() || "?"
  );
}

/** Whether removing the member unassigns a Canvas card, which Undo doesn't put back. */
function hasCanvasCards(id: string): boolean {
  return (useWorkspaceStore.getState().whiteboardObjects ?? []).some(
    (o) => o.type === "card" && o.assignee === id
  );
}

const putOwnersBack = (moves: OwnerMoves) =>
  useWorkspaceStore.setState((s) => undoOwners(s, moves));

/* -------------------------------------------------------------------------- */
/*  Member form (add and edit)                                                */
/* -------------------------------------------------------------------------- */

function MemberForm({
  initial,
  takenNames,
  submitLabel,
  standupUpdates = 0,
  onSubmit,
  onCancel,
}: {
  /** The member being edited; absent when adding. */
  initial?: TeamMember;
  /** Name keys already used by other members. */
  takenNames: ReadonlySet<string>;
  submitLabel: string;
  /** Standup updates filed under the edited member's current name. */
  standupUpdates?: number;
  onSubmit: (values: MemberValues) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useFollowedDraft<Draft>(() =>
    initial ? toDraft(initial) : EMPTY_DRAFT
  );
  const [submitted, setSubmitted] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const capacityRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // What the box can't read ("-", a pasted word) comes as blank, which would be full time.
  const [unread, setUnread] = useState(false);
  const errors = validate(draft, takenNames, unread);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const onEscape = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.name) return nameRef.current?.focus();
    if (errors.capacity) return capacityRef.current?.focus();
    onSubmit(fromDraft(draft));
  };

  // Standup files updates by name, so a rename leaves the old ones behind.
  const renamed = !!initial && draft.name.trim() !== initial.name.trim();
  const nameHint =
    renamed && standupUpdates > 0
      ? `${standupUpdates} past standup ${
          standupUpdates === 1 ? "update stays" : "updates stay"
        } under “${shortName(initial.name)}”.`
      : undefined;

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={initial ? `Edit ${initial.name || "member"}` : "Add a team member"}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface-deep p-3 sm:p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name" required hint={nameHint} error={submitted ? errors.name : undefined}>
          {(props) => (
            <Input
              {...props}
              ref={nameRef}
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
              onKeyDown={onEscape}
              autoComplete="off"
              maxLength={80}
            />
          )}
        </Field>
        <Field label="Role" hint="For example: Developer, Product Owner">
          {(props) => (
            <Input
              {...props}
              value={draft.role}
              onChange={(e) => set({ role: e.target.value })}
              onKeyDown={onEscape}
              autoComplete="off"
              maxLength={80}
            />
          )}
        </Field>
        <Field
          label="Capacity %"
          hint="Share of their time on this team. Leave blank for full time."
          error={submitted ? errors.capacity : undefined}
        >
          {(props) => (
            <Input
              {...props}
              ref={capacityRef}
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={draft.capacity}
              onChange={(e) => set({ capacity: e.target.value })}
              onInput={(e) => setUnread(e.currentTarget.validity?.badInput === true)}
              onKeyDown={onEscape}
              className="font-data"
            />
          )}
        </Field>
        <Field label="Skills" hint="Separate with commas.">
          {(props) => (
            <Input
              {...props}
              value={draft.skills}
              onChange={(e) => set({ skills: e.target.value })}
              onKeyDown={onEscape}
              autoComplete="off"
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="toolkit" size="sm">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*  Member row                                                                */
/* -------------------------------------------------------------------------- */

/** A skill as a luggage tag: a rounded end with a hole in it. */
const SKILL_TAG =
  "relative rounded-l-xl rounded-r-sm border border-border bg-card py-0.5 pl-4 pr-2 text-xs text-sub [overflow-wrap:anywhere] before:absolute before:left-1.5 before:top-1/2 before:h-1.5 before:w-1.5 before:-translate-y-1/2 before:rounded-full before:border before:border-border before:bg-bg";

function MemberRow({
  member,
  editedRef,
  onEdit,
  onRemove,
}: {
  member: TeamMember;
  /** For the row that just replaced its edit form: takes its Edit button, which gets focus. */
  editedRef?: RefObject<HTMLButtonElement>;
  onEdit: () => void;
  onRemove: () => void;
}) {
  useEffect(() => {
    editedRef?.current?.focus();
  }, [editedRef]);
  const name = member.name.trim() || "Unnamed member";
  const capacity = typeof member.capacityPct === "number" ? member.capacityPct : undefined;
  const details = [
    member.role?.trim(),
    capacity !== undefined ? `${capacity}% capacity` : undefined,
  ].filter(Boolean);
  return (
    <div className="flex items-start gap-3">
      <PersonBadge name={member.name} initials={initials(member.name)} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-text">{name}</p>
        {details.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs text-sub">{details.join(" · ")}</p>
            {capacity !== undefined && <Meter value={capacity} small className="w-16" />}
          </div>
        )}
        {member.skills && member.skills.length > 0 && (
          <ul aria-label={`${name}'s skills`} className="mt-1.5 flex flex-wrap gap-1">
            {member.skills.map((skill) => (
              <li key={skill} className={SKILL_TAG}>
                {skill}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {/* Plain Buttons, not IconButton: the a11y lint rule can't see
            IconButton's `label` prop as an accessible name. */}
        <Button
          ref={editedRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Edit ${name}`}
          title="Edit"
          onClick={onEdit}
          className="min-h-6 min-w-6 min-touch-coarse"
        >
          <Pencil aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="danger-ghost"
          size="icon"
          aria-label={`Remove ${name}`}
          title="Remove"
          onClick={onRemove}
          className="min-h-6 min-w-6 min-touch-coarse"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export function TeamClient() {
  const members = useTeamRoster();
  const hydrated = useWorkspaceHydrated();
  const standupEntries = useWorkspaceStore((s) => s.standupEntries);
  const upsertTeamMember = useWorkspaceStore((s) => s.upsertTeamMember);
  const removeTeamMember = useWorkspaceStore((s) => s.removeTeamMember);

  const [adding, setAdding] = useState(false);
  // Remounts the add form after each add: cleared and focused for the next.
  const [addKey, setAddKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  // The member whose edit form just closed: focus goes back to their Edit button.
  const [closedEditId, setClosedEditId] = useState<string | null>(null);
  const startEdit = (id: string) => {
    setClosedEditId(null);
    setEditingId(id);
  };
  const closeEdit = (id: string) => {
    setEditingId(null);
    setClosedEditId(id);
  };
  // What to ask about someone's work: a new name just saved, or who is leaving.
  const [renamed, setRenamed] = useState<{ from: string; to: string; work: OwnedWork } | null>(
    null
  );
  const [leaving, setLeaving] = useState<{ member: TeamMember; work: OwnedWork } | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The Edit button of the member whose form just closed.
  const editedRef = useRef<HTMLButtonElement>(null);

  const namesExcept = (id?: string) =>
    new Set(members.filter((m) => m.id !== id).map((m) => nameKey(m.name)));

  const addMember = (values: MemberValues) => {
    upsertTeamMember(withValues({ id: `member_${crypto.randomUUID()}`, name: "" }, values));
    setAddKey((k) => k + 1);
  };

  /** The work under a name, unless someone else on the team has that name too: then it's theirs. */
  const workOf = (member: TeamMember, id?: string): OwnedWork | null =>
    namesExcept(member.id).has(nameKey(member.name))
      ? null
      : ownedWork(useWorkspaceStore.getState(), { name: member.name, id });

  const saveMember = (member: TeamMember, values: MemberValues) => {
    upsertTeamMember(withValues(member, values));
    closeEdit(member.id);
    // Tools match names without their capitals, so new capitals lose nobody's items.
    if (nameKey(values.name) === nameKey(member.name)) return;
    const work = workOf(member);
    if (work && work.open + work.closed > 0) {
      setRenamed({ from: member.name, to: values.name, work });
    }
  };

  const renameWork = (from: string, to: string, work: OwnedWork) => {
    const { patch, moves } = renameOwner(useWorkspaceStore.getState(), from, to);
    undoable({
      // As many as the question said: a carried action has more cards than one.
      label: `Renamed ${items(work.open + work.closed)} to “${shortName(to)}”`,
      kind: "success",
      apply: () => useWorkspaceStore.setState(patch),
      revert: () => putOwnersBack(moves),
    });
  };

  const removeMember = (member: TeamMember) => {
    const work = workOf(member, member.id);
    if (work && work.open > 0) setLeaving({ member, work });
    else removeWith(member, { to: "stay" }, 0);
  };

  const removeWith = (member: TeamMember, handover: Handover, open: number) => {
    const { patch, moves } = handOver(useWorkspaceStore.getState(), member, handover);
    const theirs = `Their ${items(open, "open ")}`;
    const one = open === 1;
    const said = [
      open > 0 &&
        (handover.to === "person"
          ? `${theirs} ${one ? "is" : "are"} ${shortName(handover.name)}'s now.`
          : handover.to === "nobody"
            ? `${theirs} ${one ? "has" : "have"} no owner now.`
            : `${theirs} ${one ? "stays" : "stay"} under their name.`),
      hasCanvasCards(member.id) && "Undo leaves their Canvas cards unassigned.",
    ].filter(Boolean);
    undoable({
      label: `Removed “${shortName(member.name) || "Unnamed member"}”`,
      description: said.length > 0 ? said.join(" ") : undefined,
      apply: () => {
        // First, or removeTeamMember clears the items that point at their id.
        useWorkspaceStore.setState(patch);
        removeTeamMember(member.id);
      },
      // Undo restores the member with the same id, so mood entries and kudos
      // that point at that id link up again, and the owners as they were.
      // Canvas cards assigned to that id stay unassigned. The member comes
      // back at the end of the list, since upsert appends.
      revert: () => {
        const back = (useWorkspaceStore.getState().teamMembers ?? []).some(
          (m) => m.id === member.id
        );
        if (back) return;
        upsertTeamMember(member);
        putOwnersBack(moves);
      },
    });
  };

  const standupUpdatesFor = (name: string) =>
    (standupEntries ?? []).filter((e) => e.member === name).length;

  const showEmpty = hydrated && members.length === 0 && !adding;

  return (
    <div className="container-meta">
      <div className="panel ink-host mb-4 flex items-start gap-3 px-4 py-4 sm:mb-6 sm:gap-4 sm:px-6 sm:py-5">
        <InkArt
          drawing={teamArt}
          boil
          rich
          className="h-14 w-14 shrink-0 sm:h-[5.5rem] sm:w-[5.5rem]"
        />
        <div>
          <h1 className="text-fluid-h2 font-display font-bold leading-tight text-text">Team</h1>
          <p className="mt-1 text-fluid-body text-sub">
            The people on your team and the agreements you work by. Tools that need names read them
            from here; the charter below gathers the working agreement, Definition of Ready and
            Done, the estimation baseline and the ceremony times.
          </p>
        </div>
      </div>

      {/* One column: beside the members, the long tool list left the page
          blank for a screen and more under a short roster. It reads as a
          grid of its own under them instead. */}
      <div className="grid grid-cols-1 items-start gap-4">
        {!hydrated ? (
          // Capped near the empty state's height (~285 px on phones): a full
          // 60svh pulled "Where the team list is used" up into view on hydration.
          // From md the list sits under it too, so it holds the empty state's
          // ~240 px there as well.
          <WorkspaceLoading className="max-md:min-h-[min(60svh,20rem)] md:min-h-60">
            Loading your team…
          </WorkspaceLoading>
        ) : showEmpty ? (
          <EmptyState
            picture={AMR_NO_TEAM}
            icon={Users}
            padding="xl"
            action={
              <Button
                ref={addRef}
                variant="toolkit"
                onClick={() => setAdding(true)}
                className="gap-1.5"
              >
                <UserPlus aria-hidden="true" />
                Add your first member
              </Button>
            }
          >
            <p className="text-sm font-medium text-text">No one on your team yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm">
              Add the people you work with once. Standup, Mood Tracker, Kudos, Capacity Planner and
              Ceremony Timer then use the same list, so you don&apos;t type names again in each
              tool.
            </p>
          </EmptyState>
        ) : (
          <SectionCard
            title="Members"
            icon={Users}
            titleSuffix={`(${members.length})`}
            contentClassName="space-y-3"
            actions={
              !adding && (
                <Button
                  ref={addRef}
                  size="sm"
                  variant="toolkit"
                  onClick={() => setAdding(true)}
                  className="gap-1.5"
                >
                  <UserPlus aria-hidden="true" />
                  Add member
                </Button>
              )
            }
          >
            {adding && (
              <MemberForm
                key={addKey}
                takenNames={namesExcept()}
                submitLabel="Add member"
                onSubmit={addMember}
                onCancel={() => setAdding(false)}
              />
            )}
            {members.length > 0 && (
              <ul aria-label="Team members" className="divide-y divide-border">
                {members.map((m) => (
                  <li key={m.id} className="py-3 first:pt-0 last:pb-0">
                    {editingId === m.id ? (
                      <MemberForm
                        initial={m}
                        takenNames={namesExcept(m.id)}
                        submitLabel="Save"
                        standupUpdates={standupUpdatesFor(m.name)}
                        onSubmit={(values) => saveMember(m, values)}
                        onCancel={() => closeEdit(m.id)}
                      />
                    ) : (
                      <MemberRow
                        member={m}
                        editedRef={closedEditId === m.id ? editedRef : undefined}
                        onEdit={() => startEdit(m.id)}
                        onRemove={() => removeMember(m)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        )}

        <SectionCard title="Where the team list is used" icon={Share2}>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-3">
            {ROSTER_TOOLS.map(({ toolId, use }) => {
              const tool = getToolById(toolId);
              if (!tool) return null;
              return (
                // On touch the whole row (name and what it uses the list
                // for) opens the tool, at least 44px tall.
                <li key={toolId} className={cn("flex items-start gap-3", TOUCH_ROW)}>
                  <ToolPicture tool={tool} />
                  <div className="min-w-0">
                    <Link
                      href={tool.path}
                      className={cn(
                        "text-sm font-medium text-text underline-offset-4 hover:text-accent hover:underline",
                        TOUCH_ROW_LINK
                      )}
                    >
                      {tool.name}
                    </Link>
                    <p className="text-xs text-sub">{use}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      </div>

      {hydrated && (
        <div className="mt-4">
          <TeamCharter />
        </div>
      )}

      {renamed && (
        <RenameWorkDialog
          from={shortName(renamed.from)}
          work={renamed.work}
          onRename={() => renameWork(renamed.from, renamed.to, renamed.work)}
          onClose={() => setRenamed(null)}
          fallbackFocus={() => (editedRef.current ? [editedRef.current] : [])}
        />
      )}
      {leaving && (
        <LeaveDialog
          name={shortName(leaving.member.name)}
          work={leaving.work}
          others={members.filter((m) => m.id !== leaving.member.id && m.name.trim())}
          onRemove={(handover) => removeWith(leaving.member, handover, leaving.work.open)}
          onClose={() => setLeaving(null)}
          fallbackFocus={() => (addRef.current ? [addRef.current] : [])}
        />
      )}
    </div>
  );
}
