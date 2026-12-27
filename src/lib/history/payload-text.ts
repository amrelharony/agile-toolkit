/**
 * What an event carried, on one line, for the tool history drawer and the
 * Markdown digest: "Title: Ship it • Due date: 2026-12-31". Ids and blanks
 * say nothing to a reader, so they are left out; the opened row and the JSON
 * and CSV exports keep everything.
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

export function payloadText(
  payload: unknown,
  { fields, letters, between }: { fields: number; letters: number; between: string }
): string {
  if (!payload || typeof payload !== "object") return "";
  return Object.entries(payload as Record<string, unknown>)
    .filter(([key]) => !isId(key))
    .map(([key, value]) => [fieldWords(key), valueText(value)] as const)
    .filter(([, text]) => text)
    .slice(0, fields)
    .map(([name, text]) => `${name}: ${cut(text, letters)}`)
    .join(between);
}
