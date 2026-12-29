"use client";

import dynamic from "next/dynamic";
import { useId, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Mic,
  RotateCcw,
  User,
} from "lucide-react";
import { Barrier } from "@/components/ink/barrier";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { useFlash } from "@/hooks/use-flash";
import { useDayPick } from "@/hooks/use-today";
import { AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import {
  blockerAge,
  blockerKey,
  openBlockers,
  openBlockersByEntry,
  resolvedBlockers,
  type StandupBlocker,
} from "@/lib/standup/blockers";
import { standupDigest, type StandupPlaces } from "@/lib/standup/entries";
import type { StandupEntry, StandupMode } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { BARRIER_FOLDED } from "@/lib/ink/drawings/options/standup";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { AMR_STANDUP } from "@/lib/mascot/pictures/standup";
import type { SummarySource } from "./digest-summary";
import {
  AGE_BOX,
  BlockerAge,
  BlockerDri,
  BlockerSendTo,
  EntryCard,
  type EntryCardActions,
} from "./entry-card";
import { byFocusKey, focusSoon } from "./focus";
import { weeklyMarkdown } from "./markdown";
import { AGE_LEVEL, Letters, MemberBadge } from "./marks";
import { ageTone, personKey, shortDay } from "./model";
import { ParticipationChart } from "./participation-chart";

// The async digest's summary, with the AI kit, loads once today has updates
// there: the live /standup page shares this view and never shows it.
const DigestSummary = dynamic(
  part(() => import("./digest-summary").then((m) => m.DigestSummary)),
  {
    ssr: false,
  }
);

function Stat({
  value,
  label,
  tone,
  picture,
}: {
  value: number | string;
  label: string;
  tone: string;
  /** What the number counts, drawn. Decorative. */
  picture?: ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-lg border border-border bg-surface p-3 text-center">
      <p className={cn("text-fluid-h3 font-data font-bold", tone)}>{value}</p>
      <p className="mt-0.5 text-xs text-sub">{label}</p>
      {/* The same room with and without a picture: a post moves nothing. */}
      <div className="mt-auto flex h-10 items-center justify-center pt-1" aria-hidden="true">
        {picture}
      </div>
    </div>
  );
}

function EntryGrid({
  entries,
  all,
  today,
  editingId,
  actions,
}: {
  /** The updates to show. */
  entries: readonly StandupEntry[];
  /** Every update: a blocker's age counts the days it was said before. */
  all: readonly StandupEntry[];
  today: string;
  editingId: string | null;
  actions: EntryCardActions;
}) {
  const blockers = useMemo(() => openBlockersByEntry(all), [all]);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-3">
      {entries.map((e) => (
        <EntryCard
          key={e.id}
          entry={e}
          blocker={blockers.get(e.id)}
          today={today}
          editing={editingId === e.id}
          actions={actions}
        />
      ))}
    </div>
  );
}

/**
 * Today's updates, in the order they were posted, with how many are still
 * to come. In async mode this is the digest, with Copy and a Markdown export
 * of the same text the agent's digest gives.
 */
export function TodayView({
  mode,
  entries,
  today,
  notYet,
  hasRoster,
  editingId,
  actions,
  onLoadExample,
  onCopyDigest,
  places,
  onSummarised,
}: {
  mode: StandupMode;
  /** Every entry (the first-run state needs to know there are none at all). */
  entries: readonly StandupEntry[];
  today: string;
  notYet: readonly string[];
  /** The team has a roster: without one nobody is expected, so Not yet has no count. */
  hasRoster: boolean;
  editingId: string | null;
  actions: EntryCardActions;
  onLoadExample: () => void;
  /** Resolves true once the digest is on the clipboard. */
  onCopyDigest: (digest: string) => Promise<boolean>;
  /** Where each poster works (Team Time), as the agent's digest reads it too. */
  places?: StandupPlaces;
  /** A summary was made (async mode): for the history log. */
  onSummarised?: (source: SummarySource) => void;
}) {
  const { flash, isFlashing } = useFlash();
  const digestCopied = isFlashing();
  const todays = useMemo(
    () => entries.filter((e) => e.date === today).sort((a, b) => a.timestamp - b.timestamp),
    [entries, today]
  );
  // People, not rows: the old async tool posted a fresh row on every post,
  // so one person can still have two for a day.
  const postedCount = new Set(todays.map((e) => personKey(e.member))).size;
  // Every open blocker, as the verdict and the Blockers tab count them.
  const open = useMemo(() => openBlockers(entries), [entries]);
  const digest = useMemo(() => standupDigest(entries, today, { places }), [entries, today, places]);
  const isAsync = mode === "async";
  const digestHeadingId = useId();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat
          value={postedCount}
          label="Posted"
          tone="text-accent"
          picture={<Letters count={postedCount} posted />}
        />
        {hasRoster ? (
          <Stat
            value={notYet.length}
            label="Not yet"
            tone="text-warning"
            picture={<Letters count={notYet.length} posted={false} />}
          />
        ) : (
          // A 0 here read as everyone in; with no team, nobody is counted.
          <Stat value="—" label="Not yet: add your team" tone="text-sub" />
        )}
        <Stat
          value={open.length}
          label="Open blockers"
          tone="text-danger"
          picture={
            // Painted by the oldest one's age, which stands first.
            open.length > 0 && (
              <Barrier level={AGE_LEVEL[ageTone(blockerAge(open[0].since, today))]} />
            )
          }
        />
      </div>

      {isAsync && todays.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={digestHeadingId} className="text-xs uppercase tracking-wider text-sub">
            Today&apos;s digest
          </h3>
          <div
            role="group"
            aria-labelledby={digestHeadingId}
            className="flex flex-wrap items-center gap-2"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() =>
                void onCopyDigest(digest).then((ok) => {
                  if (ok) flash("Digest copied");
                })
              }
            >
              {digestCopied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {digestCopied ? "Digest copied" : "Copy digest"}
            </Button>
            <ExportButton
              filename={`standup-digest-${today}`}
              clipboardText={digest}
              markdown={digest}
            />
          </div>
        </div>
      )}

      {isAsync && todays.length > 0 && (
        <DigestSummary
          entries={entries}
          today={today}
          notYet={notYet}
          places={places}
          digest={digest}
          onCopy={onCopyDigest}
          onSummarised={onSummarised}
        />
      )}

      {todays.length === 0 ? (
        <EmptyState
          picture={AMR_STANDUP}
          icon={isAsync ? Mail : Mic}
          action={entries.length === 0 ? <LoadExampleButton onLoad={onLoadExample} /> : undefined}
        >
          {entries.length === 0
            ? "No standup updates yet. Post the first one above, or load an example to see a filled-in standup."
            : `No updates for ${shortDay(today)} yet. Post the first one above.`}
        </EmptyState>
      ) : (
        <EntryGrid
          entries={todays}
          all={entries}
          today={today}
          editingId={editingId}
          actions={actions}
        />
      )}

      {/* Async mode has its own "Who hasn't posted" panel. */}
      {!isAsync && notYet.length > 0 && todays.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-sub">Not posted yet</p>
          <ul className="flex flex-wrap gap-2">
            {notYet.map((m) => (
              <li
                key={m}
                className="flex items-center gap-2 rounded-md border border-border bg-card py-1 pl-1.5 pr-3 text-sm text-sub [overflow-wrap:anywhere]"
              >
                <MemberBadge name={m} />
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Any day's updates, filtered by person, with the day's digest and the week's. */
export function HistoryView({
  entries,
  today,
  teamSize,
  editingId,
  actions,
  places,
}: {
  entries: readonly StandupEntry[];
  today: string;
  teamSize: number;
  editingId: string | null;
  actions: EntryCardActions;
  /** The same places as Today's digest, so any day's digest reads the same. */
  places?: StandupPlaces;
}) {
  const dates = useMemo(
    () =>
      Array.from(new Set([today, ...entries.map((e) => e.date)])).sort((a, b) =>
        b.localeCompare(a)
      ),
    [entries, today]
  );
  const people = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const e of entries)
      if (!byKey.has(personKey(e.member))) byKey.set(personKey(e.member), e.member);
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [entries]);
  const [date, setDate] = useDayPick(today);
  const [picked, setPerson] = useState("all");
  const day = dates.includes(date) ? date : today;
  // Someone whose last update was deleted drops out of the filter, as a day does.
  const person = people.find((m) => personKey(m) === personKey(picked)) ?? "all";
  const shown = entries
    .filter(
      (e) => e.date === day && (person === "all" || personKey(e.member) === personKey(person))
    )
    .sort((a, b) => a.timestamp - b.timestamp);
  const digest = useMemo(() => standupDigest(entries, day, { places }), [entries, day, places]);
  const weekly = useMemo(() => weeklyMarkdown(entries), [entries]);
  const dayExportId = useId();
  const weekExportId = useId();
  const select =
    "h-11 min-w-0 max-w-full rounded-md border border-border bg-surface-deep px-3 text-sm text-text focus:border-accent/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-fine:md:h-9";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
          <select
            value={day}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Day"
            className={select}
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {d === today ? `Today (${shortDay(d)})` : `${shortDay(d)} · ${d}`}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <User className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
          <select
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            aria-label="Filter by person"
            className={select}
          >
            <option value="all">Everyone</option>
            {people.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        {/* Each Export menu is named by its label, so the two can be told apart. */}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <div role="group" aria-labelledby={dayExportId} className="flex items-center gap-2">
            <span id={dayExportId} className="text-xs text-sub">
              Day digest
            </span>
            <ExportButton filename={`standup-${day}`} clipboardText={digest} markdown={digest} />
          </div>
          <div role="group" aria-labelledby={weekExportId} className="flex items-center gap-2">
            <span id={weekExportId} className="text-xs text-sub">
              Week
            </span>
            <ExportButton filename="standup-weekly" clipboardText={weekly} markdown={weekly} />
          </div>
        </div>
      </div>

      {shown.length > 0 ? (
        <EntryGrid
          entries={shown}
          all={entries}
          today={today}
          editingId={editingId}
          actions={actions}
        />
      ) : (
        <div className="flex items-center justify-center gap-3 py-8">
          <AmrStill picture={AMR_NO_MATCH_FILTER} size="sm" decorative />
          <p className="min-w-0 text-sm text-sub">
            No updates for {shortDay(day)}
            {person !== "all" ? ` from ${person}` : ""}.
          </p>
        </div>
      )}

      <ParticipationChart entries={entries} today={today} teamSize={teamSize} />
    </div>
  );
}

/** "Said on 3 days" for a blocker that came up on more than one; nothing for one day. */
function SaidOn({ blocker }: { blocker: StandupBlocker }) {
  if (blocker.days < 2) return null;
  return <span className="text-xs text-sub">Said on {blocker.days} days</span>;
}

/**
 * Every open blocker, oldest first with its age, and the resolved ones (to
 * reopen). One said on several days is one row, and Resolve and Reopen take
 * all its days together; one that came back after a Resolve is a row of its
 * own each time.
 */
export function BlockersView({
  entries,
  today,
  actions,
}: {
  entries: readonly StandupEntry[];
  today: string;
  actions: EntryCardActions;
}) {
  const open = useMemo(() => openBlockers(entries), [entries]);
  const resolved = useMemo(() => resolvedBlockers(entries), [entries]);
  // A blocker moves between the lists, taking the pressed button with it:
  // focus follows it to its new button.
  const resolve = (e: StandupEntry) => {
    actions.onResolve(e);
    focusSoon(byFocusKey(`blocker-reopen:${e.id}`));
  };
  const reopen = (e: StandupEntry) => {
    actions.onReopen(e);
    focusSoon(byFocusKey(`blocker-resolve:${blockerKey(e)}`));
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="standup-open-blockers">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-danger" aria-hidden="true" />
          <h3
            id="standup-open-blockers"
            className="text-sm font-medium uppercase tracking-wider text-text"
          >
            Open blockers
          </h3>
          {open.length > 0 && (
            <span className="rounded-full border border-danger/30 bg-danger/15 px-2 text-xs font-data text-danger">
              {open.length}
            </span>
          )}
        </div>
        {open.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface py-8 text-center text-sm text-sub">
            <AmrStill picture={AMR_CLEAR_ROAD} size="sm" decorative className="mx-auto mb-2" />
            No open blockers. All clear!
          </div>
        ) : (
          <ul className="space-y-3">
            {open.map((b) => (
              <li
                key={b.key}
                className={cn(
                  "flex items-start gap-3 rounded-lg border p-4",
                  AGE_BOX[ageTone(blockerAge(b.since, today))]
                )}
              >
                <Barrier
                  level={AGE_LEVEL[ageTone(blockerAge(b.since, today))]}
                  className="h-10 w-10 sm:h-14 sm:w-14"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <MemberBadge name={b.entry.member} />
                    <span className="min-w-0 text-sm font-medium text-text">{b.entry.member}</span>
                    <span className="text-xs text-sub font-data">{shortDay(b.since)}</span>
                    <SaidOn blocker={b} />
                    <span className="ml-auto">
                      <BlockerAge since={b.since} today={today} />
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-text">
                    {b.entry.blockers}
                  </p>
                  <BlockerDri entry={{ blockerDri: b.dri }} />
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                    <BlockerSendTo
                      entry={b.sent}
                      since={b.since}
                      dri={b.dri}
                      onLinksChange={actions.onLinksChange}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Resolve ${b.entry.member}'s blocker`}
                      data-focus-key={`blocker-resolve:${b.key}`}
                      onClick={() => resolve(b.entry)}
                      className="gap-1.5 text-xs text-success hover:bg-success/10 hover:text-success"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Resolve
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {resolved.length > 0 && (
        <section aria-labelledby="standup-resolved-blockers">
          <div className="mb-3 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
            <h3
              id="standup-resolved-blockers"
              className="text-sm font-medium uppercase tracking-wider text-sub"
            >
              Resolved
            </h3>
          </div>
          <ul className="space-y-2">
            {resolved.map((b) => (
              <li
                key={b.key}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border p-3"
              >
                <InkArt drawing={BARRIER_FOLDED} still className="h-9 w-9 shrink-0" />
                <span className="min-w-0 text-sm font-medium text-sub">{b.entry.member}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm text-sub line-through">{b.entry.blockers}</p>
                  <BlockerDri entry={{ blockerDri: b.dri }} />
                </div>
                <span className="text-xs text-sub font-data">{shortDay(b.entry.date)}</span>
                <SaidOn blocker={b} />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="gap-1 text-xs"
                  aria-label={`Reopen ${b.entry.member}'s blocker`}
                  data-focus-key={`blocker-reopen:${b.entry.id}`}
                  onClick={() => reopen(b.entry)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reopen
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
