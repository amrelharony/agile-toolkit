"use client";

/**
 * Clean Language's "Their words": the person's own words or phrases, noted
 * exactly as they said them (at most 12, each 120 characters). Picking one
 * fills the questions below with it; a delete comes with Undo.
 */

import { useId, useRef, useState } from "react";
import { MessageSquareQuote, Plus, Trash2 } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { cleanWords, oneLine, shortText, withWords } from "@/lib/coaching/model";
import { COACHING_MAX } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { removeWithUndo } from "@/lib/utils/undoable";
import type { SessionHandle } from "./coaching-handle";

export function CleanWords({
  handle,
  picked,
  onPick,
}: {
  handle: SessionHandle;
  /** The word the questions ask about ("" for none). */
  picked: string;
  onPick: (word: string) => void;
}) {
  const { record: s, write } = handle;
  const words = s.words ?? [];
  const done = s.status === "done";
  const full = words.length >= COACHING_MAX.words;
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const fullId = useId();

  const add = () => {
    const word = oneLine(draft);
    if (!word || full) return;
    if (cleanWords([...words, word]).length === words.length) {
      setProblem("That's already one of their words.");
      return;
    }
    const w = write((cur, now) => withWords(cur, [...(cur.words ?? []), word], now));
    if (!w.ok) {
      setProblem(w.message);
      return;
    }
    setProblem(null);
    setDraft("");
    if (!picked) onPick(word);
  };

  const remove = (word: string) => {
    if (picked === word) onPick("");
    removeWithUndo<string>({
      label: `Deleted “${shortText(word, 40)}”`,
      update: (fn) => {
        write((cur, now) => withWords(cur, fn(cur.words ?? []), now));
      },
      match: (w) => w === word,
    });
    // The word is gone: carry on from the add field.
    addRef.current?.focus();
  };

  return (
    <SectionCard
      title="Their words"
      icon={MessageSquareQuote}
      titleSuffix={`${words.length} of ${COACHING_MAX.words}`}
      contentClassName="space-y-3"
    >
      <p className="text-sm text-sub">
        Note their words exactly as they say them. Pick one, and the questions below ask about it.
      </p>
      {words.length > 0 && (
        <ul aria-label="Their words" className="flex flex-wrap gap-2.5">
          {words.map((w) => (
            <li key={w} className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-pressed={picked === w}
                onClick={() => onPick(picked === w ? "" : w)}
                className={cn(
                  "ink-note min-h-9 min-w-0 break-words px-3 py-1 text-left text-sm text-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11",
                  picked === w
                    ? "border-accent font-medium [--note:var(--pigment-warning)]"
                    : "[--note:var(--card)] hover:[--note:color-mix(in_srgb,var(--pigment-warning)_40%,var(--card))]"
                )}
              >
                “{w}”
              </button>
              {!done && (
                <IconButton
                  label={`Delete “${shortText(w, 40)}”`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => remove(w)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {!done && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            ref={addRef}
            value={draft}
            readOnly={full}
            maxLength={COACHING_MAX.word}
            enterKeyHint="done"
            aria-label="Add their words"
            aria-describedby={full ? fullId : undefined}
            placeholder="e.g. a brick wall"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              add();
            }}
            className="min-w-0 sm:flex-1"
          />
          <Button
            type="button"
            variant="toolkit"
            aria-disabled={full || undefined}
            aria-describedby={full ? fullId : undefined}
            aria-label="Add to their words"
            onClick={add}
            className="shrink-0 aria-disabled:opacity-40"
          >
            <Plus aria-hidden="true" />
            Add
          </Button>
        </div>
      )}
      {full && !done && (
        <p id={fullId} role="status" className="text-sm text-sub">
          That&apos;s {COACHING_MAX.words}, the most. Delete one to add another.
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </SectionCard>
  );
}
