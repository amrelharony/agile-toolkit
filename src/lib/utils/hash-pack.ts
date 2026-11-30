/**
 * Packing a small JSON value into the text of a link's fragment (after the
 * `#`, so browsers never send it to the server), and reading it back.
 *
 * - `packJson` puts every string in the value through `wellFormed` (a lone
 *   surrogate can't be UTF-8), then writes UTF-8 JSON as unpadded base64url.
 * - `unpackJson` refuses anything over `maxChars`, any character outside
 *   base64url (or a non-canonical spelling), bytes that aren't UTF-8 and
 *   text that isn't JSON.
 *
 * It only moves bytes: the caller keeps its own prefix, version field and
 * caps, and its reader still checks every field of what comes back, since a
 * link is typed by anyone. Pure and server-safe: no store, no React.
 */

import { fromBase64Url, toBase64Url } from "@/lib/realtime/vote-room/crypto";
import { wellFormed } from "@/lib/utils/well-formed";

/**
 * JSON.stringify's replacer: every string value made well-formed, and an
 * object whose keys aren't rebuilt with keys that are. It sees each value
 * after its `toJSON`, so a Date still packs as its ISO text.
 */
function wellFormedReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "string") return wellFormed(value);
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  const keys = Object.keys(value);
  if (keys.every((k) => wellFormed(k) === k)) return value;
  const out: Record<string, unknown> = {};
  for (const k of keys) out[wellFormed(k)] = (value as Record<string, unknown>)[k];
  return out;
}

/**
 * `value` as base64url UTF-8 JSON, or null when it doesn't fit `maxChars`
 * or can't be written as JSON (undefined, a function, a cycle, a BigInt).
 */
export function packJson(value: unknown, maxChars: number): string | null {
  let json: string | undefined;
  try {
    json = JSON.stringify(value, wellFormedReplacer);
  } catch {
    return null;
  }
  if (typeof json !== "string") return null;
  const text = toBase64Url(new TextEncoder().encode(json));
  return text.length <= maxChars ? text : null;
}

/**
 * The JSON value packed in `text`, or null for text over `maxChars`, a
 * character outside base64url, bytes that aren't UTF-8 or text that isn't
 * JSON. A packed `null` reads back as null too, so callers never pack one.
 */
export function unpackJson(text: string, maxChars: number): unknown | null {
  if (typeof text !== "string" || text.length > maxChars) return null;
  const bytes = fromBase64Url(text);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return null;
  }
}
