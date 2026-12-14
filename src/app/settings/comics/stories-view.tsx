"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ChevronDown, ChevronUp, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  LAUNCH_EPS,
  MAX_SCHEDULE_ITEMS,
  QUEUE_WARNING_WEEKS,
  queueWeeksLeft,
  scheduleQueue,
  unreleasedWeekly,
  type ScheduledRelease,
} from "@/lib/comics/queue";
import {
  UNUSED_ART_BATCH,
  everReleased,
  storyState,
  type OwnerStorySummary,
} from "@/lib/comics/story-input";
import { PortalError, errorMessage, portalApi, type UnusedFile } from "./portal-api";

/** Cards each section of the list shows before "Show more": Drafts can hold 1,600. */
export const CARDS_SHOWN = 50;
/** How a read of the list went: "stale" when a newer list took its place. */
export type ListRead = "ok" | "stale" | "failed";
/** A save with no answer at all: the plan lives only on this page meanwhile. */
const NO_ANSWER =
  "No answer came back. Keep this page open: the plan below is only on this page until the rest is saved.";

const AAW_QUERY = /^aaw[-\s]*(\d+)$/i;

/**
 * Whether a story answers the "Find a story" box. A number finds that episode,
 * "AAW-15" or "aaw 15" the edition with that source id (AAW-015), and anything
 * else the stories whose title has every word of it. An empty box finds all.
 */
export function storyMatches(
  story: Pick<OwnerStorySummary, "ep" | "sourceId" | "title">,
  query: string
): boolean {
  const q = query.trim();
  if (q === "") return true;
  if (/^\d+$/.test(q)) return story.ep === Number(q);
  const aaw = AAW_QUERY.exec(q);
  if (aaw) return story.sourceId === `AAW-${String(Number(aaw[1])).padStart(3, "0")}`;
  const title = story.title.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((word) => title.includes(word));
}

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
};

export function formatRelease(iso: string): string {
  return new Date(iso).toLocaleString(undefined, DATE_FORMAT);
}

function QueueNotice({ stories, now }: { stories: readonly OwnerStorySummary[]; now: number }) {
  const weeks = queueWeeksLeft(stories, now);
  const scheduled = stories.some(
    (s) => s.collection === "weekly" && storyState(s.releaseAt, now) === "scheduled"
  );
  if (!scheduled) {
    return (
      <p role="status" className="rounded-md border border-border p-3 text-sm text-warning">
        Nothing is scheduled, so no new story will come out.
      </p>
    );
  }
  const text = `The queue runs out in ${weeks} ${weeks === 1 ? "week" : "weeks"}.`;
  return weeks < QUEUE_WARNING_WEEKS ? (
    <p
      role="alert"
      className="rounded-md border border-border p-3 text-sm font-medium text-warning"
    >
      {text} Time to add more stories.
    </p>
  ) : (
    <p className="rounded-md border border-border p-3 text-sm text-sub">{text}</p>
  );
}

/**
 * Sends a schedule in chunks of MAX_SCHEDULE_ITEMS, one after another, and
 * stops at the first that fails. Each chunk's answer is the whole list, handed
 * on as it comes with the stamp its request took (see comics-portal). Returns
 * how many dates were written, with the error if one stopped it: a failed
 * chunk says how many of its own it had written.
 */
export async function sendSchedule(
  plan: readonly ScheduledRelease[],
  allowUnreviewed: boolean,
  onStories: (stories: OwnerStorySummary[], stamp: number) => void,
  nextStamp: () => number = () => 0
): Promise<{ saved: number; error: unknown }> {
  let saved = 0;
  for (let i = 0; i < plan.length; i += MAX_SCHEDULE_ITEMS) {
    const chunk = plan.slice(i, i + MAX_SCHEDULE_ITEMS);
    const stamp = nextStamp();
    try {
      const { stories } = await portalApi.schedule(chunk, allowUnreviewed);
      saved += chunk.length;
      onStories(stories, stamp);
    } catch (error) {
      const partly = error instanceof PortalError ? error.detail.saved : undefined;
      if (typeof partly === "number" && partly > 0) saved += Math.min(partly, chunk.length);
      return { saved, error };
    }
  }
  return { saved, error: null };
}

function ScheduleQueue({
  stories,
  now,
  onStories,
  onRefresh,
  listStamp,
  nextStamp,
}: {
  stories: readonly OwnerStorySummary[];
  now: number;
  onStories: (stories: OwnerStorySummary[], stamp: number) => void;
  /** Reads the list again, after a schedule that stopped partway. */
  onRefresh: () => Promise<ListRead>;
  /** The stamp of the request whose list is on screen (see comics-portal). */
  listStamp: number;
  /** A stamp later than every request started so far. */
  nextStamp: () => number;
}) {
  const [date, setDate] = useState("");
  const [plan, setPlan] = useState<ScheduledRelease[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  // A save that stopped partway, or whose outcome isn't known, keeps its plan on
  // screen to finish as planned. `stoppedAt` is the stamp it took when it
  // stopped: while the list on screen came from a request started after that
  // (a read here, the portal's own retry, the finish's own chunks), what went
  // in is known. A list from a request started before, such as a reorder's
  // late answer, may predate the writes, so it sends the plan back to a check.
  // `stopInfo` says what the save got to; `readFailed` that this plan's last
  // read didn't come.
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const [stopInfo, setStopInfo] = useState<{
    saved: number;
    total: number;
    refused: boolean;
  } | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [reading, setReading] = useState(0);
  // Bumped whenever a plan is left or stops again, so a read that comes back
  // for an earlier one can't say this one's list couldn't be read.
  const generation = useRef(0);
  const stopped = stoppedAt !== null;
  const checked = stoppedAt !== null && listStamp > stoppedAt;
  const [includeUnreviewed, setIncludeUnreviewed] = useState(false);

  const queue = useMemo(() => unreleasedWeekly(stories, now), [stories, now]);
  const ready = queue.filter((s) => s.problemCount === 0);
  const notReady = queue.length - ready.length;
  // A story that already has its date was let through when it got it, so it
  // keeps its place: left out, it would keep its old Sunday while the rest
  // moved up into it.
  const unchecked = ready.filter((s) => s.unreviewedCount > 0 && !s.releaseAt);
  const unreviewedStories = unchecked.length;
  const panelsToReview = unchecked.reduce((sum, s) => sum + s.unreviewedCount, 0);
  const chosen = includeUnreviewed ? ready : ready.filter((s) => !unchecked.includes(s));
  const byEp = new Map(stories.map((s) => [s.ep, s]));
  // A fresh queue starting at 27, as at the cutover, before any weekly story has
  // been out: only then may its launch date have passed. Once one has, a past
  // date would send every queued story out at once.
  const launches =
    chosen.some((s) => (LAUNCH_EPS as readonly number[]).includes(s.ep)) &&
    !stories.some((s) => s.collection === "weekly" && everReleased(s, now));

  // Once a story is out it leaves the queue, so previewing the same launch date
  // again wouldn't give the rest the dates they were planned for: the dates that
  // didn't go in are sent as planned instead. One out on another date, or gone,
  // is left alone: the route would refuse the lot for it.
  const itemState = (item: ScheduledRelease): "saved" | "out" | "gone" | "todo" => {
    const story = byEp.get(item.ep);
    if (!story) return "gone";
    if (Date.parse(story.releaseAt ?? "") === Date.parse(item.releaseAt)) return "saved";
    return everReleased(story, now) ? "out" : "todo";
  };
  const toSend = !plan
    ? null
    : !stopped
      ? plan
      : checked
        ? plan.filter((item) => itemState(item) === "todo")
        : [];
  const mark = (item: ScheduledRelease) => {
    if (stopped && !checked) return null;
    if (stopped) {
      const state = itemState(item);
      if (state === "saved") return " (saved)";
      if (state === "out") return " (out already, on another date)";
      if (state === "gone") return " (no longer in the list)";
    }
    return Date.parse(item.releaseAt) <= now ? " (out as soon as you save)" : null;
  };
  const allSaved = Boolean(
    plan && stopped && checked && plan.every((item) => itemState(item) === "saved")
  );
  /** Leaves any half-saved plan behind: what's on screen is a new start. */
  const leaveStopped = () => {
    generation.current += 1;
    setStoppedAt(null);
    setStopInfo(null);
    setReadFailed(false);
  };

  // A reload or a closed tab would lose a plan that is saving or half-saved,
  // until the list shows there is nothing left of it to send.
  const nothingLeft = stopped && checked && !allSaved && (!toSend || toSend.length === 0);
  const atRisk = saving || (stopped && plan !== null && !nothingLeft);
  useEffect(() => {
    if (nothingLeft) setError(null);
  }, [nothingLeft]);
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  useEffect(() => {
    if (!allSaved) return;
    leaveStopped();
    setPlan(null);
    setError(null);
    setDone(true);
  }, [allSaved]);

  const recheck = async () => {
    const asked = generation.current;
    setReading((n) => n + 1);
    setReadFailed(false);
    const read = await onRefresh();
    setReading((n) => n - 1);
    // One a newer list overtook didn't fail: that list says what's known.
    if (read === "failed" && asked === generation.current) setReadFailed(true);
  };

  const stopNote = (() => {
    // All in: the plan closes as "Dates saved." once this render is drawn.
    if (!stopInfo || allSaved) return null;
    // About the last save only: earlier ones may have put others in.
    const { saved, total, refused } = stopInfo;
    const got =
      saved > 0
        ? `${saved} of the ${total} dates sent went in before it stopped. `
        : refused
          ? total === 1
            ? "The date sent didn't go in. "
            : `None of the ${total} dates sent went in. `
          : checked
            ? ""
            : "It isn't known yet which dates went in. ";
    if (!checked) {
      return `${got}Once the list has been read again, save the other dates below to finish: each keeps the date it was planned for.`;
    }
    return toSend && toSend.length > 0
      ? `${got}Save the other dates below to finish: each keeps the date it was planned for.`
      : `${got}The other dates are out already or no longer in the list, as marked below.`;
  })();

  /** Asks before a half-saved plan is dropped; true to go ahead. */
  const dropStopped = () =>
    !stopped || window.confirm("The dates that didn't go in will be dropped. Start a new plan?");

  const preview = () => {
    const next = scheduleQueue(
      chosen.map((s) => s.ep),
      date,
      { launchDay: launches }
    );
    // Checked before anything is dropped: a refused date keeps a stopped plan.
    if (!next || (!launches && Date.parse(next[0]?.releaseAt ?? "") <= now)) {
      setDone(false);
      if (stopped) {
        setError("Choose a launch date in the future. The plan below is kept.");
        return;
      }
      setPlan(null);
      setError("Choose a launch date in the future.");
      return;
    }
    if (!dropStopped()) return;
    setDone(false);
    leaveStopped();
    setError(null);
    setPlan(next);
  };

  const save = async () => {
    if (!toSend || toSend.length === 0) return;
    const at = Date.now();
    const passed = toSend.filter((item) => Date.parse(item.releaseAt) <= at).length;
    if (
      passed > 0 &&
      !window.confirm(
        passed === 1
          ? "1 story has a date that has passed and goes out as soon as you save. Save these dates?"
          : `${passed} stories have dates that have passed and go out as soon as you save. Save these dates?`
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    const { saved, error: failure } = await sendSchedule(
      toSend,
      includeUnreviewed,
      onStories,
      nextStamp
    );
    setSaving(false);
    // Every date went in even if the list couldn't be read back after: done.
    if (!failure || saved >= toSend.length) {
      leaveStopped();
      setPlan(null);
      setDone(true);
      if (failure) void onRefresh();
      return;
    }
    setError(
      failure instanceof PortalError && failure.status === 0 ? NO_ANSWER : errorMessage(failure)
    );
    // A refusal (4xx) comes before anything is written, so with nothing saved a
    // new plan simply went nowhere. Anything else (no answer, a server error)
    // may have written some dates: read the list again and finish from it.
    const refused = failure instanceof PortalError && failure.status >= 400 && failure.status < 500;
    if (saved === 0 && refused && !stopped) return;
    generation.current += 1;
    setStoppedAt(nextStamp());
    setStopInfo({ saved, total: toSend.length, refused });
    void recheck();
  };

  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">
        Schedule the queue
      </summary>
      <div className="mt-2 space-y-3">
        <p className="text-sm text-sub">
          {launches
            ? "Episodes 27 to 30 go out on the launch date, then one every Sunday at 07:00 UTC in number order."
            : "The first story goes out on the first Sunday after this date, then one every Sunday at 07:00 UTC in number order."}{" "}
          You can still change any story&apos;s date afterwards.
        </p>
        {notReady > 0 ? (
          <p className="text-sm text-sub">
            {notReady} {notReady === 1 ? "story isn't" : "stories aren't"} ready and will be left
            out.
          </p>
        ) : null}
        {unreviewedStories > 0 ? (
          <div className="space-y-1 rounded-md border border-border p-3 text-sm">
            <p className="text-warning">
              {unreviewedStories} {unreviewedStories === 1 ? "story has" : "stories have"}{" "}
              {panelsToReview} {panelsToReview === 1 ? "panel" : "panels"} nobody has reviewed.
              Descriptions go into the public page as they are, so these are left out unless you
              include them.
            </p>
            <label className="flex min-h-11 items-center gap-2 text-text">
              <input
                type="checkbox"
                checked={includeUnreviewed}
                disabled={saving}
                className="size-5"
                onChange={(e) => {
                  setIncludeUnreviewed(e.target.checked);
                  // A half-saved plan stays: the box only says whether it may go as is.
                  if (!stopped) setPlan(null);
                }}
              />
              Include them anyway
            </label>
          </div>
        ) : null}
        <Field label="Launch date">
          {(props) => (
            <Input
              {...props}
              type="date"
              value={date}
              disabled={saving}
              onChange={(e) => {
                if (!dropStopped()) return;
                setDate(e.target.value);
                setPlan(null);
                if (stopped) setError(null);
                leaveStopped();
              }}
            />
          )}
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={saving || !date || chosen.length === 0}
          onClick={preview}
        >
          Preview the dates
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {stopNote ? (
          <p role="status" className="text-sm text-text">
            {stopNote}
          </p>
        ) : null}
        {stopped && !checked && readFailed ? (
          <p role="alert" className="text-sm text-danger">
            The list couldn&apos;t be read again, so which dates went in isn&apos;t known yet. Check
            again before saving the rest.
          </p>
        ) : null}
        {done ? (
          <p role="status" className="text-sm text-sub">
            Dates saved.
          </p>
        ) : null}
        {plan ? (
          <div className="space-y-2">
            <ol className="max-h-80 space-y-1 overflow-y-auto text-sm">
              {plan.map((item) => (
                <li key={item.ep} className="rounded-md border border-border p-2">
                  <span className="font-medium text-text">
                    {item.ep}. {byEp.get(item.ep)?.title}
                  </span>
                  <span className="block text-sub">
                    {formatRelease(item.releaseAt)}
                    {mark(item)}
                  </span>
                  {(byEp.get(item.ep)?.unreviewedCount ?? 0) > 0 ? (
                    <span className="block text-warning">Not reviewed yet</span>
                  ) : null}
                </li>
              ))}
            </ol>
            {stopped && !checked ? (
              <Button
                type="button"
                variant="outline"
                disabled={reading > 0}
                onClick={() => void recheck()}
              >
                Check what was saved
              </Button>
            ) : toSend && toSend.length > 0 ? (
              <Button type="button" variant="toolkit" disabled={saving} onClick={save}>
                {stopped
                  ? `Save the other ${toSend.length} ${toSend.length === 1 ? "date" : "dates"}`
                  : `Save these ${plan.length} dates`}
              </Button>
            ) : stopped && !allSaved ? (
              <p role="status" className="text-sm text-sub">
                Nothing left to save.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </details>
  );
}

function UnusedArt() {
  const [files, setFiles] = useState<UnusedFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      setFiles((await portalApi.unusedArt()).files);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Deletes the whole list, in chunks of the most the route takes at once, after
   * one confirm with the real total. A chunk that fails stops the rest, and the
   * list is read again either way, so what's shown is what's left.
   */
  const remove = async () => {
    if (!files || files.length === 0) return;
    const paths = files.map((f) => f.path);
    const total = paths.length;
    const noun = total === 1 ? "file" : "files";
    if (!window.confirm(`Delete ${total} unused ${noun}? This can't be undone.`)) return;
    setBusy(true);
    setError(null);
    let deleted = 0;
    let failure: string | null = null;
    setProgress(`Deleted 0 of ${total}…`);
    for (let i = 0; i < total; i += UNUSED_ART_BATCH) {
      try {
        deleted += (await portalApi.deleteUnusedArt(paths.slice(i, i + UNUSED_ART_BATCH))).removed;
        setProgress(`Deleted ${deleted} of ${total}…`);
      } catch (err) {
        failure = `${errorMessage(err)} It stopped after deleting ${deleted} of ${total}.`;
        break;
      }
    }
    setProgress(failure ? null : `Deleted ${deleted} of ${total} ${noun}.`);
    try {
      setFiles((await portalApi.unusedArt()).files);
    } catch (err) {
      if (!failure) failure = errorMessage(err);
    }
    setError(failure);
    setBusy(false);
  };

  const megabytes = files ? files.reduce((sum, f) => sum + f.size, 0) / 1_048_576 : 0;
  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">Unused art</summary>
      <div className="mt-2 space-y-3">
        <p className="text-sm text-sub">
          Replacing art or deleting a draft leaves the old files in storage. Nothing removes them
          until you do. Files from the last day aren&apos;t listed. A draft on another device may
          still point at one of these: if it does, saving that draft asks for the picture again.
        </p>
        <Button type="button" variant="outline" disabled={busy} onClick={check}>
          Check for unused art
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {progress ? (
          <p role="status" className="text-sm text-sub">
            {progress}
          </p>
        ) : null}
        {files ? (
          files.length === 0 ? (
            <p className="text-sm text-sub">No unused art.</p>
          ) : (
            <>
              <p className="text-sm text-text">
                {files.length} files, {megabytes.toFixed(1)} MB.
              </p>
              <ul className="max-h-48 space-y-1 overflow-y-auto break-all font-mono text-xs text-sub">
                {files.map((file) => (
                  <li key={file.path}>{file.path}</li>
                ))}
              </ul>
              <Button type="button" variant="destructive" disabled={busy} onClick={remove}>
                Delete these files
              </Button>
            </>
          )
        ) : null}
      </div>
    </details>
  );
}

function StoryCard({
  story,
  now,
  unsaved,
  onEdit,
  onMove,
}: {
  story: OwnerStorySummary;
  now: number;
  unsaved: boolean;
  onEdit: () => void;
  onMove?: (step: -1 | 1) => void;
}) {
  const state = storyState(story.releaseAt, now);
  const problems = story.problemCount;
  const reviewing = story.unreviewedCount;
  return (
    // data-ep lets "Show more" find the first new card's Edit button, its first.
    <Card data-ep={story.ep}>
      <CardContent className="space-y-2 p-3">
        <div>
          <p className="font-medium text-text">
            {story.ep}. {story.title || "Untitled"}
          </p>
          <p className="text-sm text-sub">
            {state === "draft"
              ? "Draft"
              : `${state === "scheduled" ? "Scheduled" : "Released"}: ${formatRelease(story.releaseAt!)}`}
          </p>
          {problems > 0 ? (
            <p className="text-sm text-warning">Not ready: {problems} to fix.</p>
          ) : null}
          {reviewing > 0 ? (
            <p className="text-sm text-sub">{reviewing} panels need review.</p>
          ) : null}
          {story.firstReleasedAt && state === "draft" ? (
            <p className="text-sm text-sub">Unpublished. It has been out, so its number stays.</p>
          ) : null}
          {unsaved ? <p className="text-sm text-sub">Has unsaved changes on this device.</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="mr-auto" onClick={onEdit}>
            Edit
          </Button>
          {onMove ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Move episode ${story.ep} earlier`}
                onClick={() => onMove(-1)}
              >
                <ChevronUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Move episode ${story.ep} later`}
                onClick={() => onMove(1)}
              >
                <ChevronDown aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * The two numbers a move swaps, as the reorder route wants them: the slots are
 * the numbers sorted, and each takes the story at its place in the order, so
 * swapping the stories at a < b is [b, a]. Null at either end of the queue.
 */
export function swapPair(queueEps: readonly number[], ep: number, step: -1 | 1): number[] | null {
  const at = queueEps.indexOf(ep);
  const other = at < 0 ? undefined : queueEps[at + step];
  if (other === undefined) return null;
  return [Math.max(ep, other), Math.min(ep, other)];
}

interface StoriesViewProps {
  stories: OwnerStorySummary[] | null;
  loadError: string | null;
  unsavedEps: ReadonlySet<number>;
  /** A form is open. Moving stories under it would make its next save overwrite another one. */
  editing: boolean;
  onEdit: (ep: number | null) => void;
  onStories: (stories: OwnerStorySummary[], stamp: number) => void;
  onRetry: () => Promise<ListRead>;
  /** The stamp of the request whose list is on screen, and a new one (see comics-portal). */
  listStamp: number;
  nextStamp: () => number;
}

type Section = "scheduled" | "drafts" | "released";
const FIRST_LIMITS: Readonly<Record<Section, number>> = {
  scheduled: CARDS_SHOWN,
  drafts: CARDS_SHOWN,
  released: CARDS_SHOWN,
};

export function StoriesView({
  stories,
  loadError,
  unsavedEps,
  editing,
  onEdit,
  onStories,
  onRetry,
  listStamp,
  nextStamp,
}: StoriesViewProps) {
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [query, setQuery] = useState("");
  const [limits, setLimits] = useState(FIRST_LIMITS);
  const root = useRef<HTMLDivElement>(null);
  /** The first card "Show more" brought in: its Edit button takes focus once it's drawn. */
  const focusEp = useRef<number | null>(null);
  const releasedRef = useRef<HTMLDetailsElement>(null);
  /** Whether Released was open before a search opened it, to put it back after. */
  const releasedWasOpen = useRef<boolean | null>(null);

  // Read in an effect: the server's clock would disagree with the browser's on hydration.
  useEffect(() => setNow(Date.now()), [stories]);

  const queue = useMemo(() => unreleasedWeekly(stories ?? [], now), [stories, now]);
  const queueEps = useMemo(() => queue.map((s) => s.ep), [queue]);
  const queueSet = useMemo(() => new Set(queueEps), [queueEps]);
  const lists = useMemo(() => {
    const all = stories ?? [];
    return {
      scheduled: all.filter((s) => storyState(s.releaseAt, now) === "scheduled"),
      drafts: all.filter((s) => storyState(s.releaseAt, now) === "draft"),
      released: all.filter((s) => storyState(s.releaseAt, now) === "released").reverse(),
    };
  }, [stories, now]);
  const searching = query.trim() !== "";
  const shown: Record<Section, OwnerStorySummary[]> = searching
    ? {
        scheduled: lists.scheduled.filter((s) => storyMatches(s, query)),
        drafts: lists.drafts.filter((s) => storyMatches(s, query)),
        released: lists.released.filter((s) => storyMatches(s, query)),
      }
    : lists;
  const matches = shown.scheduled.length + shown.drafts.length + shown.released.length;

  useEffect(() => {
    const ep = focusEp.current;
    if (ep === null) return;
    focusEp.current = null;
    root.current?.querySelector<HTMLElement>(`[data-ep="${ep}"] button`)?.focus();
  }, [limits]);

  // Matches in Released are no use folded away. Left uncontrolled, so the owner
  // can still fold it while searching; clearing the search puts it back as it was.
  useEffect(() => {
    const details = releasedRef.current;
    if (!details) return;
    if (searching) {
      if (releasedWasOpen.current === null) releasedWasOpen.current = details.open;
      details.open = true;
    } else if (releasedWasOpen.current !== null) {
      details.open = releasedWasOpen.current;
      releasedWasOpen.current = null;
    }
  }, [searching, query]);

  /** A move can carry a story past its section's last card: the limit grows to keep it on show. */
  const keepShown = (ep: number) => {
    for (const section of ["scheduled", "drafts"] as const) {
      const at = lists[section].findIndex((s) => s.ep === ep);
      if (at < 0) continue;
      setLimits((l) => (at < l[section] ? l : { ...l, [section]: at + 1 }));
      return;
    }
  };

  const move = async (ep: number, step: -1 | 1) => {
    // Just the pair: sending the whole queue would mean well over a thousand numbers.
    const order = swapPair(queueEps, ep, step);
    if (!order || moving) return;
    if (editing) {
      setError("Close the story you have open before moving stories.");
      return;
    }
    setMoving(true);
    setError(null);
    try {
      const stamp = nextStamp();
      const { stories: fresh } = await portalApi.reorder(order);
      onStories(fresh, stamp);
      // Dates stay with the numbers, so the story's new number is in the same place in the list.
      keepShown(order[0] === ep ? order[1] : order[0]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMoving(false);
    }
  };

  const showMore = (section: Section) => {
    focusEp.current = shown[section][limits[section]]?.ep ?? null;
    setLimits((l) => ({ ...l, [section]: l[section] + CARDS_SHOWN }));
  };

  const cards = (section: Section) => {
    const list = shown[section];
    const limit = limits[section];
    const rest = list.length - limit;
    return (
      <>
        {list.slice(0, limit).map((story) => (
          <StoryCard
            key={story.ep}
            story={story}
            now={now}
            unsaved={unsavedEps.has(story.ep)}
            onEdit={() => onEdit(story.ep)}
            onMove={
              // Hidden while searching: the story it would swap with may be filtered out.
              story.collection === "weekly" && !searching && queueSet.has(story.ep)
                ? (step) => move(story.ep, step)
                : undefined
            }
          />
        ))}
        {rest > 0 ? (
          <Button type="button" variant="outline" onClick={() => showMore(section)}>
            Show {Math.min(CARDS_SHOWN, rest)} more of {rest}
          </Button>
        ) : null}
      </>
    );
  };

  const count = (section: Section) =>
    searching
      ? `${shown[section].length} of ${lists[section].length}`
      : String(lists[section].length);

  const empty = (text: string) => (
    <p className="text-sm text-sub">{searching ? "No matches." : text}</p>
  );

  return (
    <div ref={root} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="toolkit" onClick={() => onEdit(null)}>
          <Plus aria-hidden="true" />
          New story
        </Button>
        <Button asChild variant="outline">
          <Link href="/settings/comics/import">
            <Upload aria-hidden="true" />
            Import a batch
          </Link>
        </Button>
      </div>

      {loadError ? (
        <div role="alert" className="space-y-2 rounded-md border border-border p-3 text-sm">
          <p className="text-danger">{loadError}</p>
          <Button type="button" variant="outline" onClick={() => void onRetry()}>
            Try again
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {!stories ? (
        loadError ? null : (
          <p className="text-sm text-sub">Loading stories…</p>
        )
      ) : (
        <>
          <div className="space-y-1">
            <Field
              label="Find a story"
              hint="An episode number, an AAW number or words from the title."
            >
              {(props) => (
                <Input
                  {...props}
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimits(FIRST_LIMITS);
                  }}
                />
              )}
            </Field>
            {/* Always there, so a screen reader hears the count change. */}
            <p role="status" aria-live="polite" className="text-sm text-sub">
              {searching ? `${matches} ${matches === 1 ? "story matches" : "stories match"}.` : ""}
            </p>
          </div>

          <QueueNotice stories={stories} now={now} />
          <ScheduleQueue
            stories={stories}
            now={now}
            onStories={onStories}
            onRefresh={onRetry}
            listStamp={listStamp}
            nextStamp={nextStamp}
          />

          <section aria-labelledby="scheduled-heading" className="space-y-2">
            <h2 id="scheduled-heading" className="font-semibold text-text">
              Scheduled ({count("scheduled")})
            </h2>
            {shown.scheduled.length === 0 ? empty("Nothing scheduled.") : cards("scheduled")}
          </section>

          <section aria-labelledby="drafts-heading" className="space-y-2">
            <h2 id="drafts-heading" className="font-semibold text-text">
              Drafts ({count("drafts")})
            </h2>
            {shown.drafts.length === 0 ? empty("No drafts.") : cards("drafts")}
          </section>

          <details ref={releasedRef} className="space-y-2 rounded-lg border border-border p-3">
            <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">
              Released ({count("released")})
            </summary>
            <div className="mt-2 space-y-2">
              {searching && shown.released.length === 0 ? (
                <p className="text-sm text-sub">No matches.</p>
              ) : (
                cards("released")
              )}
            </div>
          </details>

          <UnusedArt />
        </>
      )}
    </div>
  );
}
