/**
 * A board whose work in progress keeps climbing is named, however large it is
 * and however slowly it grows; one that is full, restless or just starting is
 * not. The climbs here are ones the verdict had stopped naming: it only looked
 * for growth by half within the last eight days, and left the first of them out.
 */

import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/flow";
import { DEFAULT_CALENDAR, type WorkingCalendar } from "@/lib/sprints/calendar";
import type { KanbanCard, Sprint, Story } from "@/lib/stores/workspace-types";
import { DEFAULT_COLUMNS, FLOW_RANGES } from "@/app/(tools)/cumulative-flow/constants";
import { cfdToMarkdown } from "@/app/(tools)/cumulative-flow/markdown";
import { cfdVerdict } from "@/app/(tools)/cumulative-flow/verdict";
import {
  cfdMetrics,
  flowView,
  sprintView,
  typedView,
  type CfdView,
} from "@/app/(tools)/cumulative-flow/view";

const MONDAY = "2026-10-05";
const noon = (date: string) => new Date(`${date}T12:00:00`).toISOString();
const plus = (date: string, n: number) => addDays(date, n) as string;
/** Monday to Friday, from one day to another, both included. */
function workdays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = plus(d, 1)) {
    if (![0, 6].includes(new Date(noon(d)).getDay())) out.push(d);
  }
  return out;
}

/** Two weeks at Christmas in which nobody works. */
const CLOSED = workdays("2026-12-21", "2027-01-01");

interface Item {
  started: string;
  finished?: string;
}

/**
 * `first` items in progress on Monday 5 October. On the i-th working day after
 * it so many start and so many finish, the oldest first.
 */
function work(
  first: number,
  today: string,
  starts: (i: number) => number,
  finishes: (i: number) => number
): Item[] {
  const items: Item[] = Array.from({ length: first }, () => ({ started: MONDAY }));
  const open = workdays(plus(MONDAY, 1), today).filter((date) => !CLOSED.includes(date));
  open.forEach((date, k) => {
    const open = items.filter((x) => !x.finished);
    for (const x of open.slice(0, finishes(k + 1))) x.finished = date;
    for (let n = starts(k + 1); n > 0; n--) items.push({ started: date });
  });
  return items;
}

const board = (items: Item[], today: string, range: number) =>
  flowView(
    {
      cards: items.map(
        ({ started, finished }, i): KanbanCard => ({
          id: `c${i}`,
          title: `c${i}`,
          class: "standard",
          column: finished ? "done" : "in_progress",
          createdAt: noon(started),
          startedAt: noon(started),
          ...(finished ? { completedAt: noon(finished) } : {}),
        })
      ),
    },
    today,
    range
  );

const sprintBoard = (items: Item[], today: string) =>
  sprintView(
    items.map(
      ({ started, finished }, i) =>
        ({
          id: `s${i}`,
          title: `s${i}`,
          sprintId: "s",
          status: finished ? "done" : "in_progress",
          startedAt: noon(started),
          ...(finished ? { doneAt: noon(finished) } : {}),
          statusHistory: [
            { status: "todo", from: "backlog", at: noon(MONDAY) },
            { status: "in_progress", from: "todo", at: noon(started) },
            ...(finished ? [{ status: "done", from: "in_progress", at: noon(finished) }] : []),
          ],
        }) as Story
    ),
    { id: "s", startDate: MONDAY, endDate: "2026-10-18" } as Sprint,
    today
  );

/** Snapshots of To Do, In Progress, In Review and Done, so many days apart. */
const snapshots = (apart: number, rows: number[][]) =>
  typedView(
    DEFAULT_COLUMNS,
    rows.map((c, i) => ({
      id: `d${i}`,
      date: plus(MONDAY, apart * i),
      counts: { "col-1": c[0], "col-2": c[1], "col-3": c[2], "col-4": c[3] },
    }))
  );
const weekly = (...rows: number[][]) => snapshots(7, rows);

const says = (view: CfdView, today?: string, calendar?: WorkingCalendar) =>
  cfdVerdict(view, cfdMetrics(view), { today, calendar });
const inProgress = (view: CfdView) => view.days.map((d) => d.counts.in_progress);

describe("a board whose work in progress keeps climbing", () => {
  const MORNINGS = workdays("2026-10-14", "2026-11-27");
  const FRIDAY = "2026-11-27";
  /** The mornings on which the board, read over `range` days, isn't said to grow. */
  const unnamed = (range: number, starts: (i: number) => number, finishes: number) =>
    MORNINGS.filter((today) => {
      const items = work(8, today, starts, () => finishes);
      return !/^In progress grew from /.test(says(board(items, today, range), today));
    });

  it("is named every morning, on a large board too", () => {
    // Two start and one finishes each working day: 8 cards become 47. It read
    // "About 0.74 cards finished a day; at that pace an item takes ≈ 38.2 days".
    expect(MORNINGS).toHaveLength(33);
    for (const range of FLOW_RANGES)
      expect(
        unnamed(range, () => 2, 1),
        `${range}`
      ).toEqual([]);
    const items = work(
      8,
      FRIDAY,
      () => 2,
      () => 1
    );
    expect(says(board(items, FRIDAY, 90), FRIDAY)).toBe(
      "In progress grew from 42 to 47 cards over 8 days while 5 were finished: finish what's in progress before starting more."
    );
    // By half in eight days it no longer is, so the sentence says over how many it is.
    expect(says(board(items, FRIDAY, 30), FRIDAY)).toBe(
      "In progress grew from 26 to 47 cards over 30 days while 21 were finished: finish what's in progress before starting more."
    );
  });

  it("is named at one card more every other day", () => {
    // 8 cards become 28 in a quarter, and never half as many again within eight days.
    const starts = (i: number) => (i % 2 ? 3 : 2);
    for (const range of FLOW_RANGES) {
      // It stands at 12 on the first two mornings, and is named from 13.
      expect(unnamed(range, starts, 2), `${range}`).toEqual(["2026-10-14", "2026-10-15"]);
    }
    const items = work(8, FRIDAY, starts, () => 2);
    expect(says(board(items, FRIDAY, 30), FRIDAY)).toBe(
      "In progress grew from 17 to 28 cards over 30 days while 42 were finished: finish what's in progress before starting more."
    );
  });

  it("is named when it goes from 8 to 13 in eight days, after weeks at 8", () => {
    const today = "2026-11-06";
    const items = work(
      8,
      today,
      (i) => (i > 19 ? 2 : 1),
      () => 1
    );
    for (const range of FLOW_RANGES) {
      const view = board(items, today, range);
      expect(inProgress(view).slice(-9)).toEqual([8, 8, 8, 8, 9, 10, 11, 12, 13]);
      expect(says(view, today)).toBe(
        "In progress grew from 8 to 13 cards over 8 days while 5 were finished: finish what's in progress before starting more."
      );
    }
  });

  it("is named for the rest of the week in which five more were started on Monday", () => {
    for (const today of workdays("2026-11-02", "2026-11-06")) {
      const items = work(
        8,
        today,
        (i) => (i === 20 ? 6 : 1),
        () => 1
      );
      for (const range of FLOW_RANGES) {
        expect(says(board(items, today, range), today), `${today}, ${range}`).toMatch(
          /^In progress grew from 8 to 13 cards over 8 days/
        );
      }
    }
  });

  it("is named when a closure falls into its climb", () => {
    // 8 cards on 5 October are 35 when the office closes, and one more every other day after it.
    const starts = (i: number) => (i % 2 ? 3 : 2);
    for (const today of workdays("2027-01-04", "2027-01-29")) {
      const items = work(8, today, starts, () => 2);
      for (const range of [30, 90]) {
        expect(says(board(items, today, range), today), `${today}, ${range}`).toMatch(
          /^In progress grew from /
        );
      }
    }
  });

  it("is named on a sprint's second Friday", () => {
    const today = "2026-10-16";
    const items = work(
      8,
      today,
      (i) => (i > 4 ? 2 : 1),
      () => 1
    );
    const view = sprintBoard(items, today);
    expect(inProgress(view).slice(-8)).toEqual([8, 8, 8, 9, 10, 11, 12, 13]);
    expect(says(view, today)).toBe(
      "In progress grew from 8 to 13 stories over 8 days while 5 were finished: finish what's in progress before starting more."
    );
  });

  it("is named to the end of a sprint in which everyone took a second story on Wednesday", () => {
    const today = "2026-10-16";
    const view = sprintBoard(
      work(
        6,
        today,
        (i) => (i === 2 ? 7 : 1),
        () => 1
      ),
      today
    );
    expect(inProgress(view)).toEqual([6, 6, ...Array(10).fill(12)]);
    expect(says(view, today)).toBe(
      "In progress grew from 6 to 12 stories over 12 days while 9 were finished: finish what's in progress before starting more."
    );
  });

  it("is named on a new board, on the day its first card is finished too", () => {
    // Two more start every day, and nothing is finished before the second Friday.
    const today = "2026-10-16";
    const items = work(
      8,
      today,
      () => 2,
      (i) => (i === 9 ? 1 : 0)
    );
    expect(says(board(items, today, 30), today)).toBe(
      "In progress grew from 16 to 25 cards over 8 days while 1 was finished: finish what's in progress before starting more."
    );
  });

  it("is named in weekly snapshots, from the first one", () => {
    // Read from the second, 9 to 12 was no growth to mention.
    expect(says(weekly([40, 3, 2, 0], [32, 9, 2, 2], [27, 12, 2, 4]))).toBe(
      "In Progress grew from 3 to 12 items over 3 snapshots while 4 were finished: finish what's in progress before starting more."
    );
  });

  it("is named in the export", () => {
    const view = board(
      work(
        8,
        FRIDAY,
        () => 2,
        () => 1
      ),
      FRIDAY,
      30
    );
    expect(cfdToMarkdown(view, cfdMetrics(view), { today: FRIDAY, wipLimit: null })).toContain(
      "**In progress grew from 26 to 47 cards over 30 days while 21 were finished: finish what's in progress before starting more.**"
    );
  });
});

describe("a board that isn't piling up", () => {
  it("may pull a week's cards on Monday, some weeks more than others", () => {
    // 7 on last week's Monday and 11 on this one, with an empty stage in between.
    const today = plus(MONDAY, 28);
    const items = [8, 7, 9, 7, 11].flatMap((n, week) =>
      Array.from({ length: n }, (_, i): Item => {
        const started = plus(MONDAY, 7 * week);
        const finished = plus(started, 1 + (i % 4));
        return finished < today ? { started, finished } : { started };
      })
    );
    for (const range of FLOW_RANGES) {
      const view = board(items, today, range);
      expect(inProgress(view).slice(-8)).toEqual([7, 5, 3, 1, 0, 0, 0, 11]);
      expect(says(view, today)).toMatch(/^About 1/);
    }
  });

  it("may fill up again to what it usually holds", () => {
    // Four finish on Tuesday 3 November, and by Friday it holds 8 again.
    const read = (today: string, range: number) => {
      const items = work(
        8,
        today,
        () => 1,
        (i) => (i === 21 ? 4 : i > 21 && i < 25 ? 0 : 1)
      );
      const view = board(items, today, range);
      expect(says(view, today)).toMatch(/^About 0\.\d+ cards finished a day/);
      return inProgress(view);
    };
    // A week later, and when that Tuesday is the first day shown.
    for (const range of FLOW_RANGES) {
      expect(read("2026-11-10", range).slice(-9)).toEqual([8, 5, 6, 7, 8, 8, 8, 8, 8]);
    }
    expect(read("2026-11-16", 14).slice(0, 5)).toEqual([5, 6, 7, 8, 8]);
  });

  it("may have had a low day when the days shown begin", () => {
    // Four finish on Tuesday 3 November, four start the day after, and it holds 9 on the 16th.
    const today = "2026-11-16";
    const items = work(
      8,
      today,
      (i) => (i === 22 ? 4 : i === 30 ? 2 : 1),
      (i) => (i === 21 ? 4 : 1)
    );
    const view = board(items, today, 14);
    expect(inProgress(view)).toEqual([5, ...Array(12).fill(8), 9]);
    expect(says(view, today)).toMatch(/^About 0\.\d+ cards finished a day/);
  });

  it("may fill up again after a closure, with its holidays entered or not", () => {
    // Down from 8 to 2 in the last three days before it, and back at 8 on the first one after.
    const back = 55;
    const steady = (i: number) => i < back - 3 || i > back;
    const starts = (i: number) => (steady(i) ? 1 : i === back ? 6 : 0);
    const finishes = (i: number) => (steady(i) ? 1 : i === back ? 0 : 2);
    const mornings = workdays("2027-01-04", "2027-01-29");
    const read = (today: string, range: number) =>
      board(work(8, today, starts, finishes), today, range);
    expect(inProgress(read(mornings[0], 30)).slice(8)).toEqual([
      8,
      8,
      6,
      4,
      ...Array(17).fill(2),
      8,
    ]);
    for (const today of mornings) {
      for (const range of [30, 90]) {
        for (const holidays of [[], CLOSED]) {
          const calendar = { ...DEFAULT_CALENDAR, holidays };
          expect(says(read(today, range), today, calendar), `${today}, ${range}`).not.toMatch(
            / grew /
          );
        }
      }
    }
  });

  it("may stand at a limit that was raised before half of the days shown", () => {
    // From 5 to 9, one more each day from a Monday to a Thursday.
    const raised = (monday: string) => {
      const today = "2026-12-18";
      const first = workdays(MONDAY, monday).length - 1;
      const items = work(
        5,
        today,
        (i) => (i >= first && i < first + 4 ? 2 : 1),
        () => 1
      );
      const view = board(items, today, 30);
      expect(inProgress(view)[inProgress(view).length - 1]).toBe(9);
      return says(view, today);
    };
    expect(raised("2026-11-23")).toMatch(/^About 0\.\d+ cards finished a day/);
    expect(raised("2026-12-07")).toBe(
      "In progress grew from 5 to 9 cards over 30 days while 21 were finished: finish what's in progress before starting more."
    );
  });

  it("may start again after a week with nothing in progress", () => {
    const today = "2026-11-04";
    const items: Item[] = [
      ...Array.from({ length: 6 }, () => ({ started: MONDAY, finished: "2026-10-23" })),
      ...Array.from({ length: 6 }, () => ({ started: "2026-11-02" })),
    ];
    for (const range of FLOW_RANGES) {
      const view = board(items, today, range);
      expect(inProgress(view).slice(-8)).toEqual([0, 0, 0, 0, 0, 6, 6, 6]);
      expect(says(view, today)).not.toMatch(/grew/);
    }
  });

  it("fills up first when it is new", () => {
    // Two cards start each day and take four each: 2, 4, 6, 8, and 8 from then on, or 9 for once.
    for (const today of workdays("2026-10-14", "2026-11-27")) {
      const starts = workdays(MONDAY, today);
      const items = starts.flatMap((started, i): Item[] => {
        const finished = starts[i + 4];
        return [
          { started, finished },
          { started, finished },
        ];
      });
      for (const range of [30, 90]) {
        const view = board(items, today, range);
        expect(inProgress(view)[inProgress(view).length - 1]).toBe(8);
        expect(says(view, today), today).toMatch(/^About \d\.?\d* cards finished a day/);
        if (today < "2026-10-15") continue;
        const more = board([...items, { started: today }], today, range);
        expect(says(more, today), today).toMatch(/^About \d\.?\d* cards finished a day/);
      }
    }
  });
});

describe("a review queue", () => {
  /** Reviews go from `from` to `to` in four days, with `busy` items in progress. */
  const reviews = (from: number, to: number, busy: number, finished: number) =>
    says(
      snapshots(1, [
        [20, busy, from, 0],
        [19, busy, from, 1],
        [18, busy, to, 2],
        [17, busy, to, finished],
      ])
    );

  it("isn't the first reviews of a sprint: from none, it holds nearly as many as are in progress", () => {
    expect(reviews(0, 4, 5, 3)).toMatch(/^In Review grew from 0 to 4/);
    expect(reviews(0, 4, 6, 3)).toMatch(/^About 1 items finished a day/);
    expect(reviews(0, 5, 6, 3)).toMatch(/^In Review grew from 0 to 5/);
  });

  it("is a queue in a big team too, once two weeks show how much it finishes", () => {
    // From none, with ten finished a week: it needn't hold nearly as many as the 20 in progress.
    const from0 = (apart: number, ...counts: number[]) =>
      says(
        snapshots(
          apart,
          [0, ...counts].map((n, i) => [90 - 10 * i, 20, n, 10 * i])
        )
      );
    expect(from0(7, 2, 4, 7, 9, 12)).toBe(
      "In Review grew from 0 to 12 items over 6 snapshots while 50 were finished: finish reviews before starting more."
    );
    expect(from0(7, 3, 8)).toMatch(/^In Review grew from 0 to 8/);
    // Seven is still work passing through, and twelve days are too few to tell.
    expect(from0(7, 3, 7)).toMatch(/^About 1\.43 items finished a day/);
    expect(from0(6, 3, 9)).toMatch(/^About 1\.67 items finished a day/);
    // Read over all ten, the last eight alone grew by seven or six.
    expect(from0(7, 0, 1, 1, 2, 3, 4, 5, 6, 8)).toMatch(
      /^In Review grew from 0 to 8 items over 10/
    );
    expect(from0(7, 0, 1, 1, 2, 3, 4, 5, 6, 7)).toMatch(/^About 1\.43 items finished a day/);
  });

  it("isn't work passing through: it grew by nearly as many as were finished", () => {
    expect(reviews(1, 4, 5, 4)).toMatch(/^In Review grew from 1 to 4/);
    expect(reviews(1, 4, 5, 5)).toMatch(/^About 1\.67 items finished a day/);
    expect(reviews(2, 6, 5, 5)).toMatch(/^In Review grew from 2 to 6/);
  });

  it("is read against a week's finishes when the snapshots are further apart", () => {
    // Five finished a week, and one review more: the last ones wait a week longer than the first.
    const queue = (...counts: number[]) =>
      says(weekly(...counts.map((n, i) => [60 - 5 * i, 5, n, 5 * i])));
    expect(queue(2, 3, 4, 5, 6, 7)).toBe(
      "In Review grew from 2 to 7 items over 6 snapshots while 25 were finished: finish reviews before starting more."
    );
    // By 3 it's still work passing through, by 4 it isn't.
    expect(queue(1, 2, 3, 4)).toMatch(/^About 0\.71 items finished a day/);
    expect(queue(1, 2, 3, 5)).toMatch(/^In Review grew from 1 to 5/);
  });

  it("is named when it builds up slowly, however much was finished", () => {
    const queue = [2, 2, 3, 3, 4, 4, 5, 5, 6, 6];
    expect(says(weekly(...queue.map((n, i) => [100 - 10 * i, 9, n, 10 * i])))).toBe(
      "In Review grew from 2 to 6 items over 10 snapshots while 90 were finished: finish reviews before starting more."
    );
  });
});
