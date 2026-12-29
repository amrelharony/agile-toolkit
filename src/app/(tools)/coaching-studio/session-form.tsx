"use client";

/**
 * Starting a coaching session: GROW (the default), OSKAR or Clean Language,
 * each a card with when to use it and how long it takes; a title (a topic,
 * not a name); who it's about, your own situation or someone you coach
 * (from the team list or typed); for someone you coach, the agreement it
 * runs under; for your own situation, what's going on and a starter; and
 * the day (today when left empty).
 */

import { useEffect, useId, type MutableRefObject } from "react";
import Link from "@/components/motion/transition-link";
import { Plus } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getToolById } from "@/lib/constants/tools";
import { COACH_FORMAT_LIST } from "@/lib/coaching/models";
import {
  EMPTY_SESSION,
  validateSession,
  type SessionDraft,
  type SessionField,
  type SessionValues,
} from "@/lib/coaching/model";
import { SITUATIONS } from "@/lib/coaching/situations";
import { ABOUT_ME, ABOUT_THEM, MODEL_ART } from "@/lib/ink/drawings/options/coaching-studio";
import { COACHING_MAX, type CoachingAgreement } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** A native select: 44 px and 16 px text on touch, smaller only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** One of two or three choices shown as cards: pressed when picked. Its picture is beside the words in a narrow form. */
const CHOICE =
  "flex min-h-11 min-w-0 items-start gap-3 @md:flex-col @md:gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const choice = (on: boolean) =>
  cn(CHOICE, on ? "border-accent bg-accent/10" : "border-border bg-card hover:border-accent/40");
const WORDS = "flex min-w-0 flex-col items-start gap-1";

export function SessionForm({
  typed,
  agreements,
  onStart,
  onCancel,
}: {
  /** What is typed so far, held by the page: the form can close and open again without losing it. */
  typed: MutableRefObject<SessionDraft | null>;
  /** The agreements a session with someone may run under (never the example's). */
  agreements: readonly CoachingAgreement[];
  onStart: (values: SessionValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<SessionDraft, SessionValues, SessionField>({
    initial: () => typed.current ?? EMPTY_SESSION,
    // The draft outlives a look at Agreements, where the one picked can be deleted.
    validate: (d) =>
      validateSession(
        agreements.some((a) => a.id === d.agreementId) ? d : { ...d, agreementId: "" }
      ),
    onSave: (values) => {
      typed.current = null;
      onStart(values);
    },
  });
  const { draft, update, errors } = form;
  useEffect(() => {
    typed.current = draft;
  }, [draft, typed]);
  const improve = getToolById("improve");
  const selfErrorId = useId();

  return (
    <ItemForm
      form={form}
      submitLabel="Start session"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="space-y-4 @container"
    >
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium text-text">How to coach</legend>
        <div className="grid gap-2 @md:grid-cols-3">
          {COACH_FORMAT_LIST.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={draft.model === f.id}
              onClick={() => update({ model: f.id as SessionDraft["model"] })}
              className={choice(draft.model === f.id)}
            >
              <ChoicePicture
                drawing={MODEL_ART[f.id as SessionDraft["model"]]}
                chosen={draft.model === f.id}
              />
              <span className={WORDS}>
                <span className="text-sm font-medium text-text">{f.name}</span>
                <span className="text-xs text-sub">{f.useWhen}</span>
                {f.time && <span className="text-xs text-sub">{f.time}</span>}
              </span>
            </button>
          ))}
        </div>
        {improve && (
          <p className="text-xs text-sub">
            Working through a process problem step by step?{" "}
            <Link
              href={improve.path}
              className="min-touch-coarse text-accent underline-offset-2 hover:underline"
            >
              {improve.name}
            </Link>
            &apos;s Coach me walks an improvement kata.
          </p>
        )}
      </fieldset>

      <Field label="Title" hint="Use a topic, not a name." error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={COACHING_MAX.title}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="e.g. Moving into the PO role"
          />
        )}
      </Field>

      <fieldset
        className="min-w-0 space-y-2"
        aria-describedby={errors.self ? selfErrorId : undefined}
      >
        <legend className="text-sm font-medium text-text">
          Who it&apos;s about
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        </legend>
        <div className="grid gap-2 @md:grid-cols-2">
          <button
            type="button"
            aria-pressed={draft.self === true}
            onClick={() => update({ self: true })}
            className={choice(draft.self === true)}
          >
            <ChoicePicture drawing={ABOUT_ME} chosen={draft.self === true} />
            <span className={WORDS}>
              <span className="text-sm font-medium text-text">About my own situation</span>
              <span className="text-xs text-sub">Think a work situation through yourself.</span>
            </span>
          </button>
          <button
            type="button"
            aria-pressed={draft.self === false}
            onClick={() => update({ self: false })}
            className={choice(draft.self === false)}
          >
            <ChoicePicture drawing={ABOUT_THEM} chosen={draft.self === false} />
            <span className={WORDS}>
              <span className="text-sm font-medium text-text">Someone I coach</span>
              <span className="text-xs text-sub">Use the guide&apos;s questions with them.</span>
            </span>
          </button>
        </div>
        {errors.self && (
          <p id={selfErrorId} role="alert" className="text-sm text-danger">
            {errors.self}
          </p>
        )}
      </fieldset>

      {draft.self === false && (
        <div className="grid gap-3 @md:grid-cols-2">
          <PersonPicker
            label="Who you coach"
            value={draft.who}
            onChange={(who) => update({ who })}
            error={errors.who}
            required
            hideExamples
          />
          {agreements.length > 0 && (
            <Field
              label="Runs under"
              hint="The coaching agreement, if there is one."
              error={errors.agreementId}
            >
              {(props) => (
                <select
                  {...props}
                  value={draft.agreementId}
                  onChange={(e) => update({ agreementId: e.target.value })}
                  className={SELECT_CLASS}
                >
                  <option value="">No agreement</option>
                  {agreements.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title || "Coaching agreement"}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {draft.self === true && (
        <div className="space-y-3">
          <Field
            label="What's going on"
            hint="Talk it through needs this. Describe people by their role."
            error={errors.about}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                value={draft.about}
                maxLength={COACHING_MAX.about}
                onChange={(e) => update({ about: e.target.value })}
                placeholder="e.g. Our Daily Scrum runs long"
              />
            )}
          </Field>
          <Field label="Starter" hint="What it's closest to, if any." error={errors.kind}>
            {(props) => (
              <select
                {...props}
                value={draft.kind}
                onChange={(e) => update({ kind: e.target.value })}
                className={SELECT_CLASS}
              >
                <option value="">None</option>
                {SITUATIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}

      <Field label="Date" hint="Leave it empty for today." error={errors.date} className="max-w-xs">
        {(props) => (
          <Input
            {...props}
            type="date"
            value={draft.date}
            onChange={(e) => update({ date: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
