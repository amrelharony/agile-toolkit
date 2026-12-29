"use client";

import { useRef, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Clock, Mail, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Barrier } from "@/components/ink/barrier";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import type { HandoffLink } from "@/lib/handoffs/types";
import type { StandupEntry } from "@/lib/stores/workspace-types";
import { ageLabel, blockerAge, driOn, type StandupBlocker } from "@/lib/standup/blockers";
import { FORMAT_LABELS, formatOf, hasBlocker } from "@/lib/standup/entries";
import { cn } from "@/lib/utils";
import { EntryEditor } from "./entry-form";
import { focusSoon } from "./focus";
import { AGE_LEVEL, MemberBadge, PartMark } from "./marks";
import { ageTone, shortDay, type AgeTone, type EntryValues } from "./model";

/** An open blocker can be raised as an impediment (workspace.impediments). */
export const BLOCKER_ROUTES = ["impediment"] as const;

export const AGE_TEXT: Record<AgeTone, string> = {
  fresh: "text-success",
  ageing: "text-warning",
  stale: "text-danger",
};

export const AGE_BOX: Record<AgeTone, string> = {
  fresh: "border-success/30 bg-success/5",
  ageing: "border-warning/30 bg-warning/5",
  stale: "border-danger/30 bg-danger/5",
};

export type LinksUpdate = (links: readonly HandoffLink[] | undefined) => HandoffLink[];

/** The age of a blocker first said on `since`, as a small clock line: "Raised today", "3 days old". */
export function BlockerAge({ since, today }: { since: string; today: string }) {
  const days = blockerAge(since, today);
  const tone = ageTone(days);
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-data", AGE_TEXT[tone])}>
      <Clock className="h-3 w-3" aria-hidden="true" />
      {days === 0 ? "Raised today" : `${ageLabel(days)} old`}
    </span>
  );
}

/** "DRI: Bo" under a blocker that names who owns clearing it; nothing otherwise. */
export function BlockerDri({ entry }: { entry: Pick<StandupEntry, "blockerDri"> }) {
  if (!entry.blockerDri?.trim()) return null;
  return (
    <p className="text-xs text-sub">
      <span className="font-medium text-text">DRI:</span> {entry.blockerDri}
    </p>
  );
}

/**
 * "Send to… Impediment" for an open blocker. `entry` is the copy that was
 * sent, if one was: a blocker sent on Monday reads as sent on Tuesday too.
 * `dri` is who can clear it, as the row shows it: never the sent copy's own.
 */
export function BlockerSendTo({
  entry,
  since = entry.date,
  dri,
  onLinksChange,
}: {
  entry: StandupEntry;
  /** The day it was first said. */
  since?: string;
  dri: string | undefined;
  onLinksChange: (id: string, update: LinksUpdate) => void;
}) {
  return (
    <SendToMenu
      routes={BLOCKER_ROUTES}
      item={{
        title: entry.blockers,
        raisedBy: entry.member,
        // The DRI owns clearing it: the impediment keeps them as its owner.
        ...(dri?.trim() ? { owner: dri.trim() } : {}),
        description: `Raised at the standup on ${shortDay(since)}${
          entry.today.trim() ? `. Working on: ${entry.today.trim()}` : ""
        }`,
        // One tool, both modes: the impediment links back to the standup.
        sourceRef: { tool: "standup", id: entry.id },
      }}
      sentTo={entry.sentTo}
      onLinksChange={(update) => onLinksChange(entry.id, update)}
    />
  );
}

export interface EntryCardActions {
  onEdit: (entry: StandupEntry) => void;
  onCancelEdit: () => void;
  onSave: (entry: StandupEntry, values: EntryValues) => void;
  onDelete: (entry: StandupEntry) => void;
  onResolve: (entry: StandupEntry) => void;
  onReopen: (entry: StandupEntry) => void;
  onLinksChange: (id: string, update: LinksUpdate) => void;
}

const PART_LABEL = "mb-1 flex items-center gap-1.5 text-xs uppercase tracking-wider text-sub";

/** One person's update: what they did, what's next, the blocker and its state. */
export function EntryCard({
  entry,
  blocker,
  today,
  editing,
  actions,
}: {
  entry: StandupEntry;
  /** The open blocker this update is one copy of: its age and where it was sent are the blocker's. */
  blocker?: StandupBlocker;
  today: string;
  editing: boolean;
  actions: EntryCardActions;
}) {
  const blocked = hasBlocker(entry);
  const resolved = blocked && Boolean(entry.blockerResolved);
  const who = entry.member;
  const dri = blocker ? driOn(blocker, entry) : entry.blockerDri;
  const words = FORMAT_LABELS[formatOf(entry)];
  const ppp = formatOf(entry) === "ppp";

  // Each of these removes the control pressed; focus goes where the user
  // carries on instead of falling to the page (see focus.ts).
  const articleRef = useRef<HTMLElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const resolveRef = useRef<HTMLButtonElement>(null);
  const reopenRef = useRef<HTMLButtonElement>(null);
  const closeEditor = (done: () => void) => {
    done();
    focusSoon(() => editRef.current);
  };
  // The card next to it takes its place (it stays drawn); with none left,
  // the tab's panel.
  const remove = () => {
    const el = articleRef.current;
    const next = (el?.nextElementSibling ?? el?.previousElementSibling) as HTMLElement | null;
    const target = next ?? el?.closest<HTMLElement>('[role="tabpanel"]');
    actions.onDelete(entry);
    target?.focus();
  };
  const resolve = () => {
    actions.onResolve(entry);
    focusSoon(() => reopenRef.current);
  };
  const reopen = () => {
    actions.onReopen(entry);
    focusSoon(() => resolveRef.current);
  };

  return (
    <article
      ref={articleRef}
      aria-label={`${who}'s update`}
      // Focus lands here when the card beside it is deleted.
      tabIndex={-1}
      className="ink-note min-w-0 space-y-3 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{ "--note": "var(--card)" } as CSSProperties}
    >
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
        <MemberBadge name={who} />
        <span className="min-w-0 break-words font-medium text-text">{who}</span>
        {(entry.date !== today || entry.mode === "async" || blocked || resolved) && (
          <span className="col-span-full row-start-2 flex flex-wrap items-center gap-2">
            {entry.date !== today && (
              <span className="text-xs text-sub font-data">{shortDay(entry.date)}</span>
            )}
            {entry.mode === "async" && (
              <Badge variant="outline" className="gap-1 text-xs">
                <Mail className="h-3 w-3" aria-hidden="true" />
                Async
              </Badge>
            )}
            {blocked && !resolved && (
              <Badge className="gap-1 border-danger/30 bg-danger/15 text-danger">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Blocker
              </Badge>
            )}
            {resolved && <span className="ink-stamp text-success">Resolved</span>}
          </span>
        )}
        {!editing && (
          <span className="col-start-3 row-start-1 ml-auto flex shrink-0 items-center">
            <IconButton
              ref={editRef}
              label={`Edit ${who}'s update`}
              icon={<Pencil className="h-4 w-4" />}
              className="text-sub hover:text-text"
              onClick={() => actions.onEdit(entry)}
            />
            <IconButton
              label={`Delete ${who}'s update`}
              icon={<Trash2 className="h-4 w-4" />}
              className="text-sub hover:text-danger"
              onClick={remove}
            />
          </span>
        )}
      </header>

      {editing ? (
        <EntryEditor
          // The name the card shows, which an earlier day may have given.
          entry={entry.mode === "async" && dri ? { ...entry, blockerDri: dri } : entry}
          today={today}
          onSave={(opened, values) => closeEditor(() => actions.onSave(opened, values))}
          onCancel={() => closeEditor(actions.onCancelEdit)}
        />
      ) : (
        <>
          {entry.yesterday.trim() && (
            <div>
              <p className={PART_LABEL}>
                <PartMark part="done" />
                {words.done}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-text">{entry.yesterday}</p>
            </div>
          )}
          {entry.today.trim() && (
            <div>
              <p className={PART_LABEL}>
                <PartMark part="next" />
                {words.next}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-text">{entry.today}</p>
            </div>
          )}
          {entry.handoff?.trim() && (
            <div>
              <p className={PART_LABEL}>
                <PartMark part="handover" />
                Hand-over
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-text">{entry.handoff}</p>
            </div>
          )}
          {(entry.description ?? "").trim() && (
            <div>
              <p className={PART_LABEL}>
                <PartMark part="note" />
                Notes
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-sub">
                {entry.description}
              </p>
            </div>
          )}
          {!blocked && entry.blockers.trim() && (
            <div>
              <p className="mb-1 text-xs uppercase tracking-wider text-sub">{words.problems}</p>
              <p className="whitespace-pre-wrap break-words text-sm text-sub">{entry.blockers}</p>
            </div>
          )}
          {blocked && (
            <div
              className={cn(
                "space-y-2 rounded-md border p-3",
                resolved ? "border-border bg-card" : "border-danger/30 bg-danger/5"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-sub">
                  {!resolved && (
                    <Barrier
                      level={AGE_LEVEL[ageTone(blockerAge(blocker?.since ?? entry.date, today))]}
                      className="h-8 w-8"
                    />
                  )}
                  {ppp ? "Problem" : "Blocker"}
                </p>
                {!resolved && <BlockerAge since={blocker?.since ?? entry.date} today={today} />}
              </div>
              <p
                className={cn(
                  "whitespace-pre-wrap break-words text-sm",
                  resolved ? "text-sub line-through" : "text-danger"
                )}
              >
                {entry.blockers}
              </p>
              <BlockerDri entry={{ blockerDri: dri }} />
              <div className="flex flex-wrap items-center gap-2">
                {resolved ? (
                  <Button
                    ref={reopenRef}
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="gap-1 text-xs"
                    aria-label={`Reopen ${who}'s blocker`}
                    onClick={reopen}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reopen
                  </Button>
                ) : (
                  <>
                    <Button
                      ref={resolveRef}
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="gap-1 text-xs text-success hover:bg-success/10 hover:text-success"
                      aria-label={`Mark resolved: ${who}'s blocker`}
                      onClick={resolve}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark resolved
                    </Button>
                    <BlockerSendTo
                      entry={blocker?.sent ?? entry}
                      since={blocker?.since}
                      dri={dri}
                      onLinksChange={actions.onLinksChange}
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
