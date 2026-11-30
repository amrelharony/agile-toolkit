"use client";

/**
 * "Ask Amr to reword" for the note being written: a tone, then the
 * rewrite task (or "Tidy without AI" when AI is off), and each changed part
 * as a suggestion the person picks with Use or Use all, each with Undo.
 * Nothing changes until then.
 *
 * What goes to the AI is the note's filled parts only, with the For name
 * and every team member's name swapped for "[name n]" first
 * (`feedbackRewriteInputFor`); the names are put back on Use, and a part
 * that comes back with a placeholder the map doesn't know, or that is
 * empty, too long or unchanged, is left out. The line beside the button
 * says what it sends, only while the button will send.
 *
 * Loaded with next/dynamic by the Write tab, so the AI kit loads on first
 * use. It reads no room data, and the rewrite never sees anyone's answers.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Field } from "@/components/ui/field";
import type { AiSource } from "@/lib/ai/task-types";
import {
  feedbackRewriteInputFor,
  feedbackRewriteTask,
} from "@/lib/ai/tasks/feedback-studio-rewrite.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  FEEDBACK_TONES,
  FEEDBACK_TONE_LABELS,
  type FeedbackKind,
  type FeedbackModel,
  type FeedbackTone,
} from "@/lib/feedback-studio/models";
import { rewriteSuggestions, type RewriteSuggestion } from "@/lib/feedback-studio/rewrite";
import { FEEDBACK_REWRITE_AI_SENDS } from "@/lib/site/feedback-disclosure";
import { SELECT_CLASS } from "./fields";

/** Said on the button while every box is empty. */
export const WRITE_FIRST = "Write something in a box first.";

export interface RewritePanelProps {
  model: FeedbackModel;
  kind: FeedbackKind;
  forText: string;
  parts: Readonly<Record<string, string | undefined>>;
  /** The team list's names, examples left out (the For member's included). */
  roster: readonly string[];
  /** Replace one part (Use); the Write tab offers Undo and moves focus. */
  onUse: (s: RewriteSuggestion, source: AiSource, focus: boolean) => void;
  /** Replace several parts at once (Use all), with one Undo. */
  onUseAll: (s: RewriteSuggestion[], source: AiSource) => void;
}

export function RewritePanel({
  model,
  kind,
  forText,
  parts,
  roster,
  onUse,
  onUseAll,
}: RewritePanelProps) {
  const ai = useToolAi(feedbackRewriteTask);
  const [tone, setTone] = useState<FeedbackTone>("plain");
  const [offer, setOffer] = useState<{
    items: RewriteSuggestion[];
    notes: string[];
    source: AiSource;
  } | null>(null);
  const names = useRef<Record<string, string>>({});
  const buttonWrap = useRef<HTMLDivElement>(null);
  const filled = useMemo(() => Object.values(parts).some((t) => (t ?? "").trim()), [parts]);

  const input = useCallback(() => {
    const built = feedbackRewriteInputFor({ model, kind, for: forText, parts }, tone, roster);
    // The map for this very input: the answer is unmasked with it.
    names.current = built.names;
    return built.input;
  }, [model, kind, forText, parts, tone, roster]);

  const aiButton = () =>
    buttonWrap.current?.querySelector<HTMLElement>('[data-testid="ai-button"]') ?? null;

  const take = (item: RewriteSuggestion) => {
    if (!offer) return;
    const left = offer.items.filter((x) => x !== item);
    // The last one: the list goes and focus returns to the button.
    onUse(item, offer.source, left.length > 0);
    setOffer(left.length > 0 ? { ...offer, items: left } : null);
  };

  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-border bg-surface-deep p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Tone" className="min-w-0 basis-40">
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={tone}
              onChange={(e) => setTone(e.target.value as FeedbackTone)}
            >
              {FEEDBACK_TONES.map((t) => (
                <option key={t} value={t}>
                  {FEEDBACK_TONE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div ref={buttonWrap} className="min-w-0">
          <AiButton
            task={feedbackRewriteTask}
            input={input}
            label="Ask Amr to reword"
            fallbackLabel="Tidy without AI"
            disabledReason={filled ? null : WRITE_FIRST}
            onResult={(data, meta) => {
              const items = rewriteSuggestions(model, data, names.current, parts);
              setOffer({ items, notes: data.notes, source: meta.source });
            }}
          />
        </div>
      </div>
      {(ai.available || ai.reason === "loading") && (
        <p className="text-xs text-sub">{FEEDBACK_REWRITE_AI_SENDS}</p>
      )}
      {offer && (
        <div className="min-w-0 space-y-2">
          {offer.notes.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
              {offer.notes.map((n, i) => (
                <li key={i} className="break-words">
                  {n}
                </li>
              ))}
            </ul>
          )}
          {offer.items.length === 0 ? (
            <p className="text-sm text-sub">Nothing to change in the boxes.</p>
          ) : (
            <AiSuggestions
              items={offer.items}
              itemKey={(s) => s.partId}
              render={(s) => ({ title: s.text, detail: s.label })}
              source={offer.source}
              title="Reworded parts"
              acceptLabel="Use"
              onAccept={(item) => take(item)}
              onAcceptAll={(items) => {
                onUseAll(items, offer.source);
                setOffer(null);
              }}
              onDismiss={() => setOffer(null)}
              returnFocus={aiButton}
            />
          )}
        </div>
      )}
    </div>
  );
}
