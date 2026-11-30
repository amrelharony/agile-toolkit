/**
 * Swapping people's names out of text before it goes to the AI, and back
 * into what comes out: Coaching Studio's talk and practice (roster names,
 * case-sensitive, "Teammate A") and Feedback Studio's rewrite (the For
 * text in any case plus roster names, "[name 1]").
 *
 * Rules, for every caller:
 * - each candidate is tried as its full name and as each of its words of 2
 *   letters or more ("Priya Sharma", "Priya", "Sharma"), longest first, so
 *   a full name is one stand-in;
 * - only whole words count, on Unicode letter and digit edges, so "Ana"
 *   never matches inside "Banana";
 * - a candidate matches as spelt unless `caseSensitive: false`, so a roster
 *   "Will" leaves "I will ask the PO" alone;
 * - each distinct matched text gets the next label in order of first
 *   appearance across all `texts`, so a name keeps its stand-in through a
 *   talk (pass the texts in a fixed order: setup, then the turns);
 * - `map` holds each label with the exact text it replaced, for
 *   `restoreNames`. A label that more than one text shares ("a teammate",
 *   after "Teammate Z") can't be put back and isn't in it.
 *
 * Pure and server-safe (the AI tasks run it on the server): no imports.
 */

export interface NameCandidate {
  /** A person's name as the caller has it (a roster name, what was typed). */
  name: string;
  /** Match only as spelt (default true). */
  caseSensitive?: boolean;
}

/** The stand-ins callers use: `n` counts from 1. */
export const NAME_LABELS = {
  /** "Teammate A" … "Teammate Z", then "a teammate". */
  teammate: (n: number): string =>
    Number.isInteger(n) && n >= 1 && n <= 26
      ? `Teammate ${String.fromCharCode(64 + n)}`
      : "a teammate",
  /** "[name 1]", "[name 2]", … */
  bracket: (n: number): string => `[name ${n}]`,
} as const;

// Unicode patterns are built with `new RegExp`: the type check targets ES5,
// which refuses the `u` flag on a literal (every browser we serve has it).
const LETTER = new RegExp("\\p{L}", "gu");
const EDGE_BEFORE = "(?<![\\p{L}\\p{N}_])";
const EDGE_AFTER = "(?![\\p{L}\\p{N}_])";
const WORD_CHAR = new RegExp("[\\p{L}\\p{N}_]", "u");
const WORD_ENDS = new RegExp("^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$", "gu");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A name as a pattern: any run of spaces between its words. */
const pattern = (name: string) => name.split(/\s+/).map(escape).join("\\s+");

/** A word without the characters around it that aren't letters or digits. */
const trimWord = (w: string) => w.replace(WORD_ENDS, "");

/** Every string to try, longest first: full names and their words of 2+ letters. */
function searchTerms(
  candidates: readonly NameCandidate[]
): { text: string; caseSensitive: boolean }[] {
  const seen = new Set<string>();
  const out: { text: string; caseSensitive: boolean }[] = [];
  const add = (text: string, caseSensitive: boolean) => {
    if ((text.match(LETTER)?.length ?? 0) < 2) return;
    const key = `${caseSensitive ? "s" : "i"}\u0000${caseSensitive ? text : text.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ text, caseSensitive });
  };
  for (const c of candidates) {
    if (!c || typeof c.name !== "string") continue;
    const full = c.name.trim().replace(/\s+/g, " ");
    if (!full) continue;
    const caseSensitive = c.caseSensitive !== false;
    add(full, caseSensitive);
    for (const w of full.split(" ")) add(trimWord(w), caseSensitive);
  }
  return out.sort((a, b) => b.text.length - a.text.length);
}

interface Span {
  start: number;
  end: number;
  text: string;
}

/** Where `terms` match in `text`, longest first, never overlapping, in text order. */
function spansIn(text: string, terms: { text: string; caseSensitive: boolean }[]): Span[] {
  const spans: Span[] = [];
  for (const term of terms) {
    const re = new RegExp(
      `${EDGE_BEFORE}${pattern(term.text)}${EDGE_AFTER}`,
      term.caseSensitive ? "gu" : "giu"
    );
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const start = m.index;
      const end = start + m[0].length;
      if (end === start) re.lastIndex++;
      else if (!spans.some((s) => start < s.end && end > s.start)) {
        spans.push({ start, end, text: m[0] });
      }
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

/**
 * `texts` with every candidate's name swapped for a stand-in, and the map
 * from each stand-in back to the text it replaced. Default labels:
 * `NAME_LABELS.teammate`.
 */
export function swapNames(
  texts: readonly string[],
  candidates: readonly NameCandidate[],
  opts?: { label?: (n: number) => string }
): { texts: string[]; map: Record<string, string> } {
  const label = opts?.label ?? NAME_LABELS.teammate;
  const terms = searchTerms(candidates);
  const labelOf = new Map<string, string>();
  const owners = new Map<string, string>();
  const shared = new Set<string>();
  const out = texts.map((raw) => {
    const text = typeof raw === "string" ? raw : "";
    if (terms.length === 0 || !text) return text;
    let result = "";
    let at = 0;
    for (const span of spansIn(text, terms)) {
      let stand = labelOf.get(span.text);
      if (stand === undefined) {
        stand = label(labelOf.size + 1);
        labelOf.set(span.text, stand);
        const owner = owners.get(stand);
        if (owner === undefined) owners.set(stand, span.text);
        else if (owner !== span.text) shared.add(stand);
      }
      result += text.slice(at, span.start) + stand;
      at = span.end;
    }
    return result + text.slice(at);
  });
  const map: Record<string, string> = {};
  owners.forEach((original, stand) => {
    if (!shared.has(stand)) map[stand] = original;
  });
  return { texts: out, map };
}

/**
 * `text` with each stand-in in `map` put back as the text it replaced.
 * A stand-in that starts or ends with a letter or digit counts only as a
 * whole word, so "Teammate A" isn't found in "Teammate Ab".
 */
export function restoreNames(text: string, map: Readonly<Record<string, string>>): string {
  if (typeof text !== "string" || !text) return typeof text === "string" ? text : "";
  const labels = Object.keys(map)
    .filter((k) => k && typeof map[k] === "string")
    .sort((a, b) => b.length - a.length);
  if (labels.length === 0) return text;
  const alts = labels.map((l) => {
    const before = WORD_CHAR.test(l[0]) ? EDGE_BEFORE : "";
    const after = WORD_CHAR.test(l[l.length - 1]) ? EDGE_AFTER : "";
    return `${before}${escape(l)}${after}`;
  });
  return text.replace(new RegExp(alts.join("|"), "gu"), (m) => map[m] ?? m);
}
