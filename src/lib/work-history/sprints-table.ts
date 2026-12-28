/**
 * Past sprints from a pasted table: name, first and last day, committed and
 * completed points, one sprint a row. For a team that has its numbers (a
 * spreadsheet, or the table under a tracker's velocity chart) but no export
 * of the items.
 *
 * A velocity chart's table has no dates. Its sprints then run back to back
 * and end on the day the person gives for the latest one. Which end of the
 * table that is, the numbers in the names say, row by row, as a new year
 * may start them again (2026 S26, 2027 S1); the person can say otherwise,
 * and the page shows every date before saving. Pure; server-safe.
 */

import { headerKey, isDecimalCell, parseCsvRows, sniffDelimiter } from "@/lib/utils/csv";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { localDay, statusFromDates } from "@/lib/sprints/series";
import type { Sprint } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { latinCommas } from "@/lib/utils/typed-list";
import { cellNumberText } from "@/lib/utils/typed-number";
import { detectDateOrder, readTrackerDate, type DateOrder, type OrderFound } from "./dates";
import { byNumbers } from "./windows";

/** Sprints read from one paste: four years of weekly ones. */
export const PAST_SPRINTS_MAX = 200;
/** The most points one sprint can hold (what a typed sprint accepts). */
const POINTS_MAX = 100_000;
const NAME_MAX = 80;

const COLUMNS = ["name", "start", "end", "committed", "completed"] as const;
type Column = (typeof COLUMNS)[number];

/** Header keys (lib/utils/csv `headerKey`) per column. */
const ALIASES: Record<Column, readonly string[]> = {
  name: ["sprint", "name", "sprintname", "iteration", "iterationname", "cycle", "cyclename"],
  start: ["start", "startdate", "from", "started", "firstday", "begin"],
  end: ["end", "enddate", "to", "finish", "finishdate", "ended", "lastday", "completedate"],
  committed: [
    "committed",
    "commitment",
    "planned",
    "pointscommitted",
    "committedpoints",
    "pointsplanned",
    "plannedpoints",
    "estimated",
  ],
  completed: [
    "completed",
    "done",
    "velocity",
    "delivered",
    "pointscompleted",
    "completedpoints",
    "actual",
    "points",
  ],
};

export interface PastSprint {
  /** Its line in the paste, 1-based. */
  line: number;
  name: string;
  /** YYYY-MM-DD, or "" when the row has none and none could be worked out. */
  start: string;
  end: string;
  committed?: number;
  completed?: number;
  status: Sprint["status"];
  /** Why it can't be added. */
  error?: string;
  /** A sprint of that name is here already; it stays as it is. */
  here?: boolean;
}

export interface PastSprintsRead {
  rows: PastSprint[];
  order: DateOrder;
  orderFound: OrderFound;
  /** A date both ways round fit, for the question. */
  orderExample?: string;
  /** Rows with no dates of their own. */
  undated: number;
  /** Whether the first of those is the latest sprint, not the last one. */
  newestFirst: boolean;
  /** The names of the first and the last of them, for the question. */
  ends: [string, string] | null;
  overCap: number;
  /** Why nothing can be read, or null. */
  problem: string | null;
}

export interface PastSprintsOptions {
  order?: DateOrder;
  now?: Date;
  today: string;
  /** The last day of the latest sprint, for rows with no dates. */
  lastDay?: string;
  /** The person's word that the first of those rows is the latest sprint, or isn't. */
  newestFirst?: boolean;
  lengthDays: number;
  /** The sprints here already. */
  existing: readonly Pick<Sprint, "name">[];
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** "34", "34.5", "34,5", "1,200", "٣٤", "34 pts"; null when it isn't a number of points. */
function readPoints(cell: string, delimiter: string): number | null {
  const m = /^(.+?)\s*(?:pts?|points?|sp)?\.?$/i.exec(cell.trim());
  const text = m ? cellNumberText(m[1], delimiter) : "";
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(text)) return null;
  const n = Number(text);
  return n <= POINTS_MAX ? n : null;
}

/**
 * A table typed on an Arabic keyboard is parted by "،" or "؛": the same with
 * Latin marks, line by line where no Latin mark parts it already. Beside
 * "20,5" the Arabic mark can only part the cells, so there it is a semicolon.
 */
function partedRows(text: string): string {
  const lines = text.split(/(\r\n|\n|\r)/);
  const besideDecimals = lines.some((line) => {
    if (/[\t;]/.test(line) || !/[\u060C\u061B]/.test(line)) return false;
    const withComma = line.split(/[\u060C\u061B]/).filter((cell) => cell.includes(","));
    return withComma.length > 0 && withComma.every(isDecimalCell);
  });
  return lines
    .map((line) => {
      if (/[\t;]/.test(line)) return line;
      if (besideDecimals) return line.replace(/[\u060C\u061B]/g, ";");
      return line.includes(",") ? line : latinCommas(line);
    })
    .join("");
}

const looksLikeDate = (cell: string) =>
  readTrackerDate(cell, "dmy") !== null || readTrackerDate(cell, "mdy") !== null;

/** The columns of a table with no header, from what its first row holds. */
function guessColumns(
  cells: readonly string[],
  delimiter: string
): Partial<Record<Column, number>> {
  const out: Partial<Record<Column, number>> = { name: 0 };
  const dates: number[] = [];
  const numbers: number[] = [];
  cells.forEach((cell, i) => {
    if (i === 0) return;
    if (looksLikeDate(cell)) dates.push(i);
    else if (readPoints(cell, delimiter) !== null) numbers.push(i);
  });
  if (dates.length >= 2) [out.start, out.end] = dates;
  else if (dates.length === 1) out.end = dates[0];
  if (numbers.length >= 2) [out.committed, out.completed] = numbers;
  else if (numbers.length === 1) out.completed = numbers[0];
  return out;
}

const EMPTY = (problem: string | null): PastSprintsRead => ({
  rows: [],
  order: "dmy",
  orderFound: "none",
  undated: 0,
  newestFirst: false,
  ends: null,
  overCap: 0,
  problem,
});

/** Whether most rows are followed by an earlier sprint, by the numbers in their names. */
function countsDown(names: readonly string[]): boolean {
  const steps = names.slice(1).map((name, i) => Math.sign(byNumbers(names[i], name)));
  return steps.reduce((a, b) => a + b, 0) > 0;
}

export function readPastSprints(text: string, options: PastSprintsOptions): PastSprintsRead {
  const { today, lastDay, existing } = options;
  if (!text.trim()) return EMPTY(null);
  const table = partedRows(text);
  const delimiter = sniffDelimiter(table);
  const all = parseCsvRows(table, delimiter);
  if (all.length === 0) return EMPTY(null);

  const keys = all[0].cells.map(headerKey);
  const byHeader: Partial<Record<Column, number>> = {};
  for (const column of COLUMNS) {
    const at = ALIASES[column].map((a) => keys.indexOf(a)).find((i) => i >= 0);
    if (at !== undefined && !Object.values(byHeader).includes(at)) byHeader[column] = at;
  }
  // A header names at least two columns; "Sprint 12" alone is a sprint's name.
  const hasHeader = Object.keys(byHeader).length >= 2;
  const body = hasHeader ? all.slice(1) : all;
  if (body.length === 0) return EMPTY("Only the header row is here. Paste the sprints under it.");
  const columns = hasHeader ? { ...byHeader } : guessColumns(body[0].cells, delimiter);
  if (columns.name === undefined) columns.name = 0;
  if (columns.committed === undefined && columns.completed === undefined) {
    return EMPTY("No column of points was found. Each row needs the points the sprint completed.");
  }

  const kept = body.slice(0, PAST_SPRINTS_MAX);
  const cell = (cells: readonly string[], column: Column) => {
    const at = columns[column];
    return at === undefined ? "" : (cells[at] ?? "").trim();
  };
  const dateRows = kept.map(({ cells }) => [cell(cells, "start"), cell(cells, "end")]);
  // A running sprint ends in the future, so a finish date is no strike for a while.
  const now = options.now ?? new Date();
  const orderFound = detectDateOrder(dateRows, new Date(now.getTime() + 60 * 86_400_000));
  const order: DateOrder =
    options.order ?? (orderFound === "dmy" || orderFound === "mdy" ? orderFound : "dmy");

  const here = new Set(existing.map((s) => nameKey(s.name)));
  const seen = new Set<string>();
  const rows = kept.map(({ line, cells }): PastSprint => {
    const name = cutText(cell(cells, "name").replace(/\s+/g, " "), NAME_MAX).trimEnd();
    const errors: string[] = [];
    if (!name) errors.push("it has no name");
    const day = (column: "start" | "end") => {
      const raw = cell(cells, column);
      if (!raw) return "";
      const read = localDay(readTrackerDate(raw, order)?.toISOString());
      if (!read) errors.push(`“${cutText(raw, 40)}” isn't a date`);
      return read ?? "";
    };
    const points = (column: "committed" | "completed") => {
      const raw = cell(cells, column);
      if (!raw) return undefined;
      const read = readPoints(raw, delimiter);
      if (read === null) errors.push(`“${cutText(raw, 40)}” isn't a number of points`);
      return read ?? undefined;
    };
    const start = day("start");
    const end = day("end");
    const committed = points("committed");
    const completed = points("completed");
    if (start && end && end <= start) errors.push("it ends before it starts");
    if (name && seen.has(nameKey(name))) errors.push("an earlier row has the same name");
    seen.add(nameKey(name));
    return {
      line,
      name,
      start,
      end,
      ...(committed !== undefined ? { committed } : {}),
      ...(completed !== undefined ? { completed } : {}),
      status: "completed",
      ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      ...(here.has(nameKey(name)) ? { here: true } : {}),
    };
  });

  const L = Math.max(2, Math.round(options.lengthDays));
  // One of the two dates gives the other.
  for (const r of rows) {
    const s = isoDayNumber(r.start);
    const e = isoDayNumber(r.end);
    if (s !== null && e === null) r.end = isoFromDayNumber(s + L - 1);
    if (s === null && e !== null) r.start = isoFromDayNumber(e - L + 1);
  }
  const undated = rows.filter((r) => !r.start && !r.end);
  const last = isoDayNumber(lastDay);
  const newestFirst = options.newestFirst ?? countsDown(undated.map((r) => r.name));
  if (undated.length > 0 && last !== null) {
    const inOrder = newestFirst ? undated : [...undated].reverse();
    inOrder.forEach((r, i) => {
      const end = last - i * L;
      r.start = isoFromDayNumber(end - L + 1);
      r.end = isoFromDayNumber(end);
    });
  }
  for (const r of rows) {
    if (!r.start || !r.end) continue;
    r.status = statusFromDates({ startDate: r.start, endDate: r.end }, today);
  }
  const example = dateRows.flat().find((c) => c && !readsOneWay(c));
  return {
    rows,
    order,
    orderFound,
    ...(orderFound === "ambiguous" && example ? { orderExample: example } : {}),
    undated: undated.length,
    newestFirst,
    ends: undated.length > 1 ? [undated[0].name, undated[undated.length - 1].name] : null,
    overCap: body.length - kept.length,
    problem: null,
  };
}

/** Whether a date reads the same (or only) one way round. */
function readsOneWay(cell: string): boolean {
  const a = readTrackerDate(cell, "dmy")?.getTime();
  const b = readTrackerDate(cell, "mdy")?.getTime();
  return a === undefined || b === undefined || a === b;
}

/** The rows that can be saved, as sprints. */
export function pastSprintRecords(
  read: Pick<PastSprintsRead, "rows">,
  newId: () => string
): Sprint[] {
  return read.rows
    .filter((r) => !r.error && !r.here && r.start && r.end)
    .map((r) => ({
      id: newId(),
      name: r.name,
      startDate: r.start,
      endDate: r.end,
      // 0 is "never committed": say/do and predictability leave it out.
      pointsPlanned: r.committed ?? 0,
      status: r.status,
      ...(r.status === "completed" && r.completed !== undefined
        ? { pointsCompleted: r.completed }
        : {}),
    }));
}
