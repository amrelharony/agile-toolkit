/**
 * A tracker's export, read as work items with their history: when each was
 * created, started and done, in which sprint, how big, and what kind of
 * work. Jira Cloud, Azure DevOps and Linear exports are recognised by their
 * headers; any other table works once its columns are picked by hand.
 *
 * Why not lib/jira/csv-export: that reader makes backlog stories from a
 * file's titles and points and knows no history. This one reads what the
 * flow, velocity and forecast tools need, and leaves that import as it is.
 *
 * What it won't do, because the numbers built on it would be wrong:
 *
 *   - call "created to resolved" a cycle time. Jira exports no start date.
 *     An item without one counts as finished work (throughput, forecasts,
 *     velocity) and has no cycle time. Jira's "Start date" is a plan, so it
 *     isn't taken for a start either;
 *   - count work that was closed but never delivered. A Jira resolution
 *     such as Won't Do or Duplicate, a Linear Canceled date and an Azure
 *     DevOps Removed state are set apart ("dropped");
 *   - guess what a word means. A status or a resolution it doesn't know
 *     (another language, a team's own) is listed for the person to sort
 *     (`unsure`); until then an item goes by its dates, and one without any
 *     has not started. Taken for "started", a German backlog came in as
 *     work in progress;
 *   - decide which way round a date is written when the file doesn't show
 *     it (./dates.ts);
 *   - take two sprints for one because they share a name. Azure DevOps has a
 *     "Sprint 1" under every release and Linear a "Cycle 12" for every team:
 *     the release or the team goes in front when a name is taken.
 *
 * Column names come from the trackers' documentation: Linear's lists its
 * CSV fields (linear.app/docs/exporting-data), Azure DevOps exports the
 * columns of the query by field name, and Jira repeats a field with several
 * values ("Sprint", "Sprint"). No live site was checked. Pure; server-safe.
 */

import { headerKey, parseCsvRows, sniffDelimiter } from "@/lib/utils/csv";
import { cellNumberText } from "@/lib/utils/typed-number";
import type { WorkType } from "@/lib/stores/workspace-types";
import { detectDateOrder, readTrackerDate, type DateOrder, type OrderFound } from "./dates";

/** Rows read from one file: years of work, in well under a second. */
export const HISTORY_MAX_ROWS = 20_000;
/** The largest file read, in characters. */
export const HISTORY_MAX_CHARS = 8 * 1024 * 1024;

export type Tracker = "jira" | "azure" | "linear" | "other";

export const TRACKER_NAME: Record<Tracker, string> = {
  jira: "Jira",
  azure: "Azure DevOps",
  linear: "Linear",
  other: "a table",
};

/** What a column can hold, in the order the page lists them. */
export const FIELDS = [
  "key",
  "title",
  "type",
  "status",
  "category",
  "resolution",
  "created",
  "started",
  "done",
  "changed",
  "points",
  "owner",
  "sprint",
] as const;
export type Field = (typeof FIELDS)[number];

/** The column (0-based) picked for each field; absent: none. */
export type Mapping = Partial<Record<Field, number>>;

/** Header keys (lib/utils/csv `headerKey`) per field, best first. */
const ALIASES: Record<Field, readonly string[]> = {
  key: ["issuekey", "key", "id", "workitemid", "identifier", "ticket"],
  title: ["summary", "title", "name", "cardname", "subject", "issue", "item"],
  type: ["issuetype", "workitemtype", "type", "worktype", "kind"],
  status: ["status", "state", "stage", "column"],
  category: ["statuscategory"],
  resolution: ["resolution"],
  created: ["created", "createddate", "createdat", "createdon", "datecreated"],
  started: [
    "started",
    "activateddate",
    "startedat",
    "startedon",
    "datestarted",
    "actualstart",
    "customfieldactualstart",
    "inprogress",
    "inprogressdate",
  ],
  done: [
    "completed",
    "closeddate",
    "resolved",
    "resolveddate",
    "completedat",
    "completedon",
    "completeddate",
    "datecompleted",
    "actualend",
    "customfieldactualend",
    "done",
    "donedate",
    "closed",
    "closedat",
    "finished",
  ],
  changed: ["statuscategorychanged"],
  points: [
    "storypoints",
    "storypointestimate",
    "customfieldstorypoints",
    "customfieldstorypointestimate",
    "estimate",
    "effort",
    "size",
    "points",
  ],
  owner: ["assignee", "assignedto", "owner"],
  sprint: ["sprint", "cyclename", "cyclenumber", "iterationpath", "iteration", "customfieldsprint"],
};

/** Columns read for a rule, never offered as a field. */
const EXTRA = {
  canceled: ["canceled", "cancelled"],
  cycleNumber: ["cyclenumber"],
  cycleStart: ["cyclestart"],
  cycleEnd: ["cycleend"],
  team: ["team"],
  labels: ["labels", "tags"],
} as const;
type Extra = keyof typeof EXTRA;

/** A tracker's own planned dates: never taken for when work started or ended. */
const PLANNED: ReadonlySet<string> = new Set([
  "startdate",
  "customfieldstartdate",
  "targetstart",
  "targetend",
  "targetdate",
  "duedate",
  "finishdate",
]);

/** Closed without being delivered, as Jira's own resolutions and common custom ones say it. */
const NOT_DELIVERED =
  /^(won.?t (do|fix)|will not (do|fix)|duplicate|duplicated|cannot reproduce|can.?t reproduce|declined|rejected|abandoned|obsolete|invalid|incomplete|not a bug|canceled|cancelled|withdrawn|out of scope|removed|as designed|works as designed)$/i;
const DROPPED_STATUS =
  /^(canceled|cancelled|removed|duplicate|won.?t (do|fix)|rejected|abandoned|declined|obsolete)$/i;
const DONE_STATUS =
  /^(done|closed|completed?|resolved|released|shipped|deployed|finished|live|accepted)$/i;
const WAITING_STATUS =
  /^(to[ -]?do|new|open|backlog|(product|sprint) backlog|proposed|approved|ready|ready for (dev|development|work|sprint)|selected( for development)?|refined|triage|unstarted|planned|not started|reopened|icebox|parked|idea|draft|next|later)$/i;
const ACTIVE_STATUS =
  /^(in progress|in development|in dev|development|developing|doing|active|started|in review|review|code review|in code review|in test|in testing|testing|in qa|qa|verifying|in verification|blocked|on hold|ready for (review|test|testing|qa|release|deploy|deployment)|committed)$/i;
const DELIVERED =
  /^(done|fixed|resolved|completed?|delivered|released|implemented|accepted|closed|shipped|deployed|unresolved)$/i;
/** Jira's status categories, as it names them and by their keys. */
const CATEGORY: Readonly<Record<string, ItemState>> = {
  done: "done",
  inprogress: "active",
  indeterminate: "active",
  todo: "waiting",
  new: "waiting",
};

const statusMeaning = (word: string): ItemState | undefined =>
  DROPPED_STATUS.test(word)
    ? "dropped"
    : DONE_STATUS.test(word)
      ? "done"
      : WAITING_STATUS.test(word)
        ? "waiting"
        : ACTIVE_STATUS.test(word)
          ? "active"
          : undefined;

/** The columns whose words settle where an item stands. */
export type WordField = "status" | "category" | "resolution";

/** How a word is named in `ReadOptions.words`. */
export const wordKey = (field: WordField, word: string) =>
  `${field}:${word.trim().replace(/\s+/g, " ").toLowerCase()}`;

/** A word of the file the reader doesn't know, for the person to sort. */
export interface UnsureWord {
  field: WordField;
  word: string;
  /** Rows that have it. */
  count: number;
}

/**
 * Items that hold other items (an epic) or are a part of one (a sub-task).
 * Counted beside the stories they belong to, one piece of work would count
 * two or three times, so they start unticked.
 */
const HOLDS_OR_PART: ReadonlySet<string> = new Set([
  "epic",
  "initiative",
  "theme",
  "capability",
  "legend",
  "saga",
  "portfolioepic",
  "subtask",
  "unteraufgabe",
  "soustache",
  "subtarea",
  "subtarefa",
  "subtaak",
  "testcase",
  "testplan",
  "testsuite",
  "sharedsteps",
  "sharedparameter",
]);
/** In Azure DevOps, stories sit under a Feature and are split into Tasks. */
const HOLDS_OR_PART_AZURE: ReadonlySet<string> = new Set(["feature", "task"]);

/** Whether a type starts unticked for `tracker` (see HOLDS_OR_PART). */
export function countsTwice(type: string, tracker: Tracker): boolean {
  const key = headerKey(type);
  return HOLDS_OR_PART.has(key) || (tracker === "azure" && HOLDS_OR_PART_AZURE.has(key));
}

/** The kind of work a type or a label says, when it plainly does. */
export function workTypeOf(names: readonly string[]): WorkType | undefined {
  for (const name of names) {
    const key = headerKey(name);
    if (/^(bug|defect|incident|hotfix|fix|problem|productionbug)$/.test(key)) return "defect";
    if (/^(techdebt|technicaldebt|debt|chore|refactor|refactoring|maintenance)$/.test(key)) {
      return "debt";
    }
    if (/^(risk|security|vulnerability|spike|research|compliance)$/.test(key)) return "risk";
    if (/^(story|userstory|feature|newfeature|improvement|enhancement)$/.test(key)) {
      return "feature";
    }
    if (key === "productbacklogitem") return "feature";
  }
  return undefined;
}

/** Where an item stands, by the file. */
export type ItemState = "done" | "active" | "waiting" | "dropped";

export interface HistoryItem {
  /** The line of the file its row starts on. */
  line: number;
  key: string;
  title: string;
  /** As the file writes it; "" without a type column. */
  type: string;
  workType?: WorkType;
  /** As the file writes it. */
  status: string;
  state: ItemState;
  createdAt?: string;
  startedAt?: string;
  doneAt?: string;
  points?: number;
  owner?: string;
  /** Every sprint the file lists it in, in the file's order; the last is where it is now. */
  sprints: string[];
  /** The tracker's own dates for its (last) sprint, when it exports them. */
  sprintDates?: { start: string; end: string };
}

export interface RowProblem {
  line: number;
  reason: string;
}

export interface HeaderCell {
  /** 0-based column. */
  index: number;
  name: string;
}

export interface HistoryRead {
  tracker: Tracker;
  /** The named columns of the file, for the pickers. */
  headers: HeaderCell[];
  mapping: Mapping;
  /** The date order in use, and how it was settled. */
  order: DateOrder;
  orderFound: OrderFound;
  /** A cell that reads either way, to show in the question. */
  orderExample: string | null;
  items: HistoryItem[];
  errors: RowProblem[];
  /** Item types with how many rows each has, most first. */
  types: { type: string; count: number }[];
  /** Statuses and resolutions it doesn't know, most rows first. */
  unsure: UnsureWord[];
  /** The next longer name of a sprint that has one ("R4 Sprint 1"), by its name in lower case. */
  longerNames: Readonly<Record<string, string>>;
  /** Data rows read, and those past the cap. */
  rows: number;
  overCap: number;
  /** Rows done by their status with no date to say when. */
  doneWithoutDate: number;
  /** Rows whose start came after their finish: the start was left out. */
  startAfterDone: number;
  /** Jira items dated by "Status Category Changed" because Resolved was blank. */
  datedByCategory: number;
  /** Rows whose size isn't a number ("M"), read without one, and the first such size. */
  sizeNotNumber: number;
  sizeExample: string | null;
  /** A planned "Start date" column the file has, which isn't used. */
  plannedStart: string | null;
  problem: string | null;
}

const EMPTY: HistoryRead = {
  tracker: "other",
  headers: [],
  mapping: {},
  order: "dmy",
  orderFound: "none",
  orderExample: null,
  items: [],
  errors: [],
  types: [],
  unsure: [],
  longerNames: {},
  rows: 0,
  overCap: 0,
  doneWithoutDate: 0,
  startAfterDone: 0,
  datedByCategory: 0,
  sizeNotNumber: 0,
  sizeExample: null,
  plannedStart: null,
  problem: null,
};

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function trackerOf(keys: ReadonlySet<string>): Tracker {
  if (keys.has("issuekey") || (keys.has("key") && keys.has("summary"))) return "jira";
  if (keys.has("workitemtype") || keys.has("iterationpath")) return "azure";
  if (
    keys.has("cyclenumber") ||
    keys.has("cyclename") ||
    (keys.has("triaged") && keys.has("team"))
  ) {
    return "linear";
  }
  return "other";
}

/** The column each field is read from when nobody picked one. */
function defaultMapping(keys: readonly string[]): Mapping {
  const mapping: Mapping = {};
  for (const field of FIELDS) {
    for (const alias of ALIASES[field]) {
      const at = keys.indexOf(alias);
      if (at >= 0) {
        mapping[field] = at;
        break;
      }
    }
  }
  return mapping;
}

/** A sprint as the file names it: what tells it from every other, and its names from short to full. */
interface SprintRef {
  id: string;
  names: string[];
}

/**
 * "Shop\\Release 3\\Sprint 12" is Sprint 12, or "Release 3 Sprint 12" beside
 * another release's; Linear's cycle is its name (its number when the team
 * gave it none), with its team in front when two teams have one. Other
 * trackers name the sprint alone.
 */
function sprintRef(
  raw: string,
  tracker: Tracker,
  { team, number }: { team: string; number: string }
): SprintRef | null {
  const text = oneLine(raw);
  if (tracker === "azure") {
    // The project's root iteration ("Shop") is the backlog, not a sprint.
    const parts = text.split("\\").filter(Boolean).slice(1);
    if (parts.length === 0) return null;
    return {
      id: parts.join("\\").toLowerCase(),
      names: parts.map((_, i) => parts.slice(parts.length - 1 - i).join(" ")),
    };
  }
  if (tracker === "linear") {
    const name = /^\d*$/.test(text) ? (text || number ? `Cycle ${text || number}` : "") : text;
    if (!name) return null;
    const own = team ? `${team} ${name}` : name;
    return {
      id: `${team}\\${number || name}`.toLowerCase(),
      names: [name, own, ...(number ? [`${own} (${number})`] : [])],
    };
  }
  return text ? { id: text.toLowerCase(), names: [text] } : null;
}

/** The shortest name each sprint can have that no other one has, and the next longer one. */
function ownNames(
  refs: ReadonlyMap<string, SprintRef>
): Map<string, { name: string; longer?: string }> {
  const level = new Map(Array.from(refs.keys(), (id) => [id, 0]));
  const nameOf = (ref: SprintRef) => ref.names[level.get(ref.id) as number];
  for (;;) {
    const holders = new Map<string, SprintRef[]>();
    refs.forEach((ref) => {
      const key = nameOf(ref).toLowerCase();
      holders.set(key, [...(holders.get(key) ?? []), ref]);
    });
    const longer = Array.from(holders.values())
      .filter((group) => group.length > 1)
      .flat()
      .filter((ref) => (level.get(ref.id) as number) < ref.names.length - 1);
    if (longer.length === 0) break;
    for (const ref of longer) level.set(ref.id, (level.get(ref.id) as number) + 1);
  }
  return new Map(
    Array.from(refs.values(), (ref) => [
      ref.id,
      { name: nameOf(ref), longer: ref.names[(level.get(ref.id) as number) + 1] },
    ])
  );
}

function readPoints(raw: string, delimiter: string): number | undefined | null {
  const text = cellNumberText(raw, delimiter);
  if (!text) return undefined;
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** An Azure DevOps person: "Sam Lee <sam@example.com>" is Sam Lee. */
const personName = (raw: string) => oneLine(raw).replace(/\s*<[^>]*>$/, "");

export interface ReadOptions {
  /** Columns the person picked; a field given as undefined here uses no column. */
  mapping?: Mapping;
  /** The date order the person picked. */
  order?: DateOrder;
  /** What the person says the words of `unsure` mean, by `wordKey`. */
  words?: Readonly<Record<string, ItemState>>;
  now?: Date;
}

/** What the export in `text` holds. */
export function readWorkHistory(text: string, options: ReadOptions = {}): HistoryRead {
  if (typeof text !== "string" || !text.trim()) return EMPTY;
  if (text.length > HISTORY_MAX_CHARS) {
    return {
      ...EMPTY,
      problem: "That file is over 8 MB. Export fewer columns, or a shorter stretch of time.",
    };
  }
  const now = options.now ?? new Date();
  const delimiter = sniffDelimiter(text);
  const table = parseCsvRows(text, delimiter);
  if (table.length === 0) return EMPTY;
  const header = table[0].cells;
  const keys = header.map(headerKey);
  const keySet = new Set(keys);
  const tracker = trackerOf(keySet);
  const headers = header
    .map((name, index) => ({ index, name: oneLine(name) }))
    .filter((h) => h.name !== "");
  const mapping: Mapping = options.mapping ? { ...options.mapping } : defaultMapping(keys);
  const extra = Object.fromEntries(
    (Object.keys(EXTRA) as Extra[]).map((k) => [
      k,
      keys.findIndex((key) => (EXTRA[k] as readonly string[]).includes(key)),
    ])
  ) as Record<Extra, number>;
  const planned = mapping.started === undefined ? keys.findIndex((k) => PLANNED.has(k)) : -1;
  const base: HistoryRead = {
    ...EMPTY,
    tracker,
    headers,
    mapping,
    plannedStart: planned >= 0 && /start/.test(keys[planned]) ? oneLine(header[planned]) : null,
  };

  const missing = [
    mapping.title === undefined ? "a title" : "",
    mapping.done === undefined && mapping.changed === undefined && mapping.started === undefined
      ? "a done date"
      : "",
  ].filter(Boolean);
  if (missing.length > 0) {
    return {
      ...base,
      rows: Math.max(0, table.length - 1),
      problem: `No column for ${missing.join(" or ")} was found. The first row must name the columns; pick them below if yours are called something else.`,
    };
  }

  const data = table.slice(1);
  const rows = data.slice(0, HISTORY_MAX_ROWS);
  const cell = (cells: readonly string[], at: number | undefined) =>
    at === undefined || at < 0 ? "" : (cells[at] ?? "").trim();

  // Settle the date order from every date in the file before reading any.
  const dated = rows.map(({ cells }) => [
    cell(cells, mapping.created),
    cell(cells, mapping.started),
    cell(cells, mapping.done),
  ]);
  const found = detectDateOrder(dated, now);
  const order: DateOrder = options.order ?? (found === "mdy" ? "mdy" : "dmy");
  const orderExample =
    found === "ambiguous"
      ? (dated.flat().find((c) => {
          const [a, b] = [readTrackerDate(c, "dmy"), readTrackerDate(c, "mdy")];
          return a !== null && b !== null && a.getTime() !== b.getTime();
        }) ?? null)
      : null;
  // Every date reads the same day either way (04/04/2026): nothing to ask.
  const orderFound: OrderFound = found === "ambiguous" && orderExample === null ? "none" : found;

  // Jira repeats a field with several values: every copy of the picked column is read.
  const copies = (field: Field) => {
    const at = mapping[field];
    if (at === undefined) return [];
    return keys.flatMap((k, i) => (k === keys[at] && k !== "" ? [i] : i === at ? [i] : []));
  };
  const sprintColumns = copies("sprint");
  const pointColumns = options.mapping
    ? copies("points")
    : keys.flatMap((k, i) =>
        mapping.points !== undefined && ALIASES.points.includes(k) ? [i] : []
      );

  const items: HistoryItem[] = [];
  const errors: RowProblem[] = [];
  const typeCounts = new Map<string, number>();
  const unsure = new Map<string, UnsureWord>();
  const words = options.words ?? {};
  /** What a word means: as the person sorted it, else as the reader knows it. */
  const meaning = (
    field: WordField,
    word: string,
    known: ItemState | undefined
  ): ItemState | undefined => {
    if (!word || known) return known;
    const key = wordKey(field, word);
    const listed = unsure.get(key);
    if (listed) listed.count++;
    else unsure.set(key, { field, word, count: 1 });
    return words[key];
  };
  const sprintRefs = new Map<string, SprintRef>();
  const sprintIds: string[][] = [];
  const seen = new Map<string, number>();
  let sizeNotNumber = 0;
  let sizeExample: string | null = null;
  let doneWithoutDate = 0;
  let startAfterDone = 0;
  let datedByCategory = 0;

  for (const { line, cells } of rows) {
    const refuse = (reason: string) => errors.push({ line, reason });
    const title = oneLine(cell(cells, mapping.title));
    const key = oneLine(cell(cells, mapping.key));
    if (!title) {
      refuse(key ? `${key} has no title` : "no title");
      continue;
    }
    if (key) {
      const earlier = seen.get(key.toUpperCase());
      if (earlier !== undefined) {
        refuse(`${key} is already on line ${earlier}`);
        continue;
      }
    }
    /** The date in a cell; undefined when blank, null when it can't be read. */
    const date = (at: number | undefined): Date | null | undefined => {
      const raw = cell(cells, at);
      return raw ? readTrackerDate(raw, order) : undefined;
    };
    const created = date(mapping.created);
    const started = date(mapping.started);
    const finished = date(mapping.done);
    const unread = (
      [
        [created, mapping.created],
        [started, mapping.started],
        [finished, mapping.done],
      ] as const
    ).find(([value]) => value === null);
    if (unread) {
      refuse(`“${cell(cells, unread[1])}” isn't a date this can read`);
      continue;
    }
    const pointsCell = pointColumns.map((i) => cell(cells, i)).find(Boolean) ?? "";
    const size = readPoints(pointsCell, delimiter);
    // "M" is a size, only not one that adds up: the work still counts.
    const points = size ?? undefined;

    const status = oneLine(cell(cells, mapping.status));
    const categoryName = oneLine(cell(cells, mapping.category));
    const categoryChanged = date(mapping.changed) ?? undefined;
    const resolution = oneLine(cell(cells, mapping.resolution));
    const type = oneLine(cell(cells, mapping.type));
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);

    let doneAt = finished ?? undefined;
    let startedAt = started ?? undefined;
    const outcome = meaning(
      "resolution",
      resolution,
      NOT_DELIVERED.test(resolution) ? "dropped" : DELIVERED.test(resolution) ? "done" : undefined
    );
    // Jira's own category settles it, whatever the team calls its statuses:
    // with one, the statuses aren't asked about.
    const category = meaning("category", categoryName, CATEGORY[headerKey(categoryName)]);
    const known = statusMeaning(status);
    const stands = categoryName
      ? (known ?? words[wordKey("status", status)])
      : meaning("status", status, known);
    const sorted = categoryName ? category : known ? undefined : stands;
    let state: ItemState;
    if (cell(cells, extra.canceled) || outcome === "dropped" || stands === "dropped") {
      state = "dropped";
    } else if (sorted) {
      state = sorted;
    } else if (doneAt && stands !== "waiting") {
      state = "done";
    } else if (stands === "done") {
      state = "done";
    } else if (startedAt || stands === "active") {
      state = "active";
    } else {
      state = "waiting";
    }

    if (state === "done" && !doneAt && categoryChanged) {
      // A workflow that never sets a resolution leaves Resolved blank; the
      // day the item's category last changed is the day it became Done.
      doneAt = categoryChanged;
      datedByCategory++;
    }
    if (state === "active" && !startedAt && category === "active" && categoryChanged) {
      // For an item in progress, that day is the day work on it started.
      startedAt = categoryChanged;
    }
    if (state === "done" && !doneAt) {
      doneWithoutDate++;
      if (key) seen.set(key.toUpperCase(), line);
      continue;
    }
    if (state === "done" && doneAt && doneAt.getTime() > now.getTime() + 86_400_000) {
      refuse(`${key || `“${title}”`} is done on a day that hasn't come yet`);
      continue;
    }
    if (startedAt && doneAt && startedAt.getTime() > doneAt.getTime()) {
      startedAt = undefined;
      startAfterDone++;
    }

    const ids: string[] = [];
    for (const i of sprintColumns) {
      const ref = sprintRef(cell(cells, i), tracker, {
        team: oneLine(cell(cells, extra.team)),
        number: oneLine(cell(cells, extra.cycleNumber)),
      });
      // Listed again, it moved back in: its last place in the list counts.
      if (ref) {
        if (!sprintRefs.has(ref.id)) sprintRefs.set(ref.id, ref);
        const at = ids.indexOf(ref.id);
        if (at >= 0) ids.splice(at, 1);
        ids.push(ref.id);
      }
    }
    if (size === null) {
      sizeNotNumber++;
      sizeExample ??= pointsCell;
    }
    const from = date(extra.cycleStart);
    const to = date(extra.cycleEnd);
    const labels = cell(cells, extra.labels).split(/[,;]/).map(oneLine).filter(Boolean);
    const workType = workTypeOf([type, ...labels]);
    const owner = personName(cell(cells, mapping.owner));
    if (key) seen.set(key.toUpperCase(), line);
    sprintIds.push(ids);
    items.push({
      line,
      key,
      title,
      type,
      status,
      state,
      sprints: [],
      ...(workType ? { workType } : {}),
      ...(created ? { createdAt: created.toISOString() } : {}),
      ...(startedAt ? { startedAt: startedAt.toISOString() } : {}),
      ...(state === "done" && doneAt ? { doneAt: doneAt.toISOString() } : {}),
      ...(points !== undefined ? { points } : {}),
      ...(owner ? { owner } : {}),
      ...(from && to ? { sprintDates: { start: from.toISOString(), end: to.toISOString() } } : {}),
    });
  }

  // Only now is it known which names two sprints share.
  const names = ownNames(sprintRefs);
  items.forEach((item, i) => {
    item.sprints = sprintIds[i].map((id) => (names.get(id) as { name: string }).name);
  });

  return {
    ...base,
    order,
    orderFound,
    orderExample,
    items,
    errors,
    types: Array.from(typeCounts, ([type, count]) => ({ type, count })).sort(
      (a, b) => b.count - a.count || (a.type < b.type ? -1 : 1)
    ),
    unsure: Array.from(unsure.values()).sort((a, b) => b.count - a.count),
    longerNames: Object.fromEntries(
      Array.from(names.values()).flatMap(({ name, longer }) =>
        longer && longer !== name ? [[name.toLowerCase(), longer]] : []
      )
    ),
    rows: rows.length,
    overCap: Math.max(0, data.length - HISTORY_MAX_ROWS),
    doneWithoutDate,
    startAfterDone,
    datedByCategory,
    sizeNotNumber,
    sizeExample,
  };
}
