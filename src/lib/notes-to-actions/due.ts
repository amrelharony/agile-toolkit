/**
 * The due date a line of meeting notes names, as a day (YYYY-MM-DD): "by
 * Friday", "by 12 Nov", "Nov 12", an ISO day, "tomorrow", "today", "end of
 * the week" and "end of sprint" (the running sprint's last day, when the
 * page knows it). Of two days in one line, the one after "by" is the
 * deadline. Counted from the meeting's day, never the clock, so a
 * note read a week later still means the same day. A named day that has
 * already passed this year means next year's. Pure, and calendar maths
 * only: days are counted in UTC, so no time zone moves them.
 */

const WEEKDAYS = [
  ["sunday", "sun"],
  ["monday", "mon"],
  ["tuesday", "tue", "tues"],
  ["wednesday", "wed"],
  ["thursday", "thu", "thur", "thurs"],
  ["friday", "fri"],
  ["saturday", "sat"],
] as const;

const MONTHS = [
  ["january", "jan"],
  ["february", "feb"],
  ["march", "mar"],
  ["april", "apr"],
  ["may"],
  ["june", "jun"],
  ["july", "jul"],
  ["august", "aug"],
  ["september", "sep", "sept"],
  ["october", "oct"],
  ["november", "nov"],
  ["december", "dec"],
] as const;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `day` is a real YYYY-MM-DD day. */
export function isDay(day: string | undefined): day is string {
  if (!day) return false;
  const m = ISO_DAY.exec(day);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const toTime = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromTime = (t: number) => new Date(t).toISOString().slice(0, 10);

/** `day` moved by `n` days. */
export function shiftDay(day: string, n: number): string {
  return fromTime(toTime(day) + n * 86_400_000);
}

/** The day of the week of `day`, 0 Sunday to 6 Saturday. */
const weekdayOf = (day: string) => new Date(toTime(day)).getUTCDay();

/** The first `weekday` on or after `from`. */
function nextWeekday(from: string, weekday: number): string {
  return shiftDay(from, (weekday - weekdayOf(from) + 7) % 7);
}

/** A real day `year-month-date`, or null. */
function dayOf(year: number, month: number, date: number): string | null {
  const day = `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

/** A month or date named without a year: this year's, or next year's once it has passed. */
function upcoming(today: string, month: number, date: number): string | null {
  const year = Number(today.slice(0, 4));
  const thisYear = dayOf(year, month, date);
  if (thisYear && thisYear >= today) return thisYear;
  return dayOf(year + 1, month, date) ?? thisYear;
}

const monthIndex = (word: string) =>
  MONTHS.findIndex((names) => (names as readonly string[]).includes(word.toLowerCase()));
const weekdayIndex = (word: string) =>
  WEEKDAYS.findIndex((names) => (names as readonly string[]).includes(word.toLowerCase()));

const MONTH_WORD = MONTHS.flat().join("|");
const WEEKDAY_WORD = WEEKDAYS.flat().join("|");

/** The words for the end of a day. Next to a day they add nothing to it. */
const DAY_END = "(?:eod|cob|close of business|end of (?:the |this )?(?:business )?day)";
/** A day by name or date, as it can stand next to those words. */
const NAMED_DAY =
  `(?:today|tomorrow|(?:next |this )?(?:${WEEKDAY_WORD})(?:(?: of| in)? next week)?` +
  `|\\d{4}-\\d{2}-\\d{2}` +
  `|\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTH_WORD})\\.?(?:,? \\d{4})?` +
  `|(?:${MONTH_WORD})\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?)`;
/** What stands between two parts of one day: "Friday EOD", "Friday, EOD", "Friday (EOD)". */
const GAP = "(?:,? \\(?| ?[-–—] ?)";
/** A weekday that opens the next clause, as in "by EOD, Friday is off": it says no due day. */
const NEXT_CLAUSE = `(?:${WEEKDAY_WORD})(?:'| (?:is|was|we|they|will|off)\\b)`;

const DAY_END_THEN_DAY = new RegExp(
  `\\b(?:the )?(?:${DAY_END}|end of)(?: |${GAP}(?!${NEXT_CLAUSE})| on )(?:the )?` +
    `(?=${NAMED_DAY}\\b(?!'))`,
  "g"
);
const DAY_THEN_DAY_END = new RegExp(
  `\\b(${NAMED_DAY})${GAP}(?:(?:by|at|before) )?(?:the )?${DAY_END}\\b`,
  "g"
);

/**
 * A line in lower case with only its days left to read: "today's demo",
 * "tomorrow's plan" and "next week's review" say which one, not when, unless
 * the work is for or before it; and "EOD Friday" and "30 Dec, end of day" are
 * Friday and 30 Dec, so "EOD" is today only when it stands alone.
 */
function plainDays(line: string): string {
  return line
    .replace(
      /\b(by |before |until |till |for |ahead of |end of )?(?:today|tomorrow|next week)'s\b/g,
      (words, lead) => (lead ? words : "")
    )
    .replace(DAY_END_THEN_DAY, "on ")
    .replace(DAY_THEN_DAY_END, "on $1")
    .replace(/\b(by|on|before|until|till) on\b/g, "$1");
}

export interface DueOptions {
  /** The running sprint's last day, for "end of sprint". */
  sprintEnd?: string;
}

/**
 * The day `t` names: anywhere in it, or with `atStart` as its first words.
 * Undefined when it names none, null when the day is no real or known one.
 */
function dayIn(
  t: string,
  today: string,
  opts: DueOptions,
  atStart = false
): string | null | undefined {
  const find = (words: string) => new RegExp(`${atStart ? "^" : "\\b"}${words}\\b`).exec(t);
  // "Friday 1 Jan": the date says which Friday.
  const dated = (words: string) => find(`(?:(?:${WEEKDAY_WORD})${GAP}(?:the )?)?${words}`);
  // The week after the meeting's starts on this Monday.
  const nextMonday = shiftDay(today, 7 - ((weekdayOf(today) + 6) % 7));

  const iso = dated("(\\d{4}-\\d{2}-\\d{2})");
  if (iso) return iso[1];

  if (find("end of (?:the )?sprint")) return opts.sprintEnd ?? null;
  if (find("tomorrow")) return shiftDay(today, 1);
  if (find("(?:today|end of (?:the )?day|eod)")) return today;
  if (find("end of (?:the |this )?week")) return nextWeekday(today, 5);
  if (find("end of (?:the )?next week")) return nextWeekday(nextMonday, 5);
  // "Friday next week", "next week on Friday".
  const inNextWeek =
    find(`(${WEEKDAY_WORD})(?: of| in)? next week`) ??
    find(`next week(?:,(?! ${NEXT_CLAUSE}))?(?: on)? (${WEEKDAY_WORD})`);
  if (inNextWeek) return nextWeekday(nextMonday, weekdayIndex(inNextWeek[1]));
  // Next week: its Monday.
  if (find("next week")) return nextMonday;

  // "12 Nov", "12th November 2026", "on the 3rd of March".
  const dm = dated(`(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH_WORD})\\.?(?:,? (\\d{4}))?`);
  if (dm) {
    const month = monthIndex(dm[2]) + 1;
    const date = Number(dm[1]);
    return dm[3] ? dayOf(Number(dm[3]), month, date) : upcoming(today, month, date);
  }
  // "Nov 12", "November 12th, 2026".
  const md = dated(`(${MONTH_WORD})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`);
  if (md) {
    const month = monthIndex(md[1]) + 1;
    const date = Number(md[2]);
    return md[3] ? dayOf(Number(md[3]), month, date) : upcoming(today, month, date);
  }
  // "by Friday", "on Mon", "before Thursday": the first on or after the
  // meeting's day. "next Tuesday": the one in the week after the meeting's.
  const lead = atStart ? "(?:(next|this) )?" : "(by|on|before|until|till|next|this) ";
  const wd = find(`${lead}(${WEEKDAY_WORD})`);
  if (wd) return nextWeekday(wd[1] === "next" ? nextMonday : today, weekdayIndex(wd[2]));
  return undefined;
}

/**
 * The day `text` says something is due, counted from `today` (the
 * meeting's day), or undefined when it names none. Only days on or after
 * `today` come back.
 */
export function dueFromText(
  text: string,
  today: string,
  opts: DueOptions = {}
): string | undefined {
  if (!isDay(today)) return undefined;
  const line = text.toLowerCase().replace(/’/g, "'");
  const t = plainDays(line);
  const ok = (day: string | null | undefined) =>
    day && isDay(day) && day >= today ? day : undefined;

  // "Draft it tomorrow, final by 30 Dec": the day after "by" is the deadline.
  for (const rest of t.split(/\bby (?:the )?/).slice(1)) {
    const day = dayIn(rest, today, opts, true);
    if (day !== undefined) return ok(day);
  }
  const named = dayIn(t, today, opts);
  if (named !== undefined) return ok(named);
  // No other day in the line: tomorrow's agenda is due tomorrow. Today's demo
  // is as often where the words come from ("it broke in today's demo").
  const ahead = /\b(tomorrow|next week)'s\b/.exec(line);
  return ahead ? ok(dayIn(ahead[1], today, opts)) : undefined;
}
