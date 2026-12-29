"use client";

/**
 * The marketplace: every session proposed for the event, most wanted
 * first, each with its convener, its detail, how many are going and where
 * it sits on the agenda. Add one by hand (`useItemForm`), edit it, merge
 * two that say the same (the higher Going stays, "(also: …)" joins the
 * detail) or delete one, each change with Undo. Proposals from phones come
 * through the live board below the list, loaded only when asked for.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Combine, MessagesSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { notePaper } from "@/components/boards/board-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { AMR_STICKY_NOTE } from "@/lib/mascot/pictures/sticky-note";
import {
  OPEN_SPACE_MAX,
  goingOf,
  hasTitle,
  mergeSessions,
  newSession,
  newSessionId,
  oneLine,
  placeName,
  quoted,
  spaceOf,
  withSession,
  withoutSession,
} from "@/lib/open-space/model";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { editedOver } from "@/lib/utils/edited-over";
import type { FormErrors, Validation } from "@/lib/utils/form";
import { numberText } from "@/lib/utils/typed-number";
import { undoable } from "@/lib/utils/undoable";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote } from "@/lib/utils/undo-note";
import { cn } from "@/lib/utils";
import type { OpenSpaceHandle } from "./event-handle";
import type { LiveBoardState } from "./live-board";
import { Crowd, RoomDoor, roomPaints } from "./room-art";

/** The live board, an Audience Wall room: it loads only when asked for. */
const LiveBoard = dynamic(
  part(() => import("./live-board").then((m) => m.LiveBoard)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the live board…
      </p>
    ),
  }
);

/** A session as the add and edit forms hold it. */
export interface SessionDraft {
  title: string;
  convener: string;
  detail: string;
  /** As typed: "" for nobody counted yet. */
  going: string;
}

export interface SessionValues {
  title: string;
  convener: string;
  detail: string;
  going?: number;
}

const EMPTY: SessionDraft = { title: "", convener: "", detail: "", going: "" };

/**
 * A session's fields checked: a title (one the event doesn't hold yet, and
 * room for one more when it's new), and Going a whole number 0–999 or
 * empty. The caps are the CRUD's.
 */
export function validateSession(
  d: SessionDraft,
  e: OpenSpaceEvent,
  editingId?: string
): Validation<SessionValues, keyof SessionDraft> {
  const errors: FormErrors<keyof SessionDraft> = {};
  const title = oneLine(d.title);
  if (!title) errors.title = "Give the session a title.";
  else if (title.length > OPEN_SPACE_MAX.title) {
    errors.title = `Keep the title to ${OPEN_SPACE_MAX.title} characters.`;
  } else if (hasTitle(e, title, editingId)) {
    errors.title = "A session with this title is already in the marketplace.";
  } else if (!editingId && e.sessions.length >= OPEN_SPACE_MAX.sessions) {
    errors.title = `An open space holds ${OPEN_SPACE_MAX.sessions} sessions. Merge or delete one first.`;
  }
  if (oneLine(d.convener).length > OPEN_SPACE_MAX.owner) {
    errors.convener = `Keep the name to ${OPEN_SPACE_MAX.owner} characters.`;
  }
  if (d.detail.trim().length > OPEN_SPACE_MAX.detail) {
    errors.detail = `Keep the detail to ${OPEN_SPACE_MAX.detail} characters.`;
  }
  const raw = numberText(d.going);
  const going = raw ? (/^\d+$/.test(raw) ? Number(raw) : Number.NaN) : undefined;
  if (going !== undefined && !(going >= 0 && going <= OPEN_SPACE_MAX.going)) {
    errors.going = `Going is a whole number from 0 to ${OPEN_SPACE_MAX.going}, or empty.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      title,
      convener: oneLine(d.convener),
      detail: d.detail.trim(),
      ...(going !== undefined ? { going } : {}),
    },
  };
}

const draftOf = (s: OpenSpaceSession): SessionDraft => ({
  title: s.text,
  convener: s.owner ?? "",
  detail: s.note ?? "",
  going: s.interest !== undefined ? String(s.interest) : "",
});

/** Matches <Input>: 44 px / 16 px on touch, 36 px / 14 px for a mouse at md+. */
const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full min-w-0 rounded-md border border-input bg-card px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function SessionFields({
  draft,
  update,
  errors,
  example,
}: {
  draft: SessionDraft;
  update: (patch: Partial<SessionDraft>) => void;
  errors: FormErrors<keyof SessionDraft>;
  example: boolean;
}) {
  return (
    <>
      <Field label="Title" error={errors.title} required className="min-w-0">
        {(p) => (
          <Input
            {...p}
            value={draft.title}
            maxLength={OPEN_SPACE_MAX.title}
            placeholder="e.g. Flaky tests"
            onChange={(e) => update({ title: e.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)]">
        <PersonPicker
          label="Convener"
          value={draft.convener}
          onChange={(convener) => update({ convener })}
          error={errors.convener}
          placeholder="e.g. Ana"
          offerAddToRoster={!example}
          hideExamples
          className="min-w-0"
        />
        <Field
          label="Going"
          hint="How many said they'd go."
          error={errors.going}
          className="min-w-0"
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              value={draft.going}
              placeholder="e.g. 12"
              onChange={(e) => update({ going: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Detail" error={errors.detail} className="min-w-0">
        {(p) => (
          <Textarea
            {...p}
            rows={2}
            value={draft.detail}
            maxLength={OPEN_SPACE_MAX.detail}
            placeholder="e.g. What we'd try first"
            onChange={(e) => update({ detail: e.target.value })}
          />
        )}
      </Field>
    </>
  );
}

function AddSessionForm({ handle }: { handle: OpenSpaceHandle }) {
  const announce = useAnnounce();
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<SessionDraft, SessionValues, keyof SessionDraft>({
    initial: EMPTY,
    validate: (d) => validateSession(d, handle.event),
    onSave: (v) => {
      const w = handle.write((e) => ({
        ...e,
        sessions: [
          ...e.sessions,
          newSession(e, {
            id: newSessionId(),
            title: v.title,
            convener: v.convener,
            detail: v.detail,
            going: v.going,
          }),
        ],
      }));
      if (!w.ok) {
        setProblem(w.message ?? "The session couldn't be added.");
        return;
      }
      setProblem(null);
      handle.log(OPEN_SPACE_ACTIONS.SESSION_ADDED, {
        eventId: w.event.id,
        sessions: w.event.sessions.length,
      });
      announce(`Added ${quoted(v.title)} to the marketplace.`);
    },
  });
  return (
    <ItemForm form={form} submitLabel="Add session" submitIcon={<Plus aria-hidden="true" />}>
      <SessionFields
        draft={form.draft}
        update={form.update}
        errors={form.errors}
        example={handle.example}
      />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </ItemForm>
  );
}

function EditSessionForm({
  handle,
  session,
  onDone,
}: {
  handle: OpenSpaceHandle;
  session: OpenSpaceSession;
  onDone: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  /** The session as the form opened on it: what changed elsewhere since stays. */
  const [opened] = useState(session);
  const form = useItemForm<SessionDraft, SessionValues, keyof SessionDraft>({
    initial: () => draftOf(opened),
    validate: (d) => validateSession(d, handle.event, session.id),
    resetOnSave: false,
    onSave: (v) => {
      const w = handle.write((e) => ({
        ...e,
        sessions: withSession(e, session.id, (s) =>
          editedOver(s, opened, {
            ...opened,
            text: v.title,
            owner: v.convener || undefined,
            note: v.detail || undefined,
            interest: v.going,
          })
        ),
      }));
      if (!w.ok && w.message) {
        setProblem(w.message);
        return;
      }
      onDone();
    },
  });
  return (
    <ItemForm form={form} submitLabel="Save session" onCancel={onDone} className="mt-2">
      <SessionFields
        draft={form.draft}
        update={form.update}
        errors={form.errors}
        example={handle.example}
      />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </ItemForm>
  );
}

function MergeForm({
  handle,
  session,
  onDone,
}: {
  handle: OpenSpaceHandle;
  session: OpenSpaceSession;
  onDone: (mergedInto?: string) => void;
}) {
  const id = useId();
  const others = handle.event.sessions.filter((s) => s.id !== session.id);
  const [into, setInto] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => selectRef.current?.focus(), []);

  const merge = () => {
    const target = others.find((s) => s.id === into);
    if (!target) {
      setProblem("Pick the session to merge it into.");
      selectRef.current?.focus();
      return;
    }
    const before = handle.read();
    if (!before || !mergeSessions(before, target.id, session.id)) return;
    let ok = false;
    let merged = before.sessions;
    undoable({
      id: `os-merge-${session.id}`,
      label: `Merged ${quoted(session.text)} into ${quoted(target.text)}`,
      apply: () => {
        const w = handle.write((e) => {
          const sessions = mergeSessions(e, target.id, session.id);
          return sessions ? { ...e, sessions } : null;
        });
        ok = w.ok;
        merged = handle.read()?.sessions ?? merged;
        if (!w.ok && w.message) setProblem(w.message);
      },
      // What was changed since stays, and each session gets its own notes and actions back.
      revert: () => {
        handle.write((e) => ({
          ...e,
          sessions: putBackDoc(e.sessions, before.sessions, merged, keptNote(quoted(target.text))),
        }));
      },
    });
    if (!ok) return;
    onDone(target.id);
  };

  return (
    <div className="mt-2 space-y-2 rounded-md border border-border bg-surface-deep p-2">
      <label htmlFor={id} className="block text-sm font-medium text-text">
        Merge {quoted(session.text)} into
      </label>
      <select
        id={id}
        ref={selectRef}
        className={SELECT_CLASS}
        value={into}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : `${id}-hint`}
        onChange={(e) => {
          setInto(e.target.value);
          setProblem(null);
        }}
      >
        <option value="">Pick a session</option>
        {others.map((s) => (
          <option key={s.id} value={s.id}>
            {oneLine(s.text) || "Untitled session"}
          </option>
        ))}
      </select>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-xs text-sub">
          The higher Going stays. This title and its detail join the other&apos;s detail, and its
          convener is kept.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={merge}>
          Merge
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function Marketplace({
  handle,
  onBoardChange,
  boardOpen,
  onOpenBoard,
}: {
  handle: OpenSpaceHandle;
  /** The live board's state for the page (null once it ends). */
  onBoardChange: (state: LiveBoardState | null) => void;
  /** The live board was asked for (it stays once loaded). */
  boardOpen: boolean;
  onOpenBoard: () => void;
}) {
  const { event: e, example } = handle;
  const headingId = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [merging, setMerging] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<string | null>(null);

  // Most wanted first; ties in the order they were proposed.
  const shown = useMemo(
    () =>
      e.sessions
        .map((s, i) => ({ s, i }))
        .sort((a, b) => goingOf(b.s) - goingOf(a.s) || a.i - b.i)
        .map((x) => x.s),
    [e.sessions]
  );
  const paints = useMemo(() => roomPaints(e.spaces), [e.spaces]);
  const most = shown.length > 0 ? goingOf(shown[0]) : 0;

  useEffect(() => {
    const want = focusNext.current;
    if (want === null) return;
    focusNext.current = null;
    const el =
      (want && listRef.current?.querySelector<HTMLElement>(`[data-session="${want}"] button`)) ||
      headingRef.current;
    el?.focus();
  });

  const remove = (s: OpenSpaceSession) => {
    const at = shown.findIndex((x) => x.id === s.id);
    const next = shown[at + 1] ?? shown[at - 1];
    const before = handle.read();
    const saved = before?.sessions.find((x) => x.id === s.id);
    if (!before || !saved) return;
    let after = before.sessions;
    undoable({
      id: `os-session-remove-${s.id}`,
      label: `Deleted ${quoted(s.text)}`,
      apply: () => {
        handle.write((ev) => ({ ...ev, sessions: withoutSession(ev, s.id) }));
        after = handle.read()?.sessions ?? after;
      },
      // The sessions after it moved up a place: they go back with it.
      revert: () => {
        handle.write((ev) =>
          ev.sessions.some((x) => x.id === saved.id)
            ? null
            : { ...ev, sessions: putBackDoc(ev.sessions, before.sessions, after) }
        );
      },
    });
    focusNext.current = next?.id ?? "";
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Add a session" icon={Plus}>
        <AddSessionForm handle={handle} />
      </SectionCard>

      <section aria-labelledby={headingId} className="space-y-3 @container">
        <h3
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Marketplace ({e.sessions.length} of {OPEN_SPACE_MAX.sessions})
        </h3>
        {shown.length === 0 ? (
          <AmrBeside picture={AMR_STICKY_NOTE}>
            <p className="text-sm text-sub">
              No sessions yet. Add the first one above, or open a live board so people propose their
              own.
            </p>
          </AmrBeside>
        ) : (
          <ul
            ref={listRef}
            // Each paper keeps its own height, so opening one to edit leaves its neighbour be.
            className="grid grid-cols-[minmax(0,1fr)] gap-3 @2xl:grid-cols-2"
          >
            {shown.map((s) => {
              const name = oneLine(s.text) || "Untitled session";
              const place = placeName(e, s);
              const room = spaceOf(e, s);
              const paint = room && paints.get(room.id);
              const extras: ReactNode[] = [];
              if (s.owner)
                extras.push(
                  <span key="o" className="min-w-0">
                    Convener {s.owner}
                  </span>
                );
              extras.push(<span key="g">{goingOf(s)} going</span>);
              extras.push(
                <span
                  key="p"
                  className={cn(
                    "inline-flex min-w-0 items-center gap-1",
                    room &&
                      "rounded-[3px] border border-text/60 bg-card py-px pl-0.5 pr-1.5 text-text"
                  )}
                >
                  {room && <RoomDoor tone={paint} className="h-[1.05rem] w-3.5" />}
                  <span className="min-w-0 break-words">{place}</span>
                </span>
              );
              return (
                <li
                  key={s.id}
                  data-session={s.id}
                  className={cn("ink-note min-w-0 p-3", room ? "taped" : "border-dashed")}
                  style={notePaper(paint)}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    {s.owner && <PersonBadge name={s.owner} />}
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium text-text">{name}</p>
                      <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub">
                        {extras}
                      </p>
                    </div>
                  </div>
                  <Crowd going={goingOf(s)} most={most} tone={paint} className="mt-2" />
                  {s.note && (
                    <p className="mt-2 whitespace-pre-line break-words text-sm text-sub">
                      {s.note}
                    </p>
                  )}
                  {editing === s.id ? (
                    <EditSessionForm
                      handle={handle}
                      session={s}
                      onDone={() => {
                        setEditing(null);
                        focusNext.current = s.id;
                      }}
                    />
                  ) : merging === s.id ? (
                    <MergeForm
                      handle={handle}
                      session={s}
                      onDone={(into) => {
                        setMerging(null);
                        focusNext.current = into ?? s.id;
                      }}
                    />
                  ) : (
                    <div className="mt-2 flex min-w-0 flex-wrap gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1"
                        aria-label={`Edit ${name}`}
                        onClick={() => {
                          setMerging(null);
                          setEditing(s.id);
                        }}
                      >
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                      {e.sessions.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-touch-coarse gap-1"
                          aria-label={`Merge ${name} into another session`}
                          onClick={() => {
                            setEditing(null);
                            setMerging(s.id);
                          }}
                        >
                          <Combine aria-hidden="true" />
                          Merge…
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 text-sub hover:text-danger"
                        aria-label={`Delete ${name}`}
                        onClick={() => remove(s)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <SectionCard title="Proposals from phones" icon={MessagesSquare} contentClassName="space-y-3">
        {example ? (
          <p className="text-sm text-sub">
            Start your own open space to open a live board: the example keeps nothing.
          </p>
        ) : boardOpen ? (
          <LiveBoard handle={handle} onBoardChange={onBoardChange} />
        ) : (
          <>
            <p className="text-sm text-sub">
              People propose sessions and upvote the ones they&apos;d go to, from their phones,
              without names.
            </p>
            <Button type="button" variant="outline" className="gap-1.5" onClick={onOpenBoard}>
              <MessagesSquare className="h-4 w-4" aria-hidden="true" />
              Open a live board
            </Button>
          </>
        )}
      </SectionCard>
    </div>
  );
}
