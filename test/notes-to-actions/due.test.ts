// @vitest-environment node
/**
 * Due dates named in meeting notes, counted from the meeting's day (an
 * injected today, never the clock): weekdays, day-month in either order
 * with and without a year, ISO days, tomorrow, today, the end of the week
 * and of the sprint, around month and year ends. Only days on or after the
 * meeting come back.
 */

import { describe, expect, it } from "vitest";
import { dueFromText, isDay, shiftDay } from "@/lib/notes-to-actions/due";

/** Friday 20 Nov 2026. */
const FRI = "2026-11-20";

describe("isDay and shiftDay", () => {
  it("checks real days and moves across month and year ends", () => {
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-13-01")).toBe(false);
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("dueFromText", () => {
  it.each([
    ["Ana to update the copy by Friday", FRI, "2026-11-20"],
    ["Sam will send it by Monday", FRI, "2026-11-23"],
    ["Ship it before Thu", FRI, "2026-11-26"],
    ["Review on next Tuesday", FRI, "2026-11-24"],
    ["Pair on it tomorrow", FRI, "2026-11-21"],
    ["Fix it today", FRI, "2026-11-20"],
    ["Wrap up by end of the week", "2026-11-18", "2026-11-20"],
    ["Start next week", FRI, "2026-11-23"],
    ["Deliver by 12 Dec", FRI, "2026-12-12"],
    ["Deliver by December 12th", FRI, "2026-12-12"],
    ["Deliver by 3rd of March", FRI, "2027-03-03"],
    ["Deliver by Nov 2", FRI, "2027-11-02"],
    ["Deliver by 25 Dec 2026", FRI, "2026-12-25"],
    ["Due 2026-12-01 at the latest", FRI, "2026-12-01"],
    ["Answer by Friday", "2026-12-31", "2027-01-01"],
    ["Pay tomorrow", "2026-12-31", "2027-01-01"],
    ["Close on 1 Jan", "2026-12-31", "2027-01-01"],
    ["File by 28 Feb", "2027-03-01", "2028-02-28"],
    ["Book by 31 Jan", "2027-01-31", "2027-01-31"],
  ])("“%s” on %s → %s", (text, today, due) => {
    expect(dueFromText(text, today)).toBe(due);
  });

  it("reads the end of the sprint only when the page knows it", () => {
    expect(dueFromText("Finish by end of sprint", FRI, { sprintEnd: "2026-11-27" })).toBe(
      "2026-11-27"
    );
    expect(dueFromText("Finish by end of the sprint", FRI)).toBeUndefined();
  });

  it("gives nothing for a line that names no day, or a day before the meeting", () => {
    expect(dueFromText("We talked about the API", FRI)).toBeUndefined();
    expect(dueFromText("It was due 2026-11-01", FRI)).toBeUndefined();
    expect(dueFromText("Released by 2026-02-30", FRI)).toBeUndefined();
    expect(dueFromText("anything", "not a day")).toBeUndefined();
  });

  it("always answers a day on or after the meeting, for every weekday and every day of a year end", () => {
    const words = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
    for (let i = 0; i < 14; i++) {
      const today = shiftDay("2026-12-25", i);
      for (const w of words) {
        const due = dueFromText(`by ${w}`, today) as string;
        expect(isDay(due)).toBe(true);
        expect(due >= today).toBe(true);
        expect(due <= shiftDay(today, 6)).toBe(true);
      }
      const tomorrow = dueFromText("tomorrow", today) as string;
      expect(tomorrow).toBe(shiftDay(today, 1));
    }
  });
});

/** Thursday 24 Dec 2026. */
const THU = "2026-12-24";

describe("dueFromText on a line with more than one day in it", () => {
  it.each([
    // "EOD" and "end of day" belong to the day they stand beside.
    ["Ana to send the report by EOD Friday", "2026-12-25"],
    ["Ana to send the report by end of day on Monday", "2026-12-28"],
    ["Ana to send the report by the end of the day, Monday", "2026-12-28"],
    ["Ana to send the report by COB Friday", "2026-12-25"],
    ["Ana to send the report by the end of Friday", "2026-12-25"],
    ["Ana to send the report Friday EOD", "2026-12-25"],
    ["Ana to send the report by Friday, end of day", "2026-12-25"],
    ["Ana to send the report on Friday by EOD", "2026-12-25"],
    ["Ana to send the report by 30 Dec EOD", "2026-12-30"],
    ["Ana to send the report by EOD 30 Dec", "2026-12-30"],
    ["Ana to send the report EOD on the 30th of December", "2026-12-30"],
    ["Ana to send the report by EOD next Friday", "2027-01-01"],
    ["Ana to send the report by EOD 2026-12-31", "2026-12-31"],
    ["Ana to send the report tomorrow by EOD", "2026-12-25"],
    ["Ana to send the report by end of day tomorrow", "2026-12-25"],
    ["Ana to send the report by EOD", "2026-12-24"],
    ["Ana to send the report by end of day today", "2026-12-24"],
    ["Ana to send Friday's report by EOD", "2026-12-24"],
    // Next week's Friday, and a day of next week.
    ["Ana to send the report by the end of next week", "2027-01-01"],
    ["Ana to send the report by Friday next week", "2027-01-01"],
    ["Ana to send the report Tuesday of next week", "2026-12-29"],
    ["Ana to send the report next week on Wednesday", "2026-12-30"],
    ["Ana to send the report next week, Wednesday", "2026-12-30"],
    ["Ana to send the report Friday next week by EOD", "2027-01-01"],
    // A weekday that opens the next clause isn't the end of this one.
    ["Ana to send the report by EOD, Friday is a holiday", "2026-12-24"],
    ["Ana to send the report by EOD - Friday off", "2026-12-24"],
    ["Ana to send the report by EOD, Friday at the latest", "2026-12-25"],
    ["Ana to send the report by EOD Friday, we are off on Monday", "2026-12-25"],
    ["Ana to send the report next week, Friday is a holiday", "2026-12-28"],
    ["Ana to send the report next week, Friday's demo needs it", "2026-12-28"],
    // Whose demo or plan it is says nothing about when.
    ["Omar to write up today's demo by Monday", "2026-12-28"],
    ["Omar to write up today’s demo by Monday", "2026-12-28"],
    ["Omar to write up tomorrow's workshop plan by 30 Dec", "2026-12-30"],
    ["Omar to plan next week's review by tomorrow", "2026-12-25"],
    ["Omar to write up today's demo on Monday", "2026-12-28"],
    ["Omar to write up today's demo", undefined],
    // Unless the work is for it.
    ["Omar to fix the build before tomorrow's demo", "2026-12-25"],
    ["Omar to make the slides for tomorrow's demo", "2026-12-25"],
    ["Omar to fix the build ahead of today's demo", "2026-12-24"],
    ["Omar to sort the notes by the end of today's session", "2026-12-24"],
    // With no other day in the line, what is needed tomorrow is due tomorrow.
    ["Omar to raise it at tomorrow's standup", "2026-12-25"],
    ["Omar to raise it at tomorrow’s standup", "2026-12-25"],
    ["Omar to prepare tomorrow's agenda", "2026-12-25"],
    ["Omar to show it at next week's review", "2026-12-28"],
    ["Omar to show it at next week's review on Tuesday", "2026-12-29"],
    ["The export broke in today's demo", undefined],
    // The day after "by" is the deadline.
    ["As agreed today, Ana sends the report by Monday", "2026-12-28"],
    ["Draft it tomorrow, final by 30 Dec", "2026-12-30"],
    ["Seen on 2026-12-01, Ana to fix it by Friday", "2026-12-25"],
    ["Ana to send it by Monday 4 Jan", "2027-01-04"],
    ["Ana to send it by Monday, the 4th of January", "2027-01-04"],
    // Without a "by", what was right stays right.
    ["Ana to fix it today, before Monday's demo", "2026-12-24"],
    ["Ana to fix it by EOD, on Friday we show it", "2026-12-24"],
    ["Call them tomorrow about the release on 30 Dec", "2026-12-25"],
    ["Call them tomorrow by phone", "2026-12-25"],
  ])("“%s” → %s", (text, due) => {
    expect(dueFromText(text, THU)).toBe(due);
  });

  it("doesn't guess another day when the one after 'by' is unknown", () => {
    const line = "Omar to write up tomorrow's plan, today if he can, by end of sprint";
    expect(dueFromText(line, THU)).toBeUndefined();
    expect(dueFromText(line, THU, { sprintEnd: "2026-12-31" })).toBe("2026-12-31");
  });
});

describe("dueFromText from any day of the year", () => {
  const words = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
  /** Counted a day at a time, so nothing of the reader's own maths is trusted. */
  const firstFrom = (from: string, isIt: (day: string) => boolean) => {
    let day = from;
    while (!isIt(day)) day = shiftDay(day, 1);
    return day;
  };
  /** Every day from two weeks before a month or year end to two weeks after, leap years too. */
  const around = (end: string) => Array.from({ length: 29 }, (_, i) => shiftDay(end, i - 14));

  it.each(["2026-12-31", "2027-02-28", "2028-02-29", "2027-04-30", "2027-08-31", "2028-12-31"])(
    "reads every weekday right around %s",
    (end) => {
      for (const today of around(end)) {
        const monday = firstFrom(shiftDay(today, 1), (d) => weekday(d) === 1);
        for (let w = 0; w < 7; w++) {
          const name = words[w];
          const soon = firstFrom(today, (d) => weekday(d) === w);
          for (const text of [
            `by ${name}`,
            `by EOD ${name}`,
            `by end of day on ${name}`,
            `by ${name}, end of day`,
            `${name} EOD`,
            `write up today's demo by ${name}`,
            `write up tomorrow's plan by ${name}`,
            `agreed today: ready by ${name}`,
          ]) {
            expect(dueFromText(text, today), `${text} on ${today}`).toBe(soon);
          }
          const after = firstFrom(monday, (d) => weekday(d) === w);
          for (const text of [
            `by next ${name}`,
            `by EOD next ${name}`,
            `by ${name} next week`,
            `next week on ${name}`,
          ]) {
            expect(dueFromText(text, today), `${text} on ${today}`).toBe(after);
          }
        }
        const fridayAfter = firstFrom(monday, (d) => weekday(d) === 5);
        expect(dueFromText("by the end of next week", today), today).toBe(fridayAfter);
        expect(dueFromText("next week", today), today).toBe(monday);
        expect(dueFromText("by EOD", today)).toBe(today);
        expect(dueFromText("by EOD tomorrow", today)).toBe(shiftDay(today, 1));
      }
    }
  );

  it("reads every date with the end of the day beside it", () => {
    const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
    for (const today of around("2026-12-31")) {
      for (let i = 0; i < 365; i++) {
        const day = shiftDay(today, i);
        const [, m, d] = day.split("-").map(Number);
        const named = `${d} ${months[m - 1]}`;
        expect(dueFromText(`today's demo by EOD ${named}`, today), `${named} on ${today}`).toBe(
          day
        );
        expect(dueFromText(`by ${months[m - 1]} ${d}, end of day`, today)).toBe(day);
      }
    }
  });
});
