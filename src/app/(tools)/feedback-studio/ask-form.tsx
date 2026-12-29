"use client";

/**
 * "New round": about you (upward feedback) or about a colleague who asked
 * for it (a 360, with the tick that they asked and know everyone sees the
 * totals), the role (which picks the statements people rate, listed here
 * read-only) and how many people you'll ask, prefilled from the team list
 * (example members and the person the round is about left out). Checked
 * by `validateAsk`; a round about the same person asked within 14 days
 * warns before it is set up.
 */

import { useEffect, useId, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { PersonPicker } from "@/components/team/person-picker";
import { isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  askedRecentlyText,
  recentAskFor,
  validateAsk,
  type AskDraft,
  type AskField,
} from "@/lib/feedback-studio/asks";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_ROLES,
  FEEDBACK_ROLE_INSTRUMENT,
  FEEDBACK_ROLE_LABELS,
  type FeedbackAbout,
  type FeedbackAsk,
  type FeedbackRole,
} from "@/lib/feedback-studio/state";
import {
  FEEDBACK_COLLEAGUE_HELP,
  FEEDBACK_COLLEAGUE_TICK,
  FEEDBACK_SETUP_LINES,
} from "@/lib/site/feedback-disclosure";
import type { TeamMember } from "@/lib/stores/workspace-types";
import { findRosterMember } from "@/lib/team/names";
import { ABOUT_ART } from "./feedback-art";
import { SELECT_CLASS } from "./fields";

/** The live room's size, the host included: past this, say to pass a phone or count slips. */
const ROOM_PEOPLE_MAX = 19;

export interface AskFormProps {
  asks: readonly FeedbackAsk[];
  roster: readonly TeamMember[];
  today: string;
  /** Each role's statement set, once loaded. */
  instruments: ReadonlyMap<string, AssessmentInstrument>;
  /** Set it up; a sentence when it couldn't be (shown under the form). */
  onCreate: (d: AskDraft) => string | null;
  onCancel?: () => void;
}

export function AskForm({ asks, roster, today, instruments, onCreate, onCancel }: AskFormProps) {
  const uid = useId();
  const [about, setAbout] = useState<FeedbackAbout>("me");
  const [subject, setSubject] = useState("");
  const [role, setRole] = useState<FeedbackRole>("scrum-master");
  const [asked, setAsked] = useState(false);
  const [invited, setInvited] = useState("");
  const [touchedInvited, setTouchedInvited] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<AskField, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const real = useMemo(() => roster.filter((m) => !isExampleId(m.id)), [roster]);
  const member = about === "colleague" ? findRosterMember(real, subject) : undefined;
  // How many on the team could answer: the real team, without the person it is about.
  const prefill = real.length - (member ? 1 : 0);
  useEffect(() => {
    if (!touchedInvited) setInvited(prefill > 0 ? String(prefill) : "");
  }, [prefill, touchedInvited]);

  const invitedN = invited.trim() === "" ? Number.NaN : Number(invited);
  const draft: AskDraft = {
    about,
    subject,
    subjectMemberId: member?.id,
    role,
    invited: invitedN,
    asked: about === "colleague" ? asked : undefined,
  };
  const recent = recentAskFor(asks, draft, today);
  const inst = instruments.get(FEEDBACK_ROLE_INSTRUMENT[role]);
  // A singular stand-in until the name is typed ("This colleague asked…").
  const tickText = FEEDBACK_COLLEAGUE_TICK.replace("{subject}", subject.trim() || "This colleague");

  const submit = () => {
    const v = validateAsk(draft);
    setErrors(v.errors);
    if (v.codes.length > 0) return;
    setProblem(onCreate(draft));
  };

  return (
    <form
      className="min-w-0 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm text-text" aria-hidden="true">
          Who it&apos;s about
        </p>
        <ToggleGroup<FeedbackAbout>
          label="Who it's about"
          value={about}
          onValueChange={(v) => {
            setAbout(v);
            setErrors({});
          }}
          className="flex flex-nowrap sm:inline-flex [&>button]:flex-1 sm:[&>button]:flex-none"
          options={[
            { value: "me", label: "Me (upward feedback)", art: ABOUT_ART.me },
            {
              value: "colleague",
              label: "A colleague who asked (a 360)",
              art: ABOUT_ART.colleague,
            },
          ]}
        />
      </div>

      {about === "me" ? (
        <Field
          label="How the room will see you"
          required
          error={errors.subject}
          hint="Phones show this in the round's title."
        >
          {(props) => (
            <Input
              {...props}
              value={subject}
              maxLength={FEEDBACK_LIMITS.subject}
              placeholder="e.g. Alex (Scrum Master)"
              autoComplete="off"
              onChange={(e) => setSubject(e.target.value)}
            />
          )}
        </Field>
      ) : (
        <PersonPicker
          label="Who it's about"
          required
          value={subject}
          onChange={setSubject}
          error={errors.subject}
          placeholder="e.g. Priya"
          hint="Phones show this in the round's title."
          hideExamples
          offerAddToRoster={false}
        />
      )}

      {about === "colleague" && (
        <div className="space-y-1">
          <label className="flex min-w-0 items-start gap-2 text-sm text-text pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={asked}
              onChange={(e) => {
                setAsked(e.target.checked);
                if (errors.asked) setErrors((x) => ({ ...x, asked: undefined }));
              }}
              aria-describedby={`${uid}-tick-help${errors.asked ? ` ${uid}-tick-error` : ""}`}
              aria-invalid={errors.asked ? true : undefined}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)] pointer-coarse:h-6 pointer-coarse:w-6"
            />
            <span className="min-w-0 break-words">{tickText}</span>
          </label>
          <p id={`${uid}-tick-help`} className="text-xs text-sub">
            {FEEDBACK_COLLEAGUE_HELP}
          </p>
          {errors.asked && (
            <p id={`${uid}-tick-error`} className="text-xs text-danger" role="alert">
              {errors.asked}
            </p>
          )}
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Role" error={errors.role} className="min-w-0">
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={role}
              onChange={(e) => setRole(e.target.value as FeedbackRole)}
            >
              {FEEDBACK_ROLES.map((r) => (
                <option key={r} value={r}>
                  {FEEDBACK_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label="How many people you'll ask"
          className="min-w-0"
          required
          error={errors.invited}
          hint={
            !errors.invited && Number.isFinite(invitedN) && invitedN > ROOM_PEOPLE_MAX
              ? FEEDBACK_SETUP_LINES.roomSize
              : `${FEEDBACK_LIMITS.invitedMin} to ${FEEDBACK_LIMITS.invitedMax}.`
          }
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={FEEDBACK_LIMITS.invitedMin}
              max={FEEDBACK_LIMITS.invitedMax}
              value={invited}
              onChange={(e) => {
                setTouchedInvited(true);
                setInvited(e.target.value);
              }}
            />
          )}
        </Field>
      </div>

      {inst && (
        <details className="min-w-0 rounded-md border border-border bg-surface-deep px-3 py-2 text-sm">
          <summary className="cursor-pointer text-text pointer-coarse:min-h-11 pointer-coarse:py-2">
            The {inst.items.length} statements people rate
          </summary>
          <ul className="ink-points mt-2 space-y-1 text-sub">
            {inst.items.map((item) => (
              <li key={item.id} className="break-words">
                {item.text}
              </li>
            ))}
          </ul>
        </details>
      )}

      {recent && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text">
          {askedRecentlyText(recent.ask.subject, recent.days)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit">
          <Plus aria-hidden="true" />
          Set up the round
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            <X aria-hidden="true" />
            Cancel
          </Button>
        )}
      </div>
      {problem && (
        <p className="text-sm text-danger" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
