"use client";

import { useId, useState, type ReactNode } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AiSource } from "@/lib/ai/task-types";
import {
  WORDS_DEFAULT_COUNT,
  WORDS_MAX,
  icebreakerWordsTask,
  usableWords,
  wordsInput,
  type WordPurpose,
} from "@/lib/ai/tasks/icebreaker.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { ICEBREAKER_AI_LINE } from "@/lib/site/icebreaker-disclosure";

export interface WordsAddResult {
  /** How many went in. */
  added: number;
  /** The indexes (into the words given) that didn't. */
  refused: number[];
  /** Why the first didn't, if one didn't. */
  reason?: string;
}

/**
 * Ask Amr for bingo words or words to draw on a theme, or take them from
 * the built-in lists without AI. Only the theme and the list's own words go
 * with the ask (ICEBREAKER_AI_LINE, shown only while the button will send).
 * Nothing is added until the person clicks Add (or Add all), and the list
 * adds them through its own store, with Undo. A change to the theme drops
 * the suggestions shown, so they never go in under another theme's name.
 */
export function AskAmrWords({
  purpose,
  list,
  listName,
  onAdd,
  onThemeChange,
  children,
}: {
  purpose: WordPurpose;
  /** The list's own words: they go with the ask, and suggestions repeating them are left out. */
  list: readonly string[];
  /** The list the suggestions go into, for the heading. */
  listName: string;
  onAdd: (words: string[], via: AiSource) => WordsAddResult;
  /** The theme as typed (a new bingo list takes it as its name). */
  onThemeChange?: (theme: string) => void;
  /** Controls above the theme (the bingo list the words go into). */
  children?: ReactNode;
}) {
  const [theme, setTheme] = useState("");
  const [found, setFound] = useState<{ words: string[]; source: AiSource } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ai = useToolAi(icebreakerWordsTask);
  const boxId = useId();
  const askButton = () =>
    document.querySelector<HTMLElement>(`[data-ask-words="${boxId}"] button:not([disabled])`);

  const disabledReason =
    theme.trim().length < WORDS_MAX.themeMin ? "Type a theme first, such as remote work." : null;

  return (
    <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
      {children}
      <div className="flex flex-wrap items-end gap-2" data-ask-words={boxId}>
        <Field
          label={purpose === "bingo" ? "A theme for new bingo words" : "A theme for new words"}
          className="min-w-0 flex-1 basis-48"
        >
          {(props) => (
            <Input
              {...props}
              value={theme}
              maxLength={WORDS_MAX.theme}
              placeholder="e.g. remote work"
              onChange={(e) => {
                setTheme(e.target.value);
                onThemeChange?.(e.target.value);
                // Suggestions belong to the theme they were asked for (a new
                // bingo list takes its name from it): a new theme drops them.
                setFound(null);
                setNote(null);
              }}
            />
          )}
        </Field>
        <AiButton
          task={icebreakerWordsTask}
          input={() => wordsInput(purpose, theme, WORDS_DEFAULT_COUNT[purpose], list)}
          disabledReason={disabledReason}
          fallbackLabel="Suggest without AI"
          onResult={(data, meta) => {
            const words = usableWords(data.words, list);
            setNote(
              words.length === 0
                ? `Nothing new this time: every suggestion is already in ${listName} or too long. Try another theme.`
                : null
            );
            setFound(words.length > 0 ? { words, source: meta.source } : null);
          }}
        />
      </div>
      {(ai.available || ai.reason === "loading") && (
        <p className="text-xs text-sub">{ICEBREAKER_AI_LINE}</p>
      )}
      {note && <p className="text-sm text-sub">{note}</p>}
      {found && (
        <AiSuggestions
          items={found.words}
          itemKey={(w) => w}
          source={found.source}
          title={`Suggested for ${listName}`}
          acceptLabel="Add"
          render={(w) => w}
          onAccept={(w) => {
            const r = onAdd([w], found.source);
            setNote(r.reason ?? null);
            return r.added > 0;
          }}
          onAcceptAll={(items) => {
            const r = onAdd(items, found.source);
            setNote(r.reason ?? null);
            return r.refused;
          }}
          onDismiss={() => {
            setFound(null);
            setNote(null);
          }}
          returnFocus={askButton}
        />
      )}
    </div>
  );
}
