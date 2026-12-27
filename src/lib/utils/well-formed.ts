/**
 * `s` without lone surrogates, which JSON would escape to 6 bytes each and
 * UTF-8 can't carry. A surrogate pair (an emoji, say) is kept whole.
 *
 * Pure and server-safe. Moved here from `src/lib/estimation/async-pack.ts`,
 * which re-exports it, so the link packers share one copy.
 */
export function wellFormed(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i++;
      }
      continue;
    }
    if (c >= 0xdc00 && c <= 0xdfff) continue;
    out += s[i];
  }
  return out;
}

/** The JSON escapes Postgres refuses in a jsonb value: half of a surrogate pair, and NUL. */
const REFUSED_ESCAPE = /\\u(?:0000|d[89a-f][0-9a-f]{2})/i;
/** One escape at a time, so the `\\` of a typed backslash isn't read as the start of the next. */
const EACH_ESCAPE = /\\(?:(u0000|ud[89a-f][0-9a-f]{2})|[\s\S])/gi;

/**
 * `value` as a row of the account can hold it: the same value, or a copy
 * without the halves of a cut emoji and the NULs in its text. Postgres
 * refuses a jsonb with one of those anywhere in it (22P02, 22P05), and with
 * it every other row of the same request.
 *
 * `json` is `JSON.stringify(value)` when the caller has it already.
 */
export function storableJson<T>(value: T, json: string | undefined = JSON.stringify(value)): T {
  if (json === undefined || !REFUSED_ESCAPE.test(json)) return value;
  return JSON.parse(json.replace(EACH_ESCAPE, (escape, refused) => (refused ? "" : escape))) as T;
}
