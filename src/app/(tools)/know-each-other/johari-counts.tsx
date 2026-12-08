"use client";

/**
 * Enter counts from paper: each person ticked up to 4 words on a slip, and
 * someone other than the subject counted them. The host types how many
 * people took part and a count per word; `validateJohariCounts` refuses a
 * count over the people, or more picks than 4 a person. Only the totals
 * are saved, with Undo. The draft lives in the Johari tab (it asks before
 * anything would drop it) and is never stored.
 */

import { useId, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { JohariCountsDraft } from "@/lib/know-each-other/johari";
import { KNOW_JOHARI_PAPER_NOTE } from "@/lib/site/know-disclosure";
import { KNOW_JOHARI_MIN, KNOW_MAX } from "@/lib/stores/workspace-types";
import type { KnowWord } from "@/lib/know-each-other/words";

export function JohariCounts({
  name,
  words,
  draft,
  onDraft,
  errors,
  replaceLine,
  onSave,
}: {
  name: string;
  /** The set's words, in the person's seeded order. */
  words: readonly KnowWord[];
  draft: JohariCountsDraft;
  onDraft: (next: JohariCountsDraft) => void;
  /** Keyed by "people", a word id, "total" or "save". */
  errors: Record<string, string>;
  /** "Replaces the picks of 5 people from 12 Nov." when totals are saved already. */
  replaceLine: string | null;
  onSave: () => void;
}) {
  const formId = useId();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSave();
  };
  const other = errors.total ?? errors.save ?? null;
  return (
    <form onSubmit={submit} noValidate className="min-w-0 space-y-3" aria-labelledby={formId}>
      <h4 id={formId} className="text-sm font-semibold text-text">
        Counts from paper
      </h4>
      <p className="text-sm text-sub">{KNOW_JOHARI_PAPER_NOTE.replace(/\{name\}/g, name)}</p>
      <Field label="People who took part" error={errors.people} className="max-w-xs">
        {(control) => (
          <Input
            {...control}
            type="number"
            inputMode="numeric"
            min={KNOW_JOHARI_MIN}
            max={KNOW_MAX.people}
            value={draft.people}
            placeholder="e.g. 5"
            onChange={(e) => onDraft({ ...draft, people: e.target.value })}
          />
        )}
      </Field>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm text-text">How many picked each word</legend>
        <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
          {words.map((w) => (
            <li key={w.id} className="min-w-0">
              <Field label={w.label} error={errors[w.id]} className="min-w-0">
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={KNOW_MAX.people}
                    value={draft.counts[w.id] ?? ""}
                    onChange={(e) =>
                      onDraft({ ...draft, counts: { ...draft.counts, [w.id]: e.target.value } })
                    }
                    className="w-24"
                  />
                )}
              </Field>
            </li>
          ))}
        </ul>
      </fieldset>
      {replaceLine && <p className="text-sm text-sub">{replaceLine}</p>}
      {other && (
        <p role="alert" className="text-sm text-danger">
          {other}
        </p>
      )}
      <Button type="submit" variant="toolkit" className="gap-1.5">
        <Check aria-hidden="true" />
        Save counts
      </Button>
    </form>
  );
}
