"use client";

/**
 * One challenge of the game. One the team wrote (or took from Amr) can be
 * reworded in place, and keeps its ratings; a card from the deck keeps the
 * deck's words. The words a live round asks about stay as they are until it
 * is over, as its result is saved under them.
 */

import { useEffect, useRef, useState } from "react";
import { notePaper } from "@/components/boards/board-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { Pencil, Trash2 } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MEDDLERS_MAX, type MeddlersChallenge } from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";

const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Why the words can't change now. Close the rating ends a live round first, and asks. */
const LIVE_WORDS = "The round on phones asks about these words. Close the rating to change them.";

export function ChallengeRow({
  challenge: c,
  number,
  live,
  problemWith,
  onReword,
  onRemove,
}: {
  challenge: MeddlersChallenge;
  number: number;
  /** A round on phones asks about it. */
  live: boolean;
  /** Why the challenge can't read `text`; null when it can. */
  problemWith: (text: string) => string | null;
  /** Save the words. Returns why they weren't saved, or null. */
  onReword: (text: string) => string | null;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setEditing(false);
    focusSoon(() => editRef.current);
  };
  const reasonId = `${c.id}-live-reason`;
  return (
    <li
      className="ink-note flex min-w-0 items-start gap-2 p-2 text-sm text-text"
      style={notePaper(undefined)}
    >
      <InkCircle seed={number} className="font-data">
        {number}
        <span className="sr-only">.</span>
      </InkCircle>
      {editing ? (
        <RewordForm
          challenge={c}
          problemWith={(text) => (live ? LIVE_WORDS : problemWith(text))}
          onReword={(text) => {
            const refused = onReword(text);
            if (refused === null) close();
            return refused;
          }}
          onCancel={close}
        />
      ) : (
        <>
          <div className="min-w-0 flex-1">
            {/* pre-line: an Arabic line then ends in its full stop, not starts with it (globals.css). */}
            <p className="whitespace-pre-line break-words">{c.text}</p>
            {!c.deckId && live && (
              <p id={reasonId} className="text-xs text-sub">
                {LIVE_WORDS}
              </p>
            )}
          </div>
          <span className="flex shrink-0">
            {!c.deckId && (
              <Button
                ref={editRef}
                type="button"
                size="sm"
                variant="ghost"
                className="min-touch-coarse h-7 px-2"
                aria-label={`Edit the challenge “${short(c.text)}”`}
                aria-describedby={live ? reasonId : undefined}
                disabled={live}
                onClick={() => setEditing(true)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-touch-coarse h-7 px-2"
              aria-label={`Remove the challenge “${short(c.text)}”`}
              data-remove=""
              onClick={onRemove}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </span>
        </>
      )}
    </li>
  );
}

function RewordForm({
  challenge: c,
  problemWith,
  onReword,
  onCancel,
}: {
  challenge: MeddlersChallenge;
  problemWith: (text: string) => string | null;
  onReword: (text: string) => string | null;
  onCancel: () => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const form = useItemForm<{ text: string }, string>({
    initial: () => ({ text: c.text }),
    validate: (d) => {
      const problem = problemWith(d.text);
      return problem ? { ok: false, errors: { text: problem } } : { ok: true, values: d.text };
    },
    onSave: (text) => setRefused(onReword(text)),
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => formRef.current?.querySelector("input")?.focus(), [formRef]);
  return (
    <ItemForm form={form} submitLabel="Save" onCancel={onCancel} className="min-w-0 flex-1">
      <Field label="Challenge" error={errors.text ?? refused ?? undefined} required>
        {(props) => (
          <Input
            {...props}
            value={draft.text}
            maxLength={MEDDLERS_MAX.challenge}
            onChange={(e) => {
              setRefused(null);
              update({ text: e.target.value });
            }}
          />
        )}
      </Field>
    </ItemForm>
  );
}
