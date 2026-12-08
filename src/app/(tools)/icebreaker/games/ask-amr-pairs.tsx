"use client";

import { useId, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AiSource } from "@/lib/ai/task-types";
import {
  PROMPTS_DEFAULT_COUNT,
  PROMPTS_MAX,
  icebreakerPromptsTask,
  promptsInput,
  usablePairs,
  type PromptKind,
} from "@/lib/ai/tasks/icebreaker.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { lineupPrompt, ratherPrompt } from "@/lib/icebreaker/rounds";
import { ICEBREAKER_AI_LINE } from "@/lib/site/icebreaker-disclosure";

export interface PairAddResult {
  /** How many went in. */
  added: number;
  /** The indexes (into the pairs given) that didn't, with why for the first. */
  refused: number[];
  reason?: string;
}

/**
 * What to say when nothing in an answer can go in: that every suggestion is
 * already in the list only when that's why (each one would fit otherwise);
 * else that none of them fit it (an end too long, the same two sides).
 */
export function nothingNewNote(
  kind: PromptKind,
  suggested: readonly { a: string; b: string }[],
  listName: string
): string {
  const allInList = suggested.every((p) => usablePairs(kind, [p]).length > 0);
  return allInList
    ? `Nothing new this time: every suggestion is already in ${listName}. Try another theme.`
    : `Nothing new this time: none of the suggestions fit ${listName}. Try another theme.`;
}

/**
 * Ask Amr for Would You Rather pairs or Team Spectrum line-ups on a theme,
 * or take them from the built-in ones without AI. Only the theme and the
 * list's own lines go with the ask (ICEBREAKER_AI_LINE, shown only while the
 * button will send). Nothing is added until the person clicks Add (or Add
 * all), and the list adds them through its own store, with Undo.
 */
export function AskAmrPairs({
  kind,
  list,
  listName,
  onAdd,
}: {
  kind: PromptKind;
  /** The list's own lines: they go with the ask, and suggestions repeating them are left out. */
  list: readonly { a: string; b: string }[];
  /** The list the suggestions go into, for the heading. */
  listName: string;
  onAdd: (pairs: { a: string; b: string }[], via: AiSource) => PairAddResult;
}) {
  const [theme, setTheme] = useState("");
  const [found, setFound] = useState<{
    pairs: { a: string; b: string }[];
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ai = useToolAi(icebreakerPromptsTask);
  const boxId = useId();
  const askButton = () =>
    document.querySelector<HTMLElement>(`[data-ask-pairs="${boxId}"] button:not([disabled])`);

  const themeLength = theme.trim().length;
  const disabledReason =
    themeLength < PROMPTS_MAX.themeMin ? "Type a theme first, such as remote work." : null;
  const what = kind === "rather" ? "pairs" : "line-ups";

  return (
    <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
      <div className="flex flex-wrap items-end gap-2" data-ask-pairs={boxId}>
        <Field label={`A theme for new ${what}`} className="min-w-0 flex-1 basis-48">
          {(props) => (
            <Input
              {...props}
              value={theme}
              maxLength={PROMPTS_MAX.theme}
              placeholder="e.g. remote work"
              onChange={(e) => setTheme(e.target.value)}
            />
          )}
        </Field>
        <AiButton
          task={icebreakerPromptsTask}
          input={() => promptsInput(kind, theme, PROMPTS_DEFAULT_COUNT, list)}
          disabledReason={disabledReason}
          fallbackLabel="Suggest without AI"
          onResult={(data, meta) => {
            const pairs = usablePairs(kind, data.pairs, list);
            setNote(pairs.length === 0 ? nothingNewNote(kind, data.pairs, listName) : null);
            setFound(pairs.length > 0 ? { pairs, source: meta.source } : null);
          }}
        />
      </div>
      {(ai.available || ai.reason === "loading") && (
        <p className="text-xs text-sub">{ICEBREAKER_AI_LINE}</p>
      )}
      {note && <p className="text-sm text-sub">{note}</p>}
      {found && (
        <AiSuggestions
          items={found.pairs}
          itemKey={(p) => `${p.a}\u0000${p.b}`}
          source={found.source}
          title={`Suggested for ${listName}`}
          acceptLabel="Add"
          render={(p) => (kind === "rather" ? ratherPrompt(p.a, p.b) : lineupPrompt(p.a, p.b))}
          onAccept={(p) => {
            const r = onAdd([p], found.source);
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
