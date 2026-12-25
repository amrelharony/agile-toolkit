"use client";

/**
 * One prompt list, as a panel inside its tab: the user manual's prompts,
 * the personal map's branches or the game's fact prompts. Add, edit, move
 * up and down, and remove with Undo; "Use the starter list" puts the
 * defaults back, with Undo. "Ask Amr for prompts" (or "Suggest without AI")
 * offers more: nothing is added until it's accepted, each accept goes
 * through the settings store with its own Undo, and a full list keeps the
 * ones it can't take. The AI line beside the button shows only while the
 * button will send.
 *
 * Every write goes through `updateKnowSettings` (clean in, clean out), and
 * `onLog` records `prompts_changed` with the part, the list's size after
 * the change and where the prompts came from, never their words.
 */

import { useEffect, useId, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { ArrowDown, ArrowUp, ListPlus, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import {
  knowPromptsInput,
  knowPromptsTask,
  type KnowPromptsAiOutput,
} from "@/lib/ai/tasks/know-each-other.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { KNOW_PART_HEADINGS, partInSentence } from "@/lib/know-each-other/credit";
import { newKnowHeadId } from "@/lib/know-each-other/ids";
import {
  promptLine,
  starterPrompts,
  type KnowPromptLine,
  type KnowPromptPart,
} from "@/lib/know-each-other/prompts";
import {
  PROMPT_NOUN,
  addPrompts,
  inPromptList,
  listFullText,
  promptListMax,
  promptsOf,
  restorePromptProblem,
  skippedPromptsText,
  validatePrompt,
  withPrompts,
  type PromptDraft,
} from "@/lib/know-each-other/state";
import { knowSettings, updateKnowSettings } from "@/lib/know-each-other/store";
import { KNOW_PROMPTS_AI_SENDS } from "@/lib/site/know-disclosure";
import { KNOW_MAX } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { putBackList } from "@/lib/utils/put-back-list";
import { keptNote } from "@/lib/utils/undo-note";

const TITLE: Record<KnowPromptPart, string> = {
  manual: "Prompts",
  map: "Branches",
  facts: "Fact prompts",
};

const INTRO: Record<KnowPromptPart, string> = {
  manual: `What everyone's ${partInSentence(KNOW_PART_HEADINGS.manual)} asks. Every prompt is optional to answer.`,
  map: `The branches every ${partInSentence(KNOW_PART_HEADINGS.map)} starts with. People can add their own.`,
  facts: "What a fact for the game can be about.",
};

/** Where changed prompts came from, for history. */
type PromptSource = "ai" | "starter" | "typed";

/** Write a part's list; false when the settings couldn't be written. */
function writeList(part: KnowPromptPart, fn: (list: KnowPromptLine[]) => KnowPromptLine[]) {
  return updateKnowSettings((s) => withPrompts(s, part, fn(promptsOf(s, part))));
}

export function PromptsPanel({
  part,
  list,
  onLog,
}: {
  part: KnowPromptPart;
  /** The part's list as the store holds it now. */
  list: readonly KnowPromptLine[];
  onLog: (action: string, payload: Record<string, unknown>) => void;
}) {
  const ai = useToolAi(knowPromptsTask);
  const themeId = useId();
  const [theme, setTheme] = useState("");
  const [found, setFound] = useState<{
    items: KnowPromptsAiOutput["items"];
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  /** Where focus goes after the next render: a row's Edit button, or the add form. */
  const focusNext = useRef<{ id: string | null } | null>(null);
  const max = promptListMax(part);
  const full = list.length >= max;
  const noun = PROMPT_NOUN[part];

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    const panel = panelRef.current;
    const target = want.id
      ? panel?.querySelector<HTMLElement>(`[data-prompt-edit="${want.id}"]`)
      : panel?.querySelector<HTMLElement>("[data-prompt-add] input");
    target?.focus();
  });

  /** Log the change with the list's size as the store now holds it. */
  const logged = (source: PromptSource) =>
    onLog(KNOW_EACH_OTHER_ACTIONS.PROMPTS_CHANGED, {
      part,
      count: promptsOf(knowSettings(), part).length,
      source,
    });

  const add = useItemForm<PromptDraft, PromptDraft, keyof PromptDraft>({
    initial: { label: "", text: "" },
    validate: (d) => validatePrompt(d, list, part),
    onSave: (values) => {
      const line = { id: newKnowHeadId(), ...values };
      undoable({
        id: `know-prompt-add-${line.id}`,
        label: `Added “${line.label}”`,
        apply: () => writeList(part, (l) => [...l, line]),
        revert: () => writeList(part, (l) => l.filter((x) => x.id !== line.id)),
      });
      logged("typed");
    },
  });

  const remove = (line: KnowPromptLine, at: number) => {
    // Where it stood when removed, as the store held the list then.
    let index = at;
    undoable({
      id: `know-prompt-remove-${line.id}-${nanoid(6)}`,
      label: `Removed “${line.label}”`,
      description: "Answers to it stay with their people, under this label.",
      apply: () =>
        writeList(part, (l) => {
          const i = l.findIndex((x) => x.id === line.id);
          if (i >= 0) index = i;
          return l.filter((x) => x.id !== line.id);
        }),
      // Back at its place, unless the list is full again or has its label
      // again: putting it back then would drop the newer prompt, so say why.
      revert: () => {
        let refused: string | null = null;
        updateKnowSettings((s) => {
          const l = promptsOf(s, part);
          if (l.some((x) => x.id === line.id)) return null;
          refused = restorePromptProblem(l, line, part);
          if (refused) return null;
          const next = [...l];
          next.splice(Math.min(index, next.length), 0, line);
          return withPrompts(s, part, next);
        });
        setNote(refused);
      },
    });
    logged("typed");
    // The row is gone: on to the one that took its place, the one before, or the add form.
    const next = list[at + 1] ?? list[at - 1];
    focusNext.current = { id: next?.id ?? null };
  };

  const move = (at: number, by: -1 | 1) => {
    const to = at + by;
    if (to < 0 || to >= list.length) return;
    writeList(part, (l) => {
      const next = [...l];
      const [line] = next.splice(at, 1);
      next.splice(to, 0, line);
      return next;
    });
    logged("typed");
  };

  const putStarter = () => {
    const before = list.map((l) => ({ ...l }));
    const starters = starterPrompts(part).map(promptLine);
    undoable({
      id: `know-prompt-starter-${part}-${nanoid(6)}`,
      label: `Put back the starter ${noun.many}`,
      apply: () => writeList(part, () => starters),
      // A line added or edited since stays, with the old lines back around it.
      revert: () =>
        writeList(part, (l) =>
          putBackList(l, before, starters, (x) => x.id, keptNote(`the ${noun.many}`))
        ),
    });
    logged("starter");
  };

  /** Accept suggestions: those that fit go in, with one Undo; returns the indexes that didn't. */
  const accept = (items: readonly { label: string; text: string }[], source: AiSource) => {
    const result = addPrompts(list, items, part, newKnowHeadId);
    const { added, skippedAt } = result;
    if (added.length > 0) {
      const ids = new Set(added.map((a) => a.id));
      undoable({
        id: `know-prompt-accept-${nanoid(6)}`,
        label:
          added.length === 1 ? `Added “${added[0].label}”` : `Added ${added.length} ${noun.many}`,
        apply: () => writeList(part, (l) => [...l, ...added]),
        revert: () => writeList(part, (l) => l.filter((x) => !ids.has(x.id))),
      });
      // A suggestion without AI comes from the tool's own bank of starters.
      logged(source === "ai" ? "ai" : "starter");
    }
    setNote(skippedPromptsText(part, result));
    return skippedAt;
  };

  const shown = found ? found.items.filter((i) => !inPromptList(list, i)) : [];

  return (
    <SectionCard
      title={TITLE[part]}
      titleSuffix={`${list.length} of ${max}`}
      icon={ListPlus}
      contentClassName="space-y-4"
    >
      <div ref={panelRef} className="space-y-4">
        <p className="text-sm text-sub">{INTRO[part]}</p>
        {list.length === 0 ? (
          <p className="text-sm text-sub">
            No {noun.many} in this list. Add one, or use the starter list.
          </p>
        ) : (
          <ol aria-label={TITLE[part]} className="space-y-2">
            {list.map((line, at) =>
              editing === line.id ? (
                <li key={line.id} className="rounded-md border border-accent bg-surface p-2.5">
                  <EditPrompt
                    line={line}
                    list={list}
                    part={part}
                    onDone={(values) => {
                      if (values) {
                        writeList(part, (l) =>
                          l.map((x) => (x.id === line.id ? { ...x, ...values } : x))
                        );
                        logged("typed");
                      }
                      setEditing(null);
                      focusNext.current = { id: line.id };
                    }}
                  />
                </li>
              ) : (
                <li
                  key={line.id}
                  className="flex flex-col gap-2 rounded-md border border-border bg-surface p-2.5 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-text">{line.label}</p>
                    <p className="break-words text-xs text-sub">{line.text}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 sm:shrink-0">
                    <IconButton
                      label={`Edit ${line.label}`}
                      icon={<Pencil className="h-4 w-4" />}
                      data-prompt-edit={line.id}
                      onClick={() => setEditing(line.id)}
                    />
                    <IconButton
                      label={`Move ${line.label} up`}
                      icon={<ArrowUp className="h-4 w-4" />}
                      disabled={at === 0}
                      onClick={() => move(at, -1)}
                    />
                    <IconButton
                      label={`Move ${line.label} down`}
                      icon={<ArrowDown className="h-4 w-4" />}
                      disabled={at === list.length - 1}
                      onClick={() => move(at, 1)}
                    />
                    <IconButton
                      label={`Remove ${line.label}`}
                      icon={<Trash2 className="h-4 w-4" />}
                      variant="danger-ghost"
                      onClick={() => remove(line, at)}
                    />
                  </div>
                </li>
              )
            )}
          </ol>
        )}

        <div data-prompt-add>
          {/* "to the list": the Personal maps tab also has a person's own Add branch. */}
          <ItemForm form={add} submitLabel={`Add ${noun.one} to the list`}>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <Field label={`New ${noun.one}: label`} error={add.errors.label} className="min-w-0">
                {(props) => (
                  <Input
                    {...props}
                    value={add.draft.label}
                    maxLength={KNOW_MAX.promptLabel}
                    placeholder="e.g. Focus time"
                    onChange={(e) => add.update({ label: e.target.value })}
                  />
                )}
              </Field>
              <Field
                label={`New ${noun.one}: question`}
                error={add.errors.text}
                className="min-w-0"
              >
                {(props) => (
                  <Input
                    {...props}
                    value={add.draft.text}
                    maxLength={KNOW_MAX.promptText}
                    placeholder="e.g. When do you want quiet?"
                    onChange={(e) => add.update({ text: e.target.value })}
                  />
                )}
              </Field>
            </div>
          </ItemForm>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={putStarter}>
            <RotateCcw aria-hidden="true" />
            Use the starter list
          </Button>
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <label htmlFor={themeId} className="block text-sm text-text">
            Theme (optional)
          </label>
          <Input
            id={themeId}
            value={theme}
            maxLength={60}
            placeholder="e.g. remote team"
            onChange={(e) => setTheme(e.target.value)}
            className="min-w-0 sm:max-w-sm"
          />
          <div ref={askRef}>
            <AiButton
              task={knowPromptsTask}
              input={() => knowPromptsInput(part, theme, list, max - list.length)}
              onResult={(data, meta) => {
                setNote(null);
                setFound({ items: data.items, source: meta.source });
              }}
              label="Ask Amr for prompts"
              fallbackLabel="Suggest without AI"
              disabledReason={full ? listFullText(part) : null}
            />
          </div>
          {/* Said only while the button sends to the AI service (or may, while that's
              still being worked out): without AI nothing leaves this browser. */}
          {(ai.available || ai.reason === "loading") && (
            <p className="text-xs text-sub">{KNOW_PROMPTS_AI_SENDS}</p>
          )}
        </div>
        {found &&
          (shown.length > 0 ? (
            <AiSuggestions
              items={shown}
              itemKey={(i) => `${i.label}\u0000${i.text}`}
              source={found.source}
              title={`Suggested ${noun.many}`}
              render={(i) => ({ title: i.text, detail: i.label })}
              onAccept={(i) => accept([i], found.source).length === 0}
              onAcceptAll={(items) => accept(items, found.source)}
              onDismiss={() => {
                setFound(null);
                setNote(null);
              }}
              returnFocus={() => askRef.current?.querySelector<HTMLButtonElement>("button")}
            />
          ) : (
            <p className="text-sm text-sub">Nothing new to suggest: the list already has these.</p>
          ))}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

function EditPrompt({
  line,
  list,
  part,
  onDone,
}: {
  line: KnowPromptLine;
  list: readonly KnowPromptLine[];
  part: KnowPromptPart;
  onDone: (values: PromptDraft | null) => void;
}) {
  const form = useItemForm<PromptDraft, PromptDraft, keyof PromptDraft>({
    initial: { label: line.label, text: line.text },
    validate: (d) => validatePrompt(d, list, part, line.id),
    onSave: (values) => onDone(values),
    resetOnSave: false,
  });
  // Opened from this row's Edit: start in its label.
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [form.formRef]);
  return (
    <ItemForm form={form} submitLabel="Save" onCancel={() => onDone(null)}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Field label={`Label of ${line.label}`} error={form.errors.label} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={form.draft.label}
              maxLength={KNOW_MAX.promptLabel}
              onChange={(e) => form.update({ label: e.target.value })}
            />
          )}
        </Field>
        <Field label={`Question of ${line.label}`} error={form.errors.text} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={form.draft.text}
              maxLength={KNOW_MAX.promptText}
              onChange={(e) => form.update({ text: e.target.value })}
            />
          )}
        </Field>
      </div>
    </ItemForm>
  );
}
