// @vitest-environment node
import { describe, expect, it } from "vitest";
import { REPORT_SOURCES, summariseVisits } from "@/lib/comics/entries-summary";
import { PRINT_SOURCES } from "@/lib/comics/entry";
import {
  checkReorder,
  MAX_QUEUE_STORIES,
  nextSundaySlot,
  queueWeeksLeft,
  releaseSlot,
  scheduleQueue,
  unreleasedWeekly,
} from "@/lib/comics/queue";
import {
  MAX_FULL_STORY_SPAN,
  epRanges,
  everReleased,
  nextWeeklyEp,
  parseStoryFields,
  publishProblems,
  storyState,
  toOwnerSummary,
  unreviewedPanels,
  type OwnerStory,
} from "@/lib/comics/story-input";

const ART = "00000000-0000-4000-8000-000000000001.webp";

function story(ep: number, releaseAt: string | null = null, alt = "Shown."): OwnerStory {
  return {
    ep,
    collection: ep <= 26 ? "book" : "weekly",
    sourceId: null,
    title: `Story ${ep}`,
    lesson: "",
    squadQuestion: "",
    castNames: [],
    themes: [],
    panels: [
      {
        pathFull: ART,
        pathSmall: ART,
        width: 10,
        height: 10,
        alt,
        dialogue: [],
        signs: [],
        needsReview: false,
        creditCorner: "bottom-right",
      },
    ],
    sharePath: ART,
    coverPath: null,
    tryAction: null,
    bookPage: null,
    releaseAt,
    firstReleasedAt: null,
    updatedAt: "2026-11-01T00:00:00Z",
  };
}

const NOW = Date.parse("2026-11-02T12:00:00Z");

describe("a story's summary for the owner's list", () => {
  it("counts what blocks it and what waits for review, and carries no panel text", () => {
    const base = story(31);
    const whole: OwnerStory = {
      ...base,
      sourceId: "AAW-N005",
      themes: ["T03"],
      panels: [
        { ...base.panels[0], pathSmall: "first-small.webp", needsReview: true },
        { ...base.panels[0], pathFull: "", pathSmall: "", alt: "" },
        { ...base.panels[0], alt: "  ", needsReview: true },
      ],
      sharePath: null,
    };
    const summary = toOwnerSummary(whole);
    expect(summary).toEqual({
      ep: 31,
      sourceId: "AAW-N005",
      collection: "weekly",
      title: "Story 31",
      releaseAt: null,
      firstReleasedAt: null,
      updatedAt: "2026-11-01T00:00:00Z",
      panelCount: 3,
      artComplete: false,
      hasShare: false,
      problemCount: publishProblems(whole).length,
      unreviewedCount: 2,
      cover: "first-small.webp",
      themes: ["T03"],
    });
    // Panel 2: no art, no description. Panel 3: a blank description.
    expect(summary.problemCount).toBe(3);
    expect(JSON.stringify(summary)).not.toContain("Shown.");
  });

  it("is art-complete and ready only with every panel's art, and has no cover without one", () => {
    expect(toOwnerSummary(story(31))).toMatchObject({
      artComplete: true,
      hasShare: true,
      problemCount: 0,
      unreviewedCount: 0,
      cover: ART,
    });
    const empty = toOwnerSummary({ ...story(31), panels: [] });
    expect(empty).toMatchObject({ panelCount: 0, artComplete: false, cover: null });
    expect(empty.problemCount).toBe(1);
  });

  it("shows the story's cover card when it has one, ahead of panel 1", () => {
    const COVER = "00000000-0000-4000-8000-000000000009.webp";
    expect(toOwnerSummary({ ...story(31), coverPath: COVER }).cover).toBe(COVER);
    expect(toOwnerSummary({ ...story(31), coverPath: COVER, panels: [] }).cover).toBe(COVER);
  });
});

describe("ranges of whole stories to read", () => {
  it("groups numbers into ranges no wider than the span, each ending on a number asked for", () => {
    expect(epRanges([31, 27, 28, 27, 40], 10)).toEqual([
      [27, 31],
      [40, 40],
    ]);
    expect(epRanges([27, 36, 37], 10)).toEqual([
      [27, 36],
      [37, 37],
    ]);
    expect(epRanges([])).toEqual([]);
  });

  it("keeps every range within what the route will read", () => {
    const eps = Array.from({ length: 400 }, (_, i) => 27 + i * 3);
    const ranges = epRanges(eps);
    for (const [from, to] of ranges) expect(to - from).toBeLessThan(MAX_FULL_STORY_SPAN);
    const covered = eps.filter((ep) => ranges.some(([from, to]) => ep >= from && ep <= to));
    expect(covered).toEqual(eps);
  });
});

describe("schedule dates", () => {
  it("gives 27 to 30 the launch date, then one per Sunday at 07:00 UTC in number order", () => {
    // 12 Nov 2026 is a Thursday.
    const plan = scheduleQueue([33, 27, 28, 29, 30, 31, 32], "2026-11-12");
    expect(plan).toEqual([
      { ep: 27, releaseAt: "2026-11-12T07:00:00.000Z" },
      { ep: 28, releaseAt: "2026-11-12T07:00:00.000Z" },
      { ep: 29, releaseAt: "2026-11-12T07:00:00.000Z" },
      { ep: 30, releaseAt: "2026-11-12T07:00:00.000Z" },
      { ep: 31, releaseAt: "2026-11-15T07:00:00.000Z" },
      { ep: 32, releaseAt: "2026-11-22T07:00:00.000Z" },
      { ep: 33, releaseAt: "2026-11-29T07:00:00.000Z" },
    ]);
  });

  it("gives 27 to 30 Sundays like the rest once the launch has gone", () => {
    // 2 Jan 2099 is a Friday: 27 is a launch episode left over, 36 follows it.
    expect(scheduleQueue([36, 27], "2099-01-02", { launchDay: false })).toEqual([
      { ep: 27, releaseAt: "2099-01-04T07:00:00.000Z" },
      { ep: 36, releaseAt: "2099-01-11T07:00:00.000Z" },
    ]);
  });

  it("leaves a full week after a launch on a Sunday", () => {
    const plan = scheduleQueue([30, 31], "2026-11-15")!;
    expect(plan[1].releaseAt).toBe("2026-11-22T07:00:00.000Z");
  });

  it("every date after launch is a Sunday, across a month and a year end", () => {
    const eps = Array.from({ length: 100 }, (_, i) => 27 + i);
    const plan = scheduleQueue(eps, "2026-12-30")!;
    expect(plan).toHaveLength(100);
    for (const item of plan.slice(4)) {
      const date = new Date(item.releaseAt);
      expect(date.getUTCDay()).toBe(0);
      expect(date.getUTCHours()).toBe(7);
    }
    const last = plan[99].releaseAt;
    expect(last).toBe("2028-10-29T07:00:00.000Z");
  });

  it.each(["", "2026-13-01", "2026-02-30", "next week"])("refuses %j", (date) => {
    expect(scheduleQueue([27], date)).toBeNull();
    expect(releaseSlot(date)).toBeNull();
  });

  it("finds the next slot strictly after a moment", () => {
    const sunday0659 = new Date("2026-11-01T06:59:00Z");
    expect(nextSundaySlot(sunday0659).toISOString()).toBe("2026-11-01T07:00:00.000Z");
    const sunday0700 = new Date("2026-11-01T07:00:00Z");
    expect(nextSundaySlot(sunday0700).toISOString()).toBe("2026-11-08T07:00:00.000Z");
    const saturday = new Date("2026-11-07T23:00:00Z");
    expect(nextSundaySlot(saturday).toISOString()).toBe("2026-11-08T07:00:00.000Z");
  });
});

describe("how long the queue lasts", () => {
  const week = 7 * 86_400_000;
  const inWeeks = (n: number) => new Date(NOW + n * week + 3600_000).toISOString();

  it("counts whole weeks to the last scheduled story", () => {
    expect(queueWeeksLeft([story(27, inWeeks(1)), story(28, inWeeks(6))], NOW)).toBe(6);
  });

  it("is 0 with nothing ahead, and ignores drafts and the book", () => {
    expect(queueWeeksLeft([story(27)], NOW)).toBe(0);
    expect(queueWeeksLeft([story(27, "2026-01-01T00:00:00Z")], NOW)).toBe(0);
    expect(queueWeeksLeft([story(3, inWeeks(9))], NOW)).toBe(0);
  });

  it("lists unreleased weekly stories in number order", () => {
    const list = unreleasedWeekly(
      [story(31), story(3), story(30, inWeeks(1)), story(27, "2026-01-01T00:00:00Z")],
      NOW
    );
    expect(list.map((s) => s.ep)).toEqual([30, 31]);
  });

  it("doesn't count a story that has been out, whatever its date says now", () => {
    const list = unreleasedWeekly(
      [
        { ...story(27), firstReleasedAt: "2026-01-01T00:00:00Z" },
        { ...story(28, inWeeks(1)), firstReleasedAt: "2026-01-01T00:00:00Z" },
        story(29),
      ],
      NOW
    );
    expect(list.map((s) => s.ep)).toEqual([29]);
  });
});

describe("reorder rules", () => {
  it("accepts a reordering of queued stories, slots ascending", () => {
    const check = checkReorder([story(30), story(31), story(32)], [32, 30, 31], NOW);
    expect(check).toEqual({ ok: true, slots: [30, 31, 32], order: [32, 30, 31] });
  });

  it("never lets a released number move", () => {
    const check = checkReorder([story(30, "2026-01-01T00:00:00Z"), story(31)], [31, 30], NOW);
    expect(check).toEqual({ ok: false, error: "not_in_queue", ep: 30 });
  });

  it("never lets a number move once it has been out, even unpublished or rescheduled", () => {
    const out = "2026-01-01T00:00:00Z";
    const unpublished = { ...story(30), firstReleasedAt: out };
    const rescheduled = { ...story(30, "2099-01-01T00:00:00Z"), firstReleasedAt: out };
    for (const moved of [unpublished, rescheduled]) {
      expect(checkReorder([moved, story(31)], [31, 30], NOW)).toEqual({
        ok: false,
        error: "not_in_queue",
        ep: 30,
      });
    }
  });

  it("won't move an unreviewed draft into a dated slot", () => {
    const panel = story(31).panels[0];
    const unchecked = { ...story(31), panels: [{ ...panel, needsReview: true }] };
    expect(checkReorder([story(30, "2099-01-05T07:00:00Z"), unchecked], [31, 30], NOW)).toEqual({
      ok: false,
      error: "needs_review",
      ep: 31,
    });
  });

  it("lets an unreviewed story move when it already had a date, or the slot has none", () => {
    const panel = story(31).panels[0];
    const panels = [{ ...panel, needsReview: true }];
    const dated = { ...story(31, "2099-01-12T07:00:00Z"), panels };
    expect(checkReorder([story(30, "2099-01-05T07:00:00Z"), dated], [31, 30], NOW).ok).toBe(true);
    expect(checkReorder([story(30), { ...story(31), panels }], [31, 30], NOW).ok).toBe(true);
  });

  it("refuses an unknown number", () => {
    expect(checkReorder([story(30)], [30, 99], NOW)).toMatchObject({ ok: false, ep: 99 });
  });

  it("takes the whole queue at once, up to every weekly number there can be", () => {
    const run = (from: number, length: number) => Array.from({ length }, (_, i) => from + i);
    const queue = run(31, 326);
    const order = [...queue].reverse();
    expect(
      checkReorder(
        queue.map((ep) => story(ep)),
        order,
        NOW
      )
    ).toEqual({
      ok: true,
      slots: queue,
      order,
    });

    expect(MAX_QUEUE_STORIES).toBe(2_000);
    const every = run(27, MAX_QUEUE_STORIES);
    expect(
      checkReorder(
        every.map((ep) => story(ep)),
        [...every].reverse(),
        NOW
      ).ok
    ).toBe(true);

    const tooMany = run(27, MAX_QUEUE_STORIES + 1);
    expect(
      checkReorder(
        tooMany.map((ep) => story(ep)),
        tooMany,
        NOW
      )
    ).toEqual({
      ok: false,
      error: "invalid_order",
    });
  });
});

describe("story fields", () => {
  it("drops unknown keys rather than saving them", () => {
    const parsed = parseStoryFields({ title: "A", research_refs: ["CA1"], release_at: "x" });
    expect(parsed).toEqual({ ok: true, fields: { title: "A" } });
  });

  it("drops anything unknown inside a panel", () => {
    const parsed = parseStoryFields({
      panels: [{ alt: "Shown", continuity: ["private"], framing: "wide" }],
    });
    expect(parsed.ok && parsed.fields.panels?.[0]).not.toHaveProperty("continuity");
    expect(parsed.ok && parsed.fields.panels?.[0]).not.toHaveProperty("framing");
  });

  it("strips control characters", () => {
    expect(parseStoryFields({ title: "A\u0000B" })).toEqual({ ok: true, fields: { title: "AB" } });
  });

  it("refuses half-uploaded art", () => {
    expect(parseStoryFields({ panels: [{ pathFull: ART, pathSmall: "" }] }).ok).toBe(false);
  });

  it.each([{ themes: ["T99"] }, { themes: ["constructor"] }, { bookPage: 0 }, { sourceId: 7 }])(
    "refuses %j",
    (body) => {
      expect(parseStoryFields(body).ok).toBe(false);
    }
  );

  it.each([null, [], "x"])("refuses a body of %j", (body) => {
    expect(parseStoryFields(body).ok).toBe(false);
  });

  it("says everything that blocks publishing", () => {
    const panel = story(27).panels[0];
    expect(
      publishProblems({
        title: " ",
        panels: [
          { ...panel, alt: "" },
          { ...panel, pathFull: "", pathSmall: "" },
        ],
      })
    ).toEqual(["Add a title.", "Panel 1 has no description.", "Panel 2 has no art."]);
    expect(publishProblems({ title: "A", panels: [] })).toEqual(["Add at least one panel."]);
    expect(publishProblems(story(27))).toEqual([]);
  });

  it("tells a draft, a scheduled story and a released one apart", () => {
    expect(storyState(null, NOW)).toBe("draft");
    expect(storyState("2099-01-01T00:00:00Z", NOW)).toBe("scheduled");
    expect(storyState("2026-01-01T00:00:00Z", NOW)).toBe("released");
  });

  it("remembers a story has been out, even with no date now", () => {
    const out = "2026-01-01T00:00:00Z";
    expect(everReleased({ releaseAt: null, firstReleasedAt: null }, NOW)).toBe(false);
    expect(everReleased({ releaseAt: "2099-01-01T00:00:00Z", firstReleasedAt: null }, NOW)).toBe(
      false
    );
    // No scheduler writes the column when the time passes, so the date counts too.
    expect(everReleased({ releaseAt: out, firstReleasedAt: null }, NOW)).toBe(true);
    expect(everReleased({ releaseAt: null, firstReleasedAt: out }, NOW)).toBe(true);
    expect(everReleased({ releaseAt: "2099-01-01T00:00:00Z", firstReleasedAt: out }, NOW)).toBe(
      true
    );
  });

  it("counts the panels still marked for review", () => {
    const panel = story(27).panels[0];
    expect(unreviewedPanels(story(27))).toBe(0);
    expect(
      unreviewedPanels({
        panels: [panel, { ...panel, needsReview: true }, { ...panel, needsReview: true }],
      })
    ).toBe(2);
  });

  it("numbers a new weekly story after everything, starting at 27", () => {
    expect(nextWeeklyEp([])).toBe(27);
    expect(nextWeeklyEp([1, 26])).toBe(27);
    expect(nextWeeklyEp([27, 126])).toBe(127);
  });
});

describe("entries summary", () => {
  it("skips a count it can't read", () => {
    const [summary] = summariseVisits(
      [
        { month: "2026-11-01", path: "/comics", src: "none", ep: 0, count: "not a number" },
        { month: "2026-11-01", path: "/comics", src: "none", ep: 0, count: 2 },
      ],
      [{ day: "2026-11-02", entry: "vip", ep: 0, count: "also not" }]
    );
    expect(summary.total).toBe(2);
    expect(summary.vip).toBe(0);
  });

  it("skips a source it doesn't know, and keeps months apart", () => {
    const summary = summariseVisits(
      [
        { month: "2026-11-01", path: "/comics", src: "direct", ep: 0, count: 5 },
        { month: "2026-10-01", path: "/comics", src: "book", ep: 0, count: 1 },
        { month: "2026-12-01", path: "/kudos", src: "guide", ep: 0, count: 2 },
      ],
      []
    );
    expect(summary.map((m) => [m.month, m.total])).toEqual([
      ["2026-12-01", 2],
      ["2026-10-01", 1],
    ]);
  });

  it("folds in the daily counts from before the monthly ones, and VIP activations", () => {
    const [november] = summariseVisits(
      [{ month: "2026-11-01", path: "/comics", src: "poster", ep: 3, count: 1 }],
      [
        { day: "2026-11-03", entry: "poster", ep: 3, count: 2 },
        { day: "2026-11-04", entry: "poster", ep: 3, count: 1 },
        { day: "2026-11-04", entry: "direct", ep: 0, count: 5 },
        { day: "2026-11-05", entry: "vip", ep: 0, count: 2 },
        { day: "2026-11-05", entry: "something else", ep: 0, count: 9 },
      ]
    );
    expect(november.bySource.poster).toBe(4);
    expect(november.bySource.none).toBe(5);
    expect(november.vip).toBe(2);
    expect(november.total).toBe(11);
    expect(november.byEpisode).toEqual([{ ep: 3, poster: 4, kudos: 0 }]);
  });

  it("lists every printed piece and no printed piece, in print order", () => {
    expect(REPORT_SOURCES).toEqual([...PRINT_SOURCES, "none"]);
  });

  it("counts an episode only for a poster or kudos card scanned to /comics", () => {
    const [summary] = summariseVisits(
      [
        { month: "2026-11-01", path: "/comics", src: "poster", ep: 3, count: 1 },
        { month: "2026-11-01", path: "/comics", src: "none", ep: 3, count: 4 },
        { month: "2026-11-01", path: "/kudos", src: "comics", ep: 3, count: 2 },
        { month: "2026-11-01", path: "/comics", src: "kudos", ep: 1, count: 6 },
      ],
      []
    );
    expect(summary.byEpisode).toEqual([
      { ep: 1, poster: 0, kudos: 6 },
      { ep: 3, poster: 1, kudos: 0 },
    ]);
    expect(summary.total).toBe(13);
  });
});
