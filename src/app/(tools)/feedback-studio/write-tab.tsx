"use client";

/**
 * Feedback Studio's Write tab: pick a model (Situation, behaviour, impact;
 * COIN; a Feedback Wrap) and whether it is something to keep doing or to
 * change, say who it is for, fill in the boxes, read the checks under
 * them, reword it with Ask Amr (or Tidy without AI) and save it as a note.
 * The notes list below has Edit, Copy, Mark as given and Delete (with
 * Undo); a note's words stay in this tool's own store, and no verb reads
 * them back.
 *
 * The rewrite panel (and with it the AI kit) loads on first use. While the
 * page is presented, the boxes and notes hide behind one line.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Check, Pencil, Save, Trash2, X } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Balloon } from "@/components/ink/balloon";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { LoadExampleButton, isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { PersonPicker } from "@/components/team/person-picker";
import type { AiSource } from "@/lib/ai/task-types";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { getToolById } from "@/lib/constants/tools";
import { NOTES_FULL, newNoteId, planNote, validateNote } from "@/lib/feedback-studio/asks";
import { composeFeedback, feedbackChecks, noteWords } from "@/lib/feedback-studio/checks";
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_MODELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_MAX,
  FEEDBACK_WRAP_INDEPENDENT,
  type FeedbackKind,
  type FeedbackModel,
} from "@/lib/feedback-studio/models";
import { FEEDBACK_LIMITS, FEEDBACK_TOO_BIG, type FeedbackNote } from "@/lib/feedback-studio/state";
import { updateFeedbackStudio } from "@/lib/feedback-studio/store";
import { FEEDBACK_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import {
  FEEDBACK_NOTES_SAVED_OWNER,
  FEEDBACK_NOTES_SAVED_VISITOR,
  FEEDBACK_SETUP_LINES,
} from "@/lib/site/feedback-disclosure";
import type { TeamMember } from "@/lib/stores/workspace-types";
import { findRosterMember } from "@/lib/team/names";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { savedDay, todayLocalISO } from "@/lib/utils/formatters";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { KIND_ART, MODEL_ART } from "./feedback-art";
import { Chip, Panel } from "./fields";
import { dayLabel } from "./markdown";
import type { RewriteSuggestion } from "@/lib/feedback-studio/rewrite";
import { AMR_NOTES_IN } from "@/lib/mascot/pictures/notes-in";

const RewritePanel = dynamic(
  part(() => import("./rewrite-panel").then((m) => m.RewritePanel)),
  {
    loading: () => <p className="text-sm text-sub">Loading Ask Amr…</p>,
  }
);

/** The Undo toasts' ids, so these actions never merge with another's toast. */
export const WRITE_TOAST_IDS = {
  removed: "feedback-note-removed",
  used: "feedback-rewrite-used",
  usedAll: "feedback-rewrite-used-all",
} as const;

/** What the composer holds: a new note, or a saved one being edited. */
export interface Composer {
  editingId: string | null;
  model: FeedbackModel;
  kind: FeedbackKind;
  forText: string;
  /** Every part typed, by part id: the other models' too, until the note is saved. */
  parts: Record<string, string>;
}

const EMPTY_COMPOSER: Composer = {
  editingId: null,
  model: "sbi",
  kind: "change",
  forText: "",
  parts: {},
};

/** Whether the composer holds words no saved note has: a part, or who it's for. */
function hasUnsavedWords(c: Composer, notes: readonly FeedbackNote[]): boolean {
  const saved = c.editingId ? notes.find((n) => n.id === c.editingId) : undefined;
  const parts: Record<string, string | undefined> = saved?.parts ?? {};
  return (
    c.forText.trim() !== (saved?.for ?? "").trim() ||
    Array.from(new Set([...Object.keys(c.parts), ...Object.keys(parts)])).some(
      (id) => (c.parts[id] ?? "").trim() !== (parts[id] ?? "").trim()
    )
  );
}

const LINK_CLASS =
  "inline-flex items-center text-accent underline-offset-2 hover:underline pointer-coarse:min-h-11";

const WORDS_BACK = "What you were writing before is back.";

const short = (t: string, max = 40) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** Each note's name for its buttons ("the note for Lee"), unique on the page. */
export function noteNames(notes: readonly FeedbackNote[]): Map<string, string> {
  const day = (n: FeedbackNote) => (n.createdAt ? dayLabel(savedDay(n.createdAt)) : "");
  const base = (n: FeedbackNote) =>
    n.for
      ? `the note for ${short(n.for)}`
      : `the ${FEEDBACK_MODEL_DEFS[n.model].short} note from ${day(n)}`;
  const names = new Map(notes.map((n) => [n.id, base(n)]));
  const count = (m: Map<string, string>) => {
    const c = new Map<string, number>();
    m.forEach((v) => c.set(v, (c.get(v) ?? 0) + 1));
    return c;
  };
  let c = count(names);
  for (const n of notes) {
    if ((c.get(names.get(n.id)!) ?? 0) > 1 && n.for) {
      names.set(
        n.id,
        `the ${FEEDBACK_MODEL_DEFS[n.model].short} note for ${short(n.for)} from ${day(n)}`
      );
    }
  }
  c = count(names);
  const seen = new Map<string, number>();
  for (const n of notes) {
    const name = names.get(n.id)!;
    if ((c.get(name) ?? 0) > 1) {
      const k = (seen.get(name) ?? 0) + 1;
      seen.set(name, k);
      names.set(n.id, `${name} (${k})`);
    }
  }
  return names;
}

export interface WriteTabProps {
  notes: readonly FeedbackNote[];
  roster: readonly TeamMember[];
  /** Today (YYYY-MM-DD), "" while prerendering. */
  today: string;
  /** Log a history event (the page leaves example rows out). */
  log: (action: string, payload: Record<string, unknown>, rowId: string) => void;
  presenting: boolean;
  /** A note a link asked for (`?note=`): opened in the composer once. */
  requestedNoteId: string | null;
  onRequestDone: () => void;
  onLoadExample: () => void;
}

export function WriteTab({
  notes,
  roster,
  today,
  log,
  presenting,
  requestedNoteId,
  onRequestDone,
  onLoadExample,
}: WriteTabProps) {
  const uid = useId();
  const announce = useAnnounce();
  const [c, setC] = useState<Composer>(EMPTY_COMPOSER);
  // Counted up each time the composer takes another note (Edit, Save, Stop
  // editing): the rewrite panel starts afresh, so parts reworded for one
  // note are never offered for another.
  const [composing, setComposing] = useState(0);
  const composingRef = useRef(composing);
  composingRef.current = composing;
  // Unsaved words that Edit on another note took out of the boxes, the last
  // one last: they come back once that note is saved or left.
  const [aside, setAside] = useState<readonly Composer[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const boxRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const listHeading = useRef<HTMLHeadingElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const cRef = useRef(c);
  cRef.current = c;

  const realRoster = useMemo(() => roster.filter((m) => !isExampleId(m.id)), [roster]);
  const def = FEEDBACK_MODEL_DEFS[c.model];
  // The parts of the model picked now: the composer keeps the others' too,
  // so switching back brings them back, and only these are checked, sent
  // to Ask Amr and saved.
  const modelParts = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of FEEDBACK_MODEL_DEFS[c.model].parts) {
      if (c.parts[p.id]) out[p.id] = c.parts[p.id];
    }
    return out;
  }, [c.model, c.parts]);
  const filled = Object.values(modelParts).some((t) => t.trim());
  const checks = useMemo(
    () =>
      filled
        ? // A part whose own error shows under its box isn't asked for twice.
          feedbackChecks(c.model, c.kind, modelParts).filter(
            (x) => !(x.partId && errors[x.partId] && x.text.startsWith("Fill in "))
          )
        : [],
    [filled, c.model, c.kind, modelParts, errors]
  );
  const composed = composeFeedback({ model: c.model, parts: modelParts });
  const words = noteWords(c.model, modelParts);
  const names = useMemo(() => noteNames(notes), [notes]);
  const editing = c.editingId ? notes.find((n) => n.id === c.editingId) : undefined;
  const forMember = findRosterMember(realRoster, c.forText);
  const rosterNames = useMemo(
    () => realRoster.map((m) => m.name).filter((n) => n.trim()),
    [realRoster]
  );

  // The status line is a live region of its own: it says each change once.
  const say = (text: string) => setStatus(text);

  const focusBox = (partId: string) => {
    window.setTimeout(() => boxRefs.current.get(partId)?.focus(), 0);
  };

  const moveTo = useCallback((next: Composer) => {
    setC(next);
    setComposing((k) => k + 1);
    setErrors({});
    // Their Undo was for the note before: it would write its words into this one.
    toast.dismiss(WRITE_TOAST_IDS.used);
    toast.dismiss(WRITE_TOAST_IDS.usedAll);
  }, []);

  const openNote = useCallback(
    (n: FeedbackNote) => {
      const before = cRef.current;
      // Already in the boxes, with what was changed in it since.
      if (before.editingId === n.id) return focusBox(FEEDBACK_MODEL_DEFS[before.model].parts[0].id);
      const keep = hasUnsavedWords(before, notes);
      const next = aside.find((x) => x.editingId === n.id) ?? {
        editingId: n.id,
        model: n.model,
        kind: n.kind,
        forText: n.for ?? "",
        parts: { ...n.parts },
      };
      setAside([...aside.filter((x) => x !== next), ...(keep ? [before] : [])]);
      moveTo(next);
      setStatus(null);
      if (keep) announce("What you were writing before is kept.");
      focusBox(FEEDBACK_MODEL_DEFS[next.model].parts[0].id);
    },
    [aside, notes, moveTo, announce]
  );

  /** The boxes after Save or Stop editing: what Edit had put aside, or empty. True when words came back. */
  const leaveNote = (): boolean => {
    const back = aside[aside.length - 1];
    setAside(aside.slice(0, -1));
    moveTo(back ?? { ...EMPTY_COMPOSER, model: c.model, kind: c.kind });
    return back !== undefined;
  };

  // A link to one note (`?note=`) opens it in the composer, once.
  useEffect(() => {
    if (!requestedNoteId) return;
    const n = notes.find((x) => x.id === requestedNoteId);
    if (n) openNote(n);
    onRequestDone();
  }, [requestedNoteId, notes, openNote, onRequestDone]);

  // A note deleted elsewhere (Undo, another tab) while it is being edited: the composer keeps the words as a new note.
  useEffect(() => {
    if (c.editingId && !notes.some((n) => n.id === c.editingId)) {
      setC((prev) => ({ ...prev, editingId: null }));
    }
  }, [c.editingId, notes]);

  // Every part typed is kept, the other models' included: a switch (a
  // click on a card is enough) never drops words, and saving keeps only the
  // picked model's parts.
  const setModel = (model: FeedbackModel) => {
    setC((prev) => ({ ...prev, model }));
    setErrors({});
  };

  const setPart = (partId: string, text: string) => {
    setC((prev) => ({ ...prev, parts: { ...prev.parts, [partId]: text } }));
    if (errors[partId]) setErrors((e) => ({ ...e, [partId]: "" }));
  };

  /* ── Save ───────────────────────────────────────────────────────────── */

  const save = () => {
    const draft = {
      model: c.model,
      kind: c.kind,
      for: c.forText,
      forMemberId: forMember?.id,
      parts: modelParts,
    };
    const v = validateNote(draft);
    const ids = Object.keys(v).filter((k) => v[k]);
    if (ids.length > 0) {
      setErrors(v);
      if (ids[0] !== "for") focusBox(ids[0]);
      return;
    }
    const create = !c.editingId || !notes.some((n) => n.id === c.editingId);
    const id = create ? newNoteId() : (c.editingId as string);
    let plan: ReturnType<typeof planNote> | null = null;
    const w = updateFeedbackStudio((s) => {
      plan = planNote(s, draft, id, new Date().toISOString(), { create });
      return plan.ok ? plan.state : null;
    });
    const p = plan as ReturnType<typeof planNote> | null;
    if (p && !p.ok) return say(p.reason);
    if (!w.ok)
      return say(w.reason === "too_large" ? FEEDBACK_TOO_BIG : "The note couldn't be saved.");
    if (!p) return;
    log(
      FEEDBACK_STUDIO_ACTIONS.NOTE_SAVED,
      { noteId: id, model: c.model, kind: c.kind, new: create },
      id
    );
    const who = c.forText.trim() ? ` for ${short(c.forText.trim())}` : "";
    const back = leaveNote() ? ` ${WORDS_BACK}` : "";
    say(`${create ? `Saved the note${who}.` : `Saved the changes to the note${who}.`}${back}`);
  };

  /* ── The notes list ─────────────────────────────────────────────────── */

  const markGiven = (n: FeedbackNote) => {
    const day = today || todayLocalISO();
    const w = updateFeedbackStudio((s) => ({
      ...s,
      notes: s.notes.map((x) =>
        x.id === n.id
          ? { ...x, status: "given", givenOn: day, updatedAt: new Date().toISOString() }
          : x
      ),
    }));
    if (!w.ok) return;
    log(FEEDBACK_STUDIO_ACTIONS.NOTE_GIVEN, { noteId: n.id, model: n.model }, n.id);
    say(`Marked ${names.get(n.id)} as given.`);
    // The button goes with the draft: on to the same note's Edit.
    focusSoon(() => rowRefs.current.get(n.id)?.querySelector("button"));
  };

  const remove = (n: FeedbackNote) => {
    const index = notes.findIndex((x) => x.id === n.id);
    const next = notes[index + 1] ?? notes[index - 1];
    const label = `Deleted ${names.get(n.id) ?? "the note"}`;
    undoable({
      label,
      id: WRITE_TOAST_IDS.removed,
      apply: () => {
        updateFeedbackStudio((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== n.id) }));
        log(FEEDBACK_STUDIO_ACTIONS.NOTE_REMOVED, { noteId: n.id }, n.id);
      },
      revert: () => {
        let full = false;
        updateFeedbackStudio((s) => {
          if (s.notes.some((x) => x.id === n.id)) return null;
          // A note saved since then filled the list: never push another out.
          if (s.notes.length >= FEEDBACK_LIMITS.notes) {
            full = true;
            return null;
          }
          const at = Math.min(Math.max(0, index), s.notes.length);
          return { ...s, notes: [...s.notes.slice(0, at), n, ...s.notes.slice(at)] };
        });
        if (full) say(`Couldn't bring back ${names.get(n.id) ?? "the note"}. ${NOTES_FULL}`);
      },
    });
    announce(`${label}.`);
    window.setTimeout(() => {
      const row = next ? rowRefs.current.get(next.id) : null;
      if (row) row.querySelector<HTMLElement>("button")?.focus();
      else listHeading.current?.focus();
    }, 0);
  };

  /* ── Ask Amr's rewrite ──────────────────────────────────────────────── */

  const reworded = (ids: string[], source: AiSource) => {
    const noteId = cRef.current.editingId ?? "";
    log(
      FEEDBACK_STUDIO_ACTIONS.NOTE_REWORDED,
      { source: source === "ai" ? "ai" : "fallback", parts: ids },
      noteId
    );
  };

  /** Undo of a rewording: only on the note it was used on, and only the boxes nobody has typed in since. */
  const putBack = (note: number, used: RewriteSuggestion[], before: Record<string, string>) => {
    if (composingRef.current !== note) return;
    setC((prev) => {
      const parts = { ...prev.parts };
      for (const s of used) {
        if (parts[s.partId] === s.text) parts[s.partId] = before[s.partId] ?? "";
      }
      return { ...prev, parts };
    });
  };

  const takeOne = (s: RewriteSuggestion, source: AiSource, focus: boolean) => {
    const before = cRef.current.parts[s.partId] ?? "";
    const note = composingRef.current;
    undoable({
      label: `Used the reworded ${s.label}`,
      id: WRITE_TOAST_IDS.used,
      apply: () => setC((prev) => ({ ...prev, parts: { ...prev.parts, [s.partId]: s.text } })),
      revert: () => putBack(note, [s], { [s.partId]: before }),
    });
    reworded([s.partId], source);
    if (focus) boxRefs.current.get(s.partId)?.focus();
  };

  const takeAll = (items: RewriteSuggestion[], source: AiSource) => {
    if (items.length === 0) return;
    const before = { ...cRef.current.parts };
    const note = composingRef.current;
    undoable({
      label: `Used ${items.length} reworded ${items.length === 1 ? "part" : "parts"}`,
      id: WRITE_TOAST_IDS.usedAll,
      apply: () =>
        setC((prev) => {
          const parts = { ...prev.parts };
          for (const s of items) parts[s.partId] = s.text;
          return { ...prev, parts };
        }),
      revert: () => putBack(note, items, before),
    });
    reworded(
      items.map((s) => s.partId),
      source
    );
  };

  if (presenting) {
    return (
      <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-sub">
        {FEEDBACK_SETUP_LINES.hiddenWhilePresenting}
      </p>
    );
  }

  const coaching = getToolById("coaching-studio");
  const kudos = getToolById("kudos");
  const oneOnOne = getToolById("one-on-one");

  return (
    <div className="space-y-4">
      <Panel id={`${uid}-compose`} title={editing ? "Edit the note" : "Write feedback"}>
        <fieldset className="min-w-0 space-y-2 @container">
          <legend className="mb-1 text-sm text-text">Model</legend>
          <div className="grid min-w-0 grid-cols-1 gap-2 @xl:grid-cols-3">
            {FEEDBACK_MODELS.map((m) => {
              const d = FEEDBACK_MODEL_DEFS[m];
              // https only, as every credit line (the sectioned kit stays off this chunk).
              const url = d.credit?.url?.startsWith("https://") ? d.credit.url : undefined;
              return (
                <label
                  key={m}
                  className={cn(
                    "grid min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] content-start items-start gap-x-2 gap-y-1.5 rounded-lg border p-3 text-sm transition-colors @xl:grid-cols-[auto_minmax(0,1fr)]",
                    "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                    c.model === m
                      ? "border-2 border-accent bg-accent/10"
                      : "border-border bg-card hover:border-accent/40"
                  )}
                >
                  <input
                    type="radio"
                    name={`${uid}-model`}
                    value={m}
                    checked={c.model === m}
                    onChange={() => setModel(m)}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                  {/* At the end of the line where it is narrow, over the words in a row of three. */}
                  <ChoicePicture
                    drawing={MODEL_ART[m]}
                    chosen={c.model === m}
                    className="col-start-3 row-start-1 h-14 w-14 @xl:col-start-2"
                  />
                  <span className="col-start-2 row-start-1 min-w-0 space-y-1 @xl:row-start-2">
                    <span className="block font-semibold text-text">{d.name}</span>
                    <span className="block text-sub">{d.useWhen}</span>
                    {d.credit && (
                      <span className="block break-words text-xs text-sub">
                        {/* The credit itself is the link, as every credit line is. */}
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="underline underline-offset-2 hover:text-text"
                          >
                            {d.credit.text}
                            <span className="sr-only"> (opens in a new tab)</span>
                          </a>
                        ) : (
                          d.credit.text
                        )}
                        {m === "wrap" && ` ${FEEDBACK_WRAP_INDEPENDENT}`}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex min-w-0 flex-wrap items-start gap-3">
          <div className="w-full min-w-0 space-y-1.5 sm:w-auto">
            <p className="text-sm text-text" aria-hidden="true">
              What it&apos;s about
            </p>
            <ToggleGroup<FeedbackKind>
              label="What it's about"
              value={c.kind}
              onValueChange={(kind) => setC((prev) => ({ ...prev, kind }))}
              className="flex flex-nowrap sm:inline-flex [&>button]:flex-1 sm:[&>button]:flex-none"
              options={FEEDBACK_KINDS.map((k) => ({
                value: k,
                label: FEEDBACK_KIND_LABELS[k],
                art: KIND_ART[k],
              }))}
            />
          </div>
          <PersonPicker
            label="For (optional)"
            value={c.forText}
            onChange={(forText) => {
              setC((prev) => ({ ...prev, forText }));
              if (errors.for) setErrors((e) => ({ ...e, for: "" }));
            }}
            error={errors.for || undefined}
            placeholder="e.g. Lee"
            hideExamples
            offerAddToRoster={false}
            className="min-w-0 flex-1 basis-56"
          />
        </div>

        <div className="space-y-3">
          {def.parts.map((part) => {
            const text = c.parts[part.id] ?? "";
            return (
              <Field
                key={part.id}
                label={part.label}
                required={part.required}
                hint={`${part.prompt}. ${text.length}/${FEEDBACK_PART_MAX}`}
                error={errors[part.id] || undefined}
              >
                {(props) => (
                  <Textarea
                    {...props}
                    ref={(el) => {
                      if (el) boxRefs.current.set(part.id, el);
                      else boxRefs.current.delete(part.id);
                    }}
                    rows={2}
                    maxLength={FEEDBACK_PART_MAX}
                    placeholder={part.hints[c.kind]}
                    value={text}
                    onChange={(e) => setPart(part.id, e.target.value)}
                  />
                )}
              </Field>
            );
          })}
        </div>

        {filled && (
          <div className="space-y-1 text-sm" data-testid="feedback-checks">
            <p className="font-medium text-text">Checks</p>
            {checks.length === 0 ? (
              <p className="text-sub">Nothing to check: it reads clearly.</p>
            ) : (
              <ul className="ink-points space-y-0.5 text-sub">
                {checks.map((x) => {
                  const label = x.partId
                    ? def.parts.find((p) => p.id === x.partId)?.label
                    : undefined;
                  const line =
                    label && !x.text.startsWith("Fill in") ? `${label}: ${x.text}` : x.text;
                  return (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {composed && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-text">
              Preview{" "}
              <span className="font-normal text-sub">
                · {words} {words === 1 ? "word" : "words"}
              </span>
            </p>
            {/* A Wrap is written and handed over; the other two are said. */}
            <Balloon tone="accent" tail={c.model === "wrap" ? "none" : "left"}>
              <blockquote className="break-words text-sm text-text">{composed}</blockquote>
            </Balloon>
            {/* Clear of the balloon's tail. */}
            <div className="pt-1.5">
              <CopyButton text={composed} label="Copy" aria-label="Copy the note" />
            </div>
          </div>
        )}

        <RewritePanel
          key={`${composing}:${c.model}`}
          model={c.model}
          kind={c.kind}
          forText={c.forText}
          parts={modelParts}
          roster={forMember ? Array.from(new Set([...rosterNames, forMember.name])) : rosterNames}
          onUse={takeOne}
          onUseAll={takeAll}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button ref={saveButton} type="button" onClick={save}>
            <Save aria-hidden="true" />
            {editing ? "Save changes" : "Save note"}
          </Button>
          {(editing || aside.length > 0) && (
            <Button
              type="button"
              variant="outline"
              onClick={(e) => {
                const button = e.currentTarget;
                setStatus(leaveNote() ? WORDS_BACK : null);
                // It stays while another note waits aside, and goes with the last one.
                focusSoon(() => (button.isConnected ? button : saveButton.current));
              }}
            >
              <X aria-hidden="true" />
              {/* The note being edited can go (deleted, another tab) while words wait aside. */}
              {editing ? "Stop editing" : "Back to the note before"}
            </Button>
          )}
        </div>
        {aside.length > 0 && (
          <p className="text-sm text-sub">
            What you were writing before is kept. It comes back when you save this note or press{" "}
            {editing ? "Stop editing" : "Back to the note before"}.
          </p>
        )}
        <p role="status" className={status ? "text-sm text-text" : "sr-only"}>
          {status ?? ""}
        </p>

        <nav aria-label="Next" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {oneOnOne && (
            <Link href={oneOnOne.path} className={LINK_CLASS}>
              Open {oneOnOne.name}
            </Link>
          )}
          {c.kind === "keep" && kudos && (
            <Link href={kudos.path} className={LINK_CLASS}>
              Send a kudos card
            </Link>
          )}
          {coaching && (
            <Link href={coaching.path} className={LINK_CLASS}>
              Rehearse it in {coaching.name}
            </Link>
          )}
        </nav>
      </Panel>

      <Panel id={`${uid}-notes`} title="Your notes" headingRef={listHeading}>
        {notes.length === 0 ? (
          <EmptyState
            picture={AMR_NOTES_IN}
            icon={Pencil}
            action={<LoadExampleButton onLoad={onLoadExample} />}
          >
            No feedback notes yet. Pick a model above, or load an example.
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => {
              const name = names.get(n.id) ?? "the note";
              const text = composeFeedback(n);
              return (
                <li
                  key={n.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(n.id, el);
                    else rowRefs.current.delete(n.id);
                  }}
                  className="ink-box min-w-0 space-y-2 p-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <InkArt
                      drawing={MODEL_ART[n.model]}
                      still
                      rich
                      className="h-11 w-11 shrink-0"
                    />
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 self-center">
                      <Chip>{FEEDBACK_MODEL_DEFS[n.model].short}</Chip>
                      <Chip>
                        <InkArt
                          drawing={KIND_ART[n.kind]}
                          still
                          className="mr-1 inline-block h-5 w-5 align-middle"
                        />
                        {FEEDBACK_KIND_LABELS[n.kind]}
                      </Chip>
                      {n.for && <Chip>For {n.for}</Chip>}
                      {n.status === "given" ? (
                        <span className="ink-stamp text-success">
                          {n.givenOn ? `Given ${dayLabel(n.givenOn)}` : "Given"}
                        </span>
                      ) : (
                        <Chip className="border-dashed border-text/60">Draft</Chip>
                      )}
                    </div>
                  </div>
                  <p className="line-clamp-3 break-words text-sm text-text">{text}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Edit ${name}`}
                      onClick={() => openNote(n)}
                    >
                      <Pencil aria-hidden="true" />
                      Edit
                    </Button>
                    <CopyButton text={text} label="Copy" aria-label={`Copy ${name}`} />
                    {/* Together, so the bin is never alone on a line. */}
                    <span className="flex shrink-0 items-center gap-1.5">
                      {n.status !== "given" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Mark ${name} as given`}
                          onClick={() => markGiven(n)}
                        >
                          <Check aria-hidden="true" />
                          Mark as given
                        </Button>
                      )}
                      <IconButton
                        label={`Delete ${name}`}
                        icon={<Trash2 aria-hidden="true" />}
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(n)}
                      />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <NotesSavedLine />
      </Panel>
    </div>
  );
}

/** The notes line, owner-aware, and nothing until auth has settled. */
function NotesSavedLine() {
  const { settled, isOwner, visitor } = useOwnerState();
  if (!settled) return null;
  const text = isOwner ? FEEDBACK_NOTES_SAVED_OWNER : visitor ? FEEDBACK_NOTES_SAVED_VISITOR : null;
  return text ? <p className="text-xs text-sub">{text}</p> : null;
}
