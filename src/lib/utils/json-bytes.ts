/**
 * The size of a value as it travels or is stored: the UTF-8 length of
 * `JSON.stringify(value)`. One counter for every byte budget in the
 * toolkit, so nobody writes their own: AI input fitters against
 * `TOOL_AI_BODY_BUDGET`, a page's row check against `ENTITY_ROW_MAX_BYTES`
 * before a write that grows a row, and the server blob writer's
 * `USER_STATE_BLOB_MAX_BYTES` (`src/lib/stores/workspace-types.ts`, which
 * `src/lib/actions/server-store.ts` re-exports).
 *
 * Plain and isomorphic (browser, Node and Edge): no React, no zod.
 *
 * - `undefined`, a function or a symbol has no JSON, so it measures 0.
 * - A character costs 1 to 4 bytes: ASCII 1, Latin and Arabic 2, the rest of
 *   the Basic Multilingual Plane (CJK) 3, an astral character (emoji) 4. A
 *   capped string counts UTF-16 units, so real text costs at most 3 bytes
 *   per counted unit.
 * - Control characters and lone surrogates are escaped (`\u0001`, `\ud800`),
 *   6 bytes each.
 * - It throws where `JSON.stringify` does (a cycle, a BigInt): the caller's
 *   value could never be sent or saved either.
 */

const encoder = new TextEncoder();

export function jsonBytes(value: unknown): number {
  const json = JSON.stringify(value);
  return json === undefined ? 0 : encoder.encode(json).length;
}

/**
 * The size the database gives the same value: the length of its jsonb as
 * text, which has a space after every `:` and `,` that JSON.stringify leaves
 * out. Its limits on a row are on this. `json` is what JSON.stringify wrote.
 */
export function jsonbBytes(json: string): number {
  let spaces = 0;
  let inText = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (c === "\\") i++;
    else if (c === '"') inText = !inText;
    else if (!inText && (c === ":" || c === ",")) spaces++;
  }
  return encoder.encode(json).length + spaces;
}
