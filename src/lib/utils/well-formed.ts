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
