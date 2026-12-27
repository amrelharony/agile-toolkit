/**
 * What an event carried, in words. On one line for the tool history drawer
 * and the Markdown digest: "Title: Ship it • Due date: 2026-12-31"; field by
 * field for an opened row (`payloadRows`). Ids and blanks say nothing to a
 * reader, so they are left out; the JSON and CSV exports keep everything.
 */

/** "dueDate" and "due_date" as "Due date". */
function fieldWords(key: string): string {
  const words = key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const isId = (key: string) => /^ids?$|Ids?$|_ids?$/.test(key);

/** Fields holding what someone wrote: never read as an id or a code. */
const WRITTEN = /title|name|label|text|note|link|url/i;

/**
 * A value on the page. An id logged under a plain name ("movedTo:
 * story_V1StGXR8") says nothing either, and a stored code reads as words
 * ("in_progress" as "in progress").
 */
function shownText(key: string, text: string): string {
  if (WRITTEN.test(key)) return text;
  const made = /^[a-z]+_([\w-]{8,21})$/.exec(text);
  if (made && /[A-Z\d]/.test(made[1])) return "";
  if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(text)) return "";
  return /^[a-z]+(?:_[a-z]+)+$/.test(text) ? text.replace(/_/g, " ") : text;
}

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
        : [[fieldWords(key), shownText(key, valueText(value))]]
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
  return Object.entries(payload as Record<string, unknown>)
    .filter(([key]) => !isId(key))
    .map(([key, value]) => {
      const text = valueText(value);
      return [fieldWords(key), onPage ? shownText(key, text) : text] as const;
    })
    .filter(([, text]) => text)
    .slice(0, fields)
    .map(([name, text]) => `${name}: ${cut(text, letters)}`)
    .join(between);
}
