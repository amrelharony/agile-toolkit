/**
 * The Token-Cost Tracker's days: which ones the projection averages over, and
 * when last week makes a daily rate.
 */

import { describe, expect, it } from "vitest";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import {
  earlyPaceText,
  fewDaysWithSpend,
  firstDayCounted,
  isOverBudget,
  projectSpend,
  recentDailySpend,
  recentSpendText,
  rowsInWindow,
  windowStart,
} from "@/lib/token-cost/window";

const TODAY = "2026-12-23";
const ago = (days: number) => isoFromDayNumber(isoDayNumber(TODAY)! - days);
let n = 0;
const row = (daysAgo: number, costUsd: number, p: Partial<TokenSpend> = {}): TokenSpend => ({
  id: `r${n++}`,
  feature: "Chat",
  model: "custom",
  date: ago(daysAgo),
  inputTokens: 1,
  outputTokens: 1,
  costUsd,
  ...p,
});
const days = (from: number, to: number, cost: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => row(from + i, cost));

describe("the last 30 days", () => {
  it("are 30 days with today in them, over a month's end", () => {
    expect(windowStart(30, TODAY)).toBe("2026-11-24");
    expect(windowStart(7, TODAY)).toBe("2026-12-17");
    expect(windowStart(1, TODAY)).toBe(TODAY);
    expect(windowStart(30, "2027-03-01")).toBe("2027-01-31");
  });

  it("leave out the day before, the day after and a row without a date", () => {
    const rows = [row(30, 1), row(29, 2), row(0, 3), row(-1, 4), row(0, 5, { date: "" })];
    expect(rowsInWindow(rows, 30, TODAY).map((x) => x.costUsd)).toEqual([2, 3]);
  });
});

describe("the first day the projection counts", () => {
  it("is the window's own first day once the log is older than that", () => {
    // One $600 invoice a month, the last one two days ago.
    expect(firstDayCounted([row(2, 600), row(32, 600), row(63, 600)], TODAY)).toBe(ago(29));
  });

  it("is the first entry of a newer log", () => {
    expect(firstDayCounted(days(0, 4, 50), TODAY)).toBe(ago(4));
    expect(firstDayCounted([row(0, 50)], TODAY)).toBe(TODAY);
    expect(firstDayCounted([row(29, 1), row(3, 1)], TODAY)).toBe(ago(29));
  });

  it("is the first entry when the 30 days before cost next to nothing", () => {
    // Two days of real use, and one $0.002 test run six weeks before.
    const use = days(0, 1, 50);
    expect(firstDayCounted([...use, row(45, 0.002)], TODAY)).toBe(ago(1));
    expect(firstDayCounted([...use, row(45, 9.99)], TODAY)).toBe(ago(1));
    // From a tenth of the window's own spend on, the log was in use before.
    expect(firstDayCounted([...use, row(45, 10)], TODAY)).toBe(ago(29));
    // A run without a known cost and a refund aren't spend.
    expect(firstDayCounted([...use, row(45, 0, { costUnknown: true })], TODAY)).toBe(ago(1));
    expect(firstDayCounted([...use, row(45, -20)], TODAY)).toBe(ago(1));
  });

  it("is the first entry after a month without spend", () => {
    expect(firstDayCounted([...days(0, 1, 50), row(60, 900)], TODAY)).toBe(ago(1));
    expect(firstDayCounted([...days(0, 1, 50), row(59, 900)], TODAY)).toBe(ago(29));
  });

  it.each<[string, TokenSpend[], number]>([
    ["3 days after a $15 pilot 45 days ago", [...days(0, 2, 50), row(45, 15)], 3],
    ["3 days after a pilot and 5 weeks off", [...days(0, 2, 50), ...days(38, 42, 5)], 3],
    ["5 days after a pilot and 5 weeks off", [...days(0, 4, 50), ...days(40, 44, 5)], 5],
    ["3 days after a month off", [...days(0, 2, 50), ...days(33, 62, 50)], 3],
    ["10 days after a month off", [...days(0, 9, 50), ...days(40, 69, 50)], 10],
    ["20 days after a month off", [...days(0, 19, 50), ...days(50, 79, 50)], 20],
    ["3 days after a pilot and 18 days off", [...days(0, 2, 50), ...days(21, 25, 5)], 3],
    ["3 days after months of cents", [...days(0, 2, 50), ...days(3, 90, 0.05)], 3],
    ["uneven days after a pilot", [row(2, 100), row(1, 20), row(0, 30), row(45, 15)], 3],
  ])("is the day daily use began again: %s", (_name, rows, counted) => {
    expect(firstDayCounted(rows, TODAY)).toBe(ago(counted - 1));
  });

  it("takes 3 days, and half of the days, to call it daily use", () => {
    const before = days(40, 69, 50);
    const since = (...on: number[]) => [...before, ...on.map((d) => row(d, 50))];
    expect(firstDayCounted(since(0, 1), TODAY)).toBe(ago(29));
    expect(firstDayCounted(since(0, 1, 2), TODAY)).toBe(ago(2));
    expect(firstDayCounted(since(0, 3, 5), TODAY)).toBe(ago(5));
    expect(firstDayCounted(since(0, 3, 6), TODAY)).toBe(ago(29));
    // A day has spend from a tenth of the average day on: $103.45 over 3 days is $34.48 a day.
    expect(firstDayCounted([...since(0, 2), row(1, 3.45)], TODAY)).toBe(ago(2));
    expect(firstDayCounted([...since(0, 2), row(1, 3.44)], TODAY)).toBe(ago(29));
  });

  it("is after a week off, not after six days", () => {
    const pilot = (last: number) => days(last, last + 4, 5);
    expect(firstDayCounted([...days(0, 2, 50), ...pilot(10)], TODAY)).toBe(ago(2));
    expect(firstDayCounted([...days(0, 2, 50), ...pilot(9)], TODAY)).toBe(ago(13));
  });

  it("isn't daily use that began when there was as much as a tenth of it before", () => {
    // Without the dearest day $100 in 3 days, so $3.33 a day in the 27 before: $90.
    expect(firstDayCounted([...days(0, 2, 50), row(20, 89)], TODAY)).toBe(ago(2));
    expect(firstDayCounted([...days(0, 2, 50), row(20, 91)], TODAY)).toBe(ago(20));
    // $10 a day, then $50 a day for ten days.
    expect(firstDayCounted([...days(0, 9, 50), ...days(10, 60, 10)], TODAY)).toBe(ago(29));
    // $50 a day with two weeks off, and a batch of three days every two weeks.
    expect(firstDayCounted([...days(0, 2, 50), ...days(17, 60, 50)], TODAY)).toBe(ago(29));
    const batches = [0, 14, 28, 42].flatMap((d) => days(d, d + 2, 10));
    expect(firstDayCounted(batches, TODAY)).toBe(ago(29));
  });

  it("isn't an invoice among small runs", () => {
    const small = days(0, 60, 0.5);
    expect(firstDayCounted([...small, row(0, 600)], TODAY)).toBe(ago(29));
    // $20 four days ago, and small runs on two of the days since: 3 days of 5.
    const some = [0, 2, 6, 9, 13, 17, 20, 24, 28, 33, 37, 41].map((d) => row(d, 0.6));
    expect(firstDayCounted([...some, row(4, 20), row(34, 20)], TODAY)).toBe(ago(29));
    const weekly = [2, 9, 16, 23, 30, 37].map((d) => row(d, 140));
    expect(firstDayCounted(weekly, TODAY)).toBe(ago(29));
    // $5 a day began long ago: a batch of three days at $300 isn't a restart.
    expect(firstDayCounted([...days(0, 2, 300), ...days(3, 60, 5)], TODAY)).toBe(ago(29));
    // $2 a day for months, and then three days at 75 times that.
    expect(firstDayCounted([...days(0, 2, 150), ...days(3, 60, 2)], TODAY)).toBe(ago(29));
    // $10 a day before and after ten days off: $100 among them is no new start.
    const batch = [row(2, 100), ...days(0, 1, 10)];
    expect(firstDayCounted([...days(12, 16, 10), ...batch], TODAY)).toBe(ago(16));
  });

  it("isn't an invoice with small runs after it or around it", () => {
    // $600 a month, and the first daily runs at $20.
    expect(firstDayCounted([row(5, 600), row(35, 600), ...days(0, 2, 20)], TODAY)).toBe(ago(29));
    expect(firstDayCounted([row(2, 600), row(32, 600), ...days(0, 4, 20)], TODAY)).toBe(ago(29));
    // Up to ten times the others, a dear day is still daily use.
    const since = (dear: number) => [...days(40, 69, 50), row(2, dear), ...days(0, 1, 10)];
    expect(firstDayCounted(since(100), TODAY)).toBe(ago(2));
    expect(firstDayCounted(since(101), TODAY)).toBe(ago(29));
  });

  it("isn't work that comes on a few days in a row each month", () => {
    // Three $200 invoices on the 1st, 2nd and 3rd, whatever the month's length.
    const months = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"];
    const bills = months.flatMap((m) =>
      ["01", "02", "03"].map((d) => row(0, 200, { date: `${m}-${d}` }))
    );
    for (const month of months.slice(1)) {
      for (const day of ["03", "04", "06", "08"]) {
        const today = `${month}-${day}`;
        expect(firstDayCounted(bills, today), today).toBe(windowStart(30, today));
      }
    }
    // The first month doesn't show it yet.
    expect(firstDayCounted(bills, "2026-10-03")).toBe("2026-10-01");

    const then = (count: number, cost: number, since = 30) => days(since, since + count - 1, cost);
    // Four days then: a fifth in a row is new, and so are days that cost over twice as much.
    expect(firstDayCounted([...days(0, 3, 30), ...then(4, 30, 31)], TODAY)).toBe(ago(29));
    expect(firstDayCounted([...days(0, 4, 30), ...then(4, 30, 31)], TODAY)).toBe(ago(4));
    expect(firstDayCounted([...days(0, 3, 60), ...then(4, 30, 31)], TODAY)).toBe(ago(29));
    expect(firstDayCounted([...days(0, 3, 61), ...then(4, 30, 31)], TODAY)).toBe(ago(3));
    // A week of it is still such work, eight days are daily use that stopped.
    expect(firstDayCounted([...days(0, 6, 30), ...then(7, 30, 31)], TODAY)).toBe(ago(29));
    expect(firstDayCounted([...days(0, 6, 30), ...then(8, 30, 31)], TODAY)).toBe(ago(6));
    // So are the last days of months of it, and cents between the bills change nothing.
    expect(firstDayCounted([...days(0, 2, 30), ...then(60, 30, 33)], TODAY)).toBe(ago(2));
    const cents = days(0, 60, 0.05);
    expect(firstDayCounted([...cents, ...days(0, 2, 200), ...then(3, 200)], TODAY)).toBe(ago(29));
  });

  it.each([0, 1, 2, 3, 4, 5, 6])("isn't moved by a weekend off: %i days later", (later) => {
    const today = isoFromDayNumber(isoDayNumber(TODAY)! + later);
    const weekdays = days(-later, 90, 10).filter(
      (x) => ![0, 6].includes(new Date(`${x.date}T12:00:00Z`).getUTCDay())
    );
    expect(firstDayCounted(weekdays, today)).toBe(windowStart(30, today));
  });

  it("isn't a run of unknown cost, or one or two next to nothing", () => {
    const unknown = (d: number) => row(d, 0, { costUnknown: true });
    for (const live of [1, 2, 3]) {
      const use = days(0, live - 1, 50);
      expect(firstDayCounted([...use, unknown(20)], TODAY)).toBe(ago(live - 1));
      expect(firstDayCounted([...use, ...[20, 15, 9, 8].map(unknown)], TODAY)).toBe(ago(live - 1));
      expect(firstDayCounted([...use, row(20, 0.002)], TODAY)).toBe(ago(live - 1));
      expect(firstDayCounted([...use, row(20, 0.002), row(12, 0)], TODAY)).toBe(ago(live - 1));
    }
    expect(firstDayCounted([unknown(20)], TODAY)).toBeNull();
  });

  it("is the first of three or more such days: small use, and then an invoice", () => {
    const cents = [20, 14, 8].map((d) => row(d, 0.05));
    expect(firstDayCounted([...cents, row(0, 600)], TODAY)).toBe(ago(20));
    expect(firstDayCounted([...cents.slice(1), row(0, 600)], TODAY)).toBe(TODAY);
    // Nothing but small use, and a refund, which isn't next to nothing.
    expect(firstDayCounted([row(9, 0.002), row(0, 0.003)], TODAY)).toBe(ago(9));
    expect(firstDayCounted([row(9, 0), row(0, 0)], TODAY)).toBe(ago(9));
    expect(firstDayCounted([row(9, -20), row(0, 50)], TODAY)).toBe(ago(9));
  });

  it("is none without an entry among those days", () => {
    expect(firstDayCounted([], TODAY)).toBeNull();
    expect(firstDayCounted([row(40, 5)], TODAY)).toBeNull();
    expect(firstDayCounted([row(-3, 5)], TODAY)).toBeNull();
  });

  it("isn't moved by a broken date or a broken cost", () => {
    expect(firstDayCounted([row(3, 5), row(0, 5, { date: "" })], TODAY)).toBe(ago(3));
    expect(firstDayCounted([row(3, 5), row(9, NaN)], TODAY)).toBe(ago(3));
  });
});

describe("the projection", () => {
  it("is the average day of the days counted, times 30", () => {
    expect(projectSpend([row(2, 600), row(32, 600)], TODAY)).toEqual({
      spentUsd: 600,
      daysCounted: 30,
      projectedUsd: 600,
    });
    expect(projectSpend(days(0, 4, 50), TODAY)).toEqual({
      spentUsd: 250,
      daysCounted: 5,
      projectedUsd: 1500,
    });
    expect(projectSpend([row(0, 50)], TODAY)).toMatchObject({ daysCounted: 1, projectedUsd: 1500 });
  });

  it("isn't spread over the month by one tiny old entry", () => {
    expect(projectSpend([...days(0, 2, 50), row(45, 0.002)], TODAY)).toEqual({
      spentUsd: 150,
      daysCounted: 3,
      projectedUsd: 1500,
    });
  });

  it("leaves out what was spent before the days it counts", () => {
    // $5 a day for five days, 18 days of nothing, and $50 a day for three.
    expect(projectSpend([...days(0, 2, 50), ...days(21, 25, 5)], TODAY)).toEqual({
      spentUsd: 175,
      daysCounted: 3,
      projectedUsd: 1500,
    });
    // A refund of an earlier bill, and the same three days.
    expect(projectSpend([...days(0, 2, 50), row(20, -150)], TODAY)).toEqual({
      spentUsd: 0,
      daysCounted: 3,
      projectedUsd: 1500,
    });
  });

  it("is nothing without a known cost in those days", () => {
    const none = { spentUsd: 0, daysCounted: 0, projectedUsd: 0 };
    expect(projectSpend([], TODAY)).toEqual(none);
    expect(projectSpend([row(45, 900), row(-2, 5)], TODAY)).toEqual(none);
    expect(projectSpend([row(3, 0, { costUnknown: true })], TODAY)).toEqual(none);
  });
});

describe("the budget", () => {
  it("is exceeded from one cent on", () => {
    // $500 in a month, projected from its average day.
    const projected = (500 / 30) * 30;
    expect(projected).toBeGreaterThan(500);
    expect(isOverBudget(projected, 500)).toBe(false);
    expect(isOverBudget(500.004, 500)).toBe(false);
    expect(isOverBudget(500.01, 500)).toBe(true);
    expect(isOverBudget(499.99, 500)).toBe(false);
    expect(isOverBudget(0.02, 0)).toBe(true);
    expect(isOverBudget(0, 0)).toBe(false);
  });
});

describe("what last week cost per day", () => {
  it("is last week's spend over its seven days", () => {
    // $10 a day for 20 days, then $50 a day for ten.
    expect(recentDailySpend([...days(0, 9, 50), ...days(10, 29, 10)], TODAY)).toBe(50);
    expect(recentDailySpend([...days(0, 60, 5), row(3, 300)], TODAY)).toBeCloseTo(335 / 7, 9);
    // Four days with an entry are enough, and the other three count as days without spend.
    expect(recentDailySpend([...days(0, 3, 70), ...days(8, 40, 70)], TODAY)).toBe(40);
  });

  it("isn't given in the first week of a log", () => {
    expect(recentDailySpend(days(0, 6, 50), TODAY)).toBeNull();
    expect(recentDailySpend(days(0, 7, 50), TODAY)).toBe(50);
    expect(recentDailySpend([], TODAY)).toBeNull();
  });

  it("isn't given when all but one tiny entry is in that week", () => {
    expect(recentDailySpend([...days(0, 4, 40), row(45, 0.002)], TODAY)).toBeNull();
  });

  it("isn't given in the first week after a pause, when the projection is about those days", () => {
    expect(recentDailySpend([...days(0, 6, 50), ...days(37, 60, 50)], TODAY)).toBeNull();
    expect(recentDailySpend([...days(0, 7, 50), ...days(38, 60, 50)], TODAY)).toBe(50);
  });

  it("isn't made out of an invoice and a few cents of runs around it", () => {
    const cents = [0, 1, 3, 4].map((d) => row(d, 0.003));
    expect(recentDailySpend([row(2, 600), row(32, 600), ...cents], TODAY)).toBeNull();
    // $140 of hosting a week, and AI runs on four days.
    const weekly = [2, 9, 16, 23, 30, 37].map((d) => row(d, 140));
    expect(recentDailySpend([...weekly, ...cents], TODAY)).toBeNull();
  });

  it("counts a day from a tenth of the week's average day on", () => {
    // $70 in the week is $10 a day, and three of the days cost $1.
    expect(recentDailySpend([row(20, 5), row(0, 67), ...days(1, 3, 1)], TODAY)).toBe(10);
    expect(recentDailySpend([row(20, 5), row(0, 68), ...days(1, 3, 1)], TODAY)).toBeNull();
    // Two entries of one day are one day's spend.
    const halves = [...days(1, 3, 0.5), ...days(1, 3, 0.5)];
    expect(recentDailySpend([row(20, 5), row(0, 67), ...halves], TODAY)).toBe(10);
  });

  it("isn't given for a week of refunds", () => {
    expect(recentDailySpend([row(20, 50), ...days(0, 4, -5)], TODAY)).toBeNull();
  });

  it("isn't made out of a weekly or a monthly entry, or of runs without a cost", () => {
    expect(recentDailySpend([row(2, 600), row(32, 600)], TODAY)).toBeNull();
    expect(recentDailySpend([...days(0, 2, 70), row(20, 1)], TODAY)).toBeNull();
    expect(recentDailySpend(days(0, 20, 0), TODAY)).toBeNull();
  });

  it("is put beside the budget's share of a day", () => {
    expect(recentSpendText(50, 1000)).toBe(
      "Last 7 days: $50.00 a day, more than the $33.33 a day your budget allows."
    );
    expect(recentSpendText(20, 1000)).toBe(
      "Last 7 days: $20.00 a day. Your budget allows $33.33 a day."
    );
    expect(recentSpendText(0.0042, 0)).toBe(
      "Last 7 days: $0.0042 a day, more than the $0 a day your budget allows."
    );
    // $116.67 in the week on a $500 budget: not "$16.67, more than the $16.67".
    expect(recentSpendText(116.67 / 7, 500)).toBe(
      "Last 7 days: $16.67 a day. Your budget allows $16.67 a day."
    );
  });
});

describe("one or two days of spend in a new log", () => {
  const few = (rows: TokenSpend[]) => fewDaysWithSpend(rows, TODAY);

  it("are counted until there are three", () => {
    expect(few([row(0, 600)])).toBe(1);
    expect(few([row(3, 600)])).toBe(1);
    expect(few(days(0, 1, 300))).toBe(2);
    expect(few([row(0, 300), row(9, 300)])).toBe(2);
    expect(few(days(0, 2, 200))).toBeNull();
    expect(few([row(0, 150), row(7, 150), row(14, 150)])).toBeNull();
  });

  it("leave out days of next to nothing", () => {
    // A few cents of runs around the bill, and two test runs before it.
    expect(few([row(3, 600), row(2, 0.01), row(1, 0.02), row(0, 0.01)])).toBe(1);
    expect(few([row(5, 0.002), row(4, 0.002), row(1, 600)])).toBe(1);
  });

  it("are use, and no bill, when the run panel logged most of them", () => {
    const run = { feature: "BYOK: Retro" };
    expect(few([row(0, 40, run)])).toBeNull();
    expect(few([row(1, 100, run), row(0, 100, run)])).toBeNull();
    expect(few([row(0, 600), row(0, 5, run)])).toBe(1);
  });

  it("are none when nothing was spent", () => {
    expect(few([row(0, 0)])).toBeNull();
    expect(few([row(3, -20)])).toBeNull();
  });

  it("are nothing new once the log is older than the 30 days", () => {
    expect(few([row(2, 600), row(32, 600)])).toBeNull();
    expect(few([row(29, 600)])).toBeNull();
    expect(few([])).toBeNull();
    expect(few([row(45, 900)])).toBeNull();
  });

  it("read as the month at their pace, and as the month's bill", () => {
    const text = (rows: TokenSpend[], budget: number) =>
      earlyPaceText(projectSpend(rows, TODAY), few(rows)!, budget);
    expect(text([row(0, 600)], 1000)).toBe(
      "If the next 30 days go like today, they cost $18000.00, over the $1000.00 budget. That pace comes mostly from 1 day, though: if that was a monthly bill, the month has cost $600.00 so far."
    );
    expect(text([row(3, 600)], 1000)).toBe(
      "If the next 30 days go like the last 4, they cost $4500.00, over the $1000.00 budget. That pace comes mostly from 1 day, though: if that was a monthly bill, the month has cost $600.00 so far."
    );
    expect(text(days(0, 1, 300), 1000)).toBe(
      "If the next 30 days go like the last 2, they cost $9000.00, over the $1000.00 budget. That pace comes mostly from 2 days, though: if those were monthly bills, the month has cost $600.00 so far."
    );
    // Small daily spend beside the bill: 11 days have spend, and the month goes on.
    expect(text([row(10, 600), ...days(0, 9, 5)], 700)).toMatch(
      /That pace comes mostly from 1 day, though: .* the month has cost \$650\.00 so far\.$/
    );
    // The bill alone is over the budget: no "if" about that.
    expect(text([row(0, 600)], 500)).toBe(
      "The last 30 days cost $600.00, over the $500.00 monthly budget."
    );
  });
});
