"use client";

/**
 * Proceedings: what each session found (notes, 6 at most) and what happens
 * next (actions, 5 at most, each with its owner), sent on to Retro Actions
 * or the backlog with "Send to…" (Undo on each send; "Sent · Open" while
 * the target is there). Above them, the event's summary: typed, or drafted
 * with "Ask Amr to draft the proceedings" (or "Draft without AI"), whose
 * suggestions the host keeps one at a time or all, each with Undo.
 *
 * The AI's input is the theme and each session's title, notes and actions,
 * never a convener or an owner (`proceedingsAskFor`), and the line beside
 * the button says so while the button would send.
 *
 * Loaded with the Proceedings tab (next/dynamic), with the AI kit.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollText, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { Tally } from "@/components/ink/tally";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { useItemForm, type ItemFormState } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  PROCEEDINGS_NEEDS_NOTES,
  openSpaceProceedingsTask,
  proceedingsAskFor,
  proceedingsText,
  readProceedings,
  type ProceedingsAsk,
  type ProceedingsOutput,
  type ProceedingsSuggestion,
} from "@/lib/ai/tasks/open-space.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { HandoffLink } from "@/lib/handoffs/types";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import {
  OPEN_SPACE_MAX,
  OPEN_SPACE_TOO_BIG,
  fitsRow,
  isPlaced,
  lineKey,
  newActionId,
  oneLine,
  placeName,
  quoted,
  withAction,
  withSession,
} from "@/lib/open-space/model";
import { OPEN_SPACE_AI_SENDS } from "@/lib/site/workshop-disclosure";
import type {
  OpenSpaceAction,
  OpenSpaceEvent,
  OpenSpaceSession,
} from "@/lib/stores/workspace-types";
import type { FormErrors, Validation } from "@/lib/utils/form";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { OPEN_SPACE_GONE, type OpenSpaceHandle } from "./event-handle";

/** The tool an action's hand-off links back to. */
const OPEN_SPACE_TOOL = "open-space";

/** Where an open space's actions go. */
const ACTION_ROUTES = ["retro-action", "backlog-story"] as const;

/** Why the example's actions can't be sent. */
export const EXAMPLE_NOT_SENT = "Example actions can't be sent.";

interface Found {
  items: ProceedingsSuggestion[];
  source: AiSource;
  ask: ProceedingsAsk;
}

/* ── Adding notes and actions ────────────────────────────────────── */

/**
 * A session's small add form: `useItemForm`'s draft-then-save, with its
 * field and button named for the session (every session has one, so each
 * control's name says whose it is).
 */
function LineForm<D, K extends string>({
  form,
  submit,
  session,
  children,
}: {
  form: ItemFormState<D, K>;
  submit: string;
  session: string;
  children: ReactNode;
}) {
  return (
    <form ref={form.formRef} onSubmit={form.submit} noValidate className="space-y-2">
      {children}
      <Button type="submit" size="sm" variant="outline">
        {submit}
        <span className="sr-only">: {session}</span>
      </Button>
    </form>
  );
}

/** A field's label, with whose it is for screen readers ("Note: Flaky tests"). */
const labelFor = (text: string, session: string) => (
  <>
    {text}
    <span className="sr-only">: {session}</span>
  </>
);

function NoteForm({ handle, session }: { handle: OpenSpaceHandle; session: OpenSpaceSession }) {
  const announce = useAnnounce();
  /** Why the last save was refused (too big to save, or gone). */
  const [refused, setRefused] = useState<string | null>(null);
  const form = useItemForm<{ note: string }, string, "note">({
    initial: { note: "" },
    resetOnSave: false,
    validate: (d): Validation<string, "note"> => {
      const note = d.note.trim();
      if (!note) return { ok: false, errors: { note: "Write the note first." } };
      if (note.length > OPEN_SPACE_MAX.note) {
        return { ok: false, errors: { note: `Keep a note to ${OPEN_SPACE_MAX.note} characters.` } };
      }
      if ((session.notes ?? []).some((n) => lineKey(n) === lineKey(note))) {
        return { ok: false, errors: { note: "This session already has that note." } };
      }
      if ((session.notes?.length ?? 0) >= OPEN_SPACE_MAX.notes) {
        return {
          ok: false,
          errors: { note: `A session holds ${OPEN_SPACE_MAX.notes} notes. Delete one first.` },
        };
      }
      return { ok: true, values: note };
    },
    onSave: (note) => {
      const w = handle.write((e) => ({
        ...e,
        sessions: withSession(e, session.id, (s) => ({ ...s, notes: [...(s.notes ?? []), note] })),
      }));
      // Refused (too big to save, or gone): the draft stays, with why.
      if (!w.ok) {
        setRefused(w.message);
        return;
      }
      setRefused(null);
      form.reset();
      handle.log(OPEN_SPACE_ACTIONS.NOTES_ADDED, { eventId: w.event.id, count: 1 });
      announce(`Added a note to ${quoted(session.text)}.`);
    },
  });
  const name = oneLine(session.text) || "Untitled session";
  return (
    <LineForm form={form} submit="Add note" session={name}>
      <Field
        label={labelFor("Note", name)}
        error={form.errors.note ?? refused ?? undefined}
        className="min-w-0"
      >
        {(p) => (
          <Input
            {...p}
            value={form.draft.note}
            maxLength={OPEN_SPACE_MAX.note}
            placeholder="e.g. Most requests are the same"
            onChange={(e) => {
              setRefused(null);
              form.update({ note: e.target.value });
            }}
          />
        )}
      </Field>
    </LineForm>
  );
}

interface ActionDraft {
  text: string;
  owner: string;
}

function ActionForm({ handle, session }: { handle: OpenSpaceHandle; session: OpenSpaceSession }) {
  const announce = useAnnounce();
  /** Why the last save was refused (too big to save, or gone). */
  const [refused, setRefused] = useState<string | null>(null);
  const form = useItemForm<ActionDraft, ActionDraft, keyof ActionDraft>({
    initial: { text: "", owner: "" },
    resetOnSave: false,
    validate: (d): Validation<ActionDraft, keyof ActionDraft> => {
      const errors: FormErrors<keyof ActionDraft> = {};
      const text = oneLine(d.text);
      if (!text) errors.text = "Write the action first.";
      else if (text.length > OPEN_SPACE_MAX.action) {
        errors.text = `Keep an action to ${OPEN_SPACE_MAX.action} characters.`;
      } else if ((session.actions ?? []).some((a) => lineKey(a.text) === lineKey(text))) {
        errors.text = "This session already has that action.";
      } else if ((session.actions?.length ?? 0) >= OPEN_SPACE_MAX.actions) {
        errors.text = `A session holds ${OPEN_SPACE_MAX.actions} actions. Delete one first.`;
      }
      if (oneLine(d.owner).length > OPEN_SPACE_MAX.owner) {
        errors.owner = `Keep the name to ${OPEN_SPACE_MAX.owner} characters.`;
      }
      return Object.keys(errors).length > 0
        ? { ok: false, errors }
        : { ok: true, values: { text, owner: oneLine(d.owner) } };
    },
    onSave: ({ text, owner }) => {
      const action: OpenSpaceAction = { id: newActionId(), text, ...(owner ? { owner } : {}) };
      const w = handle.write((e) => ({
        ...e,
        sessions: withSession(e, session.id, (s) => ({
          ...s,
          actions: [...(s.actions ?? []), action],
        })),
      }));
      // Refused (too big to save, or gone): the draft stays, with why.
      if (!w.ok) {
        setRefused(w.message);
        return;
      }
      setRefused(null);
      form.reset();
      announce(`Added an action to ${quoted(session.text)}.`);
    },
  });
  const name = oneLine(session.text) || "Untitled session";
  return (
    <LineForm form={form} submit="Add action" session={name}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field
          label={labelFor("Action", name)}
          error={form.errors.text ?? refused ?? undefined}
          className="min-w-0"
        >
          {(p) => (
            <Input
              {...p}
              value={form.draft.text}
              maxLength={OPEN_SPACE_MAX.action}
              placeholder="e.g. Draft the templates"
              onChange={(e) => {
                setRefused(null);
                form.update({ text: e.target.value });
              }}
            />
          )}
        </Field>
        <PersonPicker
          label={labelFor("Owner", name)}
          value={form.draft.owner}
          onChange={(owner) => {
            setRefused(null);
            form.update({ owner });
          }}
          error={form.errors.owner}
          placeholder="e.g. Ana"
          offerAddToRoster={!handle.example}
          hideExamples
          className="min-w-0"
        />
      </div>
    </LineForm>
  );
}

/* ── One session's proceedings ───────────────────────────────────── */

function SessionProceedings({
  handle,
  session,
  firstSend,
}: {
  handle: OpenSpaceHandle;
  session: OpenSpaceSession;
  /** This session holds the event's first action (where an example's reason shows once). */
  firstSend: string | null;
}) {
  const { event: e, example } = handle;
  const uid = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const refocus = useRef<string | null>(null);
  const notes = session.notes ?? [];
  const actions = session.actions ?? [];
  const name = oneLine(session.text) || "Untitled session";
  /** Has held a line: the box stays as it is when its last one goes, or it would fold over the field in use. */
  const held = useRef(false);
  if (notes.length + actions.length > 0) held.current = true;

  useEffect(() => {
    const want = refocus.current;
    if (want === null) return;
    refocus.current = null;
    const el =
      (want && listRef.current?.querySelector<HTMLElement>(`[data-line="${want}"] button`)) ||
      listRef.current?.querySelector<HTMLElement>("input");
    el?.focus();
  });

  const fresh = () => handle.read()?.sessions.find((s) => s.id === session.id);

  const removeNote = (i: number) => {
    const text = notes[i];
    undoable({
      id: `os-note-remove-${session.id}`,
      label: `Deleted a note from ${quoted(session.text)}`,
      apply: () => {
        handle.write((ev) => ({
          ...ev,
          sessions: withSession(ev, session.id, (s) => ({
            ...s,
            notes: (s.notes ?? []).filter((n, j) => !(j === i && n === text)),
          })),
        }));
      },
      revert: () => {
        handle.write((ev) => ({
          ...ev,
          sessions: withSession(ev, session.id, (s) => {
            const list = [...(s.notes ?? [])];
            if (list.length >= OPEN_SPACE_MAX.notes || list.includes(text)) return s;
            list.splice(Math.min(i, list.length), 0, text);
            return { ...s, notes: list };
          }),
        }));
      },
    });
    refocus.current =
      notes[i + 1] !== undefined ? `n${i}` : notes[i - 1] !== undefined ? `n${i - 1}` : "";
  };

  const removeAction = (a: OpenSpaceAction) => {
    const at = actions.findIndex((x) => x.id === a.id);
    undoable({
      id: `os-action-remove-${a.id}`,
      label: `Deleted ${quoted(a.text)}`,
      apply: () => {
        handle.write((ev) => ({
          ...ev,
          sessions: withSession(ev, session.id, (s) => ({
            ...s,
            actions: (s.actions ?? []).filter((x) => x.id !== a.id),
          })),
        }));
      },
      revert: () => {
        handle.write((ev) => ({
          ...ev,
          sessions: withSession(ev, session.id, (s) => {
            const list = [...(s.actions ?? [])];
            if (list.length >= OPEN_SPACE_MAX.actions || list.some((x) => x.id === a.id)) return s;
            list.splice(Math.min(at, list.length), 0, a);
            return { ...s, actions: list };
          }),
        }));
      },
    });
    const next = actions[at + 1] ?? actions[at - 1];
    refocus.current = next ? `a${next.id}` : "";
  };

  const setLinks =
    (a: OpenSpaceAction) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let before: readonly HandoffLink[] = [];
      const w = handle.write(
        (ev) => ({
          ...ev,
          sessions: withAction(ev, session.id, a.id, (x) => {
            before = x.sentTo ?? [];
            const sentTo = update(x.sentTo);
            const { sentTo: _old, ...rest } = x;
            void _old;
            return sentTo.length > 0 ? { ...rest, sentTo } : rest;
          }),
        }),
        // Where an action went isn't a change to the event's words.
        { stamp: false }
      );
      if (!w.ok) return;
      const after =
        w.event.sessions.find((s) => s.id === session.id)?.actions?.find((x) => x.id === a.id)
          ?.sentTo ?? [];
      for (const link of after) {
        const was = before.find((l) => l.route === link.route);
        if (!was || was.targetId !== link.targetId) {
          handle.log(OPEN_SPACE_ACTIONS.ACTION_SENT, { eventId: e.id, route: link.route });
        }
      }
    };

  return (
    <details
      className="group min-w-0 rounded-lg border border-border bg-card"
      open={held.current || undefined}
    >
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 px-3 py-2 text-sm">
        <span className="min-w-0 break-words font-medium text-text">{name}</span>
        <span className="min-w-0 text-xs text-sub">
          {isPlaced(e, session) ? placeName(e, session) : "Not placed"} · {notes.length}{" "}
          {notes.length === 1 ? "note" : "notes"} · {actions.length}{" "}
          {actions.length === 1 ? "action" : "actions"}
        </span>
        <span className="ml-auto flex items-center gap-2" aria-hidden="true">
          <Tally count={notes.length} shape="sheet" tone="accent2" itemClassName="h-4 w-4" />
          <Tally count={actions.length} shape="slip" tone="success" itemClassName="h-4 w-4" />
        </span>
      </summary>
      <div ref={listRef} className="space-y-3 border-t border-border p-3">
        <section aria-labelledby={`${uid}-notes`} className="space-y-2">
          <h4 id={`${uid}-notes`} className="text-sm font-semibold text-text">
            Notes
          </h4>
          {notes.length > 0 && (
            <ul className="space-y-1">
              {notes.map((n, i) => (
                <li
                  key={`${i}:${n}`}
                  data-line={`n${i}`}
                  className="flex min-w-0 items-start gap-2"
                >
                  <p className="min-w-0 flex-1 whitespace-pre-line break-words text-sm text-text">
                    {n}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-sub hover:text-danger"
                    aria-label={`Delete note ${i + 1} of ${name}`}
                    onClick={() => removeNote(i)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <NoteForm handle={handle} session={session} />
        </section>
        <section aria-labelledby={`${uid}-actions`} className="space-y-2">
          <h4 id={`${uid}-actions`} className="text-sm font-semibold text-text">
            Actions
          </h4>
          {actions.length > 0 && (
            <ul className="space-y-2">
              {actions.map((a) => {
                const first = a.id === firstSend;
                return (
                  <li
                    key={a.id}
                    data-line={`a${a.id}`}
                    className="min-w-0 rounded-md border border-border bg-bg p-2"
                  >
                    <p className="break-words text-sm text-text">
                      {a.text}
                      {a.owner && <span className="text-sub"> · {a.owner}</span>}
                    </p>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                      <SendToMenu
                        routes={ACTION_ROUTES}
                        item={{
                          title: a.text,
                          ...(a.owner ? { owner: a.owner } : {}),
                          description: `From the open space session ${quoted(session.text, 120)}.`,
                          sourceRef: { tool: OPEN_SPACE_TOOL, id: a.id, doc: e.id },
                        }}
                        sentTo={a.sentTo}
                        getLinks={() =>
                          fresh()?.actions?.find((x) => x.id === a.id)?.sentTo ?? a.sentTo
                        }
                        onLinksChange={setLinks(a)}
                        disabled={example}
                        disabledReason={example && first ? EXAMPLE_NOT_SENT : null}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 text-sub hover:text-danger"
                        aria-label={`Delete action ${quoted(a.text)} from ${name}`}
                        onClick={() => removeAction(a)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <ActionForm handle={handle} session={session} />
        </section>
      </div>
    </details>
  );
}

/* ── The panel ───────────────────────────────────────────────────── */

export function ProceedingsPanel({ handle }: { handle: OpenSpaceHandle }) {
  const { event: e } = handle;
  const uid = useId();
  const ai = useToolAi(openSpaceProceedingsTask);
  const ask = useMemo(() => proceedingsAskFor(e), [e]);
  const asked = useRef<ProceedingsAsk | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** Why the typed summary wasn't saved (too big to save, or gone): the box keeps the words. */
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const askButton = () =>
    document.querySelector<HTMLElement>(`[data-ask="${uid}"] button:not([disabled])`);

  // Placed sessions in agenda order, then the rest as proposed.
  const sessions = useMemo(() => {
    const placed = e.slots.flatMap((slot) =>
      e.spaces.flatMap((sp) =>
        e.sessions.filter((s) => s.col === sp.id && s.row === slot.id && isPlaced(e, s))
      )
    );
    const ids = new Set(placed.map((s) => s.id));
    return [...placed, ...e.sessions.filter((s) => !ids.has(s.id))];
  }, [e]);
  const firstSend = sessions.find((s) => (s.actions?.length ?? 0) > 0)?.actions?.[0]?.id ?? null;

  const onFound = (data: ProceedingsOutput, source: AiSource) => {
    const at = asked.current;
    if (!at) return;
    const items = readProceedings(data, at, e);
    setFound({ items, source, ask: at });
    setNote(null);
  };

  /** Keep the drafted summary; false when it couldn't be saved (the draft stays, with why). */
  const keepSummary = (
    s: Extract<ProceedingsSuggestion, { kind: "summary" }>,
    source: AiSource
  ): boolean => {
    const text = proceedingsText(s);
    const cur = handle.read();
    if (!cur) {
      setNote(OPEN_SPACE_GONE);
      return false;
    }
    const before = cur.proceedings;
    // Checked before the change runs, so a refusal shows no Undo toast.
    if (!fitsRow({ ...cur, proceedings: text })) {
      setNote(OPEN_SPACE_TOO_BIG);
      return false;
    }
    let ok = false;
    undoable({
      id: `os-summary-${e.id}`,
      label: "Kept the summary",
      apply: () => {
        const w = handle.write((ev) => ({ ...ev, proceedings: text }));
        ok = w.ok;
        if (!w.ok && w.message) setNote(w.message);
      },
      revert: () => {
        const now = handle.read();
        if (!now || !stillSaved(now.proceedings, text, "the summary", before)) return;
        handle.write((ev) => {
          const { proceedings: _now, ...rest } = ev;
          void _now;
          return before ? { ...rest, proceedings: before } : rest;
        });
      },
    });
    if (ok) handle.log(OPEN_SPACE_ACTIONS.PROCEEDINGS_ACCEPTED, { eventId: e.id, source });
    return ok;
  };

  /** Keep a suggested action on its session; false when it can't take one more or be saved. */
  const keepAction = (
    a: Extract<ProceedingsSuggestion, { kind: "action" }>,
    source: AiSource
  ): boolean => {
    const cur = handle.read();
    if (!cur) {
      setNote(OPEN_SPACE_GONE);
      return false;
    }
    const s = cur.sessions.find((x) => x.id === a.sessionId);
    if (!s) {
      setNote(`${quoted(a.session)} isn't in this open space any more.`);
      return false;
    }
    if ((s.actions?.length ?? 0) >= OPEN_SPACE_MAX.actions) {
      setNote(
        `${quoted(a.session)} holds ${OPEN_SPACE_MAX.actions} actions already. Delete one there first.`
      );
      return false;
    }
    if ((s.actions ?? []).some((x) => lineKey(x.text) === lineKey(a.text))) return true;
    const action: OpenSpaceAction = { id: newActionId(), text: a.text };
    const added = (ev: OpenSpaceEvent): OpenSpaceEvent => ({
      ...ev,
      sessions: withSession(ev, a.sessionId, (x) => ({
        ...x,
        actions: [...(x.actions ?? []), action],
      })),
    });
    // Checked before the change runs, so a refusal shows no Undo toast.
    if (!fitsRow(added(cur))) {
      setNote(OPEN_SPACE_TOO_BIG);
      return false;
    }
    let ok = false;
    undoable({
      id: `os-accept-${action.id}`,
      label: `Kept ${quoted(a.text)}`,
      apply: () => {
        const w = handle.write(added);
        ok = w.ok;
        if (!w.ok && w.message) setNote(w.message);
      },
      revert: () => {
        handle.write((ev) => ({
          ...ev,
          sessions: withSession(ev, a.sessionId, (x) => ({
            ...x,
            actions: (x.actions ?? []).filter((y) => y.id !== action.id),
          })),
        }));
      },
    });
    if (ok) handle.log(OPEN_SPACE_ACTIONS.PROCEEDINGS_ACCEPTED, { eventId: e.id, source });
    return ok;
  };

  const keep = (item: ProceedingsSuggestion, source: AiSource): boolean =>
    item.kind === "summary" ? keepSummary(item, source) : keepAction(item, source);

  return (
    <div className="space-y-4">
      <SectionCard title="Proceedings" icon={ScrollText} contentClassName="space-y-3">
        <div className="space-y-2" data-ask={uid}>
          <AiButton
            task={openSpaceProceedingsTask}
            input={() => {
              asked.current = ask;
              return ask?.input ?? { theme: "", sessions: [] };
            }}
            onResult={(data, meta) => onFound(data, meta.source)}
            label="Ask Amr to draft the proceedings"
            fallbackLabel="Draft without AI"
            disabledReason={ask ? null : PROCEEDINGS_NEEDS_NOTES}
          />
          {/* Said only while the button sends to the AI service (or may, while that's being worked out). */}
          {(ai.available || ai.reason === "loading") && (
            <p className="text-xs text-sub">{OPEN_SPACE_AI_SENDS}</p>
          )}
        </div>
        {found && (found.ask.read < found.ask.of || found.ask.trimmed) && (
          <p className="text-xs text-sub">
            {found.ask.read < found.ask.of
              ? `Amr read ${found.ask.read} of ${found.ask.of} sessions: the rest didn't fit.`
              : "Amr read part of the notes: they didn't all fit."}
          </p>
        )}
        {found &&
          (found.items.length > 0 ? (
            <AiSuggestions
              items={found.items}
              itemKey={(i) => i.key}
              source={found.source}
              title="Drafted proceedings"
              acceptLabel="Keep"
              render={(i) =>
                i.kind === "summary"
                  ? {
                      title: "Summary",
                      detail: proceedingsText(i),
                    }
                  : { title: i.text, detail: `For ${quoted(i.session)}` }
              }
              onAccept={(i) => keep(i, found.source)}
              onAcceptAll={(items) => {
                const refused: number[] = [];
                items.forEach((i, n) => {
                  if (!keep(i, found.source)) refused.push(n);
                });
                return refused;
              }}
              onDismiss={() => setFound(null)}
              returnFocus={askButton}
            />
          ) : (
            <p className="text-sm text-sub">Nothing new to keep from this draft.</p>
          ))}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
        <div className="space-y-1">
          <label htmlFor={`${uid}-summary`} className="text-sm font-medium text-text">
            Summary
          </label>
          <BlurTextarea
            id={`${uid}-summary`}
            rows={4}
            value={e.proceedings ?? ""}
            maxLength={OPEN_SPACE_MAX.proceedings}
            placeholder="e.g. Three themes came up again and again"
            aria-describedby={summaryError ? `${uid}-summary-error` : undefined}
            onCommit={(text) => {
              const t = text.trim();
              const w = handle.write((ev) => {
                const { proceedings: _old, ...rest } = ev;
                void _old;
                return t ? { ...rest, proceedings: t } : rest;
              });
              setSummaryError(w.ok ? null : w.message);
            }}
          />
          {summaryError && (
            <p id={`${uid}-summary-error`} role="alert" className="text-xs text-danger">
              {summaryError}
            </p>
          )}
        </div>
      </SectionCard>

      <section aria-labelledby={`${uid}-sessions`} className="space-y-2">
        <h3 id={`${uid}-sessions`} className="text-base font-semibold text-text">
          Notes and actions by session
        </h3>
        {sessions.length === 0 ? (
          <p className="text-sm text-sub">Add sessions in the marketplace first.</p>
        ) : (
          sessions.map((s) => (
            <SessionProceedings key={s.id} handle={handle} session={s} firstSend={firstSend} />
          ))
        )}
      </section>
    </div>
  );
}
