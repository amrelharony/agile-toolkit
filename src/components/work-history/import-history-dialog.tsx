"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { FileUp } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WORK_HISTORY_ACTIONS } from "@/lib/history/event-actions";
import type { ToolId } from "@/lib/history/types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { todayIso } from "@/lib/sprints/series";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { storageInUse, storageRoomProblem } from "@/lib/stores/storage-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { undoable } from "@/lib/utils/undoable";
import { historyBytes, newHistoryId, saveHistory, savePastSprints } from "@/lib/work-history/apply";
import type { DateOrder } from "@/lib/work-history/dates";
import {
  defaultSkippedTypes,
  historyRecords,
  planWorkHistory,
  type HistoryPlan,
  type PlannedSprint,
  type SprintDates,
} from "@/lib/work-history/plan";
import {
  FIELDS,
  HISTORY_MAX_CHARS,
  HISTORY_MAX_ROWS,
  readWorkHistory,
  TRACKER_NAME,
  wordKey,
  type Field as HistoryField,
  type HistoryRead,
  type ItemState,
  type Mapping,
  type WordField,
} from "@/lib/work-history/read";
import { pastSprintRecords, readPastSprints } from "@/lib/work-history/sprints-table";
import {
  count,
  cycleTimeNote,
  earlyNote,
  hereText,
  leftOutLines,
  mostNote,
  nothingReadText,
  overlapNote,
  planSummary,
  readingNotes,
  savedText,
} from "@/lib/work-history/words";

/** A native select sized like <Input>. */
const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const SUMMARY = "cursor-pointer text-sm font-medium text-text pointer-coarse:py-3";
const CHECK = "h-4 w-4 shrink-0 accent-[var(--accent)]";
const CHECK_ROW = "flex min-h-8 items-center gap-2 text-sm text-text pointer-coarse:min-h-11";
const PANEL = "rounded-lg border border-border bg-surface/40 p-3";
/** Floated, so it sits inside the box's border like any heading. */
const LEGEND = "float-left mb-2 w-full text-sm font-medium text-text";

const FIELD_LABEL: Record<HistoryField, string> = {
  key: "Ticket key",
  title: "Title",
  type: "Type",
  status: "Status",
  category: "Status category",
  resolution: "Resolution",
  created: "Created",
  started: "Work started",
  done: "Done",
  changed: "Status category changed",
  points: "Size",
  owner: "Assignee",
  sprint: "Sprint",
};

/** What an unknown word can mean, by the column it stands in; "" leaves it to the item's dates. */
const MEANINGS: Record<WordField, readonly (readonly [ItemState | "", string])[]> = {
  status: [
    ["", "Go by its dates"],
    ["waiting", "Not started"],
    ["active", "In progress"],
    ["done", "Done"],
    ["dropped", "Closed, not delivered"],
  ],
  category: [
    ["", "Go by its dates"],
    ["waiting", "Not started"],
    ["active", "In progress"],
    ["done", "Done"],
  ],
  resolution: [
    ["", "Delivered"],
    ["dropped", "Not delivered"],
  ],
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const WINDOWS = [
  { value: "90", label: "The last 3 months" },
  { value: "180", label: "The last 6 months" },
  { value: "365", label: "The last 12 months" },
  { value: "", label: "Everything in the file" },
];

/** "3 Apr 2026", for a sentence; "Fri, 3 Apr 2026" with its weekday. */
function dayText(iso: string, weekday = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    ...(weekday ? { weekday: "short" as const } : {}),
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export interface ImportHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The page it is on, for the activity log. */
  toolId: ToolId;
  /** The button that opened it, which takes the focus back. */
  opener?: RefObject<HTMLElement>;
}

/**
 * Where focus goes when the dialog closes: the button that opened it, or the
 * page's title when that button is gone. It stands in the page's empty state,
 * which leaves as soon as there is work to show, and focus fell to the page.
 */
function giveFocusBack(opener: HTMLElement | null | undefined) {
  if (opener?.isConnected) return opener.focus();
  const title = document.querySelector<HTMLElement>("main h1");
  if (!title) return;
  title.tabIndex = -1;
  title.focus();
}

/**
 * Past work into the workspace: a tracker's export (Jira, Azure DevOps,
 * Linear, or any table with a title and a done date), or a table of past
 * sprints. Everything is previewed, nothing is guessed in silence: which way
 * round the dates are is asked when the file can't show it, sprint dates are
 * suggestions to check, and what the file doesn't know (commitments, starts)
 * stays unknown. One Undo for the lot.
 */
export function ImportHistoryDialog({
  open,
  onOpenChange,
  toolId,
  opener,
}: ImportHistoryDialogProps) {
  const [way, setWay] = useState<"export" | "sprints">("export");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-2xl"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          giveFocusBack(opener?.current);
        }}
      >
        <DialogHeader>
          <DialogTitle>Bring in past work</DialogTitle>
          <DialogDescription>
            Your team&apos;s history fills Velocity, Sprint Metrics, throughput and the forecasts at
            once. Files are read in this browser, and only the work below is saved.
          </DialogDescription>
        </DialogHeader>
        <div role="group" aria-label="What you have" className="flex flex-wrap gap-2">
          {(
            [
              ["export", "A tracker's export (CSV)"],
              ["sprints", "A list of past sprints"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={way === value ? "default" : "outline"}
              aria-pressed={way === value}
              onClick={() => setWay(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        {way === "export" ? (
          <ExportImport toolId={toolId} onClose={() => onOpenChange(false)} />
        ) : (
          <SprintsImport toolId={toolId} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The question no file answers for itself: is 03/04 April or March? */
function OrderQuestion({
  example,
  order,
  onPick,
}: {
  example: string;
  order: DateOrder | undefined;
  onPick: (order: DateOrder) => void;
}) {
  return (
    <fieldset className="rounded-lg border border-warning/50 bg-warning/10 p-3">
      <legend className={LEGEND}>
        Which way round are the dates? “{example}” could be read either way.
      </legend>
      <div className="clear-both flex flex-wrap gap-x-6">
        {(
          [
            ["dmy", "Day first"],
            ["mdy", "Month first"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={CHECK_ROW}>
            <input
              type="radio"
              name="history-date-order"
              className={CHECK}
              checked={order === value}
              onChange={() => onPick(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A chosen file or pasted text; choosing one clears the other. */
function useSource() {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string | null>(null);
  const readFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return false;
    // UTF-8: at least one byte a character, so a file within the cap always reads.
    if (chosen.size > HISTORY_MAX_CHARS) {
      setError("That file is over 8 MB. Export fewer columns, or a shorter stretch of time.");
      return false;
    }
    try {
      setFile({ name: chosen.name, text: await chosen.text() });
      setPasted("");
      setError(null);
      return true;
    } catch {
      setError("That file couldn't be read.");
      return false;
    }
  };
  const paste = (text: string) => {
    setPasted(text);
    if (text.trim()) setFile(null);
    setError(null);
  };
  const clear = () => {
    setFile(null);
    setPasted("");
    setError(null);
  };
  return { file, pasted, error, readFile, paste, clear, text: file ? file.text : pasted };
}

function ExportImport({ toolId, onClose }: { toolId: ToolId; onClose: () => void }) {
  const stories = useWorkspaceStore((s) => s.stories);
  const sprints = useWorkspaceStore((s) => s.sprints);
  const [cadence] = useCeremonyCadence();
  const { log } = useHistoryLogger(toolId);
  const announce = useAnnounce();
  const source = useSource();
  const today = todayIso();

  const [mapping, setMapping] = useState<Mapping | undefined>();
  const [order, setOrder] = useState<DateOrder | undefined>();
  const [words, setWords] = useState<Record<string, ItemState>>({});
  const [skip, setSkip] = useState<ReadonlySet<string> | undefined>();
  const [days, setDays] = useState("365");
  const [active, setActive] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [withSprints, setWithSprints] = useState(true);
  const [lengthDays, setLengthDays] = useState<number | undefined>();
  const [startDay, setStartDay] = useState<number | undefined>();
  const [dates, setDates] = useState<Record<string, Partial<SprintDates>>>({});
  const [committed, setCommitted] = useState<Record<string, string>>({});
  const [same, setSame] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [used] = useState(() => storageInUse(useWorkspaceStore.getState()));
  const fileField = useRef<HTMLInputElement>(null);
  useEffect(() => fileField.current?.focus(), []);

  /** A new file starts its questions again. */
  const reset = () => {
    setMapping(undefined);
    setOrder(undefined);
    setWords({});
    setSkip(undefined);
    setLengthDays(undefined);
    setStartDay(undefined);
    setDates({});
    setCommitted({});
    setSame({});
    setTried(false);
  };

  const read = useMemo(
    () => readWorkHistory(source.text, { mapping, order, words }),
    [source.text, mapping, order, words]
  );
  const since = useMemo(
    () => (days ? isoFromDayNumber((isoDayNumber(today) as number) - Number(days)) : null),
    [days, today]
  );
  const points = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(committed)
          .map(([key, raw]) => [key, Number(raw)] as const)
          .filter(([, n]) => Number.isFinite(n) && n > 0)
      ),
    [committed]
  );
  const plan = useMemo(
    () =>
      planWorkHistory(
        read,
        {
          skipTypes: skip,
          since,
          active,
          waiting,
          sprints: withSprints,
          lengthDays,
          startDay,
          dates,
          committed: points,
          same,
        },
        { stories, sprints, today, cadenceDays: cadence.sprintLengthDays }
      ),
    [
      read,
      skip,
      since,
      active,
      waiting,
      withSprints,
      lengthDays,
      startDay,
      dates,
      points,
      same,
      stories,
      sprints,
      today,
      cadence.sprintLengthDays,
    ]
  );
  const room = useMemo(() => {
    const records = historyRecords(plan, read.tracker, (kind) => `${kind}_12345678`, sprints);
    return storageRoomProblem(used, historyBytes(records), "These items");
  }, [plan, read.tracker, sprints, used]);

  const hasText = source.text.trim() !== "";
  const asks = read.orderFound === "ambiguous" && read.orderExample !== null;
  const wrongDates = plan.sprints.filter((s) => s.error).length;
  const items = plan.add.length + plan.update.length;
  const changes = items + plan.sprints.filter((s) => s.change).length;
  const blocker = !hasText
    ? "Choose a file or paste the export first."
    : read.problem
      ? read.problem
      : asks && !order
        ? "Say which way round the dates are first."
        : wrongDates > 0
          ? `Fix the dates of ${count(wrongDates, "sprint")} first, or leave the sprints out.`
          : room
            ? room
            : changes === 0
              ? nothingReadText(read) || "Nothing in the file is new here."
              : null;

  const submit = () => {
    setTried(true);
    if (blocker) return;
    // Read the workspace now: it may have changed since this rendered.
    const ws = useWorkspaceStore.getState();
    const records = historyRecords(plan, read.tracker, newHistoryId, ws.sprints);
    const { label, description } = savedText(plan, read);
    let undo = () => {};
    undoable({
      label,
      description,
      durationMs: 15_000,
      apply: () => {
        undo = saveHistory(records);
      },
      revert: () => undo(),
    });
    log(WORK_HISTORY_ACTIONS.HISTORY_IMPORTED, {
      tracker: read.tracker,
      added: plan.add.length,
      updated: plan.update.length,
      sprints: records.sprints.length,
    });
    announce(label);
    onClose();
  };

  const skipped = skip ?? defaultSkippedTypes(read);
  return (
    <div className="space-y-4">
      {source.file ? (
        <div className={`${PANEL} flex flex-wrap items-center justify-between gap-2`}>
          <p className="min-w-0 break-all text-sm text-text">{source.file.name}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              source.clear();
              reset();
              // The field comes back with this render; focus it once it has.
              requestAnimationFrame(() => fileField.current?.focus());
            }}
          >
            Use another file
          </Button>
        </div>
      ) : (
        <>
          <Field
            label="CSV file"
            hint={`From Jira, Azure DevOps or Linear, or any table that has a title and a done date. Up to ${HISTORY_MAX_ROWS.toLocaleString("en-GB")} rows.`}
            error={source.error ?? undefined}
          >
            {(control) => (
              <Input
                {...control}
                ref={fileField}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                className="max-w-full"
                onChange={async (e) => {
                  if (await source.readFile(e)) reset();
                }}
              />
            )}
          </Field>
          <Disclosure summary="How to export it">
            <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
              <li>
                Jira: search for the team&apos;s issues, show the columns Issue Type, Status, Status
                Category, Status Category Changed, Resolution, Created, Resolved, Sprint and your
                size field, then export as CSV.
              </li>
              <li>
                Azure DevOps: open a query with State, Work Item Type, Iteration Path, Created Date,
                Activated Date, Closed Date and Story Points or Effort as columns, then export to
                CSV.
              </li>
              <li>Linear: export the workspace or a view as CSV.</li>
            </ul>
          </Disclosure>
          <Field label="Or paste it" hint="Header row first.">
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                value={source.pasted}
                className="font-data pointer-fine:md:text-xs"
                onChange={(e) => {
                  source.paste(e.target.value);
                  reset();
                }}
              />
            )}
          </Field>
        </>
      )}

      {hasText && read.problem && (
        <p className="text-sm text-danger" role="status">
          {read.problem}
        </p>
      )}
      {read.headers.length > 0 && <Columns read={read} onPick={setMapping} />}
      {asks && (
        <OrderQuestion example={read.orderExample as string} order={order} onPick={setOrder} />
      )}
      {!read.problem && read.rows > 0 && !(asks && !order) && (
        <>
          {read.unsure.length > 0 && (
            <Unsure
              read={read}
              words={words}
              onPick={(key, meaning) =>
                setWords((all) => {
                  const next = { ...all };
                  if (meaning === "") delete next[key];
                  else next[key] = meaning;
                  return next;
                })
              }
            />
          )}
          <Outcome read={read} plan={plan} since={since} />
        </>
      )}
      {!read.problem && read.items.length > 0 && !(asks && !order) && (
        <>
          <fieldset className={PANEL}>
            <legend className={LEGEND}>What comes in</legend>
            <div className="clear-both space-y-3">
              <Field label="Work finished in">
                {(control) => (
                  <select
                    {...control}
                    className={SELECT_CLASS}
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                  >
                    {WINDOWS.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div>
                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    className={CHECK}
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  Work in progress
                </label>
                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    className={CHECK}
                    checked={waiting}
                    onChange={(e) => setWaiting(e.target.checked)}
                  />
                  Work not started that was in no sprint, into the backlog
                </label>
              </div>
              {read.types.some((t) => t.type) && (
                <div role="group" aria-label="Types to count">
                  <p className="text-xs text-sub">
                    Types to count. An epic or a sub-task counts the same work twice.
                  </p>
                  <div className="flex flex-wrap gap-x-5">
                    {read.types.map(({ type, count: n }) => (
                      <label key={type} className={CHECK_ROW}>
                        <input
                          type="checkbox"
                          className={CHECK}
                          checked={!skipped.has(type)}
                          onChange={(e) => {
                            const next = new Set(skipped);
                            if (e.target.checked) next.delete(type);
                            else next.add(type);
                            setSkip(next);
                          }}
                        />
                        <span className="break-words">
                          {type || "No type"} <span className="text-sub">({n})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          {read.items.some((i) => i.sprints.length > 0) && (
            <SprintsPanel
              plan={plan}
              showErrors={tried}
              on={withSprints}
              onToggle={setWithSprints}
              lengthDays={lengthDays ?? plan.lengthDays}
              onLength={(n) => {
                setLengthDays(n);
                setDates({});
              }}
              onStartDay={(d) => {
                setStartDay(d);
                setDates({});
              }}
              onDate={(key, patch) =>
                setDates((all) => ({ ...all, [key]: { ...all[key], ...patch } }))
              }
              committed={committed}
              onCommitted={(key, raw) => setCommitted((all) => ({ ...all, [key]: raw }))}
              onSame={(key, id) => setSame((all) => ({ ...all, [key]: id }))}
            />
          )}
        </>
      )}

      {tried && blocker && (
        <p className="text-sm text-danger" role="alert">
          {blocker}
        </p>
      )}
      <Buttons
        label={items > 0 ? `Bring in ${count(items, "item")}` : "Bring in"}
        onSubmit={submit}
        onClose={onClose}
      />
    </div>
  );
}

/**
 * A <details> that opens when `needed` turns true (a problem inside it) and
 * otherwise leaves it to the person: closing by itself once the problem is
 * fixed would take the field they are in away.
 */
function Disclosure({
  summary,
  needed = false,
  children,
}: {
  summary: ReactNode;
  needed?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(needed);
  useEffect(() => {
    if (needed) setOpen(true);
  }, [needed]);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={SUMMARY}>{summary}</summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function Buttons({
  label,
  onSubmit,
  onClose,
}: {
  label: string;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <DialogFooter className="gap-2 sm:gap-0">
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="button" onClick={onSubmit}>
        <FileUp aria-hidden="true" />
        {label}
      </Button>
    </DialogFooter>
  );
}

/** Which column holds what: open by itself only when something needed is missing. */
function Columns({ read, onPick }: { read: HistoryRead; onPick: (mapping: Mapping) => void }) {
  return (
    <Disclosure
      needed={read.problem !== null}
      summary={
        <>
          Columns
          <span className="font-normal text-sub">
            {" "}
            ({read.tracker === "other" ? "a table" : `read as ${TRACKER_NAME[read.tracker]}`})
          </span>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <Field key={field} label={FIELD_LABEL[field]}>
            {(control) => (
              <select
                {...control}
                className={SELECT_CLASS}
                value={read.mapping[field] ?? ""}
                onChange={(e) => {
                  const next: Mapping = { ...read.mapping };
                  if (e.target.value === "") delete next[field];
                  else next[field] = Number(e.target.value);
                  onPick(next);
                }}
              >
                <option value="">None</option>
                {read.headers.map((h) => (
                  <option key={h.index} value={h.index}>
                    {h.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ))}
      </div>
    </Disclosure>
  );
}

/**
 * The statuses and resolutions the reader doesn't know: another language, a
 * team's own. What they mean decides what counts as delivered, so it is
 * asked beside the result, which changes as they are sorted.
 */
function Unsure({
  read,
  words,
  onPick,
}: {
  read: HistoryRead;
  words: Readonly<Record<string, ItemState>>;
  onPick: (key: string, meaning: ItemState | "") => void;
}) {
  return (
    <fieldset className="rounded-lg border border-warning/50 bg-warning/10 p-3">
      <legend className={LEGEND}>
        {read.unsure.length === 1
          ? "What does this word of the file mean?"
          : "What do these words of the file mean?"}
      </legend>
      <div className="clear-both grid max-h-72 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2">
        {read.unsure.map(({ field, word, count: n }) => {
          const key = wordKey(field, word);
          return (
            <Field
              key={key}
              label={
                <>
                  {FIELD_LABEL[field]} “{word}” <span className="text-sub">({n})</span>
                </>
              }
            >
              {(control) => (
                <select
                  {...control}
                  className={SELECT_CLASS}
                  value={words[key] ?? ""}
                  onChange={(e) => onPick(key, e.target.value as ItemState | "")}
                >
                  {MEANINGS[field].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          );
        })}
      </div>
    </fieldset>
  );
}

/** "9 sprints, from Mon 24 Aug 2026 to Sun 27 Dec 2026." */
function sprintsText(sprints: readonly PlannedSprint[]): string {
  const starts = sprints
    .map((s) => s.start)
    .filter(Boolean)
    .sort();
  const ends = sprints
    .map((s) => s.end)
    .filter(Boolean)
    .sort();
  const here = sprints.filter((s) => s.existingId).length;
  const range =
    starts.length > 0 && ends.length > 0
      ? `, from ${dayText(starts[0], true)} to ${dayText(ends[ends.length - 1], true)}`
      : "";
  return `${count(sprints.length, "sprint")}${range}.${here > 0 ? ` ${here === sprints.length ? "All" : here} here already.` : ""}`;
}

function SprintsPanel({
  plan,
  showErrors,
  on,
  onToggle,
  lengthDays,
  onLength,
  onStartDay,
  onDate,
  committed,
  onCommitted,
  onSame,
}: {
  plan: HistoryPlan;
  /** The person tried to save: a list with a wrong date opens. */
  showErrors: boolean;
  on: boolean;
  onToggle: (on: boolean) => void;
  lengthDays: number;
  onLength: (days: number) => void;
  onStartDay: (day: number) => void;
  onDate: (key: string, patch: Partial<SprintDates>) => void;
  committed: Readonly<Record<string, string>>;
  onCommitted: (key: string, raw: string) => void;
  /** Which sprint here one of them is; "" for none. */
  onSame: (key: string, id: string) => void;
}) {
  const overlap = overlapNote(plan);
  const suggested = plan.sprints.some((s) => s.dates === "suggested" || s.dates === "typed");
  const outside = plan.sprints.reduce((n, s) => n + (s.existingId ? 0 : s.outside), 0);
  const lengths = Array.from(new Set([7, 14, 21, 28, lengthDays])).sort((a, b) => a - b);
  return (
    <fieldset className={PANEL}>
      <legend className={LEGEND}>Sprints</legend>
      <div className="clear-both space-y-3">
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            className={CHECK}
            checked={on}
            onChange={(e) => onToggle(e.target.checked)}
          />
          Make the sprints the file names
        </label>
        {on && suggested && (
          <>
            <p className="text-sm text-sub">
              The export doesn&apos;t give sprint dates. These are worked out from when the work was
              finished: check them.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sprint length">
                {(control) => (
                  <select
                    {...control}
                    className={SELECT_CLASS}
                    value={lengthDays}
                    onChange={(e) => onLength(Number(e.target.value))}
                  >
                    {lengths.map((n) => (
                      <option key={n} value={n}>
                        {n % 7 === 0 ? count(n / 7, "week") : count(n, "day")}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {plan.startDay !== null && lengthDays % 7 === 0 && (
                <Field label="Sprints start on">
                  {(control) => (
                    <select
                      {...control}
                      className={SELECT_CLASS}
                      value={plan.startDay as number}
                      onChange={(e) => onStartDay(Number(e.target.value))}
                    >
                      {WEEKDAYS.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
            </div>
          </>
        )}
        {on && outside > 0 && (
          <p className="text-sm text-warning">
            {count(outside, "item")} finished outside the days of {outside === 1 ? "its" : "their"}{" "}
            sprint. That happens when an item is closed late; many of them mean the dates are off.
          </p>
        )}
        {on && overlap && <p className="text-sm text-warning">{overlap}</p>}
        {on && plan.sprints.length > 0 && (
          <>
            <p className="text-sm text-text">{sprintsText(plan.sprints)}</p>
            <Disclosure
              needed={overlap !== "" || (showErrors && plan.sprints.some((s) => s.error))}
              summary="Each sprint's dates, and what it committed to"
            >
              <p className="mb-2 text-sm text-sub">
                An export can&apos;t say what a sprint committed to. Type it if you know it: say/do
                leaves out sprints without it.
              </p>
              <ul className="space-y-2" aria-label="Sprints to make">
                {plan.sprints.map((s) => (
                  <SprintRow
                    key={s.key}
                    sprint={s}
                    onDate={(patch) => onDate(s.key, patch)}
                    committed={committed[s.key] ?? ""}
                    onCommitted={(raw) => onCommitted(s.key, raw)}
                    onSame={(id) => onSame(s.key, id)}
                  />
                ))}
              </ul>
            </Disclosure>
          </>
        )}
      </div>
    </fieldset>
  );
}

function SprintRow({
  sprint: s,
  onDate,
  committed,
  onCommitted,
  onSame,
}: {
  sprint: PlannedSprint;
  onDate: (patch: Partial<SprintDates>) => void;
  committed: string;
  onCommitted: (raw: string) => void;
  onSame: (id: string) => void;
}) {
  const facts = [
    s.finished > 0 ? `${s.finished} finished` : "nothing finished yet",
    s.points !== null ? `${count(s.points, "point")}` : "",
    s.points !== null && s.unsized > 0 ? `${s.unsized} without a size` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <li className="space-y-2 rounded-md border border-border bg-bg p-2">
      <p className="break-words text-sm text-text">
        <span className="font-medium">{s.name}</span>{" "}
        <span className="text-sub">
          {facts}
          {s.existingId ? `. ${hereText(s)}` : ""}
        </span>
      </p>
      {/* A name or a story settles which sprint it is; days alone are a guess to correct. */}
      {s.near.length > 0 && (s.overlaps || s.matchedBy === "days" || s.matchedBy === "picked") && (
        <Field label={<Named what="The same sprint as" of={s.fileName ?? s.name} />}>
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={s.existingId ?? ""}
              onChange={(e) => onSame(e.target.value)}
            >
              <option value="">None: make it a new sprint</option>
              {s.near.map((x) => (
                <option key={x.id} value={x.id}>
                  {`${x.name}, ${dayText(x.start)} to ${dayText(x.end)}`}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {!s.existingId && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Field label={<Named what="First day" of={s.name} />} error={s.error}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={s.start}
                onChange={(e) => onDate({ start: e.target.value })}
              />
            )}
          </Field>
          <Field label={<Named what="Last day" of={s.name} />}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={s.end}
                onChange={(e) => onDate({ end: e.target.value })}
              />
            )}
          </Field>
          <Field label={<Named what="Committed" of={s.name} />}>
            {(control) => (
              <Input
                {...control}
                type="number"
                inputMode="decimal"
                min={0}
                placeholder="Not known"
                value={committed}
                onChange={(e) => onCommitted(e.target.value)}
              />
            )}
          </Field>
        </div>
      )}
    </li>
  );
}

/** A label that says which sprint it is for, to a screen reader only. */
function Named({ what, of }: { what: string; of: string }) {
  return (
    <>
      {what}
      <span className="sr-only"> of {of}</span>
    </>
  );
}

/** What the import would do, said before it is done. */
function Outcome({
  read,
  plan,
  since,
}: {
  read: HistoryRead;
  plan: HistoryPlan;
  since: string | null;
}) {
  const day = since ? dayText(since) : "";
  const left = leftOutLines(plan, read, day);
  const most = mostNote(plan, read);
  const notes = [cycleTimeNote(plan, read), earlyNote(plan, day), ...readingNotes(read)].filter(
    Boolean
  );
  return (
    <div className={`${PANEL} space-y-2`}>
      <p className="text-sm font-medium text-text" role="status">
        {[nothingReadText(read) || planSummary(plan), most].filter(Boolean).join(" ")}
      </p>
      {notes.map((n) => (
        <p key={n} className="text-sm text-sub">
          {n}
        </p>
      ))}
      {left.length > 0 && (
        <Disclosure summary="Left out">
          <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
            {left.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Disclosure>
      )}
      {read.errors.length > 0 && (
        <Disclosure summary={`${count(read.errors.length, "row")} can't be read`}>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-sm text-sub">
            {read.errors.map((e) => (
              <li key={e.line} className="break-words">
                Line {e.line}: {e.reason}.
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

function SprintsImport({ toolId, onClose }: { toolId: ToolId; onClose: () => void }) {
  const sprints = useWorkspaceStore((s) => s.sprints);
  const [cadence] = useCeremonyCadence();
  const { log } = useHistoryLogger(toolId);
  const announce = useAnnounce();
  const today = todayIso();
  const [text, setText] = useState("");
  const [order, setOrder] = useState<DateOrder | undefined>();
  const [lastDay, setLastDay] = useState("");
  const [newestFirst, setNewestFirst] = useState<boolean | undefined>();
  const [length, setLength] = useState(String(cadence.sprintLengthDays));
  const [tried, setTried] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);

  const lengthDays = Number(length);
  const lengthOk = Number.isInteger(lengthDays) && lengthDays >= 2 && lengthDays <= 60;
  const read = useMemo(
    () =>
      readPastSprints(text, {
        order,
        today,
        lastDay: lastDay || undefined,
        newestFirst,
        lengthDays: lengthOk ? lengthDays : 14,
        existing: sprints,
      }),
    [text, order, today, lastDay, newestFirst, lengthOk, lengthDays, sprints]
  );
  const records = useMemo(() => {
    let n = 0;
    return pastSprintRecords(read, () => `sprint_${++n}`);
  }, [read]);
  const asks = read.orderFound === "ambiguous" && read.orderExample !== undefined;
  const undated = read.undated > 0;
  const uncommitted = records.filter((s) => s.pointsPlanned === 0).length;
  const blocker = !text.trim()
    ? "Paste the sprints first."
    : read.problem
      ? read.problem
      : asks && !order
        ? "Say which way round the dates are first."
        : undated && !lastDay
          ? "Give the last day of the latest sprint first."
          : undated && !lengthOk
            ? "Give the sprint length, from 2 to 60 days."
            : records.length === 0
              ? "No row can be added."
              : null;

  const submit = () => {
    setTried(true);
    if (blocker) return;
    const made = pastSprintRecords(read, () => newHistoryId("sprint"));
    const label = `Added ${count(made.length, "past sprint")}`;
    let undo = () => {};
    undoable({
      label,
      durationMs: 15_000,
      apply: () => {
        undo = savePastSprints(made);
      },
      revert: () => undo(),
    });
    log(WORK_HISTORY_ACTIONS.SPRINTS_IMPORTED, { sprints: made.length });
    announce(label);
    onClose();
  };

  return (
    <div className="space-y-4">
      <Field
        label="Past sprints, one a line"
        hint="Name, first day, last day, points committed, points completed. Paste it from a spreadsheet, or from the table under your tracker's velocity chart, which has no dates."
      >
        {(control) => (
          <Textarea
            {...control}
            ref={box}
            rows={6}
            value={text}
            className="font-data pointer-fine:md:text-xs"
            placeholder={
              "Sprint, Start, End, Committed, Completed\nSprint 41, 2026-11-02, 2026-11-15, 30, 27"
            }
            onChange={(e) => {
              setText(e.target.value);
              setNewestFirst(undefined);
              setTried(false);
            }}
          />
        )}
      </Field>
      {read.problem && (
        <p className="text-sm text-danger" role="status">
          {read.problem}
        </p>
      )}
      {asks && (
        <OrderQuestion example={read.orderExample as string} order={order} onPick={setOrder} />
      )}
      {undated && (
        <div className={`${PANEL} space-y-3`}>
          <p className="text-sm text-text">
            {read.undated === read.rows.length
              ? "These rows have no dates."
              : `${count(read.undated, "row")} ${read.undated === 1 ? "has" : "have"} no dates.`}{" "}
            Sprints that ran back to back can be dated from the last one.
          </p>
          {read.ends && (
            <Field label="The latest sprint is">
              {(control) => (
                <select
                  {...control}
                  className={SELECT_CLASS}
                  value={read.newestFirst ? "first" : "last"}
                  onChange={(e) => setNewestFirst(e.target.value === "first")}
                >
                  <option value="last">{`${read.ends?.[1] || "The last row"}, the last row`}</option>
                  <option value="first">{`${read.ends?.[0] || "The first row"}, the first row`}</option>
                </select>
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Its last day">
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={lastDay}
                  onChange={(e) => setLastDay(e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Days in a sprint"
              error={tried && !lengthOk ? "From 2 to 60 days." : undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={60}
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                />
              )}
            </Field>
          </div>
        </div>
      )}
      {read.rows.length > 0 && (
        <div className={`${PANEL} space-y-2`}>
          <p className="text-sm font-medium text-text" role="status">
            {records.length > 0
              ? `Adds ${count(records.length, "sprint")}.`
              : "No row can be added yet."}
            {read.overCap > 0 && ` ${count(read.overCap, "row")} past the first 200 stay out.`}
          </p>
          {uncommitted > 0 && (
            <p className="text-sm text-sub">
              {uncommitted === records.length
                ? "None says what was committed, so say/do stays empty. Velocity doesn't need it."
                : `${count(uncommitted, "sprint")} without a commitment ${uncommitted === 1 ? "is" : "are"} left out of say/do.`}
            </p>
          )}
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm" aria-label="Sprints read">
            {read.rows.map((r) => (
              <li key={r.line} className="break-words text-text">
                <span className="font-medium">{r.name || `Line ${r.line}`}</span>{" "}
                {r.error ? (
                  <span className="text-danger">can&apos;t be added: {r.error}.</span>
                ) : (
                  <span className="text-sub">
                    {r.start && r.end ? `${dayText(r.start)} to ${dayText(r.end)}` : "no dates yet"}
                    {r.completed !== undefined ? `, ${count(r.completed, "point")} completed` : ""}
                    {r.committed !== undefined ? ` of ${r.committed} committed` : ""}
                    {r.here ? ". Here already: it stays as it is." : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {tried && blocker && (
        <p className="text-sm text-danger" role="alert">
          {blocker}
        </p>
      )}
      <Buttons
        label={records.length > 0 ? `Add ${count(records.length, "sprint")}` : "Add sprints"}
        onSubmit={submit}
        onClose={onClose}
      />
    </div>
  );
}
