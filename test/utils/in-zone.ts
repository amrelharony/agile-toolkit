/**
 * Runs `body` with the machine's clock in `zone`, and puts the old zone back.
 * A stored UTC time is then a known local time on any machine, a UTC runner
 * included.
 */
export async function inZone<T>(zone: string, body: () => T | Promise<T>): Promise<T> {
  const before = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  process.env.TZ = zone;
  try {
    return await body();
  } finally {
    process.env.TZ = before;
  }
}

/** 22:30 UTC on 31 December 2026: 00:30 on 1 January 2027 in Cairo. */
export const CAIRO_NEW_YEAR = "2026-12-31T22:30:00.000Z";
/** 01:30 UTC on 25 December 2026: 20:30 on 24 December in New York. */
export const NEW_YORK_EVENING = "2026-12-25T01:30:00.000Z";
