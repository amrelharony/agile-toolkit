"use client";

/**
 * The Sessions tab: log a session that met (its day, title, how it ran, the
 * open topics it covered, the host, how many came, notes and takeaways);
 * saving marks those topics done in it. Sessions show newest first, each
 * with its takeaways, which go on through Send to… as a Decision Log record,
 * a rule proposed in this team's Working Agreement, or an impediment (never
 * from the example). Deleting a session reopens the topics done in it, and
 * Undo puts both back.
 */

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { CalendarCheck, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDraftDay } from "@/hooks/use-today";
import { cheer } from "@/lib/celebrate/cheer";
import { getToolById } from "@/lib/constants/tools";
import {
  FORMAT_LABELS,
  FORMAT_LINKS,
  buildSession,
  dayLabel,
  newPartId,
  newSessionId,
  oneLine,
  openTopics,
  plural,
  readSessions,
  shortText,
  takeawaySendProblem,
  uniqueNames,
  validateSession,
  withSessionLogged,
  withSessionRemoved,
  type SessionDraft,
  type SessionValues,
} from "@/lib/community/model";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import { FORMAT_ART } from "@/lib/ink/drawings/options/community-of-practice";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_SESSION_FORMATS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunitySession,
  type CommunitySessionFormat,
  type HandoffLink,
  type HandoffRouteId,
} from "@/lib/stores/workspace-types";
import type { HandoffSource } from "@/lib/handoffs/types";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { SelectField } from "./fields";
import type { CommunityHandle } from "./handle";

/** The tool a takeaway's sourceRef names, so its target links back here. */
const COMMUNITY_TOOL = "community-of-practice";

/** Where a takeaway can go. */
export const TAKEAWAY_ROUTES = [
  "decision",
  "agreement-rule",
  "impediment",
] as const satisfies readonly HandoffRouteId[];

const ROUTE_LABELS: Partial<Record<HandoffRouteId, string>> = {
  decision: "Decision Log",
  "agreement-rule": "Working Agreement rule",
  impediment: "Impediment",
};

const FORMAT_OPTIONS: { value: CommunitySessionFormat | ""; label: string }[] =
  COMMUNITY_SESSION_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }));

type Takeaway = NonNullable<CommunitySession["takeaways"]>[number];

const ws = () => useWorkspaceStore.getState();
/**
 * The session as the kit reads it (readSessions), fresh from the store;
 * undefined when it's gone. A row restored from a backup may hold a null or
 * id-less takeaway: the reader drops it, so no write or link check trips on it.
 */
const freshSession = (id: string): CommunitySession | undefined =>
  readSessions((ws().communitySessions ?? []).filter((s) => s?.id === id))[0];

/** A takeaway as a hand-off: its words, where it came from, and a link back to its session. */
export function takeawaySource(
  communityName: string,
  s: Pick<CommunitySession, "id" | "title" | "date">,
  t: { id: string; text: string }
): HandoffSource {
  return {
    title: t.text,
    description: `From the ${communityName} session “${s.title}” on ${dayLabel(s.date)}.`,
    sourceRef: { tool: COMMUNITY_TOOL, id: t.id, doc: s.id },
  };
}

/* ── Logging a session ───────────────────────────────────────────── */

interface LogDraft {
  date: string;
  title: string;
  format: CommunitySessionFormat | "";
  host: string;
  topicIds: string[];
  attendees: string;
  notes: string;
  takeaways: string;
}

const emptyLog = (today: string): LogDraft => ({
  date: today,
  title: "",
  format: "talk",
  host: "",
  topicIds: [],
  attendees: "",
  notes: "",
  takeaways: "",
});

const asSessionDraft = (d: LogDraft): SessionDraft => ({
  ...d,
  takeaways: d.takeaways.split(/\r?\n/),
});

function LogSession({
  handle,
  today,
  onLogged,
}: {
  handle: CommunityHandle;
  today: string;
  onLogged: (session: CommunitySession) => void;
}) {
  const { community: c, write, log } = handle;
  const [problem, setProblem] = useState<string | null>(null);
  const open = openTopics(c);
  // The draft outlives a look at Topics, where a ticked topic can be deleted or closed.
  const stillOpen = (ids: readonly string[]) => ids.filter((id) => open.some((t) => t.id === id));
  const validate = (d: LogDraft): Validation<SessionValues, keyof LogDraft> => {
    const r = validateSession(asSessionDraft({ ...d, topicIds: stillOpen(d.topicIds) }), today);
    return r.ok ? r : { ok: false, errors: r.errors };
  };
  const form = useItemForm<LogDraft, SessionValues, keyof LogDraft>({
    initial: () => emptyLog(today),
    validate,
    // A refused log keeps the whole draft: the form starts again only once the session is in.
    resetOnSave: false,
    onSave: (v) => {
      const now = new Date().toISOString();
      const session = buildSession(v, c.id, newSessionId(), now);
      const w = write((cur, at) => {
        const r = withSessionLogged(cur, session, at);
        return r.done > 0 ? r.community : null;
      });
      if (!w.ok && w.message) {
        setProblem(w.message);
        return;
      }
      setProblem(null);
      form.reset();
      ws().upsertCommunitySession(session);
      log(COMMUNITY_OF_PRACTICE_ACTIONS.SESSION_LOGGED, {
        format: session.format,
        topics: session.topicIds?.length ?? 0,
        attendees: session.attendees ?? null,
      });
      cheer("community-of-practice", "done");
      onLogged(session);
    },
  });
  const { draft, update, errors } = form;
  useDraftDay(form, "date", today);
  const link = draft.format ? FORMAT_LINKS[draft.format] : undefined;
  const linkTool = link ? getToolById(link.toolId) : undefined;
  const ticked = stillOpen(draft.topicIds);
  const toggleTopic = (id: string, on: boolean) =>
    update({
      topicIds: on ? [...ticked.filter((x) => x !== id), id] : ticked.filter((x) => x !== id),
    });

  return (
    <section aria-labelledby={`${c.id}-log`} className="space-y-3">
      <h3 id={`${c.id}-log`} className="text-sm font-semibold text-text">
        Log a session
      </h3>
      <ItemForm
        form={form}
        submitLabel="Log the session"
        submitIcon={<CalendarCheck className="h-4 w-4" aria-hidden="true" />}
        className="space-y-3 rounded-md border border-dashed border-border p-3 @container"
      >
        <div className="grid gap-3 @lg:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_minmax(0,12rem)]">
          <Field label="Day" error={errors.date} required className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="date"
                max={today || undefined}
                value={draft.date}
                onChange={(e) => update({ date: e.target.value })}
              />
            )}
          </Field>
          <Field label="Title" error={errors.title} required className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={draft.title}
                maxLength={TOOL_TEXT_MAX.short}
                placeholder="e.g. Pairing on test design"
                onChange={(e) => update({ title: e.target.value })}
              />
            )}
          </Field>
          <SelectField<CommunitySessionFormat | "">
            label="How it ran"
            value={draft.format}
            options={FORMAT_OPTIONS}
            onChange={(format) => update({ format })}
            error={errors.format}
          />
        </div>
        {link && linkTool && (
          <p className="text-xs text-sub">
            <Link
              href={linkTool.path}
              className="min-touch-coarse inline-flex items-center text-accent underline-offset-2 hover:underline"
            >
              {link.text}
            </Link>
          </p>
        )}
        {open.length > 0 && (
          <fieldset className="min-w-0 space-y-1">
            <legend className="text-sm text-text">
              Topics it covered (up to {TOOL_LIST_MAX.communitySessionTopics})
            </legend>
            <div className="flex min-w-0 flex-col gap-1">
              {open.map((t) => {
                const on = ticked.includes(t.id);
                return (
                  <label
                    key={t.id}
                    className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9"
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && ticked.length >= TOOL_LIST_MAX.communitySessionTopics}
                      onChange={(e) => toggleTopic(t.id, e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 break-words">{t.title}</span>
                  </label>
                );
              })}
            </div>
            {errors.topicIds && (
              <p role="alert" className="text-xs text-danger">
                {errors.topicIds}
              </p>
            )}
          </fieldset>
        )}
        <div className="grid gap-3 @[22rem]:grid-cols-2">
          <PersonPicker
            label="Host"
            value={draft.host}
            onChange={(host) => update({ host })}
            offerAddToRoster={false}
            hideExamples
          />
          <Field label="How many came" error={errors.attendees} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                value={draft.attendees}
                onChange={(e) => update({ attendees: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label="Notes" error={errors.notes}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={draft.notes}
              maxLength={TOOL_TEXT_MAX.text}
              onChange={(e) => update({ notes: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Takeaways"
          hint={`One a line, up to ${TOOL_LIST_MAX.communitySessionTakeaways}. Each can go on to the Decision Log, the Working Agreement or Impediments.`}
          error={errors.takeaways}
        >
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              value={draft.takeaways}
              onChange={(e) => update({ takeaways: e.target.value })}
            />
          )}
        </Field>
      </ItemForm>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The most heads drawn for who came: the line above them says the number. */
const HEADS_MAX = 16;

/* ── One session ─────────────────────────────────────────────────── */

function SessionCard({
  session: s,
  name,
  handle,
  showReason,
  highlight,
  onDelete,
}: {
  session: CommunitySession;
  /** The session in its controls' names, its own among the cards: title and day. */
  name: string;
  handle: CommunityHandle;
  /** This card's first takeaway carries the example's reason (once on the page). */
  showReason: boolean;
  highlight: boolean;
  onDelete: (s: CommunitySession) => void;
}) {
  const { community: c, log } = handle;
  const ref = useRef<HTMLElement>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!highlight) return;
    ref.current?.scrollIntoView?.({ block: "center" });
    ref.current?.focus();
  }, [highlight]);
  const titles = new Map((c.topics ?? []).map((t) => [t.id, t.title]));
  const covered = (s.topicIds ?? []).flatMap((id) => (titles.has(id) ? [titles.get(id)!] : []));
  const takeaways = s.takeaways ?? [];
  const sendWhy = takeawaySendProblem(c.id, s.id);

  /** The session's takeaways changed, through the store's newest row. */
  const writeTakeaways = (fn: (list: readonly Takeaway[]) => Takeaway[]) => {
    const cur = freshSession(s.id);
    if (!cur) return false;
    ws().upsertCommunitySession({
      ...cur,
      takeaways: fn(cur.takeaways ?? []),
      updatedAt: new Date().toISOString(),
    });
    return true;
  };

  const setLinks =
    (takeawayId: string) =>
    (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let before: readonly HandoffLink[] = [];
      let after: readonly HandoffLink[] = [];
      const cur = freshSession(s.id);
      if (!cur) return;
      const next = (cur.takeaways ?? []).map((t) => {
        if (t.id !== takeawayId) return t;
        before = t.sentTo ?? [];
        after = change(t.sentTo);
        const { sentTo: _old, ...rest } = t;
        void _old;
        return after.length > 0 ? { ...rest, sentTo: [...after] } : rest;
      });
      // Where a takeaway went isn't a change to the session's words: no stamp.
      ws().upsertCommunitySession({ ...cur, takeaways: next });
      for (const link of after) {
        const was = before.find((l) => l.route === link.route);
        if (!was || was.targetId !== link.targetId) {
          log(COMMUNITY_OF_PRACTICE_ACTIONS.TAKEAWAY_SENT, { route: link.route });
        }
      }
    };

  const addTakeaway = () => {
    const text = cutText(oneLine(typed), TOOL_TEXT_MAX.capture).trimEnd();
    if (!text) {
      setProblem("Write the takeaway first.");
      return;
    }
    if (takeaways.length >= TOOL_LIST_MAX.communitySessionTakeaways) {
      setProblem(`A session keeps ${TOOL_LIST_MAX.communitySessionTakeaways} takeaways.`);
      return;
    }
    if (writeTakeaways((list) => [...list, { id: newPartId(), text }])) {
      setTyped("");
      setProblem(null);
      log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
    }
  };

  return (
    <article
      ref={ref}
      tabIndex={-1}
      data-session={s.id}
      aria-labelledby={`${s.id}-title`}
      className="space-y-2 rounded-md border border-border bg-card p-3 @container focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-3">
        <span className="flex shrink-0 flex-col items-center gap-1.5 @md:flex-row @md:gap-3">
          <CalendarLeaf date={s.date} />
          <InkArt drawing={FORMAT_ART[s.format]} still rich className="h-11 w-11" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 id={`${s.id}-title`} className="break-words text-sm font-semibold text-text">
            {s.title}
          </h4>
          <p className="text-xs text-sub">
            {[
              dayLabel(s.date),
              FORMAT_LABELS[s.format],
              s.host ? `hosted by ${s.host}` : "",
              typeof s.attendees === "number"
                ? `${plural(s.attendees, "person", "people")} came`
                : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {typeof s.attendees === "number" && (
            <Tally
              shape="head"
              count={s.attendees}
              limit={HEADS_MAX}
              tone="accent2"
              className="mt-1.5"
              itemClassName="h-[1.125rem] w-[1.125rem]"
            />
          )}
        </div>
        <IconButton
          label={`Delete the session ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          onClick={() => onDelete(s)}
        />
      </div>
      {covered.length > 0 && (
        <p className="break-words text-xs text-sub">Topics: {covered.join("; ")}</p>
      )}
      {s.notes && <p className="whitespace-pre-wrap break-words text-sm text-text">{s.notes}</p>}
      {takeaways.length > 0 && (
        <ul aria-label={`Takeaways of ${name}`} className="space-y-1.5">
          {takeaways.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 flex-1 basis-48 break-words text-sm text-text">
                  {t.text}
                </span>
                <SendToMenu
                  routes={TAKEAWAY_ROUTES}
                  item={takeawaySource(c.name, s, t)}
                  sentTo={t.sentTo}
                  getLinks={() => freshSession(s.id)?.takeaways?.find((x) => x.id === t.id)?.sentTo}
                  onLinksChange={setLinks(t.id)}
                  itemLabels={ROUTE_LABELS}
                  disabled={sendWhy !== null}
                  disabledReason={sendWhy && showReason && i === 0 ? sendWhy : null}
                />
              </div>
              <IconButton
                label={`Delete the takeaway ${shortText(t.text, 60)}`}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => {
                  removeWithUndo<Takeaway>({
                    label: `Deleted “${shortText(t.text)}”`,
                    update: (fn) => {
                      writeTakeaways((list) => fn(list));
                    },
                    match: (x) => x.id === t.id,
                  });
                  // The line went: focus lands on its session.
                  ref.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {takeaways.length < TOOL_LIST_MAX.communitySessionTakeaways && (
        <div className="flex min-w-0 flex-col gap-2 @md:flex-row">
          <Input
            aria-label={`New takeaway for ${name}`}
            value={typed}
            maxLength={TOOL_TEXT_MAX.capture}
            placeholder="e.g. Pair across teams on tests"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                addTakeaway();
              }
            }}
            className="min-w-0 @md:flex-1"
          />
          <Button
            type="button"
            variant="outline"
            className="shrink-0 gap-1"
            aria-label={`Add takeaway to ${name}`}
            onClick={addTakeaway}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add takeaway
          </Button>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-xs text-danger">
          {problem}
        </p>
      )}
    </article>
  );
}

/* ── The tab ─────────────────────────────────────────────────────── */

export function SessionsTab({
  handle,
  sessions,
  today,
  focusSession,
}: {
  handle: CommunityHandle;
  /** This community's sessions, newest first. */
  sessions: readonly CommunitySession[];
  today: string;
  /** A session a deep link opened: it scrolls into view and takes focus. */
  focusSession: string | null;
}) {
  const { community: c, write, log, example } = handle;
  const announce = useAnnounce();
  const listHeading = useRef<HTMLHeadingElement>(null);
  // A recurring title ("Monthly meetup") still gives each card's controls their own names.
  const names = uniqueNames(
    sessions.map((s) => `${shortText(s.title, 60)} on ${dayLabel(s.date)}`)
  );

  const remove = (s: CommunitySession) => {
    const saved = freshSession(s.id) ?? s;
    let reopened: string[] = [];
    undoable({
      label: `Deleted “${shortText(s.title)}”`,
      apply: () => {
        ws().removeCommunitySession(s.id);
        const before = new Set(
          (handle.read()?.topics ?? []).filter((t) => t.doneIn === s.id).map((t) => t.id)
        );
        reopened = Array.from(before);
        write((cur, now) => {
          const r = withSessionRemoved(cur, s.id, now);
          return r.reopened > 0 ? r.community : null;
        });
        log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
      },
      revert: () => {
        if (!freshSession(s.id)) ws().upsertCommunitySession(saved);
        const back = new Set(reopened);
        write((cur, now) => {
          let changed = false;
          const topics = (cur.topics ?? []).map((t) => {
            if (!back.has(t.id) || t.status !== "open") return t;
            changed = true;
            return { ...t, status: "done" as const, doneIn: s.id };
          });
          return changed ? { ...cur, topics, updatedAt: now } : null;
        });
      },
    });
    // The card went: focus lands on the list's heading.
    listHeading.current?.focus();
  };

  return (
    <div className="space-y-5">
      <LogSession
        key={c.id}
        handle={handle}
        today={today}
        onLogged={(session) =>
          announce(
            `Logged “${shortText(session.title)}”${
              session.topicIds?.length
                ? `, with ${plural(session.topicIds.length, "topic")} done`
                : ""
            }.`
          )
        }
      />
      <section aria-labelledby={`${c.id}-sessions`} className="space-y-3">
        <h3
          id={`${c.id}-sessions`}
          ref={listHeading}
          tabIndex={-1}
          className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sessions
        </h3>
        {sessions.length === 0 ? (
          <AmrBeside picture={AMR_NOTHING_YET}>
            <p className="text-sm text-sub">No sessions logged yet.</p>
          </AmrBeside>
        ) : (
          sessions.map((s, i) => (
            <SessionCard
              key={s.id}
              session={s}
              name={names[i]}
              handle={handle}
              showReason={
                example && sessions.findIndex((x) => (x.takeaways ?? []).length > 0) === i
              }
              highlight={focusSession === s.id}
              onDelete={remove}
            />
          ))
        )}
      </section>
    </div>
  );
}
