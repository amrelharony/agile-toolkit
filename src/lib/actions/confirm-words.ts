/**
 * How a confirm card says a value, shared by the card's own reader of the
 * arguments (lib/agent/execute-tool.ts describeParams) and the actions that
 * write their detail line themselves (ToolAction.confirmDetail), so a value
 * reads the same whoever writes it: free text quoted and cut short, a date
 * the way a person writes one, a 0..1 rate as the percent the page shows,
 * and an id never at all.
 *
 * Pure, with no imports: action modules load on the server for MCP too.
 */

/** The most fields a detail line names; the rest are counted ("2 more"). */
export const DETAIL_FIELDS = 3;
/** The longest a quoted value runs before it is cut, in characters. */
export const VALUE_MAX = 40;

type GraphemeSegmenter = { segment(text: string): Iterable<{ segment: string }> };
type SegmenterClass = new (
  locale?: string,
  options?: { granularity: "grapheme" }
) => GraphemeSegmenter;
let graphemes: GraphemeSegmenter | null | undefined;

/**
 * Text split into the characters a reader sees: grapheme clusters, so a
 * flag, a family emoji or a letter with its accent is one, where the
 * runtime can split them (Intl.Segmenter); else code points, so at worst a
 * cluster is split between its parts, never an emoji into a stray "�".
 */
export function readerChars(text: string): string[] {
  if (graphemes === undefined) {
    const Segmenter = (Intl as unknown as { Segmenter?: SegmenterClass }).Segmenter;
    graphemes =
      typeof Segmenter === "function"
        ? new Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  if (!graphemes) return Array.from(text);
  return Array.from(graphemes.segment(text), (part) => part.segment);
}

/**
 * Text quoted and cut to VALUE_MAX characters ("“flaky CI”"), or "" when it
 * holds no words. It counts and cuts by the characters a reader sees
 * (readerChars), so a flag or an emoji is never cut in half.
 */
export function quotedWords(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return "";
  const chars = readerChars(flat);
  const cut =
    chars.length > VALUE_MAX
      ? `${chars
          .slice(0, VALUE_MAX - 1)
          .join("")
          .trimEnd()}…`
      : flat;
  return `“${cut}”`;
}

/**
 * Lines quoted, the first `shown` of them, then how many more ("“Slow
 * checkout”, “Lost carts” and 2 more"), so a card names what it adds
 * without running long. Lines with no words are skipped; "" when none has.
 */
export function quotedList(texts: readonly string[], shown: number = 2): string {
  return shownList(texts.map(quotedWords), shown);
}

/**
 * Lines already in the card's words (quoted, maybe with more after the
 * quote: "“Build the API” (Ana)"), the first `shown` of them, then how many
 * more, as quotedList says them. Empty ones are skipped; "" when all are.
 */
export function shownList(words: readonly string[], shown: number = 2): string {
  const kept = words.filter(Boolean);
  const head = kept.slice(0, shown).join(", ");
  const more = kept.length - shown;
  return more > 0 ? `${head} and ${more} more` : head;
}

/** A UUID, bare or behind a short lower-case prefix ("list_…", "role-…"). */
const UUID_ID =
  /^(?:[a-z][a-z0-9]*[-_])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether a value is an id, so the card leaves it out: a UUID, bare or behind
 * a short prefix ("list_3f2a…", "role-3f2a…"), the form most of the
 * toolkit's ids take. Nothing else counts, however generated it looks: a
 * name a person typed can look like one ("team_alpha2x9", "order-service2",
 * "release-v2026"), and hiding a real name is worse than showing an odd one.
 * The few actions whose ids take another form (a Decision Log option, a
 * Dependency Map node, the Picker's built-in roles) name what an id points
 * at in their own confirmDetail, never the id.
 */
export function isUuidId(value: string): boolean {
  return UUID_ID.test(value.trim());
}

/**
 * A 0..1 share as a percent, to at most 4 decimals of a percent, so float
 * noise goes but an SLO's nines stay: 0.15 → "15%", 0.999 → "99.9%",
 * 0.99999 → "99.999%" (never "100%", which is another target).
 */
export function percentWords(rate: number): string {
  return `${Math.round(rate * 1e6) / 1e4}%`;
}

/** "1 hour", "24 hours", "1 day", "30 days": a count and its unit. */
export function countWords(n: number, unit: string): string {
  return `${n} ${n === 1 ? unit : `${unit}s`}`;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i;
const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const DAY_AND_TIME: Intl.DateTimeFormatOptions = { ...DAY, hour: "2-digit", minute: "2-digit" };

/** Whether year, month and day name a real calendar day (no 30 February). */
function realDay(y: number, m: number, d: number): boolean {
  const day = new Date(y, m - 1, d);
  return day.getFullYear() === y && day.getMonth() === m - 1 && day.getDate() === d;
}

/**
 * An ISO date in words, en-GB: a day ("2026-12-08") reads "8 Dec 2026", read
 * as that day wherever the reader is (a local date, never through UTC, which
 * would make it the 7th west of Greenwich); a time reads with its day and
 * the hour in the reader's own time zone ("2026-12-22T10:00:00Z" is "22 Dec
 * 2026, 10:00" in London). Null for anything that isn't one, a day that
 * doesn't exist included.
 */
export function dateWords(value: string): string | null {
  const v = value.trim();
  const day = DATE_ONLY.exec(v);
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    if (!realDay(y, m, d)) return null;
    return new Intl.DateTimeFormat("en-GB", DAY).format(new Date(y, m - 1, d));
  }
  const at = DATE_TIME.exec(v);
  if (!at || !realDay(Number(at[1]), Number(at[2]), Number(at[3]))) return null;
  if (Number(at[4]) > 23 || Number(at[5]) > 59) return null;
  const when = new Date(v.replace(" ", "T"));
  if (Number.isNaN(when.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", DAY_AND_TIME).format(when);
}

/** One field of a detail line: its label and its words. A label alone ("Replaces any open round") when the words are "". */
export type DetailField = readonly [label: string, words: string];

/**
 * Fields in one line, "Column: Went well · Text: “flaky CI”": at most `max`
 * of them, then a count of the rest ("2 more"). A field with neither label
 * nor words is skipped.
 */
export function detailLine(fields: readonly DetailField[], max: number = DETAIL_FIELDS): string {
  const kept = fields.filter(([label, words]) => label.trim() || words.trim());
  const shown = kept
    .slice(0, max)
    .map(([label, words]) => (!words ? label : !label ? words : `${label}: ${words}`));
  const more = kept.length - max;
  if (more > 0) shown.push(`${more} more`);
  return shown.join(" · ");
}
