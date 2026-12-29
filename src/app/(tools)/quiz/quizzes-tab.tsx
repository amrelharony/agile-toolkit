"use client";

/**
 * My quizzes: the person's quizzes (Quiz's own; another tool's never show),
 * "New quiz", and the one shown with its title, about text, "Edit quiz",
 * "Delete quiz" (with Undo; the page asks first while a live quiz plays
 * it), its export and its questions. With none yet,
 * the empty state offers a new quiz or the example.
 */

import { useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { ListChecks, PencilLine, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { SET_OWN, SET_OWN_CHECK } from "@/lib/ink/drawings/options/quiz";
import { AMR_QUIZ_LOBBY } from "@/lib/mascot/pictures/quiz-lobby";
import { plural } from "@/lib/quiz-tool/format";
import type { QuizValues } from "@/lib/quiz-tool/form";
import { readyLine, toCheckCount } from "@/lib/quiz-tool/pick";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank } from "@/lib/stores/workspace-types";
import { editedOver } from "@/lib/utils/edited-over";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { quizToMarkdown } from "./markdown";
import { QuizForm } from "./quiz-form";
import { QuizView } from "./quiz-view";
import { nowIso, restoreQuiz, writeQuiz } from "./store";
import { ListBeside } from "@/components/shared/list-beside";

const ws = () => useWorkspaceStore.getState();

const shortText = (s: string, max = 40) =>
  s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;

/** A file name's part from a title: "Our DoD!" → "our-dod". */
export function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "quiz";
}

export function QuizzesTab({
  quizzes,
  selectedId,
  onSelect,
  onLoadExample,
  logFor,
  confirmRemove = (_id, go) => go(),
}: {
  quizzes: readonly QuizBank[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onLoadExample: () => void;
  /** A logger for one quiz: it skips the example's changes. */
  logFor: (quizId: string) => (action: string, payload: Record<string, unknown>) => void;
  /**
   * Before a quiz is deleted: `go` deletes it. The page asks first when a
   * live quiz room plays it, and ends the room before going on.
   */
  confirmRemove?: (quizId: string, go: () => void) => void;
}) {
  const announce = useAnnounce();
  const [creating, setCreating] = useState(false);
  /** The quiz in the edit form. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const headingRef = useRef<HTMLSpanElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<"heading" | "new" | "form" | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const selected = quizzes.find((b) => b.id === selectedId) ?? quizzes[0] ?? null;
  // Another tab may delete the quiz being edited: the form goes with it.
  const editingQuiz = editingId !== null && editingId === selected?.id;
  // Pin what shows: a quiz Amr or another tab adds lands first in the list,
  // and the one shown stays put.
  useEffect(() => {
    if (selected && selected.id !== selectedId) onSelect(selected.id);
  }, [selected, selectedId, onSelect]);

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    if (want === "heading") headingRef.current?.focus();
    else if (want === "new") newRef.current?.focus();
    else formRef.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  });

  const create = (values: QuizValues) => {
    const at = nowIso();
    const bank: QuizBank = {
      id: `quiz_${nanoid(8)}`,
      toolId: "quiz",
      title: values.title,
      ...(values.about ? { about: values.about } : {}),
      questions: [],
      createdAt: at,
      updatedAt: at,
    };
    ws().upsertQuizBank(bank);
    logFor(bank.id)(QUIZ_ACTIONS.QUIZ_CREATED, { quizId: bank.id });
    setCreating(false);
    onSelect(bank.id);
    focus.current = "heading";
    announce(`Made the quiz “${shortText(bank.title)}”.`);
  };

  /** `bank` is the quiz as the form last read it: only what differs from it is written. */
  const saveQuiz = (bank: QuizBank, values: QuizValues) => {
    const w = writeQuiz(bank.id, (cur, at) => ({
      ...editedOver<QuizBank>(cur, bank, { ...bank, title: values.title, about: values.about }),
      updatedAt: at,
    }));
    if (!w.ok) return;
    setEditingId(null);
    focus.current = "heading";
    logFor(bank.id)(QUIZ_ACTIONS.QUIZ_UPDATED, { quizId: bank.id });
  };

  const remove = (bank: QuizBank) => confirmRemove(bank.id, () => removeNow(bank));

  const removeNow = (bank: QuizBank) => {
    const at = quizzes.findIndex((b) => b.id === bank.id);
    const neighbour = quizzes[at + 1] ?? quizzes[at - 1] ?? null;
    const saved = bank;
    undoable({
      label: `Deleted “${shortText(bank.title)}”`,
      id: `quiz-removed-${bank.id}`,
      apply: () => {
        ws().removeQuizBank(bank.id);
        logFor(bank.id)(QUIZ_ACTIONS.QUIZ_REMOVED, { quizId: bank.id });
      },
      revert: () => {
        if (!(ws().quizBanks ?? []).some((b) => b.id === bank.id)) restoreQuiz(saved);
        onSelect(bank.id);
      },
    });
    setEditingId(null);
    onSelect(neighbour?.id ?? null);
    focus.current = neighbour ? "heading" : "new";
  };

  const newButton = (
    <Button
      ref={newRef}
      type="button"
      variant="outline"
      size="sm"
      className="w-full gap-1.5"
      onClick={() => {
        setCreating(true);
        focus.current = "form";
      }}
    >
      <Plus aria-hidden="true" />
      New quiz
    </Button>
  );

  const form = creating && (
    <div ref={formRef} className="min-w-0 rounded-lg border border-border bg-card p-3">
      <h2 className="mb-2 text-base font-semibold text-text">New quiz</h2>
      <QuizForm
        submitLabel="Make the quiz"
        onSave={create}
        onCancel={() => {
          setCreating(false);
          focus.current = "new";
        }}
      />
    </div>
  );

  if (quizzes.length === 0) {
    return (
      <div className="min-w-0 space-y-4">
        <EmptyState
          picture={AMR_QUIZ_LOBBY}
          icon={ListChecks}
          action={
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {!creating && (
                <Button
                  ref={newRef}
                  type="button"
                  variant="toolkit"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setCreating(true);
                    focus.current = "form";
                  }}
                >
                  <Plus aria-hidden="true" />
                  New quiz
                </Button>
              )}
              <LoadExampleButton onLoad={onLoadExample} />
            </div>
          }
        >
          No quizzes yet. Write your own, copy from a built-in set, or load an example.
        </EmptyState>
        {form}
      </div>
    );
  }

  return (
    <ListBeside>
      <nav aria-label="My quizzes" className="min-w-0 space-y-2">
        <ul className="space-y-1.5">
          {quizzes.map((b) => {
            const current = selected?.id === b.id;
            const check = toCheckCount(b);
            return (
              <li key={b.id}>
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  onClick={() => {
                    setCreating(false);
                    setEditingId(null);
                    onSelect(b.id);
                    focus.current = "heading";
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11",
                    current
                      ? "border-accent bg-accent/10"
                      : "border-border bg-card hover:border-accent/40"
                  )}
                >
                  <InkArt
                    drawing={check > 0 ? SET_OWN_CHECK : SET_OWN}
                    still
                    className="h-9 w-9 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium text-text">
                      {b.title}
                    </span>
                    <span className="block text-xs text-sub">
                      {plural(b.questions.length, "question")}
                      {check > 0 ? ` · ${check} to check` : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!creating && newButton}
      </nav>
      <div className="min-w-0 space-y-4">
        {form}
        {selected && (
          <section aria-labelledby={`${selected.id}-heading`} className="min-w-0 space-y-3">
            <h2
              id={`${selected.id}-heading`}
              className="flex items-start gap-2 text-lg font-semibold text-text"
            >
              <span className="mt-1 inline-flex shrink-0">
                <HeadingIcon icon={ListChecks} seed={selected.id} className="h-5 w-5" />
              </span>
              <span
                ref={headingRef}
                tabIndex={-1}
                className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {selected.title}
              </span>
            </h2>
            {editingQuiz ? (
              <div ref={formRef} className="min-w-0 rounded-lg border border-border bg-card p-3">
                <QuizForm
                  initial={{ title: selected.title, about: selected.about ?? "" }}
                  submitLabel="Save quiz"
                  onSave={(values) => saveQuiz(selected, values)}
                  onCancel={() => {
                    setEditingId(null);
                    focus.current = "heading";
                  }}
                />
              </div>
            ) : (
              selected.about && <p className="break-words text-sm text-sub">{selected.about}</p>
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {!editingQuiz && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setEditingId(selected.id);
                    focus.current = "form";
                  }}
                >
                  <PencilLine aria-hidden="true" />
                  Edit quiz
                </Button>
              )}
              <Button
                type="button"
                variant="danger-ghost"
                size="sm"
                className="gap-1.5"
                onClick={() => remove(selected)}
              >
                <Trash2 aria-hidden="true" />
                Delete quiz
              </Button>
              <ExportButton
                filename={`quiz-${slugOf(selected.title)}`}
                markdown={quizToMarkdown(selected, { answers: true })}
                clipboardText={quizToMarkdown(selected, { answers: true })}
              />
            </div>
            {isExampleId(selected.id) && readyLine(selected) && (
              <p className="text-xs text-sub">
                The example holds one drafted question, to show the check.
              </p>
            )}
            <QuizView key={selected.id} bank={selected} log={logFor(selected.id)} />
          </section>
        )}
      </div>
    </ListBeside>
  );
}
