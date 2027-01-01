/**
 * What a filled DORA quarter says about failures and recovery: a hotfix is a
 * failure as a rollback is, one failure doesn't take a small team from Elite
 * to Low, and one long outage doesn't set the time to restore.
 */

import { describe, expect, it } from "vitest";
import type { DoraSample, Incident, IncidentSeverity, Release } from "@/lib/stores/workspace-types";
import {
  deriveDoraSample,
  failureBasisText,
  keptProvenance,
  provenanceText,
  restoreBasisText,
  sampleSourceText,
} from "@/lib/dora/derive";
import {
  metricDetail,
  restoreIsAverage,
  sampleBands,
  tooFewToBand,
  weakestMetrics,
} from "@/lib/dora/samples";
import { doraVerdict } from "@/lib/dora/verdict";
import { addDays } from "@/lib/flow/days";
import {
  NOT_MEASURED_FIELD,
  applyValues,
  derivedFields,
  draftFrom,
  draftWithDerivation,
  emptyDraft,
  newSample,
  savedProvenance,
  storedFields,
  validateDoraDraft,
  type DoraDraft,
} from "@/app/(tools)/dora-scorecard/form";
import { metricTrendText } from "@/app/(tools)/dora-scorecard/chart-text";
import { buildExample } from "@/app/(tools)/dora-scorecard/example";
import { analyseDora } from "@/app/(tools)/dora-scorecard/analysis";
import { toMarkdown } from "@/app/(tools)/dora-scorecard/markdown";
import { generateDoraPrompts } from "@/lib/ai-prompts/dora-scorecard";

const QUARTER = "2026-Q3";
const TODAY = "2026-12-23";
const day = (n: number) => addDays("2026-07-01", n) as string;

const shipped = (id: string, n: number, over: Partial<Release> = {}): Release => ({
  id,
  name: id,
  plannedDate: day(n),
  shippedDate: day(n),
  status: "shipped",
  gates: {},
  ...over,
});
const incident = (id: string, hours: number, severity: IncidentSeverity = "sev2"): Incident => ({
  id,
  title: id,
  severity,
  status: "resolved",
  openedAt: "2026-08-03T08:00:00",
  resolvedAt: new Date(new Date("2026-08-03T08:00:00").getTime() + hours * 3_600_000).toISOString(),
  timeline: [],
});
const derive = (releases: Release[], incidents: Incident[] = []) =>
  deriveDoraSample({
    quarter: QUARTER,
    releases: { id: "releaseReadiness:current", releases },
    items: [],
    incidents,
    today: TODAY,
  })!;

/** Twelve planned releases a week apart; the first `n` each needed a hotfix two days later. */
const withHotfixes = (n: number) => [
  ...Array.from({ length: 12 }, (_, i) => shipped(`v${i}`, i * 7)),
  ...Array.from({ length: n }, (_, i) => shipped(`v${i}.1`, i * 7 + 2, { fixes: `v${i}` })),
];
/** `failed` of `n` releases rolled back. */
const withRollbacks = (n: number, failed: number) =>
  Array.from({ length: n }, (_, i) =>
    shipped(`r${i}`, i * 3, i < failed ? { status: "rolled_back", rolledBackAt: day(i * 3) } : {})
  );

describe("a failure fixed by a hotfix", () => {
  it("counts as one: 4 of 16 releases, not 0% Elite", () => {
    const d = derive(withHotfixes(4));
    expect(d.changeFailRate).toBe(0.25);
    expect(d.reworkRate).toBe(0.25);
    expect(d.derivedFrom).toMatchObject({ releases: 16, rolledBack: 0, fixed: 4 });
    expect(sampleBands(d).changeFailRate).toBe("Low");
    expect(metricDetail(d, "changeFailRate")).toBe("4 of 16 releases failed");
    expect(provenanceText(d.derivedFrom)).toBe("From 16 releases (4 needed a hotfix).");
    expect(failureBasisText(d)).toBeNull();
  });

  it("reads as four rollbacks always did, and once when it was rolled back too", () => {
    expect(derive(withRollbacks(12, 4)).changeFailRate).toBe(0.3333);
    const both = withRollbacks(12, 4);
    both.push(shipped("fix", 1, { fixes: "r0" }));
    expect(derive(both)).toMatchObject({
      changeFailRate: 0.3077,
      derivedFrom: { releases: 13, rolledBack: 4 },
    });
    expect(derive(both).derivedFrom.fixed).toBeUndefined();
  });

  it("isn't seen until one is marked, and the fill says so", () => {
    const unmarked = withHotfixes(4).map(({ fixes, ...r }) => {
      void fixes;
      return r as Release;
    });
    const d = derive(unmarked);
    expect(d.changeFailRate).toBe(0);
    expect(d.reworkRate).toBeNull();
    expect(failureBasisText(d)).toMatch(/^Only rollbacks count as failures so far/);
    expect(failureBasisText(derive([]))).toBeNull();
  });

  it("leaves the next clean quarter at 0%, not without a rate", () => {
    const releases = [
      shipped("v3.0", 5),
      shipped("v3.0.1", 7, { fixes: "v3.0" }),
      ...[20, 40, 95, 110, 125, 140].map((n) => shipped(`v${n}`, n)),
    ];
    const read = (quarter: string) =>
      deriveDoraSample({
        quarter,
        releases: { id: "releaseReadiness:current", releases },
        items: [],
        incidents: [],
        today: TODAY,
      })!;
    expect(read("2026-Q3").reworkRate).toBe(0.25);
    // It was null, and the fill asked the team to mark a hotfix.
    const q4 = read("2026-Q4");
    expect(q4).toMatchObject({ changeFailRate: 0, reworkRate: 0 });
    expect(failureBasisText(q4)).toBeNull();
    // Nobody marked one before July: that quarter still has no rate.
    expect(
      deriveDoraSample({
        quarter: "2026-Q2",
        releases: {
          id: "releaseReadiness:current",
          releases: [...releases, shipped("v2.9", -20)],
        },
        items: [],
        incidents: [],
        today: TODAY,
      })
    ).toMatchObject({ changeFailRate: 0, reworkRate: null });
  });

  it("belongs to the quarter the failed release went out in", () => {
    const d = derive([
      shipped("late", 90),
      shipped("fix", 95, { fixes: "late" }), // 4 Oct: Q4's ship, Q3's failure
    ]);
    expect(d.derivedFrom).toMatchObject({ releases: 1, fixed: 1 });
    expect(d.reworkRate).toBeNull();
  });
});

describe("a band for the change failure rate", () => {
  const banded = (n: number, failed: number) => {
    const d = derive(withRollbacks(n, failed));
    return [sampleBands(d).changeFailRate, tooFewToBand(d, "changeFailRate")] as const;
  };

  it("waits while one failure more or fewer moves it by more than one step", () => {
    // It went from Elite (none of 6) to Low (1 of 6).
    expect(banded(6, 0)).toEqual([null, true]);
    expect(banded(6, 1)).toEqual([null, true]);
    expect(banded(13, 1)).toEqual([null, true]);
    expect(banded(13, 2)).toEqual([null, true]);
  });

  it("says which way one failure would move it, not that the releases are too few", () => {
    const said = (n: number, failed: number) =>
      metricDetail(derive(withRollbacks(n, failed)), "changeFailRate");
    expect(said(13, 0)).toBe("0 of 13 releases failed");
    // Both said "too few releases for a band", though 0 and 3 of 13 have one.
    expect(said(13, 1)).toBe("1 of 13 releases failed: no band, as one more would make it Low");
    expect(said(13, 2)).toBe("2 of 13 releases failed: no band, as one fewer would make it High");
    expect(said(13, 3)).toBe("3 of 13 releases failed");
    expect(said(6, 0)).toBe("0 of 6 releases failed: no band, as one more would make it Low");
    expect(said(6, 1)).toBe("1 of 6 releases failed: no band, as one fewer would make it Elite");
    expect(said(1, 0)).toBe("0 of 1 release failed: no band, as one more would make it Low");
  });

  it("doesn't hide real trouble in a small team, nor any band from 14 releases", () => {
    expect(banded(6, 2)).toEqual(["Low", false]);
    expect(banded(6, 3)).toEqual(["Low", false]);
    expect(banded(13, 0)).toEqual(["Elite", false]);
    for (let n = 14; n <= 28; n++) {
      for (let failed = 0; failed <= n; failed++) {
        expect(tooFewToBand(derive(withRollbacks(n, failed)), "changeFailRate")).toBe(false);
      }
    }
  });

  it("isn't asked of a typed rate", () => {
    expect(sampleBands({ deployFreqPerWeek: 0.5, changeFailRate: 0.167 }).changeFailRate).toBe(
      "Low"
    );
  });
});

describe("time to restore", () => {
  it("is the median, with the longest beside it", () => {
    const d = derive(
      [],
      [0.5, 0.5, 1, 1, 72].map((h, i) => incident(`i${i}`, h))
    );
    // The mean was 15 h, High.
    expect(d.mttrHours).toBe(1);
    expect(sampleBands(d).mttrHours).toBe("Elite");
    expect(metricDetail(d, "mttrHours")).toBe("the longest took 3 days");
  });

  it("is halfway between the middle two of an even number", () => {
    expect(
      derive(
        [],
        [1, 2, 48, 72].map((h, i) => incident(`i${i}`, h))
      ).mttrHours
    ).toBe(25);
  });

  it("goes by SEV-1 and SEV-2: the others can wait", () => {
    const urgent = [0.5, 0.6, 0.75, 0.8, 1].map((h, i) =>
      incident(`u${i}`, h, i % 2 ? "sev1" : "sev2")
    );
    // Six SEV-4s, left for the next sprint as the severity table says.
    const later = [216, 240, 264, 276, 288, 300].map((h, i) => incident(`l${i}`, h, "sev4"));
    const d = derive([], [...later, ...urgent]);
    // It was 216 h, Low (144 h as an average).
    expect(d.mttrHours).toBe(0.75);
    expect(sampleBands(d).mttrHours).toBe("Elite");
    expect(d.derivedFrom).toMatchObject({ incidents: 5, longestRestoreHours: 1 });
    expect(d.restore).toEqual({ leftOut: 6 });
    expect(restoreBasisText(d)).toBe(
      "Time to restore counts SEV-1 and SEV-2 only: 6 incidents at SEV-3 or SEV-4 are left out, as those can wait."
    );
    expect(restoreBasisText(derive([], [...urgent, incident("l", 20, "sev3")]))).toContain(
      ": 1 incident at SEV-3 or SEV-4 is left out,"
    );
    expect(restoreBasisText(derive([], urgent))).toBeNull();
  });

  it("is left empty, with why, when only the others recovered", () => {
    const d = derive([], [incident("a", 20, "sev3"), incident("b", 288, "sev4")]);
    expect(d.mttrHours).toBeNull();
    expect(d.derivedFrom).toEqual({ releases: 0, rolledBack: 0, items: 0, incidents: 0 });
    expect(d.missing.mttrHours).toBe(
      "No SEV-1 or SEV-2 incident recovered in 2026-Q3 (2 at SEV-3 or SEV-4 not counted)."
    );
    expect(restoreBasisText(d)).toBeNull();
    expect(derive([]).missing.mttrHours).toBe("No incident recovered in 2026-Q3.");
  });

  it("has a value but no band from one or two incidents", () => {
    const d = derive(
      [],
      [2, 4].map((h, i) => incident(`i${i}`, h))
    );
    expect(d.mttrHours).toBe(3);
    expect(sampleBands(d).mttrHours).toBeNull();
    expect(metricDetail(d, "mttrHours")).toBe("2 incidents: too few for a band");
    expect(metricDetail(derive([], [incident("i", 2)]), "mttrHours")).toBe(
      "1 incident: too few for a band"
    );
  });
});

describe("a time to restore filled by the old rule, an average of every severity", () => {
  const five = { releases: 26, rolledBack: 2, items: 20, incidents: 5 };
  const filled = (quarter: string, mttrHours: number, longest?: number): DoraSample => ({
    id: quarter,
    quarter,
    deployFreqPerWeek: 2,
    leadTimeHours: 40,
    changeFailRate: 0.08,
    mttrHours,
    source: "derived",
    derivedFrom: { ...five, ...(longest === undefined ? {} : { longestRestoreHours: longest }) },
  });
  const rows = (...samples: DoraSample[]) =>
    samples.map((s) => ({
      quarter: s.quarter,
      deployFreqPerWeek: s.deployFreqPerWeek,
      leadTimeHours: s.leadTimeHours,
      changeFailRatePct: 8,
      mttrHours: s.mttrHours,
      bands: sampleBands(s),
      restoreIsAverage: restoreIsAverage(s),
    }));
  // The same five incidents each quarter: 0.5, 0.5, 1, 1 and 72 hours.
  const mean = filled("2026-Q3", 15);
  const median = filled("2026-Q4", 1, 72);

  it("isn't compared with a median", () => {
    // It was "From 2026-Q3 to 2026-Q4, time to restore fell from 15 h to 1 h; 2026-Q4 is Elite."
    expect(metricTrendText("mttrHours", rows(mean, median)).summary).toBe(
      "2026-Q4: time to restore 1 h; 2026-Q4 is Elite; 2026-Q3 is an average, so it isn't compared: refill it from your data."
    );
    const four = rows(filled("2026-Q1", 20), mean, median, filled("2027-Q1", 3, 9));
    expect(metricTrendText("mttrHours", four).summary).toBe(
      "From 2026-Q4 to 2027-Q1, time to restore rose from 1 h to 3 h; 2027-Q1 is High; 2026-Q1 and 2026-Q3 are averages, so they aren't compared: refill them from your data."
    );
    // The table keeps every value, and the other metrics compare as before.
    expect(metricTrendText("mttrHours", four).table.rows.map((r) => r[1])).toEqual([20, 15, 1, 3]);
    expect(metricTrendText("leadTimeHours", four).summary).toMatch(/^From 2026-Q1 to 2027-Q1/);
  });

  it("is compared with other averages, and with typed times", () => {
    expect(metricTrendText("mttrHours", rows(filled("2026-Q1", 20), mean)).summary).toBe(
      "From 2026-Q1 to 2026-Q3, time to restore fell from 20 h to 15 h; 2026-Q3 is High."
    );
    const typed = { ...filled("2026-Q4", 4), source: "manual" as const, derivedFrom: undefined };
    expect(metricTrendText("mttrHours", rows(typed, filled("2027-Q1", 3, 9))).summary).toBe(
      "From 2026-Q4 to 2027-Q1, time to restore fell from 4 h to 3 h; 2027-Q1 is High."
    );
  });

  it("isn't in the trend test beside medians", () => {
    const quarters = ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"];
    // Four averages that fall, then two medians: six falling values, one method apart.
    const mixed = rows(...quarters.map((q, i) => filled(q, 30 - i * 5, i < 4 ? undefined : 40)));
    const restore = (xs: ReturnType<typeof rows>) =>
      analyseDora(xs).trends?.find((t) => t.metric === "mttrHours")?.text;
    expect(restore(mixed)).toBe(
      "Time to restore: measured in 2 of 6 quarters; a trend test needs 6."
    );
    expect(restore(rows(...quarters.map((q, i) => filled(q, 30 - i * 5, 40))))).toMatch(
      /^Time to restore: falling/
    );
  });

  it("says so on its row, in the export and in the prompt", () => {
    const said =
      "an average of 5 incidents of any severity: refill it from your data for the median of SEV-1 and SEV-2";
    expect(metricDetail(mean, "mttrHours")).toBe(said);
    expect(metricDetail(median, "mttrHours")).toBe("the longest took 3 days");
    expect(toMarkdown([mean])).toContain(said);
    // The export's table of quarters marks the average beside the median.
    expect(toMarkdown([mean, median])).toMatch(
      /2026-Q4 .* 1 h \|[\s\S]*2026-Q3 .* 15 h \(average\) \|/
    );
    expect(generateDoraPrompts({ samples: [mean] })[0].prompt).toContain(`15.0 (${said})`);
  });

  it("is told from a median whose longest time was 0, however few the incidents", () => {
    const quick = filled("2026-Q4", 0, 0);
    expect(restoreIsAverage(quick)).toBe(false);
    expect(keptProvenance(quick.derivedFrom!, () => true)).toEqual({
      ...five,
      longestRestoreHours: 0,
    });
    // Of one or two, the average is the median, but they may have been SEV-4s.
    const one = { ...filled("2026-Q3", 288), derivedFrom: { ...five, incidents: 1 } };
    expect(metricTrendText("mttrHours", rows(one, median)).summary).toMatch(
      /^2026-Q4: time to restore 1 h; .*; 2026-Q3 is an average, so it isn't compared/
    );
    const now = derive([], [incident("i", 2)]);
    expect(now.derivedFrom.longestRestoreHours).toBe(2);
    expect(restoreIsAverage(now)).toBe(false);
    // A refill that gives the same hours is a median now.
    const old = filled("2026-Q4", 0);
    const derivedFrom = quick.derivedFrom!;
    const refill = { quarter: old.quarter, derivedFrom };
    const same = { ...old, reworkRate: undefined };
    expect(applyValues(old, same, "2026-12-24T09:00:00Z", refill).derivedFrom).toBe(derivedFrom);
  });

  it("isn't what the example shows", () => {
    // Its filled quarter was called an average, and left out of its own trend.
    const example = buildExample(new Date("2026-12-23T09:00:00"));
    expect(example.filter(restoreIsAverage)).toEqual([]);
    expect(metricDetail(example[example.length - 1], "mttrHours")).toBe("the longest took 5 h");
  });
});

describe("a refill that no longer finds a number", () => {
  const releases = Array.from({ length: 13 }, (_, i) => shipped(`r${i}`, i));
  // Averaged 264 h under the old rule, which counted every severity.
  const five = [24, 96, 240, 360, 600].map((h, i) => incident(`i${i}`, h, i % 2 ? "sev3" : "sev4"));
  const filled = (over: Partial<DoraSample> = {}): DoraSample => ({
    id: "q3",
    quarter: QUARTER,
    deployFreqPerWeek: 1,
    leadTimeHours: 100,
    changeFailRate: 0,
    mttrHours: 264,
    source: "derived",
    derivedFrom: { releases: 13, rolledBack: 0, items: 0, incidents: 5 },
    ...over,
  });
  /** The row's editor after "Refill from your data", `edit` typed before it. */
  const refill = (sample: DoraSample, incidents: Incident[], edit: Partial<DoraDraft> = {}) => {
    const x = derive(releases, incidents);
    return {
      x,
      draft: draftWithDerivation({ ...draftFrom(sample), ...edit }, x, storedFields(sample)),
    };
  };

  it.each([
    ["five SEV-3s and SEV-4s", five, filled()],
    [
      "one SEV-4",
      [five[2]],
      filled({
        mttrHours: 240,
        derivedFrom: { releases: 13, rolledBack: 0, items: 0, incidents: 1 },
      }),
    ],
    // Filled before the counts were kept.
    ["five, saved without counts", five, filled({ derivedFrom: undefined })],
  ])("clears the average of %s and asks for the number", (_name, incidents, sample) => {
    const { x, draft } = refill(sample, incidents);
    expect(x.missing.mttrHours).toMatch(/^No SEV-1 or SEV-2 incident recovered in 2026-Q3/);
    expect(draft.mttrHours).toBe("");
    const check = (d: DoraDraft) =>
      validateDoraDraft(d, { samples: [sample], today: TODAY, editingId: sample.id });
    const blank = check(draft);
    expect(!blank.ok && blank.errors.mttrHours).toBe(
      "Enter the time to restore in hours (0 or more), or tick Not measured."
    );
    // It was saved as "Lead time and time to restore typed", and the verdict
    // called it the weakest: Low, 11 days.
    const ticked = check({ ...draft, leadTimeHours: "100", mttrHours: NOT_MEASURED_FIELD });
    if (!ticked.ok) throw new Error(JSON.stringify(ticked.errors));
    const saved = applyValues(sample, ticked.values, "2026-12-23T12:00:00Z", {
      quarter: QUARTER,
      derivedFrom: savedProvenance(x, ticked.values),
    });
    expect(saved.mttrHours).toBeNull();
    expect(sampleSourceText(saved)).toBe(
      "From 13 releases. Lead time typed. Time to restore not measured."
    );
    expect(doraVerdict([saved])).toMatch(/; time to restore is not measured\.$/);
  });

  it("keeps a number the person typed, and their tick", () => {
    const typed = { releases: 13, rolledBack: 0, items: 0, incidents: 0 };
    expect(refill(filled({ derivedFrom: typed }), five).draft).toMatchObject({
      leadTimeHours: "100",
      mttrHours: "264",
    });
    expect(refill(filled({ source: "manual", derivedFrom: undefined }), five).draft).toMatchObject({
      leadTimeHours: "100",
      mttrHours: "264",
    });
    // Typed or ticked in the editor before the refill.
    expect(refill(filled(), five, { mttrHours: "9" }).draft.mttrHours).toBe("9");
    expect(refill(filled(), five, { mttrHours: NOT_MEASURED_FIELD }).draft.mttrHours).toBe(
      NOT_MEASURED_FIELD
    );
    // A tick stays one, even where a count says the data gave a number.
    expect(refill(filled({ mttrHours: null }), five).draft.mttrHours).toBe(NOT_MEASURED_FIELD);
    // Nobody knows whether a stored rework rate was typed.
    expect(refill(filled({ reworkRate: 0.1 }), five).draft.reworkRatePct).toBe("10");
  });

  it("puts in the number it finds", () => {
    const { draft } = refill(filled(), [...five, incident("s1", 5, "sev1")]);
    expect(draft).toMatchObject({ deployFreqPerWeek: "0.99", mttrHours: "5" });
  });

  it("clears what an earlier fill gave, for another quarter or after a change", () => {
    const first = derive(releases, [incident("s1", 5, "sev1")]);
    const typed = { ...draftWithDerivation(emptyDraft(QUARTER), first), leadTimeHours: "30" };
    expect(typed).toMatchObject({ changeFailRatePct: "0", mttrHours: "5" });
    const none = derive([], five);
    expect(draftWithDerivation(typed, none, derivedFields(first))).toMatchObject({
      deployFreqPerWeek: "",
      changeFailRatePct: "",
      mttrHours: "",
      leadTimeHours: "30",
    });
    // One typed over what it gave stays.
    expect(
      draftWithDerivation({ ...typed, mttrHours: "4" }, none, derivedFields(first)).mttrHours
    ).toBe("4");
  });
});

describe("what the scorecard says about them", () => {
  const sample = (over: Partial<DoraSample>): DoraSample => ({
    id: "s",
    quarter: QUARTER,
    deployFreqPerWeek: 0.46,
    leadTimeHours: 100,
    changeFailRate: 0.1667,
    mttrHours: 2,
    source: "derived",
    derivedFrom: { releases: 6, rolledBack: 1, items: 9, incidents: 4 },
    ...over,
  });

  it("doesn't rank a rate one release decided", () => {
    // It said "change failure rate is the weakest (Low, 16.67%)".
    const s = sample({});
    expect(weakestMetrics(s)).toEqual({ metrics: ["deployFreqPerWeek"], band: "Medium" });
    expect(doraVerdict([s])).toBe(
      "2026-Q3: deploy frequency is the weakest (Medium, 0.46 a week); lead time and time to restore are High or better; change failure rate has no band (1 of 6 releases failed, and one fewer would make it Elite)."
    );
    expect(doraVerdict([sample({ derivedFrom: undefined, source: "manual" })])).toContain(
      "change failure rate is the weakest (Low, 16.67%)"
    );
  });

  it("names too few incidents, and what isn't measured, apart", () => {
    const s = sample({
      leadTimeHours: null,
      changeFailRate: 0.3333,
      derivedFrom: { releases: 6, rolledBack: 2, items: 0, incidents: 1 },
    });
    expect(doraVerdict([s])).toBe(
      "2026-Q3: change failure rate is the weakest (Low, 33.33%); deploy frequency is Medium or better; time to restore has too few incidents for a band (1); lead time is not measured."
    );
  });

  it("gives the trend's words and table the same bands as the tiles", () => {
    const s = sample({});
    const row = {
      quarter: s.quarter,
      deployFreqPerWeek: 0.46,
      leadTimeHours: 100,
      changeFailRatePct: 16.67,
      mttrHours: 2,
      bands: sampleBands(s),
    };
    const text = metricTrendText("changeFailRate", [row]);
    expect(text.summary).toBe("2026-Q3: change failure rate 16.67%.");
    expect(text.table.rows[0][2]).toBe("—");
    expect(metricTrendText("mttrHours", [row]).summary).toContain("2026-Q3 is High");
  });

  it("keeps the counts with a saved sample, until a number is typed over", () => {
    const d = derive(
      withHotfixes(4),
      [1, 1, 9].map((h, i) => incident(`i${i}`, h))
    );
    const draft = {
      ...draftWithDerivation(emptyDraft(QUARTER), d),
      leadTimeHours: "30",
    };
    expect(draft.reworkRatePct).toBe("25");
    const v = validateDoraDraft(draft, { samples: [], today: TODAY });
    if (!v.ok) throw new Error(JSON.stringify(v.errors));
    const from = savedProvenance(d, v.values)!;
    expect(from).toEqual({
      releases: 16,
      rolledBack: 0,
      fixed: 4,
      items: 0,
      incidents: 3,
      longestRestoreHours: 9,
    });
    const saved = newSample(v.values, "s1", { quarter: QUARTER, derivedFrom: from });
    expect(saved.reworkRate).toBe(0.25);
    // Saving it again unchanged keeps the same object.
    expect(applyValues(saved, v.values, "2026-12-24T09:00:00Z")).toBe(saved);
    // A rate typed over loses its releases, and the hotfixes with them.
    expect(keptProvenance(from, (m) => m !== "changeFailRate")).toEqual({
      releases: 0,
      rolledBack: 0,
      items: 0,
      incidents: 3,
      longestRestoreHours: 9,
    });
  });
});
