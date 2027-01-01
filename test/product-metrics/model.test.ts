// @vitest-environment node
/**
 * lib/product-metrics/model: readings one per day and capped, change and
 * trend in the metric's own direction, progress that reads "not measured"
 * rather than 0, the funnel's shares (only the first three stages nest),
 * the view rules with examples counted apart, and the form checks.
 */

import { describe, expect, it } from "vitest";
import type { AarrrStage, MetricReading, ProductMetric } from "@/lib/stores/workspace-types";
import {
  EMPTY_METRIC_DRAFT,
  READINGS_MAX,
  changeText,
  emptyFunnelDraft,
  funnelView,
  heartView,
  isEbmExample,
  isMetricsExample,
  isStale,
  latestReading,
  latestText,
  metricChange,
  metricProgress,
  progressText,
  metricRuleErrors,
  metricRuleProblems,
  metricTrend,
  metricsVerdict,
  noLeakText,
  northStarView,
  northStarWrites,
  parseReadingsPaste,
  pointsText,
  readingOriginText,
  readingSource,
  sortedReadings,
  trendText,
  validateFunnelPeriod,
  validateMetric,
  validateReading,
  withReading,
  withReadings,
  withReadingsPutBack,
  READING_TOO_OLD,
  readingsLeftOutText,
} from "@/lib/product-metrics/model";
import { buildExample } from "@/app/(tools)/product-metrics/example";

const NOW = "2026-11-20T10:00:00.000Z";
const TODAY = "2026-11-20";

const r = (date: string, value: number, id = `r-${date}`): MetricReading => ({ id, date, value });
const metric = (over: Partial<ProductMetric> = {}): ProductMetric => ({
  id: "metric_a",
  name: "Weekly teams",
  direction: "increase",
  readings: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});

describe("readings", () => {
  // T145: a typed reading and a toolkit one must be told apart.
  it("says where a reading came from beside a metric that reads a toolkit source", () => {
    const linked = { source: "nps-90d" as const };
    const typed = { origin: "typed" as const };
    const fromNps = { origin: "nps-90d" as const };
    expect(readingSource(fromNps)).toBe("nps-90d");
    expect(readingSource(typed)).toBeNull();
    expect(readingSource({})).toBeNull();
    expect(readingSource({ origin: "toString" as never })).toBeNull();
    expect(readingOriginText(linked, typed)).toBe("typed");
    expect(readingOriginText(linked, fromNps)).toBe("from NPS & CSAT");
    expect(readingOriginText(linked, {})).toBe("origin not recorded");
    // No source on the metric: its readings are typed, nothing to tell apart.
    expect(readingOriginText({}, typed)).toBeNull();
    expect(readingOriginText({}, {})).toBeNull();
    expect(readingOriginText({}, fromNps)).toBe("from NPS & CSAT");
  });

  it("sorts oldest first, keeps one per day (the later one) and drops unreadable ones", () => {
    const m = metric({
      readings: [
        r("2026-11-10", 5, "b"),
        r("2026-11-01", 3, "a"),
        r("2026-11-10", 6, "c"),
        { id: "bad", date: "2026-02-30", value: 1 },
        { id: "nan", date: "2026-11-02", value: Number.NaN },
      ],
    });
    expect(sortedReadings(m).map((x) => x.id)).toEqual(["a", "c"]);
    expect(latestReading(m)?.value).toBe(6);
  });

  it("replaces a reading on the same day and keeps the newest 52", () => {
    const base = metric({ readings: [r("2026-11-01", 1)] });
    const once = withReading(base, r("2026-11-01", 2, "x"), NOW);
    expect(once.replaced).toBe(true);
    expect(once.metric.readings).toEqual([r("2026-11-01", 2, "x")]);
    let m = metric();
    for (let i = 0; i < READINGS_MAX + 3; i++) {
      const day = `2026-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
      m = withReading(m, r(day, i), NOW).metric;
    }
    expect(m.readings).toHaveLength(READINGS_MAX);
    expect(m.readings[0].value).toBe(3);
  });

  it("takes an import back: its readings go, those it wrote over return", () => {
    const was = metric({ readings: [r("2026-10-01", 1), r("2026-10-08", 2)] });
    const saved = withReadings(
      was,
      [r("2026-10-08", 20, "i1"), r("2026-10-15", 30, "i2")],
      "2026-11-20T10:01:00.000Z"
    ).metric;
    expect(withReadingsPutBack(saved, was, saved)).toEqual(was);
    // One added since stays, and the metric's own later changes with it.
    const later = {
      ...withReading(saved, r("2026-10-22", 40, "mine"), "2026-11-20T10:02:00.000Z").metric,
      name: "Teams a week",
    };
    const back = withReadingsPutBack(later, was, saved);
    expect(back.readings.map((x) => x.value)).toEqual([1, 2, 40]);
    expect(back).toMatchObject({ name: "Teams a week", updatedAt: later.updatedAt });
  });

  it("says when a new reading is older than every one kept, so it was dropped", () => {
    const full = metric({
      readings: Array.from({ length: READINGS_MAX }, (_, i) =>
        r(
          `2025-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
          i
        )
      ),
    });
    const old = withReading(full, r("2024-12-31", 9, "old"), NOW);
    expect(old.kept).toBe(false);
    expect(old.metric.readings.some((x) => x.id === "old")).toBe(false);
    expect(withReading(full, r("2026-01-01", 9, "new"), NOW).kept).toBe(true);
    const many = withReadings(full, [r("2024-01-01", 1, "a"), r("2026-02-01", 2, "b")], NOW);
    expect([many.kept, many.left]).toEqual([1, 1]);
    expect(READING_TOO_OLD).toBe(
      "Only the newest 52 readings are kept, and this one is older than all of them. Nothing was saved."
    );
    expect(readingsLeftOutText(1)).toBe(
      "1 reading was older than the newest 52 kept, so it was left out."
    );
  });

  it("reads the change in the metric's own direction", () => {
    const up = metric({ readings: [r("2026-11-01", 10), r("2026-11-08", 12)] });
    expect(metricChange(up)).toEqual({ delta: 2, better: true });
    expect(metricChange({ ...up, direction: "decrease" })).toEqual({ delta: 2, better: false });
    expect(
      metricChange(metric({ readings: [r("2026-11-01", 4), r("2026-11-08", 4)] }))?.better
    ).toBe(null);
    expect(metricChange(metric({ readings: [r("2026-11-01", 4)] }))).toBeNull();
  });

  it("reads a change under a hundredth as a change, and still tidies float noise (CALC-09)", () => {
    const two = (a: number, b: number, over: Partial<ProductMetric> = {}) =>
      metric({ readings: [r("2026-11-01", a), r("2026-11-08", b)], ...over });
    // A rate kept as a fraction, or a percent of a percent.
    expect(metricChange(two(0.001, 0.004, { unit: "%" }))).toEqual({ delta: 0.003, better: true });
    expect(changeText(two(0.001, 0.004, { unit: "%" }))).toBe("up 0.003%");
    expect(latestText(two(0.001, 0.004, { unit: "%" }))).toBe("0.004%");
    expect(changeText(two(0.023, 0.027))).toBe("up 0.004");
    expect(metricChange(two(0.012, 0.009, { direction: "decrease" }))).toEqual({
      delta: -0.003,
      better: true,
    });
    // 0.3 − 0.1 is 0.19999999999999998 in floating point, and 2.7 − 2.3 0.40000000000000036.
    expect(metricChange(two(0.1, 0.3))?.delta).toBe(0.2);
    expect(changeText(two(2.3, 2.7, { unit: "%" }))).toBe("up 0.4%");
    expect(changeText(two(0.3, 0.3))).toBe("no change");
  });

  it("keeps the change to the readings' own decimals beside a large value (CALC-09)", () => {
    const two = (a: number, b: number, over: Partial<ProductMetric> = {}) =>
      metric({ readings: [r("2026-11-01", a), r("2026-11-08", b)], ...over });
    // 12345.68 − 12345.67 is 0.010000000001673 in floating point.
    expect(metricChange(two(12345.67, 12345.68))).toEqual({ delta: 0.01, better: true });
    expect(changeText(two(12345.67, 12345.68))).toBe("up 0.01");
    expect(metricChange(two(250000.05, 250000.07))?.delta).toBe(0.02);
    expect(metricChange(two(250000.07, 250000.05))).toEqual({ delta: -0.02, better: false });
    // A reading written with an exponent keeps its places.
    expect(metricChange(two(1e-9, 3e-9))?.delta).toBe(2e-9);
  });

  it("reads progress short of the target as 99% at most, never 100%", () => {
    expect(progressText(0.996)).toBe("99%");
    expect(progressText(0.995)).toBe("99%");
    expect(progressText(1)).toBe("100%");
    expect(progressText(0.424)).toBe("42%");
    expect(progressText(null)).toBe("not measured");
  });

  it("is stale with no reading in 30 days", () => {
    expect(isStale(metric(), TODAY)).toBe(true);
    expect(isStale(metric({ readings: [r("2026-10-22", 1)] }), TODAY)).toBe(false);
    expect(isStale(metric({ readings: [r("2026-10-21", 1)] }), TODAY)).toBe(true);
  });
});

describe("metricProgress", () => {
  it("is null without a target or a reading: not measured, never 0", () => {
    expect(metricProgress(metric({ readings: [r("2026-11-01", 5)] }))).toBeNull();
    expect(metricProgress(metric({ target: 10 }))).toBeNull();
  });

  it("measures from the baseline, else the first reading", () => {
    const first = metric({ target: 80, readings: [r("2026-10-01", 42), r("2026-11-01", 58)] });
    expect(Math.round((metricProgress(first) as number) * 100)).toBe(42);
    const based = { ...first, baseline: 50 };
    expect(metricProgress(based)).toBeCloseTo(8 / 30);
    const down = metric({
      direction: "decrease",
      baseline: 10,
      target: 2,
      readings: [r("2026-11-01", 6)],
    });
    expect(metricProgress(down)).toBe(0.5);
  });

  it("reads a baseline already past the target as 1 on the right side, else 0", () => {
    const m = metric({ baseline: 90, target: 80, readings: [r("2026-11-01", 85)] });
    expect(metricProgress(m)).toBe(1);
    expect(metricProgress({ ...m, readings: [r("2026-11-01", 70)] })).toBe(0);
    const down = metric({
      direction: "decrease",
      baseline: 2,
      target: 5,
      readings: [r("2026-11-01", 4)],
    });
    expect(metricProgress(down)).toBe(1);
  });
});

describe("metricTrend", () => {
  it("waits for six readings", () => {
    const five = metric({ readings: [1, 2, 3, 4, 5].map((v, i) => r(`2026-11-0${i + 1}`, v)) });
    expect(metricTrend(five)).toMatchObject({ word: null, need: 1 });
    expect(trendText(metricTrend(five))).toBe("Add 1 more reading to see a trend.");
  });

  it("reads the example's North Star as rising, and the wrong way for a falling metric", () => {
    const ns = buildExample(TODAY, NOW).find((m) => m.role === "north-star") as ProductMetric;
    expect(metricTrend(ns)).toMatchObject({ word: "rising", better: true, n: 8 });
    expect(Math.round((metricProgress(ns) as number) * 100)).toBe(42);
    const bad = metricTrend({ ...ns, direction: "decrease" });
    expect(bad.better).toBe(false);
    expect(trendText(bad)).toBe("Rising over 8 readings, the wrong way.");
  });

  it("reads noise as flat", () => {
    const m = metric({ readings: [5, 7, 4, 6, 5, 7].map((v, i) => r(`2026-11-0${i + 1}`, v)) });
    expect(metricTrend(m).word).toBe("flat");
  });
});

describe("the funnel", () => {
  const example = () => buildExample(TODAY, NOW);

  it("reads the latest period, nests only the first three stages, and names the leakiest", () => {
    const f = funnelView(example());
    expect(f.date).toBe(TODAY);
    expect(f.nested).toBe(true);
    const by = Object.fromEntries(f.stages.map((s) => [s.stage, s]));
    const pct = (n: number | null, scale = 100) => Math.round((n ?? Number.NaN) * scale);
    expect(pct(by.activation.ofBefore)).toBe(35);
    expect(pct(by.retention.ofBefore)).toBe(50);
    expect(pct(by.referral.ofBefore)).toBe(17);
    expect(pct(by.revenue.ofBefore)).toBe(13);
    expect(pct(by.revenue.ofAcquired, 1000)).toBe(23);
    expect(f.leakiest).toBe("activation");
    expect(pointsText(by.activation.change)).toBe("up 1 point");
  });

  it("rejects increases from zero and excludes invalid comparison periods", () => {
    const history = (stage: AarrrStage, old: number, latest: number) =>
      metric({
        id: stage,
        aarrr: stage,
        readings: [r("2026-11-01", old), r("2026-11-02", latest)],
      });
    for (const [a, b, c] of [
      [0, 10, 2],
      [100, 0, 20],
      [1, 10, 2],
    ]) {
      const rows = [
        history("acquisition", a, 10),
        history("activation", b, 10),
        history("retention", c, 2),
      ];
      const invalid = funnelView(rows.map((m) => ({ ...m, readings: m.readings.slice(0, 1) })));
      expect(invalid).toMatchObject({ nested: false, leakiest: null });
      const valid = funnelView(rows);
      expect(valid.nested).toBe(true);
      expect(valid.stages.every((s) => s.change === null)).toBe(true);
    }
  });

  it("flags counts that don't nest and names no leakiest stage", () => {
    const rows = example().map((m) =>
      m.aarrr === "retention"
        ? { ...m, readings: m.readings.map((x) => ({ ...x, value: x.value * 3 })) }
        : m
    );
    const f = funnelView(rows);
    expect(f.nested).toBe(false);
    expect(f.leakiest).toBeNull();
  });

  it("names no leakiest stage when the lowest share still reads 100%", () => {
    const at = (stage: AarrrStage, value: number) =>
      metric({ id: `m_${stage}`, aarrr: stage, readings: [r("2026-11-01", value)] });
    const all = funnelView([at("acquisition", 1000), at("activation", 997), at("retention", 997)]);
    expect(all.nested).toBe(true);
    expect(all.leakiest).toBeNull();
    expect(noLeakText(all)).toBe(
      "No leak: Activation and Retention are at 100% of the stage before."
    );
    const one = funnelView([at("acquisition", 10), at("activation", 10)]);
    expect(noLeakText(one)).toBe("No leak: Activation is at 100% of the stage before.");
    // Nothing to weigh: it says what to add.
    const none = funnelView([at("acquisition", 10), at("referral", 1)]);
    expect(noLeakText(none)).toMatch(/^Add counts for Activation and Retention/);
  });

  it("aligns periods: the latest day with Acquisition and another stage", () => {
    const rows = example().map((m) =>
      m.aarrr && m.aarrr !== "acquisition" ? { ...m, readings: m.readings.slice(0, 2) } : m
    );
    const f = funnelView(rows);
    expect(f.date).not.toBe(TODAY);
    expect(f.stages.find((s) => s.stage === "activation")?.count).toBe(1290);
  });

  it("reads the team's own stages over the example's", () => {
    const own = metric({
      id: "metric_acq",
      aarrr: "acquisition",
      readings: [r("2026-11-01", 100)],
    });
    const f = funnelView([...example(), own]);
    expect(f.stages[0].metric?.id).toBe("metric_acq");
    expect(f.date).toBeNull();
  });
});

describe("the view rules", () => {
  const all = [
    metric({ id: "metric_ns", name: "NS", role: "north-star" }),
    ...[1, 2, 3, 4, 5].map((i) => metric({ id: `metric_i${i}`, name: `In ${i}`, role: "input" })),
    metric({ id: "metric_act", name: "Act", aarrr: "activation" }),
    metric({
      id: "metric_h",
      name: "Happy",
      heart: { category: "happiness", feature: "Action follow-up" },
    }),
  ];

  it("refuses a second North Star, a sixth input, a second stage metric and a repeated HEART goal", () => {
    expect(metricRuleErrors(metric({ id: "metric_x", role: "north-star" }), all).role).toMatch(
      /“NS” is the North Star/
    );
    expect(metricRuleErrors(metric({ id: "metric_x", role: "input" }), all).role).toMatch(
      /already has 5 inputs/
    );
    expect(metricRuleErrors(metric({ id: "metric_x", aarrr: "activation" }), all).aarrr).toMatch(
      /Activation stage/
    );
    expect(
      metricRuleErrors(
        metric({
          id: "metric_x",
          heart: { category: "happiness", feature: "  action FOLLOW-up " },
        }),
        all
      ).heart
    ).toMatch(/one per feature and category/);
    expect(
      metricRuleProblems(
        metric({ id: "metric_x", heart: { category: "adoption", feature: "Action follow-up" } }),
        all
      )
    ).toEqual([]);
  });

  it("lets a row keep its own role, and counts examples apart", () => {
    expect(metricRuleProblems(all[0], all)).toEqual([]);
    expect(metricRuleProblems(metric({ id: "example-pm-ns", role: "north-star" }), all)).toEqual(
      []
    );
    const withExample = [...all, metric({ id: "example-pm-ns", role: "north-star" })];
    expect(
      metricRuleProblems(metric({ id: "example-pm-x", role: "north-star" }), withExample)
    ).toHaveLength(1);
  });

  it("refuses a 61st metric but not an edit of the 60th", () => {
    const sixty = Array.from({ length: 60 }, (_, i) =>
      metric({ id: `metric_${i}`, name: `M${i}` })
    );
    expect(metricRuleErrors(metric({ id: "metric_new" }), sixty).cap).toMatch(/60 metrics/);
    expect(metricRuleErrors(sixty[0], sixty).cap).toBeUndefined();
  });

  it("moves the North Star with the old one cleared first", () => {
    const writes = northStarWrites(all, "metric_i1", NOW);
    expect(writes.map((w) => [w.id, w.role])).toEqual([
      ["metric_ns", undefined],
      ["metric_i1", "north-star"],
    ]);
    expect("role" in writes[0]).toBe(false);
    expect(northStarWrites(all, "metric_ns", NOW)).toEqual([]);
    expect(northStarWrites(all, "missing", NOW)).toEqual([]);
  });

  it("tells the two example prefixes apart", () => {
    expect(isMetricsExample("example-pm-ns")).toBe(true);
    expect(isMetricsExample("example-ebm-nps")).toBe(false);
    expect(isEbmExample("example-ebm-nps")).toBe(true);
    expect(isEbmExample("metric_a")).toBe(false);
  });
});

describe("the views", () => {
  it("groups HEART by feature, any case, and reads the team's North Star over the example's", () => {
    const rows = [
      ...buildExample(TODAY, NOW),
      metric({
        id: "metric_h",
        name: "Own",
        heart: { category: "engagement", feature: "action Follow-up" },
      }),
      metric({ id: "metric_ns", name: "Own NS", role: "north-star" }),
    ];
    const heart = heartView(rows);
    expect(heart).toHaveLength(1);
    expect(Object.keys(heart[0].rows).sort()).toEqual([
      "adoption",
      "engagement",
      "happiness",
      "task-success",
    ]);
    expect(northStarView(rows).northStar?.id).toBe("metric_ns");
    expect(northStarView(rows).inputs).toEqual([]);
  });

  it("says a verdict over the team's own rows", () => {
    expect(metricsVerdict(buildExample(TODAY, NOW), TODAY)).toMatch(/No metrics yet/);
    expect(
      metricsVerdict(
        [metric({ role: "north-star", baseline: 0, target: 10, readings: [r("2026-11-19", 5)] })],
        TODAY
      )
    ).toMatch(/50% of the way/);
  });

  it("says 99%, never 100%, while the North Star is short of its target, as the page does (146)", () => {
    const at = (value: number) =>
      metricsVerdict(
        [
          metric({
            role: "north-star",
            baseline: 0,
            target: 1000,
            readings: [r("2026-11-19", value)],
          }),
        ],
        TODAY
      );
    expect(at(996)).toContain("is 99% of the way to its target");
    expect(at(1000)).toContain("is 100% of the way to its target");
  });
});

describe("the forms", () => {
  it("needs a name, caps the unit at 40 and puts the target beyond the baseline", () => {
    const bad = validateMetric({
      ...EMPTY_METRIC_DRAFT,
      unit: "x".repeat(41),
      baseline: "10",
      target: "5",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.name).toBeDefined();
      expect(bad.errors.unit).toMatch(/40/);
    }
    // Grouped thousands and Arabic digits are numbers here as they are in a reading.
    const typed = validateMetric({
      ...EMPTY_METRIC_DRAFT,
      name: "A",
      baseline: "1,200",
      target: "٢٥٠٠",
    });
    expect(typed.ok && [typed.values.baseline, typed.values.target]).toEqual([1200, 2500]);
    const order = validateMetric({ ...EMPTY_METRIC_DRAFT, name: "A", baseline: "10", target: "5" });
    expect(order.ok).toBe(false);
    if (!order.ok) expect(order.errors.target).toMatch(/above the baseline/);
    const down = validateMetric({
      ...EMPTY_METRIC_DRAFT,
      name: "A",
      direction: "decrease",
      baseline: "10",
      target: "5",
    });
    expect(down.ok).toBe(true);
    const heart = validateMetric({ ...EMPTY_METRIC_DRAFT, name: "A", heartCategory: "adoption" });
    expect(heart.ok).toBe(false);
  });

  it("refuses a reading after today or without a number", () => {
    expect(validateReading({ date: "2026-11-21", value: "3", note: "" }, TODAY).ok).toBe(false);
    expect(validateReading({ date: TODAY, value: "", note: "" }, TODAY).ok).toBe(false);
    expect(validateReading({ date: TODAY, value: "4.5", note: " ok " }, TODAY)).toEqual({
      ok: true,
      values: { date: TODAY, value: 4.5, note: "ok" },
    });
  });

  it("reads a paste and names its bad lines", () => {
    const { readings, problems } = parseReadingsPaste(
      "2026-11-01, 42\n\n2026-11-08\t1,200\nnot a line\n2026-11-30, 3\n2026-02-30, 1\n2026-11-01; 43",
      TODAY
    );
    expect(readings).toEqual([
      { date: "2026-11-01", value: 43 },
      { date: "2026-11-08", value: 1200 },
    ]);
    expect(problems.map((p) => p.line)).toEqual([4, 5, 6]);
    const many = Array.from(
      { length: 55 },
      (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, "0")}, ${i}`
    ).join("\n");
    expect(parseReadingsPaste(many, TODAY).problems).toHaveLength(3);
  });

  it("reads a pasted decimal comma as the point, never 25 for 2,5", () => {
    const { readings, problems } = parseReadingsPaste(
      "2026-05-01;2,5\n2026-05-08\t3,75\n2026-05-15;0,125\n2026-05-22; 1250,75\n2026-05-29؛ ٤٫٥٪",
      TODAY
    );
    expect(problems).toEqual([]);
    expect(readings.map((x) => x.value)).toEqual([2.5, 3.75, 0.125, 1250.75, 4.5]);
  });

  it("asks about 1,234 in a paste with decimal commas, where it could be either", () => {
    const { readings, problems } = parseReadingsPaste(
      "2026-05-01;987,5\n2026-05-08;1,234\n2026-05-15;1234",
      TODAY
    );
    expect(readings.map((x) => x.value)).toEqual([987.5, 1234]);
    expect(problems).toEqual([
      {
        line: 2,
        text: "2026-05-08;1,234",
        reason: "That could be 1234 or 1.234. Write it without the comma.",
      },
    ]);
    // On its own a comma before three digits marks thousands, and text with a comma says nothing.
    expect(parseReadingsPaste("2026-05-08;1,234\n2026-05-15;late, ask", TODAY).readings).toEqual([
      { date: "2026-05-08", value: 1234 },
    ]);
  });

  it("takes one typed reading with a decimal comma, and no reading from a lone %", () => {
    const one = validateReading({ date: "2026-05-01", value: "2,5", note: "" }, TODAY);
    expect(one.ok && one.values.value).toBe(2.5);
    expect(parseReadingsPaste("2026-05-01; %", TODAY).readings).toEqual([]);
  });

  it("needs Acquisition and another stage, each with a metric, for a funnel period", () => {
    const has = {
      acquisition: true,
      activation: true,
      retention: false,
      referral: true,
      revenue: true,
    };
    const only = validateFunnelPeriod(
      { ...emptyFunnelDraft(TODAY), acquisition: "100" },
      TODAY,
      has
    );
    expect(only.ok).toBe(false);
    const noMetric = validateFunnelPeriod(
      { ...emptyFunnelDraft(TODAY), acquisition: "100", retention: "20" },
      TODAY,
      has
    );
    expect(noMetric.ok).toBe(false);
    if (!noMetric.ok) expect(noMetric.errors.retention).toMatch(/no metric/);
    expect(
      validateFunnelPeriod(
        { ...emptyFunnelDraft(TODAY), acquisition: "100", activation: "1.5" },
        TODAY,
        has
      ).ok
    ).toBe(false);
    expect(
      validateFunnelPeriod(
        { ...emptyFunnelDraft(TODAY), acquisition: "100", activation: "30" },
        TODAY,
        has
      )
    ).toEqual({ ok: true, values: { date: TODAY, counts: { acquisition: 100, activation: 30 } } });
    expect(
      validateFunnelPeriod(
        { ...emptyFunnelDraft(TODAY), acquisition: "1,200", activation: "٣٠" },
        TODAY,
        has
      )
    ).toEqual({ ok: true, values: { date: TODAY, counts: { acquisition: 1200, activation: 30 } } });
  });
});
