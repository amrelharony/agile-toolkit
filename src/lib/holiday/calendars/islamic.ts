import type { HolidayId, HolidayWindow } from "../types";
import { todayInCairo } from "./gregorian";
import { latinDigits } from "@/lib/utils/typed-number";

const TIMEZONE = "Africa/Cairo";
let hijriDate: Intl.DateTimeFormat | undefined;

export interface HijriDate {
  hYear: number;
  hMonth: number;
  hDay: number;
}

/**
 * Extract the Umm al-Qura (Saudi authoritative) Hijri date for a given Gregorian
 * instant, evaluated in Africa/Cairo time.  Uses Intl.DateTimeFormat with the
 * islamic-umalqura calendar — fully supported in all modern browsers.
 */
export function getHijriDate(date: Date = new Date()): HijriDate {
  hijriDate ??= new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  const parts = hijriDate.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "0";
  const month = parts.find((p) => p.type === "month")?.value ?? "0";
  const day = parts.find((p) => p.type === "day")?.value ?? "0";

  // Intl can return Arabic-Indic digits in some locales ("١٤٤٦") — normalize
  // them to ASCII before parsing.  Also strips any "AH" era suffix.
  const hYear = toInt(year);
  const hMonth = toInt(month);
  const hDay = toInt(day);
  return { hYear, hMonth, hDay };
}

export function toInt(raw: string): number {
  const parsed = parseInt(latinDigits(String(raw)).replace(/\D/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

type CalendarDay = HijriDate & { iso: string };

/** One shared window for all five holidays, so a visibility change doesn't
 * convert the same 91 days over and over. */
function calendarDays(fromDate: Date): CalendarDay[] {
  const dayMs = 86_400_000;
  // Anchor the scan at 12:00 UTC (14:00/15:00 Cairo) before stepping in
  // fixed 24 h increments. Africa/Cairo observes DST again since 2023
  // (last Friday of April → last Thursday of October): stepping raw
  // wall-clock ms from a near-midnight anchor SKIPS the Cairo calendar
  // day the spring-forward lands on (23:30 EET + 24 h = 00:30 EEST two
  // dates later), which silently missed single-day Hijri windows (Hijri
  // New Year, Mawlid) and shifted Eid boundaries by a day. A noon-UTC
  // anchor keeps every step hours clear of the Cairo date line under a
  // ±1 h DST shift, so no date can be skipped or visited twice.
  const anchor = new Date(fromDate);
  anchor.setUTCHours(12, 0, 0, 0);
  const rangeStartTs = anchor.getTime() - 45 * dayMs;
  const rangeEndTs = anchor.getTime() + 45 * dayMs;
  const days: CalendarDay[] = [];
  for (let ts = rangeStartTs; ts <= rangeEndTs; ts += dayMs) {
    const date = new Date(ts);
    days.push({ ...getHijriDate(date), iso: todayInCairo(date).iso });
  }
  return days;
}

/** First contiguous Gregorian interval in the requested Hijri range. */
function findGregorianRangeForHijri(
  hMonth: number,
  hDayStart: number,
  hDayEnd: number,
  days: readonly CalendarDay[]
): HolidayWindow | null {
  let startIso: string | null = null;
  let endIso: string | null = null;
  for (const { hMonth: month, hDay, iso } of days) {
    const inside = month === hMonth && hDay >= hDayStart && hDay <= hDayEnd;
    if (inside) {
      if (!startIso) startIso = iso;
      endIso = iso;
    } else if (startIso) {
      break;
    }
  }

  if (!startIso || !endIso) return null;
  return { startISO: startIso, endISO: endIso };
}

/**
 * Islamic Umm al-Qura holiday detection.  Returns only holidays whose Gregorian
 * window overlaps with a ±45-day scan around `now` so the detection stays cheap.
 */
export function getIslamicHolidays(
  now: Date = new Date()
): Array<{ id: HolidayId; window: HolidayWindow }> {
  const out: Array<{ id: HolidayId; window: HolidayWindow }> = [];
  const days = calendarDays(now);
  const push = (id: HolidayId, w: HolidayWindow | null) => {
    if (w) out.push({ id, window: w });
  };

  // Ramadan — entire month 9 (variable 29 or 30 days)
  push("ramadan", findGregorianRangeForHijri(9, 1, 30, days));
  // Eid al-Fitr — 1-3 Shawwal (month 10)
  push("eid-fitr", findGregorianRangeForHijri(10, 1, 3, days));
  // Eid al-Adha — 10-13 Dhu al-Hijjah (month 12)
  push("eid-adha", findGregorianRangeForHijri(12, 10, 13, days));
  // Hijri New Year — 1 Muharram (month 1, day 1)
  push("hijri-new-year", findGregorianRangeForHijri(1, 1, 1, days));
  // Mawlid — 12 Rabi al-Awwal (month 3, day 12)
  push("mawlid", findGregorianRangeForHijri(3, 12, 12, days));

  return out;
}
