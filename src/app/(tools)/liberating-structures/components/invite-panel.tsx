"use client";

/**
 * "The question to ask" on an open card: the structure's question with its
 * [bracket] filled by what the session is for, Copy the question, and Ask Amr
 * for other ways to word it (or, with AI off, the card's own question). A
 * picked wording replaces the shown question with Undo; picking the card's
 * own question keeps it following "What's it for?". The panel saves
 * nothing itself, but the question it shows (which can hold the words typed
 * in "What's it for?", or a picked wording echoing either box) is told to
 * the page, whose Start a run keeps it in the new run, saved like every
 * run. Loaded when a card opens, so the AI kit never rides with the
 * catalog.
 */

import { useEffect, useId, useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Balloon } from "@/components/ink/balloon";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AiSource } from "@/lib/ai/task-types";
import {
  LS_INVITE_CONTEXT_MAX,
  LS_INVITE_GOAL_MAX,
  lsInviteTask,
  type LsInviteInput,
} from "@/lib/ai/tasks/liberating-structures.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { inviteFrom, type LsStructure } from "@/lib/liberating-structures/catalog";
import { LS_INVITE_AI_SENDS, LS_INVITE_NOT_SAVED } from "@/lib/site/workshop-disclosure";
import { undoable } from "@/lib/utils/undoable";

/** Ask Amr's label, and the one it takes when AI can't run here. */
export const INVITE_ASK_LABEL = "Ask Amr for the question";
export const INVITE_FALLBACK_LABEL = "Use the card's question";
/** Why Ask Amr waits: there is nothing to word the question for yet. */
export const INVITE_NEEDS_GOAL = "Say what it's for first.";

interface Drafts {
  invitations: string[];
  tip?: string;
  source: AiSource;
  /** The card's own question, filled with the goal these were asked for. */
  card: string;
}

export function InvitePanel({
  structure: s,
  people,
  onQuestionChange,
}: {
  structure: LsStructure;
  /** The People filter's headcount, when it is set. */
  people: number | null;
  /**
   * Told the question this card shows (and copies) whenever it changes, and
   * null when the panel goes, so the page's Markdown export writes the same
   * question. Keep it stable (a state setter or a useCallback).
   */
  onQuestionChange?: (structureId: string, question: string | null) => void;
}) {
  const { log } = useHistoryLogger("liberating-structures");
  // Read only to say what Ask Amr sends while it will send: AiButton runs it.
  const ai = useToolAi(lsInviteTask);
  const headingId = useId();
  const [goal, setGoal] = useState("");
  const [context, setContext] = useState("");
  /** A wording picked from Amr's suggestions; null shows the card's own, filled live. */
  const [picked, setPicked] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  /** The pick as last rendered, for an Undo that comes later. */
  const latest = useRef(picked);
  latest.current = picked;

  const shown = picked ?? inviteFrom(s, goal);
  const sends = ai.available || ai.reason === "loading";

  useEffect(() => {
    onQuestionChange?.(s.id, shown);
  }, [onQuestionChange, s.id, shown]);
  useEffect(() => () => onQuestionChange?.(s.id, null), [onQuestionChange, s.id]);

  const input = (): LsInviteInput => ({
    structureId: s.id,
    goal: goal.trim().slice(0, LS_INVITE_GOAL_MAX),
    context: context.trim().slice(0, LS_INVITE_CONTEXT_MAX),
    ...(people !== null ? { people } : {}),
  });

  /**
   * Show the picked question, with Undo back to the one before. The card's
   * own question (all Ask Amr offers without AI) isn't held: it keeps
   * following "What's it for?", so the field never stops working.
   */
  const take = (text: string, source: AiSource, card: string) => {
    const before = latest.current;
    const next = text === card || text === inviteFrom(s, goal) ? null : text;
    if (next !== before) {
      undoable({
        label: "Replaced the question to ask",
        id: `ls-invite-${s.id}`,
        apply: () => setPicked(next),
        revert: () => setPicked(before),
      });
    }
    log(LIBERATING_STRUCTURES_ACTIONS.INVITE_ACCEPTED, { structureId: s.id, source });
    setDrafts(null);
    // The list goes: focus moves to the question's Copy button.
    copyRef.current?.focus();
  };

  return (
    <div role="group" aria-labelledby={headingId} className="space-y-3">
      <p id={headingId} className="text-xs font-semibold uppercase tracking-wider text-sub">
        The question to ask
      </p>
      <Field label="What's it for?">
        {(control) => (
          <Input
            {...control}
            value={goal}
            maxLength={LS_INVITE_GOAL_MAX}
            placeholder="e.g. Fewer late releases"
            onChange={(e) => setGoal(e.target.value)}
          />
        )}
      </Field>
      <Field label="About the group" hint={LS_INVITE_NOT_SAVED}>
        {(control) => (
          <Textarea
            {...control}
            rows={2}
            value={context}
            maxLength={LS_INVITE_CONTEXT_MAX}
            placeholder="e.g. New team, half remote"
            onChange={(e) => setContext(e.target.value)}
          />
        )}
      </Field>

      <Balloon tone="accent2">
        <blockquote className="min-w-0 break-words text-sm font-medium text-text">
          {shown}
        </blockquote>
      </Balloon>
      <div className="flex flex-wrap items-start gap-2">
        <CopyButton
          ref={copyRef}
          text={shown}
          label="Copy the question"
          announcement="Copied the question"
        />
        <div ref={askRef} className="min-w-0">
          <AiButton
            task={lsInviteTask}
            input={input}
            label={INVITE_ASK_LABEL}
            fallbackLabel={INVITE_FALLBACK_LABEL}
            disabledReason={goal.trim() ? null : INVITE_NEEDS_GOAL}
            onResult={(data, meta) =>
              setDrafts({
                invitations: data.invitations,
                ...(data.tip ? { tip: data.tip } : {}),
                source: meta.source,
                card: inviteFrom(s, goal),
              })
            }
          />
        </div>
      </div>
      {/* Said only while the button sends to the AI service (or may, while
          that is still being worked out): without AI nothing leaves. */}
      {sends && <p className="text-xs text-sub">{LS_INVITE_AI_SENDS}</p>}

      {drafts && (
        <div className="space-y-2">
          <AiSuggestions
            items={drafts.invitations}
            source={drafts.source}
            title="Ways to ask it"
            acceptLabel="Use"
            // Alternatives to one another: one question at a time, no "Use all".
            pickOne
            onAccept={(text) => take(text, drafts.source, drafts.card)}
            onDismiss={() => setDrafts(null)}
            returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
          />
          {drafts.tip && <p className="text-xs text-sub">Tip: {drafts.tip}</p>}
        </div>
      )}
    </div>
  );
}
