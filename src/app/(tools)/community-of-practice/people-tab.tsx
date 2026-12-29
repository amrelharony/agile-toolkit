"use client";

/**
 * The People and rhythm tab: up to 3 coordinators; members, typed with
 * suggestions from the team list (members come from many teams, so a name
 * that isn't on it is fine and never offered "Add to the team"), each with
 * their team and role, and counts by role; and the rhythm: how often, from
 * which day, at what time and for how long, the next 3 meeting days and
 * "Add the next six sessions to your calendar".
 */

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Trash2, UserPlus } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { AmrStill } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PeoplePicker, PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { nextSessionDays } from "@/lib/community/cadence";
import {
  CADENCE_LABELS,
  ROLE_LABELS,
  dayLabel,
  isDay,
  newPartId,
  plural,
  roleCounts,
  withMember,
} from "@/lib/community/model";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import { AMR_NO_TEAM } from "@/lib/mascot/pictures/no-team";
import {
  COMMUNITY_CADENCES,
  COMMUNITY_MEMBER_ROLES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityCadence,
  type CommunityMember,
  type CommunityMemberRole,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { removeWithUndo } from "@/lib/utils/undoable";
import { SelectField } from "./fields";
import { FireRings } from "./fire-rings";
import type { CommunityHandle } from "./handle";
import { MeetingLeaves } from "./meeting-leaves";

const ROLE_OPTIONS = COMMUNITY_MEMBER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const CADENCE_OPTIONS: { value: CommunityCadence | ""; label: string }[] = [
  { value: "", label: "Not set" },
  ...COMMUNITY_CADENCES.map((c) => ({
    value: c,
    label: CADENCE_LABELS[c].replace(/^every/, "Every"),
  })),
];

/* ── Members ─────────────────────────────────────────────────────── */

interface MemberDraft {
  name: string;
  team: string;
  role: CommunityMemberRole;
}

const EMPTY_MEMBER: MemberDraft = { name: "", team: "", role: "regular" };

export function validateMember(d: MemberDraft): Validation<MemberDraft, keyof MemberDraft> {
  const name = d.name.replace(/\s+/g, " ").trim();
  const errors: Partial<Record<keyof MemberDraft, string>> = {};
  if (!name) errors.name = "Type the member's name.";
  else if (name.length > TOOL_TEXT_MAX.short) {
    errors.name = `Keep the name to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (d.team.trim().length > TOOL_TEXT_MAX.short) {
    errors.team = `Keep the team to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { name, team: d.team.trim(), role: d.role } };
}

function Members({ handle, today }: { handle: CommunityHandle; today: string }) {
  const { community: c, write, log } = handle;
  const members = c.members ?? [];
  const [problem, setProblem] = useState<string | null>(null);
  const counts = roleCounts(c);
  const form = useItemForm<MemberDraft, MemberDraft, keyof MemberDraft>({
    initial: EMPTY_MEMBER,
    validate: validateMember,
    // A refused add keeps what was typed: the form starts again only once the member is in.
    resetOnSave: false,
    onSave: (v) => {
      let refused: string | null = null;
      const w = write((cur, now) => {
        const next = withMember(cur, v, newPartId(), now, today || undefined);
        if (typeof next !== "string") return next;
        refused =
          next === "full"
            ? `A community holds ${TOOL_LIST_MAX.communityMembers} members.`
            : next === "duplicate"
              ? `${v.name} is already a member.`
              : "Type the member's name.";
        return null;
      });
      if (!w.ok) {
        setProblem(refused ?? w.message);
        return;
      }
      setProblem(null);
      form.reset();
      log(COMMUNITY_OF_PRACTICE_ACTIONS.MEMBER_ADDED, {
        members: w.community.members?.length ?? 0,
      });
    },
  });
  const setRole = (m: CommunityMember, role: CommunityMemberRole) => {
    const w = write((cur, now) => ({
      ...cur,
      members: (cur.members ?? []).map((x) => (x.id === m.id ? { ...x, role } : x)),
      updatedAt: now,
    }));
    setProblem(w.ok ? null : w.message);
    if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
  };
  const heading = useRef<HTMLHeadingElement>(null);
  const remove = (m: CommunityMember) => {
    removeWithUndo<CommunityMember>({
      label: `Removed ${m.name}`,
      update: (fn) => {
        const w = write((cur, now) => ({ ...cur, members: fn(cur.members ?? []), updatedAt: now }));
        if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
      },
      match: (x) => x.id === m.id,
    });
    // The row went: focus lands on the list's heading.
    heading.current?.focus();
  };

  return (
    <section aria-labelledby={`${c.id}-members`} className="space-y-3">
      <h3
        id={`${c.id}-members`}
        ref={heading}
        tabIndex={-1}
        className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Members
      </h3>
      <div className="flex items-center gap-3">
        {members.length === 0 && <AmrStill picture={AMR_NO_TEAM} size="sm" decorative />}
        <p className="min-w-0 text-sm text-sub">
          {members.length === 0
            ? "No members yet."
            : `${plural(members.length, "member")}: ${counts.core} core, ${counts.regular} regular, ${counts["drop-in"]} ${counts["drop-in"] === 1 ? "drops" : "drop"} in.`}
        </p>
      </div>
      {/* There with nobody round it too: the first member doesn't push the form down. */}
      <div className="rounded-md border border-border bg-card px-3 py-2">
        <FireRings members={members} status={c.status} />
      </div>
      {members.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2">
              <span className="flex min-w-0 flex-1 basis-40 items-center gap-2.5">
                <PersonBadge name={m.name} />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-text">{m.name}</span>
                  {m.team && <span className="block break-words text-xs text-sub">{m.team}</span>}
                </span>
              </span>
              <SelectField<CommunityMemberRole>
                label={`Role of ${m.name}`}
                hideLabel
                value={m.role}
                options={ROLE_OPTIONS}
                onChange={(role) => setRole(m, role)}
                className="w-36 shrink-0"
              />
              <IconButton
                label={`Remove ${m.name}`}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => remove(m)}
              />
            </li>
          ))}
        </ul>
      )}
      <ItemForm
        form={form}
        submitLabel="Add member"
        submitIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
        className="space-y-3 rounded-md border border-dashed border-border p-3 @container"
      >
        <div className="grid gap-3 @lg:grid-cols-3">
          <PersonPicker
            label="Name"
            value={form.draft.name}
            onChange={(name) => form.update({ name })}
            error={form.errors.name}
            offerAddToRoster={false}
            hideExamples
            placeholder="e.g. Sam Okafor"
          />
          <Field label="Team" error={form.errors.team} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={form.draft.team}
                maxLength={TOOL_TEXT_MAX.short}
                placeholder="e.g. Payments"
                onChange={(e) => form.update({ team: e.target.value })}
              />
            )}
          </Field>
          <SelectField<CommunityMemberRole>
            label="Role"
            value={form.draft.role}
            options={ROLE_OPTIONS}
            onChange={(role) => form.update({ role })}
          />
        </div>
      </ItemForm>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </section>
  );
}

/* ── Coordinators ────────────────────────────────────────────────── */

function Coordinators({ handle }: { handle: CommunityHandle }) {
  const { community: c, write, log } = handle;
  const [problem, setProblem] = useState<string | null>(null);
  const max = TOOL_LIST_MAX.communityCoordinators;
  return (
    <div className="space-y-1">
      <PeoplePicker
        label="Coordinators"
        values={c.coordinators ?? []}
        hint={`Up to ${max}: the people who keep it going.`}
        offerAddToRoster={false}
        hideExamples
        onChange={(names) => {
          if (names.length > max) {
            setProblem(`A community has ${max} coordinators at most. Remove one to add another.`);
            return;
          }
          const w = write((cur, now) => ({
            ...cur,
            coordinators: names.map((n) => n.slice(0, TOOL_TEXT_MAX.short)),
            updatedAt: now,
          }));
          setProblem(w.ok ? null : w.message);
          if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
        }}
      />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

/* ── Rhythm ──────────────────────────────────────────────────────── */

interface RhythmDraft {
  every: CommunityCadence | "";
  from: string;
  time: string;
  minutes: string;
}

type RhythmValues = NonNullable<PracticeCommunity["cadence"]> | null;

/** The rhythm form's check: how often and from when go together; a time and minutes are optional. */
export function validateRhythm(d: RhythmDraft): Validation<RhythmValues, keyof RhythmDraft> {
  const errors: Partial<Record<keyof RhythmDraft, string>> = {};
  if (!d.every && !d.from && !d.time && !d.minutes) return { ok: true, values: null };
  if (!d.every) errors.every = "Pick how often it meets.";
  if (!isDay(d.from)) errors.from = "Pick the day of its first meeting.";
  if (d.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) errors.time = "Use a time like 12:30.";
  let minutes: number | undefined;
  if (d.minutes.trim()) {
    const n = Number(d.minutes);
    if (!Number.isInteger(n) || n < 15 || n > 480) {
      errors.minutes = "Use a whole number of minutes from 15 to 480.";
    } else minutes = n;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      every: d.every as CommunityCadence,
      from: d.from,
      ...(d.time ? { time: d.time } : {}),
      ...(minutes ? { minutes } : {}),
    },
  };
}

const sameRhythm = (a: RhythmDraft, b: RhythmDraft) =>
  a.every === b.every && a.from === b.from && a.time === b.time && a.minutes === b.minutes;

const draftOf = (c: PracticeCommunity): RhythmDraft => ({
  every: c.cadence?.every ?? "",
  from: c.cadence?.from ?? "",
  time: c.cadence?.time ?? "",
  minutes: c.cadence?.minutes ? String(c.cadence.minutes) : "",
});

function Rhythm({ handle, today }: { handle: CommunityHandle; today: string }) {
  const { community: c, write, log } = handle;
  const [saved, setSaved] = useState<string | null>(null);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);
  const form = useItemForm<RhythmDraft, RhythmValues, keyof RhythmDraft>({
    initial: () => draftOf(c),
    validate: validateRhythm,
    resetOnSave: false,
    onSave: (cadence) => {
      const w = write((cur, now) => {
        const { cadence: _old, ...rest } = cur;
        void _old;
        return cadence ? { ...rest, cadence, updatedAt: now } : { ...rest, updatedAt: now };
      });
      if (!w.ok) {
        setSaved(w.message);
        return;
      }
      setSaved(cadence ? "Rhythm saved." : "Rhythm cleared.");
      log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
    },
  });
  // The tab stays mounted while another shows: a rhythm saved elsewhere (another
  // tab, Amr) shows here too, unless one is being typed.
  const stored = useRef(draftOf(c));
  useEffect(() => {
    const was = stored.current;
    stored.current = draftOf(c);
    if (!sameRhythm(was, stored.current) && sameRhythm(form.draft, was)) form.reset(stored.current);
    // Only when the saved rhythm changes: typing alone never resets the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.cadence]);
  const next = nextSessionDays(c.cadence, today, 3);
  const noTime = !c.cadence?.time;

  const addToCalendar = async () => {
    setCalendarNote(null);
    try {
      const [{ communityCalendar }, { exportToICS }] = await Promise.all([
        import("@/lib/community/calendar"),
        import("@/lib/utils/export"),
      ]);
      const ics = communityCalendar(c, today, window.location.origin, new Date());
      if (!ics) {
        setCalendarNote("There are no meeting days to add yet.");
        return;
      }
      const slug = c.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40);
      exportToICS(ics, `${slug || "community"}-sessions`);
      setCalendarNote("The calendar file with the next six sessions is ready to open.");
    } catch {
      setCalendarNote("Couldn't make the calendar file. Try again.");
    }
  };

  return (
    <section aria-labelledby={`${c.id}-rhythm`} className="space-y-3">
      <h3 id={`${c.id}-rhythm`} className="text-sm font-semibold text-text">
        Rhythm
      </h3>
      <ItemForm form={form} submitLabel="Save rhythm" className="space-y-3 @container">
        <div className="grid gap-3 @sm:grid-cols-2 @[40rem]:grid-cols-4">
          <SelectField<CommunityCadence | "">
            label="How often"
            value={form.draft.every}
            options={CADENCE_OPTIONS}
            onChange={(every) => form.update({ every })}
            error={form.errors.every}
          />
          <Field label="First meeting" error={form.errors.from} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="date"
                value={form.draft.from}
                onChange={(e) => form.update({ from: e.target.value })}
              />
            )}
          </Field>
          <Field label="Time" error={form.errors.time} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="time"
                value={form.draft.time}
                onChange={(e) => form.update({ time: e.target.value })}
              />
            )}
          </Field>
          <Field label="Minutes" error={form.errors.minutes} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="number"
                inputMode="numeric"
                min={15}
                max={480}
                placeholder="e.g. 60"
                value={form.draft.minutes}
                onChange={(e) => form.update({ minutes: e.target.value })}
              />
            )}
          </Field>
        </div>
      </ItemForm>
      {saved && (
        <p role="status" className="text-sm text-sub">
          {saved}
        </p>
      )}
      {next.length > 0 && c.cadence && (
        <div className="space-y-2">
          <MeetingLeaves days={next} every={c.cadence.every} />
          <p className="text-sm text-text">Next meetings: {next.map(dayLabel).join(", ")}</p>
        </div>
      )}
      <div className="space-y-1">
        <Button
          type="button"
          variant="outline"
          className="h-auto max-w-full gap-1.5 whitespace-normal py-1.5 md-fine:h-auto"
          disabled={noTime || next.length === 0}
          aria-describedby={noTime ? `${c.id}-calendar-why` : undefined}
          onClick={() => void addToCalendar()}
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          Add the next six sessions to your calendar
        </Button>
        {noTime && (
          <p id={`${c.id}-calendar-why`} className="text-xs text-sub">
            Save a rhythm with a time first.
          </p>
        )}
        {calendarNote && (
          <p role="status" className="text-xs text-sub">
            {calendarNote}
          </p>
        )}
      </div>
    </section>
  );
}

export function PeopleTab({ handle, today }: { handle: CommunityHandle; today: string }) {
  return (
    <div className="space-y-6">
      <Coordinators handle={handle} />
      <Members handle={handle} today={today} />
      <Rhythm key={handle.community.id} handle={handle} today={today} />
    </div>
  );
}
