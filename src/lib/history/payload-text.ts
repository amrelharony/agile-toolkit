/**
 * What an event carried, in words. On one line for the tool history drawer
 * and the Markdown digest: "Title: Ship it • Due date: 2026-12-31"; field by
 * field for an opened row (`payloadRows`). Ids and blanks say nothing to a
 * reader, so they are left out; the JSON and CSV exports keep everything.
 */

import { savedDay, savedTime } from "@/lib/utils/formatters";

/** "dueDate" and "due_date" as "due date". */
const lowerWords = (key: string) =>
  key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();

/** "dueDate" and "due_date" as "Due date". */
function fieldWords(key: string): string {
  const words = lowerWords(key);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const isId = (key: string) => /^ids?$|Ids?$|_ids?$/.test(key);

/** Fields holding what someone wrote or is called: never read as an id or a code. */
const WRITTEN =
  /title|name|label|text|note|link|url|owner|person|author|member|assignee|service|suite|feature|topic|goal|purpose|description/i;

/** Fields that point at another record by its id, under a plain name. */
const POINTER = /^(?:carriedFrom|copyOf|dodCheck|fromStories|movedTo|replyTo)$/;

/** The two ends of an arrow on a map are ids too, in a record that names the arrow. */
const isPointer = (key: string, record: Record<string, unknown>) =>
  POINTER.test(key) || ("edgeId" in record && (key === "from" || key === "to"));

function valueText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) {
    const plain = value.map((v) => (typeof v === "object" ? "" : valueText(v))).filter(Boolean);
    return plain.length === value.length ? plain.join(", ") : String(value.length);
  }
  // Nothing (a blank optional field logs undefined), or a record of its own.
  return "";
}

/**
 * A value on the page. An id logged under a plain name ("movedTo:
 * story_V1StGXR8") says nothing either, and a list of them says how many. A
 * stored code reads as words ("in_progress" as "in progress"), and so does a
 * field's own name ("fields: dueDate"); a saved time is the reader's own.
 */
function pageText(key: string, value: unknown, record: Record<string, unknown>): string {
  if (Array.isArray(value) && !value.some((v) => typeof v === "object")) {
    const shown = value.map((v) => pageText(key, v, record)).filter(Boolean);
    return shown.length > 0 || value.length === 0 ? shown.join(", ") : String(value.length);
  }
  if (isPointer(key, record)) return "";
  const text = valueText(value);
  if (WRITTEN.test(key)) return text;
  if (/^fields?$/.test(key)) return lowerWords(text.replace(/(?:_i|I)ds?$/, ""));
  const made = /^[a-z]+_([\w-]{8,21})$/.exec(text);
  if (made && /[A-Z\d]/.test(made[1])) return "";
  if (/^(?:[a-z]+[_-])?[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(text)) return "";
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return `${savedDay(text)} ${savedTime(text)}`.trim();
  }
  return /^[a-z]+(?:_[a-z]+)+$/.test(text) ? text.replace(/_/g, " ") : text;
}

/** Cut on whole characters, so an emoji is never halved. */
function cut(text: string, max: number): string {
  const letters = Array.from(text);
  return letters.length > max ? `${letters.slice(0, max).join("").trimEnd()}…` : text;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Every field a reader can use, in words, for an opened row on the page: a
 * record inside the event gives its own fields ("Patch, status").
 */
export function payloadRows(payload: unknown): [name: string, text: string][] {
  if (!isRecord(payload)) return [];
  return Object.entries(payload)
    .filter(([key]) => !isId(key))
    .flatMap(([key, value]): [string, string][] =>
      isRecord(value)
        ? payloadRows(value).map(([name, text]) => [
            `${fieldWords(key)}, ${name.charAt(0).toLowerCase()}${name.slice(1)}`,
            text,
          ])
        : [[fieldWords(key), pageText(key, value, payload)]]
    )
    .filter(([, text]) => text);
}

export function payloadText(
  payload: unknown,
  {
    fields,
    letters,
    between,
    onPage = false,
  }: {
    fields: number;
    letters: number;
    between: string;
    /** A line on the page, not in a file: codes read as words, and no id under a plain name. */
    onPage?: boolean;
  }
): string {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  return Object.entries(record)
    .filter(([key]) => !isId(key))
    .map(
      ([key, value]) =>
        [fieldWords(key), onPage ? pageText(key, value, record) : valueText(value)] as const
    )
    .filter(([, text]) => text)
    .slice(0, fields)
    .map(([name, text]) => `${name}: ${cut(text, letters)}`)
    .join(between);
}
