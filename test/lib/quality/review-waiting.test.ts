/**
 * lib/quality/review counts the pull requests still waiting.
 *
 * The medians used to run over only the ones that got a review, or merged:
 * six reviewed within two hours read as "half within 2 hours" while eight
 * more had waited a week. An open PR now counts as "longer than this", up
 * to when its row was last saved (openAsOf).
 *
 *   1. reviewSummary and reviewVerdict with open PRs.
 *   2. The same numbers as before when none is open.
 *   3. sampleFromDraft stamps an open PR.
 *   4. The open ones nobody has saved again are named.
 *   5. parseReviewCsv brings open logged PRs up to date, and takes out ones
 *      closed without merging, when the file really says so.
 *   6. With no first review recorded anywhere, nobody is said to wait for one.
 *   7. "#30" and "30" are one PR.
 */

import { describe, expect, it } from "vitest";
import {
  earliestWallClock,
  openFor,
  parseReviewCsv,
  reviewSummary,
  reviewTimes,
  reviewVerdict,
  sampleErrors,
  sampleFromDraft,
} from "@/lib/quality/review";
import { percentile } from "@/lib/sprints/metrics";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import type { PrSample } from "@/lib/stores/workspace-types";
import { createRng } from "@/lib/utils/random";

const NINE_TO_FIVE = { startMinute: 9 * 60, endMinute: 17 * 60 };

let n = 0;
const pr = (over: Partial<PrSample> = {}): PrSample => ({
  id: `pr_${(n += 1)}`,
  author: "Alice",
  openedAt: "2026-12-14T09:00",
  reviewerCount: 1,
  commentCount: 0,
  linesChanged: 50,
  ...over,
});
const read = (samples: PrSample[], now?: string) =>
  reviewSummary(samples, DEFAULT_CALENDAR, NINE_TO_FIVE, now);

/** Opened Monday 14 December 09:00, reviewed within two hours, merged at 15:48. */
const reviewed = (count: number) =>
  Array.from({ length: count }, () =>
    pr({ firstReviewAt: "2026-12-14T11:00", mergedAt: "2026-12-14T15:48" })
  );
/** Opened Tuesday 15 December 09:00, no review by Wednesday 23 December 09:00: 48 working hours. */
const unreviewed = (count: number, over: Partial<PrSample> = {}) =>
  Array.from({ length: count }, () =>
    pr({ openedAt: "2026-12-15T09:00", openAsOf: "2026-12-23T09:00", ...over })
  );

describe("the medians with pull requests still waiting", () => {
  it("gives the counts and the wait when fewer than half have had a review", () => {
    const s = read([...reviewed(6), ...unreviewed(8)]);
    // Before: "Half of pull requests get a first review within 2 working hours and merge within 6.8."
    expect(reviewVerdict(s)).toBe(
      "6 of 14 pull requests have had a first review, all within 2 working hours; the other 8 had waited up to 48 when last saved."
    );
    expect(s.headline.medianFirstReviewWorkingH).toBeNull();
    expect(s.headline.medianCycleWorkingH).toBeNull();
    expect(s.headline.p85CycleWorkingH).toBeNull();
    expect(s.toFirstReview).toEqual({
      reached: 6,
      waiting: 8,
      untimed: 0,
      medianWorkingH: null,
      medianH: null,
      p85WorkingH: null,
      notHalf: true,
      longestReachedWorkingH: 2,
      longestWaitingWorkingH: 48,
    });
    expect(s.asOf).toBe("2026-12-23T09:00");
    expect(s.bySize[0]).toMatchObject({
      medianFirstReviewWorkingH: null,
      firstReviewNotHalf: true,
      cycleNotHalf: true,
    });
  });

  it("moves the median later by the ones still waiting", () => {
    // Reviewed after 1, 2, 3 and 4 hours; three more had waited a day (8 h).
    const samples = [
      ...[10, 11, 12, 13].map((h) =>
        pr({ firstReviewAt: `2026-12-14T${h}:00`, openAsOf: "2026-12-14T17:00" })
      ),
      ...unreviewed(3, { openAsOf: "2026-12-16T09:00" }),
    ];
    const s = read(samples);
    expect(s.headline.medianFirstReviewWorkingH).toBe(4);
    // The reviewed ones alone read 2.
    expect(s.firstReview.median).toBe(2);
    expect(reviewVerdict(s)).toBe(
      "Half of pull requests get a first review within 4 working hours. None of 7 pull requests has merged; the longest had been open 8 working hours when last saved."
    );
  });

  it("doesn't let one opened a minute ago move the median", () => {
    const s = read([
      ...reviewed(3),
      ...unreviewed(5, { openedAt: "2026-12-23T09:00", openAsOf: "2026-12-23T09:01" }),
    ]);
    expect(s.headline.medianFirstReviewWorkingH).toBe(2);
    expect(s.toFirstReview).toMatchObject({ reached: 3, waiting: 5, notHalf: false });
  });

  it("says so when no one has had a review yet", () => {
    expect(reviewVerdict(read(unreviewed(8)))).toBe(
      "None of 8 pull requests has had a first review; the longest had waited 48 working hours when last saved."
    );
    // Two PRs say nothing yet.
    expect(reviewVerdict(read(unreviewed(2)))).toBe(
      "Log 3 more merged pull requests to see the typical review time."
    );
  });

  it("names the open ones it can't time, saved before the time was kept", () => {
    const s = read([...reviewed(6), ...unreviewed(8, { openAsOf: undefined })]);
    expect(s.headline).toMatchObject({ medianFirstReviewWorkingH: 2, medianCycleWorkingH: 6.8 });
    expect(s.toFirstReview).toMatchObject({ reached: 6, waiting: 0, untimed: 8 });
    expect(s.asOf).toBeNull();
    expect(reviewVerdict(s)).toBe(
      "Half of pull requests get a first review within 2 working hours and merge within 6.8. 8 open ones aren't counted yet: edit and save each, or import a fresh export."
    );
  });

  it("counts a merge with no first review recorded apart: it isn't waiting for one", () => {
    const s = read([...reviewed(3), pr({ mergedAt: "2026-12-14T12:00" })]);
    expect(s.mergedWithoutReview).toBe(1);
    expect(s.toFirstReview).toMatchObject({ reached: 3, waiting: 0, untimed: 0 });
    expect(s.toMerge.reached).toBe(4);
  });

  it("leaves out dates that can't be read or are out of order", () => {
    const s = read([
      ...reviewed(3),
      ...unreviewed(1, { openAsOf: "soon" }),
      ...unreviewed(1, { openAsOf: "2026-12-01T09:00" }),
      ...unreviewed(1, { openedAt: "yesterday" }),
      // Had a review, but before it was opened: neither reviewed nor waiting for one.
      ...unreviewed(1, { firstReviewAt: "2026-12-01T09:00" }),
    ]);
    expect(s.invalid).toBe(1);
    expect(s.toFirstReview).toMatchObject({ reached: 3, waiting: 0, untimed: 2 });
    expect(s.toMerge).toMatchObject({ reached: 3, waiting: 1, untimed: 2 });
  });
});

describe("a log that records no first reviews", () => {
  const NOW = "2026-12-23T12:00";
  const HEADER = "number,author,openedAt,mergedAt,reviewerCount,commentCount,linesChanged";
  /** An export with no firstReviewAt column: ten opened and merged on working days, 1 to 14 December. */
  const mergedRows = (at = "17:00") =>
    ["01", "02", "03", "04", "07", "08", "09", "10", "11", "14"].map(
      (d, i) => `${100 + i},alice,2026-12-${d}T09:00,2026-12-${d}T${at},2,4,80`
    );
  const openRows = (...opened: string[]) => opened.map((at, i) => `${120 + i},bob,${at},,2,0,80`);
  const imported = (...rows: string[]) =>
    parseReviewCsv([HEADER, ...rows].join("\n"), { now: NOW }).samples;
  const NONE_RECORDED =
    "No first review is recorded, so waiting times can't be told: edit a PR to add one, or import new PRs with a firstReviewAt column.";

  it("says so, in place of calling every open PR unreviewed", () => {
    const s = read(
      imported(
        ...mergedRows(),
        ...openRows("2026-12-15T09:00", "2026-12-16T09:00", "2026-12-17T09:00")
      ),
      NOW
    );
    expect(s).toMatchObject({ merged: 10, open: 3, mergedWithoutReview: 10 });
    // It was "None of 3 pull requests has had a first review; the longest had
    // waited 51 working hours when last saved. Half merge within 8 working hours."
    expect(reviewVerdict(s)).toBe(
      `Half of pull requests merge within 8 working hours. ${NONE_RECORDED}`
    );
    expect(s.awaitingReview).toBeNull();
    expect(s.toFirstReview).toMatchObject({ reached: 0, waiting: 0, untimed: 0, notHalf: false });
    expect(s.bySize[0]).toMatchObject({
      medianFirstReviewWorkingH: null,
      firstReviewNotHalf: false,
      medianCycleWorkingH: 8,
    });
  });

  it("says so for ones opened the same morning, and beside a single merge", () => {
    // It was "… the longest had waited 3 working hours when last saved. …"
    const morning = Array(3).fill("2026-12-23T09:00");
    expect(
      reviewVerdict(read(imported(...mergedRows("16:00"), ...openRows(...morning)), NOW))
    ).toBe(`Half of pull requests merge within 7 working hours. ${NONE_RECORDED}`);
    const waiting = Array(8).fill("2026-12-15T09:00");
    expect(reviewVerdict(read(imported(mergedRows()[0], ...openRows(...waiting)), NOW))).toBe(
      `1 of 9 pull requests has merged, within 8 working hours; the other 8 had been open up to 51 when last saved. ${NONE_RECORDED}`
    );
  });

  it("still names the open ones that aren't up to date", () => {
    const later = "2026-12-28T12:00";
    const s = read(
      imported(...mergedRows(), ...openRows("2026-12-15T09:00", "2026-12-16T09:00")),
      later
    );
    expect(reviewVerdict(s)).toBe(
      `Half of pull requests merge within 8 working hours. ${NONE_RECORDED} 2 open ones were last saved on 23 Dec and count only up to then: edit and save each, or import a fresh export.`
    );
  });

  it("counts who is waiting as soon as one PR has its first review, or while none has merged", () => {
    const open = openRows("2026-12-15T09:00", "2026-12-16T09:00", "2026-12-17T09:00");
    const [first, ...rest] = imported(...mergedRows(), ...open);
    const s = read([{ ...first, firstReviewAt: "2026-12-01T11:00" }, ...rest], NOW);
    expect(s).toMatchObject({ awaitingReview: 3, mergedWithoutReview: 9 });
    expect(reviewVerdict(s)).toBe(
      "1 of 4 pull requests has had a first review, within 2 working hours; the other 3 had waited up to 51 when last saved. Half merge within 8 working hours."
    );
    // One that is open will do.
    expect(
      read([...rest, { ...first, mergedAt: undefined, firstReviewAt: "2026-12-01T11:00" }], NOW)
        .awaitingReview
    ).toBe(3);
    const none = read(imported(...open), NOW);
    expect(none.awaitingReview).toBe(3);
    expect(reviewVerdict(none)).toBe(
      "None of 3 pull requests has had a first review; the longest had waited 51 working hours when last saved."
    );
  });
});

describe("with none open", () => {
  it("quotes the nearest-rank median and P85, as before", () => {
    const rng = createRng(7);
    for (const size of [3, 5, 24, 38, 60]) {
      const samples = Array.from({ length: size }, () => {
        const review = 1 + Math.floor(rng() * 400);
        const merge = review + Math.floor(rng() * 900);
        const at = (m: number) => new Date(Date.UTC(2026, 11, 14, 9, m)).toISOString().slice(0, 16);
        return pr({
          firstReviewAt: at(review),
          mergedAt: at(merge),
          linesChanged: Math.floor(rng() * 700),
        });
      });
      const s = read(samples);
      const times = samples.map((x) => reviewTimes(x, DEFAULT_CALENDAR, NINE_TO_FIVE));
      const reviews = times.map((t) => t.toFirstReviewWorkingH as number);
      const cycles = times.map((t) => t.cycleWorkingH as number);
      expect(s.headline.medianFirstReviewWorkingH, `${size} reviews`).toBe(percentile(reviews, 50));
      expect(s.headline.medianCycleWorkingH, `${size} cycles`).toBe(percentile(cycles, 50));
      expect(s.headline.medianCycleH).toBe(s.cycleElapsed.median);
      expect(s.headline.p85CycleWorkingH).toBe(size >= 5 ? percentile(cycles, 85) : null);
    }
  });
});

describe("when an open PR was last known to be open", () => {
  const draft = {
    author: "Ana",
    openedAt: "2026-12-15T09:00",
    reviewerCount: 1,
    commentCount: 0,
    linesChanged: 10,
  };

  it("stamps an open PR when it is saved, and drops the stamp once it merges", () => {
    const open = sampleFromDraft(draft, "a", { now: "2026-12-23T09:00" });
    expect(open.openAsOf).toBe("2026-12-23T09:00");
    expect(openFor(open, DEFAULT_CALENDAR, NINE_TO_FIVE)).toEqual({ elapsedH: 192, workingH: 48 });
    const merged = sampleFromDraft({ ...draft, mergedAt: "2026-12-16T09:00" }, "a", {
      now: "2026-12-23T09:00",
    });
    expect(merged).not.toHaveProperty("openAsOf");
    expect(openFor(merged)).toBeNull();
    expect(sampleFromDraft(draft, "a")).not.toHaveProperty("openAsOf");
  });

  it("never stamps a time before what the PR records", () => {
    // The agent's server stamps the earliest "now" anywhere, up to a day behind the person.
    const s = sampleFromDraft({ ...draft, firstReviewAt: "2026-12-15T11:00" }, "a", {
      now: "2026-12-15T03:00",
    });
    expect(s.openAsOf).toBe("2026-12-15T11:00");
    expect(earliestWallClock(new Date("2026-12-23T14:30:00Z"))).toBe("2026-12-23T02:30");
  });
});

describe("open pull requests nobody has saved again", () => {
  const NOW = "2026-12-23T09:00"; // a Wednesday
  /** Logged half an hour after they opened, on Tuesday 15 December, and left at that. */
  const logged = (count: number, openAsOf = "2026-12-15T09:30") => unreviewed(count, { openAsOf });

  it("are named in the verdict, which knows them only up to then", () => {
    // It was the first sentence alone, though eight had waited over a week.
    expect(reviewVerdict(read([...reviewed(6), ...logged(8)], NOW))).toBe(
      "Half of pull requests get a first review within 2 working hours and merge within 6.8. 8 open ones were last saved on 15 Dec and count only up to then: edit and save each, or import a fresh export."
    );
    expect(reviewVerdict(read([...reviewed(6), ...logged(1)], NOW))).toMatch(
      / 1 open one was last saved on 15 Dec and counts only up to then: edit and save it, or import a fresh export\.$/
    );
  });

  it("are the ones last saved over a working day ago", () => {
    const stale = (openAsOf: string, now = NOW) => read(logged(1, openAsOf), now).stale?.count ?? 0;
    // 8 working hours a day here: Tuesday 09:00 to Wednesday 09:00 is one day.
    expect(stale("2026-12-22T09:00")).toBe(0);
    expect(stale("2026-12-22T08:59")).toBe(0);
    expect(stale("2026-12-22T09:00", "2026-12-23T09:01")).toBe(1);
    // A weekend isn't working time.
    expect(stale("2026-12-18T10:00", "2026-12-21T09:30")).toBe(0);
    expect(stale("2026-12-18T10:00", "2026-12-21T11:00")).toBe(1);
    // Whole days: 24 working hours.
    expect(
      reviewSummary(logged(1, "2026-12-21T09:00"), DEFAULT_CALENDAR, undefined, NOW).stale?.count
    ).toBe(1);
    expect(
      reviewSummary(logged(1, "2026-12-22T09:00"), DEFAULT_CALENDAR, undefined, NOW).stale
    ).toBeNull();
  });

  it("give the latest day of several, and share the sentence with the ones never stamped", () => {
    const s = read(
      [
        ...reviewed(6),
        ...logged(2),
        ...logged(1, "2026-12-17T10:00"),
        ...unreviewed(2, { openAsOf: undefined }),
      ],
      NOW
    );
    expect(s.stale).toEqual({ count: 3, latest: "2026-12-17", oneDay: false });
    expect(reviewVerdict(s)).toMatch(
      / 2 open ones aren't counted yet, and 3 were last saved on 17 Dec or earlier and count only up to then: edit and save each, or import a fresh export\.$/
    );
  });

  it("aren't counted where nobody says what time it is, nor once merged", () => {
    expect(read([...reviewed(3), ...logged(3)]).stale).toBeNull();
    expect(read(reviewed(3), NOW).stale).toBeNull();
  });
});

describe("importing an export again", () => {
  const HEADER =
    "prNumber,author,openedAt,firstReviewAt,mergedAt,closedAt,reviewerCount,commentCount,linesChanged";
  const existing = [
    pr({
      id: "open",
      prNumber: "7",
      openedAt: "2026-12-15T09:00",
      openAsOf: "2026-12-15T09:05",
      commentCount: 2,
      description: "Search filters",
    }),
    pr({ id: "done", prNumber: "8", mergedAt: "2026-12-14T15:00" }),
  ];
  const paste = (...rows: string[]) =>
    parseReviewCsv([HEADER, ...rows].join("\n"), { existing, now: "2026-12-23T09:00" });

  it("brings a PR logged as open up to date, keeping its id and what the row leaves blank", () => {
    const r = paste(
      "7,Alice,2026-12-15T09:00,2026-12-17T10:00,2026-12-18T12:00,2026-12-18T12:00,2,6,80",
      "8,Alice,2026-12-14T09:00,,2026-12-14T15:00,2026-12-14T15:00,1,2,50",
      "9,Ben,2026-12-22T09:00,,,,1,0,20"
    );
    expect(r).toMatchObject({ updates: 1, closed: 0, errors: [] });
    expect(r.duplicates).toEqual([{ row: 3, prNumber: "8" }]);
    expect(r.samples).toHaveLength(2);
    expect(r.samples[0]).toEqual({
      id: "open",
      prNumber: "7",
      author: "Alice",
      openedAt: "2026-12-15T09:00",
      firstReviewAt: "2026-12-17T10:00",
      mergedAt: "2026-12-18T12:00",
      reviewerCount: 2,
      commentCount: 6,
      linesChanged: 80,
      description: "Search filters",
    });
    expect(r.samples[1]).toMatchObject({ prNumber: "9", openAsOf: "2026-12-23T09:00" });
  });

  it("moves the day a PR that is still open was last known to be", () => {
    const r = paste("7,Alice,2026-12-15T09:00,,,,1,2,50");
    expect(r.updates).toBe(1);
    expect(r.samples[0]).toMatchObject({ id: "open", openAsOf: "2026-12-23T09:00" });
  });

  it("keeps a first review logged by hand unless the row's dates rule it out", () => {
    const byHand = [{ ...existing[0], firstReviewAt: "2026-12-16T10:00" }];
    const again = (row: string) =>
      parseReviewCsv([HEADER, row].join("\n"), { existing: byHand, now: "2026-12-23T09:00" });
    expect(again("7,Alice,2026-12-15T09:00,,2026-12-18T12:00,,1,2,50").samples[0]).toMatchObject({
      firstReviewAt: "2026-12-16T10:00",
      mergedAt: "2026-12-18T12:00",
    });
    // Merged before that review: the export wins.
    expect(
      again("7,Alice,2026-12-15T09:00,,2026-12-15T12:00,,1,2,50").samples[0]
    ).not.toHaveProperty("firstReviewAt");
  });

  it("leaves out a PR closed without merging, and takes out one logged as open", () => {
    const r = paste(
      "10,Ben,2026-12-01T09:00,,,2026-12-03T09:00,1,0,20",
      "7,Alice,2026-12-15T09:00,,,2026-12-16T09:00,1,2,50",
      "7,Alice,2026-12-15T09:00,,,2026-12-16T09:00,1,2,50",
      "8,Alice,2026-12-14T09:00,,,2026-12-14T15:00,1,2,50"
    );
    // PR 7 was left out of the import and waited in the log for good.
    expect(r).toMatchObject({ samples: [], updates: 0, closed: 1, errors: [] });
    expect(r.removals).toEqual([existing[0]]);
    // Its second row, and PR 8, which is logged as merged.
    expect(r.duplicates).toEqual([
      { row: 4, prNumber: "7" },
      { row: 5, prNumber: "8" },
    ]);
  });

  it("adds nothing newer from the page's own CSV, which says how far it knows", () => {
    const own = (...rows: string[]) =>
      parseReviewCsv(
        ["PR,Author,Opened At,Merged At,Open as of,Reviewers,Comments,Lines", ...rows].join("\n"),
        { existing, now: "2026-12-23T10:00" }
      );
    // Exported on 15 December: it was stamped as still open on 23 December.
    const again = own("7,Alice,2026-12-15T09:00,,2026-12-15T09:05,1,2,50");
    expect(again.samples).toEqual([]);
    expect(again.duplicates).toEqual([{ row: 2, prNumber: "7" }]);
    // A newer file moves the stamp, an older one doesn't move it back.
    expect(own("7,Alice,2026-12-15T09:00,,2026-12-18T12:00,1,2,50").samples[0].openAsOf).toBe(
      "2026-12-18T12:00"
    );
    expect(own("7,Alice,2026-12-15T09:00,,2026-12-15T09:01,1,3,50").samples[0]).toMatchObject({
      openAsOf: "2026-12-15T09:05",
      commentCount: 3,
    });
    // Into another log it comes with its own stamp; a blank or future one is now.
    const stampOf = (asOf: string) =>
      own(`11,Ben,2026-12-10T09:00,,${asOf},1,0,20`).samples[0].openAsOf;
    expect(stampOf("2026-12-12T09:00")).toBe("2026-12-12T09:00");
    expect(stampOf("")).toBe("2026-12-23T10:00");
    expect(stampOf("2027-01-12T09:00")).toBe("2026-12-23T10:00");
  });

  it("still takes one row a PR: a second row for it is a duplicate", () => {
    const r = paste("7,Alice,2026-12-15T09:00,,,,1,2,50", "7,Alice,2026-12-15T09:00,,,,1,3,50");
    expect(r.samples).toHaveLength(1);
    expect(r.duplicates).toEqual([{ row: 3, prNumber: "7" }]);
  });
});

describe("a closed column that doesn't say the PR was closed", () => {
  const NOW = "2026-12-23T12:00";
  /** `closed` is a true or false field in the GitHub CLI. */
  const HEADER = "number,author,openedAt,mergedAt,closed,reviewerCount,commentCount,linesChanged";
  const opened: Record<string, string> = {
    "30": "2026-12-21T09:00",
    "31": "2026-12-21T10:00",
    "32": "2026-12-21T11:00",
    "33": "2026-12-22T10:00",
  };
  const existing = ["30", "31", "32"].map((id) =>
    pr({ id, prNumber: id, openedAt: opened[id], openAsOf: "2026-12-21T12:00" })
  );
  /** Those three and one new PR, each with `closed` in that column. */
  const paste = (closed: string, { header = HEADER, localize = false } = {}) =>
    parseReviewCsv(
      [
        header,
        ...Object.entries(opened).map(([n, at]) => `${n},alice,${at},,${closed},1,2,50`),
      ].join("\n"),
      { existing, now: NOW, localize }
    );

  it.each([
    ["false"],
    ["FALSE"],
    ["n/a"],
    ["-"],
    ["no"],
    // A zero date, one before the PR was opened, and one still to come.
    ["0001-01-01T00:00:00Z"],
    ["2026-12-20T09:00"],
    ["2026-12-20"],
    ["2026-12-23T12:01"],
    ["2026-12-24"],
  ])("imports them as open with %j in it", (closed) => {
    // It said "PRs 30, 31 and 32 are logged as open but were closed without merging".
    const r = paste(closed);
    expect(r).toMatchObject({ updates: 3, closed: 0, removals: [], errors: [], duplicates: [] });
    expect(r.samples.map((s) => [s.prNumber, s.openAsOf])).toEqual(
      ["30", "31", "32", "33"].map((n) => [n, NOW])
    );
  });

  it.each([["true"], ["TRUE"], ["2026-12-22T15:00"], ["2026-12-22"], [NOW]])(
    "takes them out with %j in it",
    (closed) => {
      const r = paste(closed);
      expect(r).toMatchObject({ samples: [], updates: 0, closed: 1, errors: [] });
      expect(r.removals).toEqual(existing);
    }
  );

  it("can't tell without a mergedAt column, where a merged PR has a closedAt too", () => {
    const noMerged = "number,author,openedAt,note,closedAt,reviewerCount,commentCount,linesChanged";
    for (const closed of ["2026-12-22T15:00", "true"]) {
      const r = paste(closed, { header: noMerged });
      expect(r, closed).toMatchObject({ updates: 3, closed: 0, removals: [] });
      expect(r.samples, closed).toHaveLength(4);
    }
  });

  it("leaves a merged PR merged, whatever the column says", () => {
    const r = parseReviewCsv(`${HEADER}\n33,alice,2026-12-22T10:00,2026-12-22T12:00,true,1,2,50`, {
      now: NOW,
    });
    expect(r).toMatchObject({ closed: 0, removals: [] });
    expect(r.samples[0].mergedAt).toBe("2026-12-22T12:00");
  });

  it("reads every closed column, a time with a zone in this browser's", () => {
    const both =
      "number,author,openedAt,closed,mergedAt,closedAt,reviewerCount,commentCount,linesChanged";
    const row = (closed: string, at: string) =>
      parseReviewCsv(`${both}\n33,alice,2026-12-22T10:00,${closed},,${at},1,2,50`, {
        now: NOW,
        localize: true,
      }).closed;
    const zoned = new Date(2026, 11, 22, 10, 30).toISOString();
    expect(row("false", zoned)).toBe(1);
    expect(row("true", "")).toBe(1);
    expect(row("false", new Date(2026, 11, 22, 9, 30).toISOString())).toBe(0);
    expect(row("false", "")).toBe(0);
  });
});

describe("a PR number with a #", () => {
  const NOW = "2026-12-23T12:00";
  const HEADER =
    "prNumber,author,openedAt,firstReviewAt,mergedAt,reviewerCount,commentCount,linesChanged";
  const NUMBERS = ["30", "31", "32", "33", "34", "35"];
  const typed = (prNumber: string, over: Partial<PrSample> = {}) =>
    pr({
      id: `typed ${prNumber}`,
      prNumber,
      openedAt: "2026-12-21T09:00",
      openAsOf: "2026-12-21T09:05",
      ...over,
    });
  const mergedRow = (prNumber: string) =>
    `${prNumber},alice,2026-12-21T09:00,2026-12-21T11:00,2026-12-21T15:00,1,2,50`;
  const paste = (existing: PrSample[], ...rows: string[]) =>
    parseReviewCsv([HEADER, ...rows].join("\n"), { existing, now: NOW });

  it("is the export's number without one: the import updates the open PR", () => {
    // It said "6 rows ready to import." and added second copies, with the open
    // ones left for the "import a fresh export" that could never clear them.
    const r = paste(
      NUMBERS.map((n) => typed(`#${n}`)),
      ...NUMBERS.map(mergedRow)
    );
    expect(r).toMatchObject({ updates: 6, duplicates: [], errors: [] });
    expect(r.samples.map((s) => s.id)).toEqual(NUMBERS.map((n) => `typed #${n}`));
    // The number stays as it was typed.
    expect(r.samples.map((s) => s.prNumber)).toEqual(NUMBERS.map((n) => `#${n}`));
    expect(reviewVerdict(read(r.samples, NOW))).toBe(
      "Half of pull requests get a first review within 2 working hours and merge within 6."
    );
  });

  it("matches the other way round, and with spaces, but never another number", () => {
    expect(paste([typed("30")], mergedRow("#30"))).toMatchObject({
      updates: 1,
      samples: [{ prNumber: "30" }],
    });
    expect(paste([typed(" # 30 ")], mergedRow("30")).updates).toBe(1);
    expect(paste([typed("#30")], mergedRow("300"), mergedRow("3")).updates).toBe(0);
    // Two rows of one file, and one logged as merged.
    expect(paste([], mergedRow("30"), mergedRow("#30")).duplicates).toEqual([
      { row: 3, prNumber: "#30" },
    ]);
    const done = typed("#30", { mergedAt: "2026-12-21T15:00", openAsOf: undefined });
    expect(paste([done], mergedRow("30")).duplicates).toEqual([{ row: 2, prNumber: "30" }]);
  });

  it("updates the open one of a log that already holds both", () => {
    const open = typed("#30");
    const copy = typed("30", { mergedAt: "2026-12-21T15:00", openAsOf: undefined });
    for (const existing of [
      [open, copy],
      [copy, open],
    ]) {
      expect(paste(existing, mergedRow("30")).samples.map((s) => s.id)).toEqual(["typed #30"]);
    }
  });

  it("is refused by the form's check when the log has it, whichever way it is typed", () => {
    const draft = (prNumber: string) => ({
      author: "Ana",
      openedAt: "2026-12-21T09:00",
      reviewerCount: 1,
      commentCount: 0,
      linesChanged: 5,
      prNumber,
    });
    const check = (logged: string[], prNumber: string, editingId?: string) =>
      sampleErrors(draft(prNumber), NOW, { existing: logged.map((n) => typed(n)), editingId })
        .prNumber;
    expect(check(["#30"], "30")).toBe("Already logged: PR 30.");
    expect(check(["30"], "#30")).toBe("Already logged: PR #30.");
    expect(check(["30"], "300")).toBeUndefined();
    // A number is needed: "#" alone, or none, is no one's.
    expect(check(["#", ""], "#")).toBeUndefined();
    // Edited in place: its own number either way, though not one another PR holds.
    expect(check(["#30", "31"], "30", "typed #30")).toBeUndefined();
    expect(check(["#30", "31"], "#31", "typed #30")).toBe("Already logged: PR #31.");
    // A log that holds both can still be corrected.
    expect(check(["#30", "30"], "#30", "typed #30")).toBeUndefined();
  });
});
