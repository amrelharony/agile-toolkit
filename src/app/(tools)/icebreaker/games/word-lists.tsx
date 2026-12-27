"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AiSource } from "@/lib/ai/task-types";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  ICEBREAKER_GAME_LIMITS as L,
  cleanGameLine,
  planAddLines,
  planBingoWords,
  withBingoList,
  withoutBingoList,
  withoutLines,
  type IcebreakerBingoList,
  type IcebreakerGamesState,
  type IcebreakerDrawWord,
  type SkipReason,
} from "@/lib/icebreaker/games-state";
import { readIcebreakerGames, updateIcebreakerGames } from "@/lib/icebreaker/games-store";
import { lineKey } from "@/lib/quiz/bank";
import type { Validation } from "@/lib/utils/form";
import { undoable } from "@/lib/utils/undoable";
import { undoNote } from "@/lib/utils/undo-note";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { AskAmrWords, type WordsAddResult } from "./ask-amr-words";
import { useGameLists } from "./game-lists";
import { SavedLine } from "./parts";

/** The team's list of words to draw, as the page names it. */
export const OWN_DRAW_LIST = "Our drawing words";

/** Lines typed one per line, empties dropped. */
export const splitLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** Why a word stayed out of a list, in a sentence (bingo words and words to draw share a cap). */
function skippedText(why: SkipReason, listName: string): string {
  switch (why) {
    case "too long":
      return `Keep each word to ${Math.min(L.drawWord, L.bingoWord)} characters.`;
    case "already in the list":
      return `That word is already in ${listName}.`;
    case "full":
      return `${listName} is full. Remove a word first.`;
    default:
      return "Write the word.";
  }
}

/** The indexes of `lines` a plan skipped (it reports each by its flattened text). */
function skippedIndexes(lines: readonly string[], skipped: readonly { line: string }[]): number[] {
  const flat = new Set(skipped.map((s) => s.line));
  return lines
    .map((l, i) => (flat.has(l.replace(/\s+/g, " ").trim()) ? i : -1))
    .filter((i) => i >= 0);
}

/** Focus the control `key` names inside `root` once it renders. */
function useFocusKey(root: React.RefObject<HTMLElement>) {
  const [focusKey, setFocusKey] = useState<string | null>(null);
  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    root.current?.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
  }, [focusKey, root]);
  return setFocusKey;
}

/* ── Our drawing words ───────────────────────────────────────────────── */

/**
 * The team's own words to draw: typed one at a time, or suggested on a
 * theme (Ask Amr, or the built-in words without AI), each added through the
 * games store; each remove offers Undo.
 */
export function DrawWordList() {
  const { drawWords } = useGameLists();
  const { log } = useHistoryLogger("icebreaker");
  const rootRef = useRef<HTMLElement>(null);
  const focus = useFocusKey(rootRef);
  const [refusal, setRefusal] = useState<string | null>(null);

  const addWords = (lines: string[], via: AiSource | "typed"): WordsAddResult => {
    const plan = planAddLines(readIcebreakerGames(), "draw", lines);
    if ("refused" in plan)
      return { added: 0, refused: lines.map((_, i) => i), reason: plan.refused };
    updateIcebreakerGames(() => plan.next);
    log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "draw", count: plan.added, via });
    if (via !== "typed") {
      undoable({
        label: `Added ${plan.added === 1 ? "a word" : `${plan.added} words`} to ${OWN_DRAW_LIST}`,
        id: "ib-draw-add",
        apply: () => {},
        revert: () => updateIcebreakerGames((s) => withoutLines(s, "draw", plan.ids)),
      });
    }
    return {
      added: plan.added,
      refused: skippedIndexes(lines, plan.skipped),
      reason: plan.skipped[0] ? skippedText(plan.skipped[0].why, OWN_DRAW_LIST) : undefined,
    };
  };

  const remove = (row: IcebreakerDrawWord) => {
    const index = drawWords.findIndex((x) => x.id === row.id);
    const after = drawWords[index + 1] ?? drawWords[index - 1];
    undoable({
      label: `Removed “${row.text}” from ${OWN_DRAW_LIST}`,
      id: `ib-draw-remove-${row.id}`,
      apply: () => updateIcebreakerGames((s) => withoutLines(s, "draw", [row.id])),
      revert: () =>
        updateIcebreakerGames((s) => {
          if (s.drawWords.some((x) => x.id === row.id)) return s;
          const next = [...s.drawWords];
          next.splice(Math.min(index, next.length), 0, row);
          return { ...s, drawWords: next };
        }),
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "draw", count: 1 });
    focus(after ? `remove-${after.id}` : "add-draw");
  };

  const form = useItemForm<{ text: string }, { text: string }, "text">({
    initial: { text: "" },
    validate: (d): Validation<{ text: string }, "text"> => {
      const text = cleanGameLine(d.text, Infinity);
      if (!text) return { ok: false, errors: { text: "Write the word." } };
      if (text.length > L.drawWord) {
        return { ok: false, errors: { text: `Keep it to ${L.drawWord} characters.` } };
      }
      if (drawWords.some((x) => lineKey(x.text) === lineKey(text))) {
        return { ok: false, errors: { text: `That word is already in ${OWN_DRAW_LIST}.` } };
      }
      return { ok: true, values: { text } };
    },
    resetOnSave: false,
    onSave: ({ text }) => {
      const r = addWords([text], "typed");
      setRefusal(r.added === 0 ? (r.reason ?? null) : null);
      if (r.added > 0) form.reset();
    },
  });

  return (
    <section aria-labelledby="ib-draw-words" className="space-y-3" ref={rootRef}>
      <div className="space-y-1">
        <h3 id="ib-draw-words" className="text-base font-semibold text-text">
          {OWN_DRAW_LIST} ({drawWords.length} of {L.drawWords})
        </h3>
        <SavedLine />
      </div>
      {drawWords.length === 0 ? (
        <p className="text-sm text-sub">
          None yet. Add your own to draw beside the built-in words.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label={OWN_DRAW_LIST}>
          {drawWords.map((row) => (
            <li
              key={row.id}
              className="inline-flex min-w-0 items-center gap-1 rounded-full border border-border bg-card py-0.5 pl-3 pr-0.5 text-sm text-text"
            >
              <span className="min-w-0 break-words">{row.text}</span>
              <IconButton
                label={`Remove “${row.text}”`}
                tooltip={false}
                icon={<Trash2 className="h-4 w-4" />}
                data-focus-key={`remove-${row.id}`}
                onClick={() => remove(row)}
              />
            </li>
          ))}
        </ul>
      )}
      <ItemForm form={form} submitLabel="Add word" submitIcon={<Plus aria-hidden="true" />}>
        <Field label="Word to draw" error={form.errors.text}>
          {(props) => (
            <Input
              {...props}
              value={form.draft.text}
              maxLength={L.drawWord}
              placeholder="e.g. Rubber duck"
              autoComplete="off"
              data-focus-key="add-draw"
              onChange={(e) => form.update({ text: e.target.value })}
            />
          )}
        </Field>
      </ItemForm>
      {refusal && <p className="text-sm text-danger">{refusal}</p>}
      <AskAmrWords
        purpose="draw"
        list={drawWords.map((x) => x.text)}
        listName={OWN_DRAW_LIST}
        onAdd={(words, via) => addWords(words, via)}
      />
    </section>
  );
}

/* ── Our bingo lists ─────────────────────────────────────────────────── */

const NEW_LIST = "new";

/** Said when suggestions would go to a new list that has no name yet. */
export const NO_LIST_FOR_SUGGESTIONS = "Type a theme to name the new list, or pick a list.";

/** A new list's name from a theme: one line, sentence case, cut to the cap. */
export function listNameFromTheme(theme: string): string {
  const t = cleanGameLine(theme, L.bingoName);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

interface NewListDraft {
  name: string;
  words: string;
}

/**
 * The team's own bingo lists (up to 10, each 9 to 40 words): a new list
 * typed one word a line, a list's words edited the same way, a list
 * removed, or words suggested on a theme into a list. Every change goes
 * through the games store; a remove or an edit offers Undo.
 */
export function BingoLists() {
  const { bingoLists } = useGameLists();
  const { log } = useHistoryLogger("icebreaker");
  const rootRef = useRef<HTMLElement>(null);
  const focus = useFocusKey(rootRef);
  const [editing, setEditing] = useState<{ id: string; text: string; error?: string } | null>(null);
  const [targetId, setTargetId] = useState<string>(NEW_LIST);
  const [aiTheme, setAiTheme] = useState("");
  const target = bingoLists.find((x) => x.id === targetId) ?? null;
  // Where suggestions go: the list picked, or one already named after the theme.
  const aiList =
    target ?? bingoLists.find((x) => lineKey(x.name) === lineKey(listNameFromTheme(aiTheme)));

  const logChange = (added: number, removed: number) => {
    if (added > 0) {
      log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "bingo", count: added, via: "typed" });
    }
    if (removed > 0) log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "bingo", count: removed });
  };

  const newList = useItemForm<NewListDraft, { name: string; words: string[] }, keyof NewListDraft>({
    initial: { name: "", words: "" },
    validate: (d) => {
      const plan = planBingoWords(readIcebreakerGames(), { name: d.name }, splitLines(d.words));
      if (!("refused" in plan)) {
        return { ok: true, values: { name: d.name, words: splitLines(d.words) } };
      }
      return { ok: false, errors: { [plan.field]: plan.refused } };
    },
    onSave: ({ name, words }) => {
      const plan = planBingoWords(readIcebreakerGames(), { name }, words);
      if ("refused" in plan) return;
      updateIcebreakerGames(() => plan.next);
      logChange(plan.added, 0);
      setTargetId(plan.listId);
    },
  });

  /**
   * The Undo of a change to a list's words (`saved` is what it wrote, `was`
   * the list before, null when it started the list): words added since stay,
   * and a list deleted since stays deleted. When too few would be left for a
   * bingo card, or more than a list holds, the list stays as it is: a shorter
   * one can't be kept, and a longer one loses its last words.
   */
  const takeWordsBack = (
    saved: IcebreakerGamesState,
    was: IcebreakerBingoList | null,
    listId: string,
    index: number
  ) => {
    const now = readIcebreakerGames().bingoLists.find((x) => x.id === listId);
    const wrote = saved.bingoLists.find((x) => x.id === listId);
    if (!now || !wrote) return;
    const back = putBackDoc(now, was ?? { ...wrote, words: [] }, wrote);
    if (back.words.length === 0) {
      updateIcebreakerGames((s) => withoutBingoList(s, listId));
    } else if (back.words.length < L.bingoWordsMin || back.words.length > L.bingoWords) {
      undoNote(`Not undone: “${now.name}” has changed since.`);
    } else {
      updateIcebreakerGames((s) =>
        withBingoList(s, back, was ? index : s.bingoLists.findIndex((x) => x.id === listId))
      );
    }
  };

  const saveEdit = () => {
    if (!editing) return;
    const before = readIcebreakerGames();
    const index = before.bingoLists.findIndex((x) => x.id === editing.id);
    const was = before.bingoLists[index];
    const plan = planBingoWords(before, { id: editing.id }, splitLines(editing.text));
    if ("refused" in plan) {
      setEditing({ ...editing, error: plan.refused });
      return;
    }
    if (was && plan.added + plan.removed > 0) {
      undoable({
        label: `Changed the words of ${was.name}`,
        id: `ib-bingo-edit-${was.id}`,
        apply: () => updateIcebreakerGames(() => plan.next),
        revert: () => takeWordsBack(plan.next, was, was.id, index),
      });
      logChange(plan.added, plan.removed);
    }
    setEditing(null);
    focus(`edit-${editing.id}`);
  };

  const remove = (list: IcebreakerBingoList) => {
    const index = bingoLists.findIndex((x) => x.id === list.id);
    const after = bingoLists[index + 1] ?? bingoLists[index - 1];
    undoable({
      label: `Removed the bingo list ${list.name}`,
      id: `ib-bingo-remove-${list.id}`,
      apply: () => updateIcebreakerGames((s) => withoutBingoList(s, list.id)),
      revert: () => updateIcebreakerGames((s) => withBingoList(s, list, index)),
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "bingo", count: list.words.length });
    if (editing?.id === list.id) setEditing(null);
    focus(after ? `remove-${after.id}` : "new-list");
  };

  const addSuggested = (words: string[], via: AiSource): WordsAddResult => {
    const state = readIcebreakerGames();
    const themeName = listNameFromTheme(aiTheme);
    const all = words.map((_, i) => i);
    // The list picked, or one already named after the theme (the words then go into it).
    const existing = target
      ? state.bingoLists.find((x) => x.id === target.id)
      : state.bingoLists.find((x) => lineKey(x.name) === lineKey(themeName));
    // No list and no name: never let the store fall back to "the only list".
    if (!existing && !themeName) {
      return { added: 0, refused: all, reason: NO_LIST_FOR_SUGGESTIONS };
    }
    const name = existing?.name ?? themeName;
    if (!existing && words.length < L.bingoWordsMin) {
      return {
        added: 0,
        refused: all,
        reason: `A new list needs at least ${L.bingoWordsMin} words, so add them all at once with Add all.`,
      };
    }
    const plan = planAddLines(state, "bingo", words, { listName: name });
    if ("refused" in plan) return { added: 0, refused: all, reason: plan.refused };
    // Undo puts back the list the plan really wrote to, as it was, or
    // removes it when the plan started it.
    const listId = plan.bingoListId!;
    const index = state.bingoLists.findIndex((x) => x.id === listId);
    const before = index >= 0 ? state.bingoLists[index] : null;
    const written = plan.next.bingoLists.find((x) => x.id === listId)?.name ?? name;
    undoable({
      label: `Added ${plan.added === 1 ? "a word" : `${plan.added} words`} to ${written}`,
      id: `ib-bingo-add-${listId}`,
      apply: () => updateIcebreakerGames(() => plan.next),
      revert: () => takeWordsBack(plan.next, before, listId, index),
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "bingo", count: plan.added, via });
    setTargetId(listId);
    return {
      added: plan.added,
      refused: skippedIndexes(words, plan.skipped),
      reason: plan.skipped[0] ? skippedText(plan.skipped[0].why, written) : undefined,
    };
  };

  return (
    <section aria-labelledby="ib-bingo-lists" className="space-y-4" ref={rootRef}>
      <div className="space-y-1">
        <h3 id="ib-bingo-lists" className="text-base font-semibold text-text">
          Our bingo lists ({bingoLists.length} of {L.bingoLists})
        </h3>
        <SavedLine />
      </div>
      {bingoLists.length === 0 ? (
        <p className="text-sm text-sub">
          None yet. Add your own to play beside the built-in lists.
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Our bingo lists">
          {bingoLists.map((list) => (
            <li key={list.id} className="space-y-2 rounded-md border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="min-w-0 flex-1 break-words text-sm font-semibold text-text">
                  {list.name}{" "}
                  <span className="font-normal text-sub">({list.words.length} words)</span>
                </h4>
                {editing?.id !== list.id && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1"
                    aria-label={`Edit the words of ${list.name}`}
                    data-focus-key={`edit-${list.id}`}
                    onClick={() => setEditing({ id: list.id, text: list.words.join("\n") })}
                  >
                    <Pencil aria-hidden="true" />
                    Edit words
                  </Button>
                )}
                <IconButton
                  label={`Remove ${list.name}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  data-focus-key={`remove-${list.id}`}
                  onClick={() => remove(list)}
                />
              </div>
              {editing?.id === list.id ? (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                >
                  <Field
                    label={`The words of ${list.name}, one per line`}
                    hint={`${L.bingoWordsMin} to ${L.bingoWords} words, each up to ${L.bingoWord} characters.`}
                    error={editing.error}
                  >
                    {(props) => (
                      <Textarea
                        {...props}
                        rows={8}
                        autoFocus
                        value={editing.text}
                        onChange={(e) => setEditing({ id: list.id, text: e.target.value })}
                      />
                    )}
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" size="sm">
                      Save words
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(null);
                        focus(`edit-${list.id}`);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="min-w-0 break-words text-sm text-sub">{list.words.join(" · ")}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      <ItemForm form={newList} submitLabel="Add list" submitIcon={<Plus aria-hidden="true" />}>
        <Field label="New list's name" error={newList.errors.name}>
          {(props) => (
            <Input
              {...props}
              value={newList.draft.name}
              maxLength={L.bingoName}
              placeholder="e.g. Sprint review"
              autoComplete="off"
              data-focus-key="new-list"
              onChange={(e) => newList.update({ name: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Its words, one per line"
          hint={`${L.bingoWordsMin} to ${L.bingoWords} words, each up to ${L.bingoWord} characters.`}
          error={newList.errors.words}
        >
          {(props) => (
            <Textarea
              {...props}
              rows={6}
              value={newList.draft.words}
              onChange={(e) => newList.update({ words: e.target.value })}
            />
          )}
        </Field>
      </ItemForm>

      <AskAmrWords
        purpose="bingo"
        list={aiList?.words ?? []}
        listName={aiList?.name ?? (listNameFromTheme(aiTheme) || "a new list")}
        onAdd={addSuggested}
        onThemeChange={setAiTheme}
      >
        <label className="flex min-w-0 flex-col gap-1 text-sm text-text">
          <span>Add suggestions to</span>
          <select
            className="h-10 min-w-0 max-w-full rounded-md border border-border bg-card px-2 text-sm text-text pointer-coarse:h-11"
            value={target ? target.id : NEW_LIST}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {bingoLists.map((l) => (
              <option key={l.id} value={l.id} dir="auto">
                {l.name}
              </option>
            ))}
            {/* Short enough to show whole in the box at 375 px. */}
            <option value={NEW_LIST}>New list from the theme</option>
          </select>
        </label>
      </AskAmrWords>
    </section>
  );
}
