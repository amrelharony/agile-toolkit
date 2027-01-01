import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FeatureFlag, Release, ReleaseReadiness } from "@/lib/stores/workspace-types";
import { RELEASE_GATE_IDS } from "@/lib/stores/workspace-types";

/**
 * Release Readiness, rebuilt: the team's own gates (the built-ins until it
 * changes them), two of them checked automatically (Feature flag ready
 * from the Feature Flag Tracker, Definition of Done met from the DoD
 * Builder); Ship through a dated dialog that freezes the gates as they
 * stood instead of the browser's confirm(); rollbacks with their day;
 * reopened releases whose earlier ship still counts; stats over every
 * ship from lib/releases; edit in place; delete with Undo; an example
 * that never touches the workspace; a verdict; a Markdown export; and
 * agent actions that read the same numbers.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
// What the page last gave its export menu and its AI prompts.
const given = vi.hoisted(() => ({
  markdown: "",
  csv: null as { headers: string[]; rows: (string | number)[][] } | null,
  prompts: [] as { prompt: string }[],
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    given.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, csvData }: { markdown: string; csvData: typeof given.csv }) => {
    given.markdown = markdown;
    given.csv = csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// Recharts has nothing to measure in jsdom; the charts' text is tested directly.
vi.mock("@/app/(tools)/release-readiness/charts", () => ({
  GatePassControlChart: () => null,
  SkippedGatesChart: () => null,
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

import { ReleaseReadinessClient } from "@/app/(tools)/release-readiness/release-readiness-client";
import { buildExample } from "@/app/(tools)/release-readiness/example";
import { toMarkdown } from "@/app/(tools)/release-readiness/markdown";
import {
  EMPTY_RELEASE,
  applyRelease,
  validateGate,
  validateRelease,
} from "@/app/(tools)/release-readiness/form";
import {
  nextRelease,
  overallVerdict,
  releaseVerdict,
} from "@/app/(tools)/release-readiness/verdict";
import {
  passControl,
  passSeries,
  passTrend,
  skippedChartText,
  skippedRows,
} from "@/app/(tools)/release-readiness/analysis";
import {
  FLAGS_GATE_DESCRIPTION,
  checkDodGate,
  checkFlagsGate,
  effectiveGates,
  gateLabels,
  gateResults,
  newGateId,
  releaseChecks,
  reopenRelease,
  rollBackRelease,
  rollbackDateError,
  shipDateError,
  shipRelease,
  storedGates,
  withTeamGates,
} from "@/lib/releases/auto-gates";
import { dayLabel } from "@/app/(tools)/release-readiness/text";
import { BUILT_IN_GATES, DOD_GATE, RELEASE_DOC_ID, gatesOf, teamGates } from "@/lib/releases/gates";
import { releaseStats, shipEvents } from "@/lib/releases/model";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/release-readiness";

const TODAY = todayIso();
const on = (n: number) => addDays(TODAY, n) as string;
const DOD_KEY = "agile-toolkit:dod-builder";

const release = (over: Partial<Release> = {}): Release => ({
  id: "r1",
  name: "v1",
  plannedDate: on(3),
  status: "planning",
  gates: {},
  ...over,
});

const flag = (over: Partial<FeatureFlag> = {}): FeatureFlag => ({
  id: "f1",
  name: "checkout_v2",
  status: "on",
  purpose: "rollout",
  createdAt: on(-5),
  owner: "Priya",
  removeBy: on(30),
  releaseId: "r1",
  ...over,
});

const allPassed = Object.fromEntries(RELEASE_GATE_IDS.map((id) => [id, true]));

const ws = () => useWorkspaceStore.getState();
const doc = () => (ws().releaseReadinesses ?? []).find((d) => d.id === RELEASE_DOC_ID);
const releases = () => doc()?.releases ?? [];
const seed = (d: Partial<ReleaseReadiness>, flags: FeatureFlag[] = []) =>
  useWorkspaceStore.setState({
    releaseReadinesses: [{ id: RELEASE_DOC_ID, releases: [], ...d }],
    featureFlags: flags,
    retroBoards: [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ReleaseReadinessClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const card = (name: string) => screen.getByRole("article", { name });
/** Click Undo on the toast whose label starts with `label`. */
const undo = (label: string) => {
  const call = toastSpy.mock.calls.find((c) => String(c[0]).startsWith(label));
  expect(call, `toast "${label}"`).toBeTruthy();
  act(() => (call![1] as { action: { onClick: () => void } }).action.onClick());
};

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const run = <T,>(verb: string, params: Record<string, unknown>) =>
  registry.get(`tool.release_readiness.${verb}`)!.handler(params, ctx()) as Promise<T>;

beforeEach(() => {
  toastSpy.mockReset();
  window.localStorage.removeItem(DOD_KEY);
  useWorkspaceStore.setState({ releaseReadinesses: [], featureFlags: [], retroBoards: [] });
});

/* ── Auto gates ─────────────────────────────────────────────────────── */

describe("the Feature flag ready check", () => {
  it("can't tell with no live flag linked, so the gate takes a manual tick", () => {
    expect(checkFlagsGate(release(), [], TODAY)).toMatchObject({
      passed: null,
      detail: "No flags linked",
      href: "/feature-flag-tracker",
    });
    expect(checkFlagsGate(release(), [flag({ releaseId: "other" })], TODAY).passed).toBeNull();
    expect(
      checkFlagsGate(release(), [flag({ status: "retired", retiredAt: on(-1) })], TODAY)
    ).toMatchObject({ passed: null, detail: "The one linked flag is retired" });
  });

  it("passes when each linked rollout or experiment flag has an owner and a removal date", () => {
    expect(checkFlagsGate(release(), [flag()], TODAY)).toMatchObject({
      passed: true,
      detail: "checkout_v2 is ready",
    });
    // A kill switch only has to be live.
    const kill = flag({
      id: "k",
      name: "kill",
      purpose: "kill_switch",
      owner: undefined,
      removeBy: undefined,
    });
    expect(checkFlagsGate(release(), [flag(), kill], TODAY)).toMatchObject({
      passed: true,
      detail: "All 2 linked flags are ready",
    });
  });

  it("fails naming the flags that aren't ready", () => {
    const noOwner = flag({ owner: undefined });
    const noDate = flag({ id: "e", name: "search_ab", purpose: "experiment", removeBy: undefined });
    const both = flag({ id: "b", name: "both", owner: " ", removeBy: undefined });
    const late = flag({ id: "l", name: "late", removeBy: on(-2), createdAt: on(-20) });
    const check = checkFlagsGate(release(), [noOwner, noDate, both, late], TODAY);
    expect(check.passed).toBe(false);
    expect(check.detail).toBe(
      "checkout_v2 has no owner; search_ab has no removal date; both has no owner and no removal date; late is past its removal date"
    );
  });
});

describe("the Definition of Done check", () => {
  it("can't tell without a DoD, or with no required criteria", () => {
    expect(checkDodGate(null).passed).toBeNull();
    expect(checkDodGate({ items: [] })).toMatchObject({
      passed: null,
      detail: "No Definition of Done yet",
    });
    expect(
      checkDodGate({ items: [{ label: "Docs", required: false, done: true }] }).passed
    ).toBeNull();
    expect(checkDodGate("garbage").passed).toBeNull();
  });

  it("passes when every required criterion is ticked, and names the ones that aren't", () => {
    expect(
      checkDodGate({
        items: [
          { label: "Reviewed", required: true, done: true },
          { label: "Docs", required: false },
        ],
      })
    ).toMatchObject({
      passed: true,
      detail: "The required criterion is ticked (the DoD's old team-level ticks)",
      href: "/dod-builder",
    });
    expect(
      checkDodGate({
        items: [
          { label: "Reviewed", required: true, done: true },
          { label: "Tests pass", required: true },
          { label: "Load test", required: true, done: false },
          { nope: 1 },
        ],
      })
    ).toMatchObject({
      passed: false,
      detail: "Not ticked: Tests pass and Load test (the DoD's old team-level ticks)",
    });
  });

  it("can't tell from a DoD with no team-level ticks for a release linking no stories", () => {
    expect(
      checkDodGate({ items: [{ id: "a", label: "Reviewed", category: "code", required: true }] })
    ).toMatchObject({
      passed: null,
      detail: "Link the release's stories to check them against the DoD",
    });
  });
});

describe("a release's gates", () => {
  const withDod: ReleaseReadiness = {
    id: RELEASE_DOC_ID,
    releases: [],
    gates: [...BUILT_IN_GATES.map((g) => ({ ...g })), DOD_GATE],
  };

  it("lets a deciding check set an auto gate, and leaves it to the tick when the check can't tell", () => {
    const r = release({ gates: { feature_flag_ready: false, dod_met: true, a11y_audit: true } });
    const decided = gateResults(r, withDod, releaseChecks(r, [flag()], { items: [] }, TODAY));
    const ff = decided.find((g) => g.id === "feature_flag_ready")!;
    expect(ff).toMatchObject({ passed: true, locked: true });
    expect(ff.check?.detail).toBe("checkout_v2 is ready");
    // No DoD yet: the gate keeps its manual tick.
    expect(decided.find((g) => g.id === "dod_met")).toMatchObject({ passed: true, locked: false });
    expect(decided.find((g) => g.id === "a11y_audit")).toMatchObject({
      passed: true,
      locked: false,
      check: null,
    });
  });

  it("freezes the gates, with the auto results, when it ships", () => {
    const r = release({
      gates: { a11y_audit: true, feature_flag_ready: false },
      rolledBackAt: "x",
    });
    const checks = releaseChecks(r, [flag()], { items: [{ label: "A", required: true }] }, TODAY);
    const shipped = shipRelease(r, withDod, checks, on(-1));
    expect(shipped).toMatchObject({ status: "shipped", shippedDate: on(-1) });
    expect(shipped.rolledBackAt).toBeUndefined();
    expect(shipped.gateIds).toEqual([...RELEASE_GATE_IDS, "dod_met"]);
    expect(shipped.gates.feature_flag_ready).toBe(true);
    expect(shipped.gates.dod_met).toBe(false);
    expect(shipped.gatesOpenAtShip).toBe(8); // 7 built-ins still open, and the DoD
    expect(effectiveGates(r, [DOD_GATE], checks)).toMatchObject({
      a11y_audit: true,
      dod_met: false,
    });
    // Once shipped, the frozen gates read as they were, whatever the flags do later.
    const later = gateResults(shipped, withDod, releaseChecks(shipped, [], null, TODAY));
    expect(later.find((g) => g.id === "feature_flag_ready")).toMatchObject({
      passed: true,
      locked: true,
    });
  });

  it("keeps a reopened release's ship, rollback day and frozen gates", () => {
    const shipped = shipRelease(release(), undefined, {}, on(-4));
    const back = rollBackRelease(shipped, on(-3));
    const reopened = reopenRelease(back);
    expect(reopened.status).toBe("planning");
    expect(reopened.shippedDate).toBeUndefined();
    expect(reopened.gateIds).toBeUndefined();
    expect(reopened.gateSnapshot).toBeUndefined();
    expect(shipped.gateSnapshot?.map((g) => g.id)).toEqual([...RELEASE_GATE_IDS]);
    expect(reopened.previousShips).toEqual([
      {
        shippedDate: on(-4),
        plannedDate: on(3),
        rolledBackAt: on(-3),
        gateIds: [...RELEASE_GATE_IDS],
        gateSnapshot: shipped.gateSnapshot,
        gates: Object.fromEntries(RELEASE_GATE_IDS.map((id) => [id, false])),
        gatesOpenAtShip: 9,
      },
    ]);
    // Reopened again after a second ship: both kept, oldest first.
    const twice = reopenRelease(shipRelease(reopened, undefined, {}, on(-1)));
    expect(twice.previousShips?.map((s) => s.shippedDate)).toEqual([on(-4), on(-1)]);
    expect(twice.previousShips?.[1].rolledBackAt).toBeUndefined();
    // Planning again: it reads the team's gates, not the frozen ones.
    expect(gatesOf(twice, { gates: [{ id: "smoke", label: "Smoke" }] }).map((g) => g.id)).toEqual([
      "smoke",
    ]);
  });

  it("dates a legacy rollback that had no day by its ship day, so it still counts as rolled back", () => {
    const legacy = release({ status: "rolled_back", shippedDate: on(-9), plannedDate: on(-10) });
    const reopened = reopenRelease(legacy);
    expect(reopened.previousShips?.[0]).toMatchObject({
      shippedDate: on(-9),
      rolledBackAt: on(-9),
    });
    expect(releaseStats({ id: RELEASE_DOC_ID, releases: [reopened] }).rolledBack).toBe(1);
    // A release rolled back without ever shipping has nothing to keep.
    const never = reopenRelease(release({ status: "rolled_back" }));
    expect(never).toMatchObject({ status: "planning" });
    expect(never.previousShips).toBeUndefined();
  });

  it("checks ship and rollback days", () => {
    expect(shipDateError(TODAY, TODAY)).toBeNull();
    expect(shipDateError(on(-30), TODAY)).toBeNull();
    expect(shipDateError(on(1), TODAY)).toBe("It can't ship in the future.");
    expect(shipDateError("", TODAY)).toBe("Pick the day it shipped.");
    expect(shipDateError("2026-02-30", TODAY)).toBe("Use a date like 2026-10-24.");
    expect(rollbackDateError(on(-2), on(-3), TODAY)).toBeNull();
    expect(rollbackDateError(on(-4), on(-3), TODAY)).toBe(
      "It can't be rolled back before it shipped."
    );
    expect(rollbackDateError(on(1), on(-3), TODAY)).toBe("It can't be rolled back in the future.");
  });
});

describe("the team's gate list", () => {
  it("keeps a gate left out of a new list, archived, so shipped releases still name it", () => {
    const d: ReleaseReadiness = { id: RELEASE_DOC_ID, releases: [] };
    const next = withTeamGates(d, [{ id: "smoke", label: "Smoke test" }]);
    expect(teamGates(next).map((g) => g.id)).toEqual(["smoke"]);
    expect(storedGates(next).filter((g) => g.archived)).toHaveLength(9);
    const shipped = release({
      status: "shipped",
      shippedDate: on(-1),
      gateIds: ["a11y_audit", "smoke"],
    });
    expect(gatesOf(shipped, next).map((g) => g.label)).toEqual(["A11y audit", "Smoke test"]);
    expect(gateLabels(next).get("smoke")).toBe("Smoke test");
  });

  it("makes a new gate's id from its label, unique among the gates it knows", () => {
    expect(newGateId("Smoke test in staging!", [])).toBe("smoke_test_in_staging");
    expect(newGateId("Smoke test", ["smoke_test"])).toBe("smoke_test_2");
    expect(newGateId("SRE review", [])).toBe("sre_review_2");
    expect(newGateId("!!!", [])).toBe("gate");
  });

  it("asks for a gate name, and won't take one already on the list", () => {
    expect(validateGate({ label: " ", description: "" })).toEqual({
      ok: false,
      errors: { label: "Name the gate, e.g. Smoke test in staging." },
    });
    expect(validateGate({ label: "sre review", description: "" }, ["SRE review"]).ok).toBe(false);
    expect(validateGate({ label: "Smoke", description: " Runs " })).toEqual({
      ok: true,
      values: { label: "Smoke", description: "Runs" },
    });
  });
});

/* ── Form, verdict, analysis, export ────────────────────────────────── */

describe("the release form", () => {
  it("needs a name and a planned day instead of defaulting to today", () => {
    expect(validateRelease(EMPTY_RELEASE)).toEqual({
      ok: false,
      errors: {
        name: "Name the release, e.g. v3.4 Checkout redesign.",
        plannedDate: "Pick the day it is planned to ship.",
      },
    });
    expect(
      validateRelease({ ...EMPTY_RELEASE, name: "x".repeat(201), plannedDate: TODAY }).ok
    ).toBe(false);
  });

  it("takes a planned day in the past (a release logged late)", () => {
    expect(
      validateRelease({ ...EMPTY_RELEASE, name: " v3 \n hotfix ", plannedDate: on(-40) })
    ).toEqual({
      ok: true,
      values: { name: "v3 hotfix", plannedDate: on(-40) },
    });
  });

  it("asks to check a year nobody plans for, which a date box takes", () => {
    expect(validateRelease({ ...EMPTY_RELEASE, name: "v3", plannedDate: "0202-12-01" })).toEqual({
      ok: false,
      errors: { plannedDate: "Check the year." },
    });
  });

  it("leaves an unchanged release as it is, and clears an emptied description", () => {
    const r = release({ description: "Scope" });
    const same = { name: "v1", plannedDate: r.plannedDate, description: "Scope" };
    expect(applyRelease(r, same, TODAY)).toBe(r);
    const next = applyRelease(r, { name: "v1.1", plannedDate: r.plannedDate }, TODAY);
    expect(next).toMatchObject({ name: "v1.1", id: "r1" });
    expect(next.description).toBeUndefined();
  });
});

describe("the verdicts", () => {
  it("says whether a planned release is ready, and what's open", () => {
    const r = release({ name: "v3.4", plannedDate: on(3) });
    const results = gateResults(
      { ...r, gates: { ...allPassed, rollback_tested: false, sre_review: false } },
      undefined,
      {}
    );
    expect(releaseVerdict(r, results, TODAY)).toBe(
      "2 gates still open on v3.4, planned in 3 days: Rollback tested and SRE review."
    );
    const ready = gateResults({ ...r, gates: allPassed }, undefined, {});
    expect(releaseVerdict(r, ready, TODAY)).toBe("v3.4 is ready: all 9 gates pass.");
    expect(releaseVerdict({ ...r, plannedDate: on(-2) }, results, TODAY)).toContain(
      "planned 2 days ago"
    );
  });

  it("isn't ready while stories it ships aren't done, whatever the gates say", () => {
    const stories = Array.from({ length: 10 }, (_, i) => ({
      id: `s${i + 1}`,
      title: `Story ${i + 1}`,
      status: i < 8 ? ("done" as const) : ("in_progress" as const),
    }));
    const r = release({ name: "v3.4", plannedDate: on(1), storyIds: stories.map((s) => s.id) });
    const ready = gateResults({ ...r, gates: allPassed }, undefined, {});
    // It said "v3.4 is ready: all 9 gates pass.", word for word as with all ten done.
    expect(releaseVerdict(r, ready, TODAY, stories)).toBe(
      "v3.4 isn't ready: 2 of its 10 stories aren't done: “Story 9” and “Story 10”. Every gate passes."
    );
    const done = stories.map((s) => ({ ...s, status: "done" as const }));
    expect(releaseVerdict(r, ready, TODAY, done)).toBe("v3.4 is ready: all 9 gates pass.");
    // A linked story deleted since doesn't hold it up; one with no links reads as before.
    expect(releaseVerdict(r, ready, TODAY, done.slice(0, 8))).toBe(
      "v3.4 is ready: all 9 gates pass."
    );
    expect(releaseVerdict({ ...r, storyIds: undefined }, ready, TODAY, stories)).toBe(
      "v3.4 is ready: all 9 gates pass."
    );
  });

  it("names the unfinished stories after the open gates, and says when none is done", () => {
    const stories = [
      { id: "a", title: "Login", status: "todo" as const },
      { id: "b", title: "Search", status: "in_progress" as const },
    ];
    const r = release({ name: "v3.4", plannedDate: on(3), storyIds: ["a", "b"] });
    const one = gateResults({ ...r, gates: { ...allPassed, sre_review: false } }, undefined, {});
    expect(releaseVerdict(r, one, TODAY, stories)).toBe(
      "1 gate still open on v3.4, planned in 3 days: SRE review. None of its 2 stories is done yet."
    );
  });

  it("says how a release went out", () => {
    const r = release({
      status: "rolled_back",
      shippedDate: on(-3),
      plannedDate: on(-3),
      rolledBackAt: on(-2),
    });
    const results = gateResults({ ...r, gates: allPassed }, undefined, {});
    expect(releaseVerdict(r, results, TODAY)).toMatch(
      /^v1 shipped .+ \(on time\) with every gate passed, and was rolled back .+\.$/
    );
  });

  it("waits for enough ships before quoting a rate", () => {
    const one: ReleaseReadiness = {
      id: RELEASE_DOC_ID,
      releases: [
        release({ id: "a", status: "shipped", shippedDate: on(-1), plannedDate: on(-1) }),
        release({ id: "b", name: "v2" }),
      ],
    };
    const stats = releaseStats(one);
    const next = nextRelease(one.releases)!;
    expect(next.id).toBe("b");
    expect(
      overallVerdict({
        releases: one.releases,
        stats,
        labelOf: (id) => id,
        next: "v2 is ready: all 9 gates pass.",
      })
    ).toBe(
      "v2 is ready: all 9 gates pass. 1 ship so far: 2 more to see how often releases go out on time."
    );
    expect(overallVerdict({ releases: [], stats, labelOf: (id) => id })).toBe("No releases yet.");
  });

  it("quotes the on-time rate, rollbacks and the most-skipped gate over every ship", () => {
    const ex = buildExample(TODAY);
    const labels = gateLabels(ex.doc);
    expect(
      overallVerdict({
        releases: ex.doc.releases,
        stats: releaseStats(ex.doc),
        labelOf: (id) => labels.get(id) ?? id,
      })
    ).toBe("3 of 5 ships were on time; 2 were rolled back; Rollback tested is skipped most.");
  });

  it("names every gate that ties for the most skipped, and one ship was on time", () => {
    const stats = (skips: Record<string, number>) => ({
      ...releaseStats(buildExample(TODAY).doc),
      onTime: 1,
      rolledBack: 0,
      skippedByGate: Object.entries(skips).map(([gateId, skipped]) => ({ gateId, skipped, of: 5 })),
    });
    const say = (skips: Record<string, number>) =>
      overallVerdict({ releases: [release()], stats: stats(skips), labelOf: (id) => id });
    const start = "1 of 5 ships was on time; none was rolled back; ";
    expect(say({ A: 3, B: 2 })).toBe(`${start}A is skipped most.`);
    expect(say({ A: 3, B: 3, C: 1 })).toBe(`${start}A and B are skipped most.`);
    expect(say({ A: 3, B: 3, C: 3, D: 3, E: 0 })).toBe(`${start}4 gates tie as the most skipped.`);
    expect(say({ A: 0, B: 0 })).toBe(`${start}no gate was skipped.`);
  });
});

describe("the charts' data", () => {
  it("names each gate's skips, most skipped first", () => {
    const ex = buildExample(TODAY);
    const labels = gateLabels(ex.doc);
    const rows = skippedRows(releaseStats(ex.doc), (id) => labels.get(id) ?? id);
    expect(rows[0]).toEqual({
      gateId: "rollback_tested",
      label: "Rollback tested",
      skipped: 3,
      of: 5,
    });
    const text = skippedChartText(rows);
    expect(text.summary).toMatch(
      /^Rollback tested was open at 3 of 5 ships; \d+ other gates were skipped at least once\.$/
    );
    expect(text.table.columns).toEqual(["Gate", "Open at ship", "Ships it applied to"]);
  });

  it("keeps the p-chart and the trend behind their minimum samples", () => {
    const ships = (n: number): ReleaseReadiness => ({
      id: RELEASE_DOC_ID,
      releases: Array.from({ length: n }, (_, i) =>
        release({
          id: `r${i}`,
          status: "shipped",
          shippedDate: on(-n + i),
          plannedDate: on(-n + i),
          gates: allPassed,
          gatesOpenAtShip: i % 3,
        })
      ),
    });
    expect(passControl(passSeries(shipEvents(ships(7))))).toBeNull();
    expect(passControl(passSeries(shipEvents(ships(8))))).not.toBeNull();
    expect(passTrend(passSeries(shipEvents(ships(5))))).toBeNull();
    expect(passTrend(passSeries(shipEvents(ships(6))))).not.toBeNull();
    // At most the latest 20 ships.
    expect(passSeries(shipEvents(ships(25)))).toHaveLength(20);
  });
});

describe("the Markdown export", () => {
  it("has the verdict, every release with its open gates by name, and the gate list", () => {
    const ex = buildExample(TODAY);
    const rows = ex.doc.releases.map((r) => ({
      release: r,
      results: gateResults(r, ex.doc, releaseChecks(r, ex.flags, ex.dod, TODAY)),
    }));
    const stats = releaseStats(ex.doc);
    const labels = gateLabels(ex.doc);
    const md = toMarkdown({
      today: TODAY,
      verdict: "VERDICT",
      releases: rows,
      stats,
      skipped: skippedRows(stats, (id) => labels.get(id) ?? id),
      gates: teamGates(ex.doc),
    });
    expect(md).toContain("**VERDICT**");
    expect(md).toContain("- Went out: 5 (2 rolled back)");
    expect(md).toContain("- On time: 60% (3 of 5)");
    expect(md).toMatch(
      /\| v3\.4 Checkout redesign \| Planning \| .+ \| — \| — \| 9 \/ 11 \| Rollback tested, SRE review \|/
    );
    expect(md).toContain("## Earlier ships of reopened releases");
    expect(md).toContain("11. Definition of Done met — Every required criterion");
    expect(md).toContain("(checked from the Feature Flag Tracker)");
  });

  it("says so when there's nothing to export", () => {
    const md = toMarkdown({
      today: TODAY,
      verdict: "",
      releases: [],
      stats: releaseStats(undefined),
      skipped: [],
      gates: [],
    });
    expect(md).toMatch(/No releases yet\.\n$/);
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

describe("the page", () => {
  it("never calls the browser's confirm()", () => {
    const dir = path.resolve(__dirname, "../../src/app/(tools)/release-readiness");
    for (const name of readdirSync(dir)) {
      // Comments stripped, so a note about confirm() isn't a call.
      const code = readFileSync(path.join(dir, name), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
      expect(code, name).not.toMatch(/(?<![\w.])(?:window\.)?confirm\s*\(/);
    }
  });

  it("adds nothing until the release has a name and a planned day", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add release" }));
    expect(screen.getByText("Name the release, e.g. v3.4 Checkout redesign.")).toBeInTheDocument();
    expect(screen.getByText("Pick the day it is planned to ship.")).toBeInTheDocument();
    expect(releases()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "v4.0 Search" } });
    fireEvent.change(screen.getByLabelText(/^Planned date/), { target: { value: on(-1) } });
    fireEvent.click(screen.getByRole("button", { name: "Add release" }));
    expect(releases()).toEqual([
      expect.objectContaining({
        name: "v4.0 Search",
        plannedDate: on(-1),
        status: "planning",
        gates: {},
      }),
    ]);
    expect(card("v4.0 Search")).toBeInTheDocument();
  });

  it("names the stories that aren't done on the card and in the Ship dialog, and still ships", () => {
    useWorkspaceStore.setState({
      stories: [
        { id: "a", title: "Login", status: "done" },
        { id: "b", title: "Search", status: "in_progress" },
      ],
    });
    seed({ releases: [release({ gates: allPassed, storyIds: ["a", "b"] })] });
    renderPage();
    expect(card("v1")).toHaveTextContent(
      "v1 isn't ready: 1 of its 2 stories isn't done: “Search”. Every gate passes."
    );
    fireEvent.click(within(card("v1")).getByRole("button", { name: "Ship v1" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "Every gate passes, but 1 of its 2 stories isn't done: “Search”."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Ship v1 anyway" }));
    expect(releases()[0].status).toBe("shipped");
    useWorkspaceStore.setState({ stories: [] });
  });

  it("counts the stories done in the exports and the prompt, where a go/no-go is decided", () => {
    useWorkspaceStore.setState({
      stories: Array.from({ length: 10 }, (_, i) => ({
        id: `s${i}`,
        title: `Story ${i}`,
        status: i < 8 ? ("done" as const) : ("in_progress" as const),
      })),
    });
    seed({
      releases: [
        release({
          name: "v3.4",
          gates: allPassed,
          storyIds: Array.from({ length: 10 }, (_, i) => `s${i}`),
        }),
        release({ id: "r2", name: "v3.5" }),
      ],
    });
    renderPage();
    // Each showed "9 / 9" gates and nothing of the two stories in progress.
    const row = given.markdown.split("\n").find((l) => l.startsWith("| v3.4 "));
    expect(given.markdown).toContain("| Rolled back | Stories | Gates passed |");
    expect(row).toContain("| 8 of 10 done | 9 / 9 |");
    expect(given.markdown.split("\n").find((l) => l.startsWith("| v3.5 "))).toContain(
      "| — | — | — | 0 / 9 |"
    );
    expect(given.prompts[0].prompt).toMatch(/\| v3\.4 \|.*\| 8 of 10 done \| 9 \/ 9 \|/);
    const column = given.csv!.headers.indexOf("Stories");
    expect(given.csv!.rows.map((r) => r[column])).toEqual(["8 of 10 done", ""]);
    useWorkspaceStore.setState({ stories: [] });
  });

  it("asks at Ship whether it's an unplanned fix, and marks the release it fixed", () => {
    seed({
      releases: [
        release({ id: "r2", name: "v1.1", plannedDate: TODAY, gates: allPassed }),
        release({ status: "shipped", shippedDate: on(-3), plannedDate: on(-3), gates: allPassed }),
      ],
    });
    renderPage();
    const open = () => {
      fireEvent.click(within(card("v1.1")).getByRole("button", { name: "Ship v1.1" }));
      return within(screen.getByRole("dialog"));
    };
    const pick = (dialog: ReturnType<typeof open>) =>
      dialog.getByRole("combobox", { name: "Unplanned fix for an earlier release?" });
    let dialog = open();
    expect(
      within(pick(dialog))
        .getAllByRole("option")
        .map((o) => o.textContent)
    ).toEqual(["No", `Yes, for v1 (${dayLabel(on(-3))})`]);
    // A pick left behind by Cancel isn't there the next time.
    fireEvent.change(pick(dialog), { target: { value: "r1" } });
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    dialog = open();
    expect(pick(dialog)).toHaveValue("");
    fireEvent.change(pick(dialog), { target: { value: "r1" } });
    fireEvent.click(dialog.getByRole("button", { name: "Ship v1.1" }));

    expect(releases().find((r) => r.id === "r2")).toMatchObject({ status: "shipped", fixes: "r1" });
    expect(card("v1.1")).toHaveTextContent(`Unplanned fix for:v1 (${dayLabel(on(-3))})`);
    expect(card("v1")).toHaveTextContent(/Needed a hotfix:v1\.1/);
    expect(screen.getByText("incl. 1 needed a hotfix")).toBeInTheDocument();
  });

  it("offers only releases that were out on the day picked", () => {
    seed({
      releases: [
        release({ id: "r2", name: "v4.9", plannedDate: TODAY, gates: allPassed }),
        release({ id: "r5", name: "v5.0", status: "shipped", shippedDate: on(-3) }),
        // Out on two days: a fix can be for the first of them.
        release({
          id: "r3",
          name: "v3",
          status: "shipped",
          shippedDate: on(-2),
          previousShips: [{ shippedDate: on(-20), plannedDate: on(-20), rolledBackAt: on(-19) }],
        }),
      ],
    });
    renderPage();
    fireEvent.click(within(card("v4.9")).getByRole("button", { name: "Ship v4.9" }));
    const dialog = within(screen.getByRole("dialog"));
    const day = (value: string) =>
      fireEvent.change(dialog.getByLabelText(/^Shipped on/), { target: { value } });
    const field = () =>
      dialog.queryByRole("combobox", { name: "Unplanned fix for an earlier release?" });
    const offered = () =>
      within(field()!)
        .getAllByRole("option")
        .map((o) => (o as HTMLOptionElement).value);
    expect(offered()).toEqual(["", "r3", "r5"]);
    fireEvent.change(field()!, { target: { value: "r5" } });
    // Out before v5.0 was: it can't have been a fix for it (the agent refuses it too).
    day(on(-10));
    expect(offered()).toEqual(["", "r3"]);
    expect(field()).toHaveValue("");
    day(on(-30));
    expect(field()).toBeNull();
    day(on(-3));
    expect(field()).toHaveValue("r5");
    day(on(-10));
    fireEvent.click(dialog.getByRole("button", { name: "Ship v4.9" }));
    expect(releases().find((r) => r.id === "r2")).toMatchObject({ shippedDate: on(-10) });
    expect(releases().find((r) => r.id === "r2")).not.toHaveProperty("fixes");

    // One saved that way before isn't offered again, nor dropped unseen.
    act(() =>
      seed({
        releases: [
          release({ id: "r2", name: "v4.9", status: "shipped", shippedDate: on(-10), fixes: "r5" }),
          release({ id: "r5", name: "v5.0", status: "shipped", shippedDate: on(-3) }),
        ],
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit v4.9" }));
    const edit = screen.getByRole("combobox", { name: "Unplanned fix for an earlier release?" });
    expect(edit).toHaveValue("r5");
    expect(within(edit).getAllByRole("option").at(-1)).toHaveTextContent(
      `Yes, for v5.0 (${dayLabel(on(-3))}), which went out later`
    );
  });

  it("marks one that already went out in its editor, and doesn't ask while it's planned", () => {
    seed({
      releases: [
        release({ id: "r3", name: "v2", plannedDate: on(9) }),
        release({ id: "r2", name: "v1.1", status: "shipped", shippedDate: on(-2) }),
        release({ status: "shipped", shippedDate: on(-3), plannedDate: on(-3) }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit v2" }));
    const label = "Unplanned fix for an earlier release?";
    expect(screen.queryByRole("combobox", { name: label })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit v1.1" }));
    fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: "r1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(releases().find((r) => r.id === "r2")?.fixes).toBe("r1");
    fireEvent.click(screen.getByRole("button", { name: "Edit v1.1" }));
    fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(releases().find((r) => r.id === "r2")).not.toHaveProperty("fixes");
  });

  it("says when a planned date moved, and gives both on-time figures without a colour", () => {
    const moved = (id: string) =>
      release({
        id,
        name: id,
        status: "shipped",
        shippedDate: on(-1),
        plannedDate: on(-1),
        gates: allPassed,
        plans: [
          { date: on(-22), on: on(-50) },
          { date: on(-1), on: on(-23) },
        ],
      });
    seed({ releases: ["a", "b", "c"].map(moved) });
    renderPage();
    expect(screen.getByText("by the last date planned; 0 of 3 by the first")).toBeInTheDocument();
    expect(screen.getByText("100%")).not.toHaveClass("text-success");
    expect(card("a")).toHaveTextContent(`first ${dayLabel(on(-22))}, moved once`);
    expect(
      screen.getByText(/The date moved on all 3: by the first one planned, 0 of 3 were on time/)
    ).toBeInTheDocument();
  });

  it("ships through a dated dialog listing the open gates, rejects a future day, and freezes the gates", () => {
    seed({ releases: [release({ gates: { a11y_audit: true } })] });
    renderPage();
    fireEvent.click(within(card("v1")).getByRole("button", { name: "Ship v1" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Still open")).toBeInTheDocument();
    expect(within(dialog).getByText("Rollback tested")).toBeInTheDocument();
    // Cancel has focus, so Enter alone doesn't ship.
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
    const day = within(dialog).getByLabelText(/^Shipped on/);
    expect(day).toHaveValue(TODAY);

    fireEvent.change(day, { target: { value: on(1) } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ship with 8 gates open" }));
    expect(within(dialog).getByText("It can't ship in the future.")).toBeInTheDocument();
    expect(releases()[0].status).toBe("planning");

    fireEvent.change(day, { target: { value: on(-2) } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ship with 8 gates open" }));
    expect(releases()[0]).toMatchObject({
      status: "shipped",
      shippedDate: on(-2),
      gateIds: RELEASE_GATE_IDS,
      gatesOpenAtShip: 8,
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Shipped: the gates read as frozen, and Undo puts it back in planning.
    expect(within(card("v1")).queryByRole("checkbox")).not.toBeInTheDocument();
    undo("Shipped “v1”");
    expect(releases()[0]).toMatchObject({ status: "planning" });
    expect(releases()[0].shippedDate).toBeUndefined();
  });

  it("checks Feature flag ready from the linked flags, and leaves it to a tick without them", () => {
    seed({ releases: [release()] }, [flag()]);
    const { unmount } = renderPage();
    const ff = within(card("v1")).getByRole("checkbox", { name: "Feature flag ready" });
    expect(ff).toBeChecked();
    expect(ff).toBeDisabled();
    expect(
      within(card("v1")).getByText(/Checked from the Feature Flag Tracker: checkout_v2 is ready/)
    ).toBeInTheDocument();
    expect(within(card("v1")).getByText(/Ships behind/)).toBeInTheDocument();
    unmount();

    seed({ releases: [release()] }, []);
    renderPage();
    const manual = within(card("v1")).getByRole("checkbox", { name: "Feature flag ready" });
    expect(manual).not.toBeChecked();
    expect(manual).toBeEnabled();
    fireEvent.click(manual);
    expect(releases()[0].gates.feature_flag_ready).toBe(true);
  });

  it("checks the DoD gate from the DoD Builder's checklist", () => {
    window.localStorage.setItem(
      DOD_KEY,
      JSON.stringify({
        items: [{ id: "a", label: "Reviewed", category: "code", required: true, done: false }],
        history: [],
      })
    );
    seed({ releases: [release()], gates: [DOD_GATE] });
    renderPage();
    const dod = within(card("v1")).getByRole("checkbox", { name: "Definition of Done met" });
    expect(dod).not.toBeChecked();
    expect(dod).toBeDisabled();
    expect(within(card("v1")).getByText(/Not ticked: Reviewed/)).toBeInTheDocument();
  });

  it("leaves the DoD gate to its tick when the DoD has no team-level ticks and no stories are linked", () => {
    window.localStorage.setItem(
      DOD_KEY,
      JSON.stringify({
        items: [{ id: "a", label: "Reviewed", category: "code", required: true }],
        history: [],
      })
    );
    seed({ releases: [release()], gates: [DOD_GATE] });
    renderPage();
    const dod = within(card("v1")).getByRole("checkbox", { name: "Definition of Done met" });
    expect(dod).toBeEnabled();
    expect(within(card("v1")).getByText(/Link the release's stories/)).toBeInTheDocument();
    fireEvent.click(dod);
    expect(releases()[0].gates.dod_met).toBe(true);
  });

  it("rolls back on a day, and a reopened release keeps its ship in the stats", () => {
    seed({
      releases: [
        release({
          id: "s",
          name: "v2",
          status: "shipped",
          plannedDate: on(-5),
          shippedDate: on(-6),
          gates: allPassed,
          gateIds: [...RELEASE_GATE_IDS],
          gatesOpenAtShip: 0,
        }),
      ],
    });
    renderPage();
    fireEvent.click(within(card("v2")).getByRole("button", { name: "Mark v2 rolled back" }));
    const dialog = screen.getByRole("dialog");
    const day = within(dialog).getByLabelText(/^Rolled back on/);
    fireEvent.change(day, { target: { value: on(-7) } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark rolled back" }));
    expect(
      within(dialog).getByText("It can't be rolled back before it shipped.")
    ).toBeInTheDocument();
    fireEvent.change(day, { target: { value: on(-4) } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark rolled back" }));
    expect(releases()[0]).toMatchObject({ status: "rolled_back", rolledBackAt: on(-4) });

    fireEvent.click(within(card("v2")).getByRole("button", { name: "Reopen v2 for planning" }));
    expect(releases()[0].status).toBe("planning");
    expect(releases()[0].previousShips).toEqual([
      expect.objectContaining({ shippedDate: on(-6), rolledBackAt: on(-4), gatesOpenAtShip: 0 }),
    ]);
    // Still one ship, on time, rolled back.
    expect(releaseStats(doc())).toMatchObject({ shipped: 1, onTime: 1, rolledBack: 1 });
    expect(screen.getByText("Went out").closest("div")?.parentElement).toHaveTextContent("1");
  });

  it("edits a release in place, keeping its id", () => {
    seed({ releases: [release()] });
    renderPage();
    fireEvent.click(within(card("v1")).getByRole("button", { name: "Edit v1" }));
    const name = within(screen.getByRole("group", { name: "Edit v1" })).getByLabelText(/^Name/);
    fireEvent.change(name, { target: { value: "v1.1 Hotfix" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(releases()).toEqual([expect.objectContaining({ id: "r1", name: "v1.1 Hotfix" })]);
    expect(card("v1.1 Hotfix")).toBeInTheDocument();
  });

  it("an edit keeps what another tab changed while the form was open", () => {
    seed({ releases: [release()] });
    renderPage();
    fireEvent.click(within(card("v1")).getByRole("button", { name: "Edit v1" }));
    const form = within(screen.getByRole("group", { name: "Edit v1" }));
    fireEvent.change(form.getByLabelText(/^Description/), { target: { value: "Scope" } });
    act(() => seed({ releases: [release({ plannedDate: on(9) })] }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(releases()[0]).toMatchObject({ plannedDate: on(9), description: "Scope" });
  });

  it("deletes with Undo, back in its place with its id (a premortem link resolves again)", () => {
    seed({
      releases: [
        release({ id: "a", name: "A" }),
        release({ id: "b", name: "B" }),
        release({ id: "c", name: "C" }),
      ],
    });
    renderPage();
    fireEvent.click(within(card("B")).getByRole("button", { name: "Delete B" }));
    expect(releases().map((r) => r.id)).toEqual(["a", "c"]);
    undo("Deleted “B”");
    expect(releases().map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("adds a custom gate to releases being planned, and archiving it leaves shipped ones as they were", () => {
    seed({
      releases: [
        release({ id: "p", name: "Next" }),
        release({
          id: "s",
          name: "Old",
          status: "shipped",
          shippedDate: on(-3),
          plannedDate: on(-3),
          gates: {},
        }),
      ],
    });
    renderPage();
    fireEvent.change(screen.getByLabelText(/^New gate/), { target: { value: "Smoke test" } });
    fireEvent.click(screen.getByRole("button", { name: "Add gate" }));
    expect(teamGates(doc()).map((g) => g.label)).toContain("Smoke test");
    expect(within(card("Next")).getByRole("checkbox", { name: "Smoke test" })).toBeInTheDocument();
    // The old ship read the built-ins (no frozen ids): it doesn't gain the new gate.
    expect(within(card("Old")).queryByText("Smoke test")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Archive Smoke test" }));
    expect(
      within(card("Next")).queryByRole("checkbox", { name: "Smoke test" })
    ).not.toBeInTheDocument();
    expect(storedGates(doc()).find((g) => g.id === "smoke_test")?.archived).toBe(true);
    undo("Archived “Smoke test”");
    expect(within(card("Next")).getByRole("checkbox", { name: "Smoke test" })).toBeInTheDocument();
  });

  it("offers the Definition of Done gate", () => {
    seed({ releases: [release()] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add the Definition of Done gate" }));
    expect(teamGates(doc()).map((g) => g.id)).toContain("dod_met");
    expect(
      screen.queryByRole("button", { name: "Add the Definition of Done gate" })
    ).not.toBeInTheDocument();
  });

  it("shows the example without writing it to the workspace, and clears it", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(card("v3.4 Checkout redesign")).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(ws().releaseReadinesses).toEqual([]);
    // Edits stay in the example too.
    fireEvent.click(
      within(card("v3.5 Loyalty points")).getByRole("button", {
        name: "Delete v3.5 Loyalty points",
      })
    );
    expect(ws().releaseReadinesses).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(screen.queryByText(/Example data\./)).not.toBeInTheDocument();
    expect(screen.getByText(/No releases yet/)).toBeInTheDocument();
  });

  it("quotes % on time and the average gates open only from three ships, and says so", () => {
    seed({ releases: [release({ status: "shipped", shippedDate: on(-1), plannedDate: on(-1) })] });
    renderPage();
    // Both KPIs: "% on time" and "Avg gates open at ship".
    expect(screen.getAllByText("shows after 3 ships (1 so far)")).toHaveLength(2);
  });

  it("reads legacy data: a shipped release with no frozen gates, and boolean-only gate maps", () => {
    seed({
      releases: [
        release({
          id: "old",
          name: "Old",
          status: "shipped",
          shippedDate: on(-30),
          plannedDate: on(-31),
          gates: { ...allPassed, sre_review: false },
        }),
      ],
    });
    renderPage();
    expect(within(card("Old")).getByText(/8 \/ 9 gates/)).toBeInTheDocument();
    expect(within(card("Old")).getByText(/read against the built-in gates/)).toBeInTheDocument();
  });
});

/* ── The agent ──────────────────────────────────────────────────────── */

describe("tool.release_readiness, the same numbers as the page", () => {
  it("lists the example's stats as releaseStats computes them, with per-release gate results", async () => {
    const ex = buildExample(TODAY);
    useWorkspaceStore.setState({ releaseReadinesses: [ex.doc], featureFlags: ex.flags });
    window.localStorage.setItem(DOD_KEY, JSON.stringify(ex.dod));
    const state = await run<{
      stats: Omit<ReturnType<typeof releaseStats>, "skippedByGate"> & {
        ratesQuotable: boolean;
        skippedByGate: { gateId: string; label: string }[];
      };
      gates: { id: string }[];
      releases: { id: string; gatesPassed: number; gatesTotal: number; openGates: string[] }[];
    }>("list_state", {});
    const stats = releaseStats(ex.doc);
    expect(state.stats).toMatchObject({
      shipped: stats.shipped,
      onTime: stats.onTime,
      pct: stats.pct,
      rolledBack: stats.rolledBack,
      avgGatesOpen: stats.avgGatesOpen,
      ratesQuotable: true,
    });
    expect(state.stats.skippedByGate.map((g) => g.label)[0]).toBe("Rollback tested");
    expect(state.gates.map((g) => g.id)).toEqual(teamGates(ex.doc).map((g) => g.id));
    // The page's count for each release.
    for (const r of ex.doc.releases) {
      const results = gateResults(r, ex.doc, releaseChecks(r, ex.flags, ex.dod, TODAY));
      const row = state.releases.find((x) => x.id === r.id)!;
      expect(row.gatesPassed).toBe(results.filter((g) => g.passed).length);
      expect(row.gatesTotal).toBe(results.length);
    }
    expect(state.releases.find((x) => x.id === ex.doc.releases[1].id)?.openGates).toEqual([
      "Rollback tested",
      "SRE review",
    ]);
  });
});

/* ── Review fixes ───────────────────────────────────────────────────── */

describe("each ship judged against the plan it went out against", () => {
  it("keeps an earlier late ship late after the reopened release is re-planned", () => {
    // Planned 20 days ago, shipped 16 days ago (late), rolled back, reopened.
    const first = shipRelease(release({ plannedDate: on(-20) }), undefined, {}, on(-16));
    const reopened = reopenRelease(rollBackRelease(first, on(-15)));
    expect(reopened.previousShips?.[0]).toMatchObject({ plannedDate: on(-20) });
    // Re-planned for the next try, and shipped by the new plan.
    const replanned = applyRelease(reopened, { name: "v1", plannedDate: on(-2) }, on(-14));
    const second = shipRelease(replanned, undefined, {}, on(-3));
    const d: ReleaseReadiness = { id: RELEASE_DOC_ID, releases: [second] };
    expect(releaseStats(d)).toMatchObject({ shipped: 2, onTime: 1, rolledBack: 1, moved: 0 });
    expect(shipEvents(d).map((e) => e.plannedDate)).toEqual([on(-20), on(-2)]);
  });

  it("reads a ship kept before plans were by the current plan", () => {
    const d: ReleaseReadiness = {
      id: RELEASE_DOC_ID,
      releases: [
        release({
          plannedDate: on(-10),
          previousShips: [{ shippedDate: on(-12), gates: {} }],
        }),
      ],
    };
    expect(releaseStats(d)).toMatchObject({ shipped: 1, onTime: 1 });
  });

  it("gives the agent the same on-time count as the page", async () => {
    const first = shipRelease(release({ plannedDate: on(-20) }), undefined, {}, on(-16));
    const reopened = reopenRelease(rollBackRelease(first, on(-15)));
    const d: ReleaseReadiness = {
      id: RELEASE_DOC_ID,
      releases: [
        shipRelease({ ...reopened, plannedDate: on(-2) }, undefined, {}, on(-3)),
        release({
          id: "b",
          name: "v2",
          status: "shipped",
          shippedDate: on(-1),
          plannedDate: on(-1),
        }),
      ],
    };
    seed(d);
    const state = await run<{
      stats: { shipped: number; onTime: number };
      releases: { id: string; previousShips: { plannedDate: string }[] }[];
    }>("list_state", {});
    expect(state.stats).toMatchObject({ shipped: 3, onTime: 2 });
    expect(state.stats.onTime).toBe(releaseStats(d).onTime);
    expect(state.releases.find((r) => r.id === "r1")?.previousShips[0].plannedDate).toBe(on(-20));
  });
});

describe("reopening a release", () => {
  it("carries the manual ticks over, and checks the auto gates again", () => {
    const checks = releaseChecks(release(), [flag()], null, TODAY);
    const shipped = shipRelease(
      release({ gates: { a11y_audit: true } }),
      undefined,
      checks,
      on(-2)
    );
    expect(shipped.gates).toMatchObject({ a11y_audit: true, feature_flag_ready: true });
    const reopened = reopenRelease(rollBackRelease(shipped, on(-1)));
    expect(reopened.gates.a11y_audit).toBe(true);
    expect(reopened.gates).not.toHaveProperty("feature_flag_ready");
    // The kept ship still has what it shipped with.
    expect(reopened.previousShips?.[0].gates).toMatchObject({ feature_flag_ready: true });
    // No flags linked any more: the gate waits for a tick of this round.
    const now = gateResults(reopened, undefined, releaseChecks(reopened, [], null, TODAY));
    expect(now.find((g) => g.id === "feature_flag_ready")).toMatchObject({
      passed: false,
      locked: false,
    });
    // The team's own auto gate is cleared too.
    const d = { gates: [...BUILT_IN_GATES, DOD_GATE] };
    const withDod = shipRelease(release({ gates: { dod_met: true } }), d, {}, on(-2));
    expect(reopenRelease(rollBackRelease(withDod, on(-1)), d).gates.dod_met).toBeUndefined();
  });

  it("is refused to an agent for a release that shipped and stayed out, as on the page", async () => {
    seed({
      releases: [release({ status: "shipped", shippedDate: on(-1), plannedDate: on(-1) })],
    });
    expect(await run("set_status", { releaseId: "r1", status: "planning" })).toMatchObject({
      updated: false,
      reason: expect.stringMatching(/^Only a rolled-back release reopens/),
    });
    renderPage();
    expect(
      within(card("v1")).queryByRole("button", { name: "Reopen v1 for planning" })
    ).not.toBeInTheDocument();
  });
});

describe("the flag gate on the page and for the agent", () => {
  it("reads the flags as the tracker and the agent do, old statuses included", async () => {
    // A row in the old tracker's shape: "deprecated" is retired.
    const raw = {
      id: "f1",
      name: "old_flag",
      status: "deprecated",
      purpose: "rollout",
      createdAt: on(-50),
      owner: "Priya",
      removeBy: on(10),
      releaseId: "r1",
    } as unknown as FeatureFlag;
    seed({ releases: [release()] }, [raw]);
    renderPage();
    const ff = within(card("v1")).getByRole("checkbox", { name: "Feature flag ready" });
    expect(ff).toBeEnabled();
    expect(
      within(card("v1")).getByText(/The one linked flag is retired: tick it by hand/)
    ).toBeInTheDocument();
    const state = await run<{
      releases: { gates: { id: string; check?: { passed: boolean | null } }[] }[];
    }>("list_state", {});
    expect(
      state.releases[0].gates.find((g) => g.id === "feature_flag_ready")?.check?.passed
    ).toBeNull();
  });

  it("describes Feature flag ready as what its check does", () => {
    seed({ releases: [release()] });
    renderPage();
    expect(within(card("v1")).getByText(FLAGS_GATE_DESCRIPTION)).toBeInTheDocument();
    expect(screen.queryByText("Kill switch in place")).not.toBeInTheDocument();
    // A team list saved with the old text reads the new one; the team's own words are kept.
    const old = storedGates({
      gates: [
        {
          id: "feature_flag_ready",
          label: "Feature flag ready",
          description: "Kill switch in place",
          auto: "flags",
        },
        { id: "flags_2", label: "Flags", description: "Our own words", auto: "flags" },
      ],
    });
    expect(old.map((g) => g.description)).toEqual([FLAGS_GATE_DESCRIPTION, "Our own words"]);
  });

  it("ticks a gate from anywhere on its tile, not only the box", () => {
    seed({ releases: [release()] });
    renderPage();
    fireEvent.click(within(card("v1")).getByText("A11y audit"));
    expect(releases()[0].gates.a11y_audit).toBe(true);
    fireEvent.click(within(card("v1")).getByText("WCAG checks pass on changed UI"));
    expect(releases()[0].gates.a11y_audit).toBe(false);
  });
});

describe("today on a page left open", () => {
  it("moves on past midnight, so Ship opens on the real today", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date());
      seed({ releases: [release()] });
      renderPage();
      vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(todayIso()).toBe(on(1));
      fireEvent.click(within(card("v1")).getByRole("button", { name: "Ship v1" }));
      expect(within(screen.getByRole("dialog")).getByLabelText(/^Shipped on/)).toHaveValue(on(1));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the Markdown export, quoted as the page quotes", () => {
  it("waits for three ships before the average gates open, and dates with the year", () => {
    const r = release({
      status: "shipped",
      shippedDate: on(-1),
      plannedDate: on(-2),
      gatesOpenAtShip: 2,
    });
    const d: ReleaseReadiness = { id: RELEASE_DOC_ID, releases: [r] };
    const md = toMarkdown({
      today: TODAY,
      verdict: "",
      releases: [{ release: r, results: gateResults(r, d, {}) }],
      stats: releaseStats(d),
      skipped: [],
      gates: teamGates(d),
    });
    expect(md).toContain("- Average gates open at ship: — (shows after 3 ships)");
    expect(md).toContain(`| ${dayLabel(on(-2), true)} | ${dayLabel(on(-1), true)} |`);
  });
});

describe("the gate list, by keyboard", () => {
  const gateList = () => screen.getByRole("list", { name: "Gates, in order" });
  const gateButton = (name: string) => within(gateList()).getByRole("button", { name });
  const three = [
    { id: "a", label: "Alpha" },
    { id: "b", label: "Beta" },
    { id: "c", label: "Gamma" },
  ];

  it("keeps focus on the gate being moved, and on its other button once it reaches an end", () => {
    seed({ releases: [], gates: three });
    renderPage();
    gateButton("Move Alpha down").focus();
    fireEvent.click(gateButton("Move Alpha down"));
    expect(teamGates(doc()).map((g) => g.id)).toEqual(["b", "a", "c"]);
    expect(document.activeElement).toBe(gateButton("Move Alpha down"));
    fireEvent.click(gateButton("Move Alpha down"));
    expect(teamGates(doc()).map((g) => g.id)).toEqual(["b", "c", "a"]);
    // At the bottom, Move down is disabled: focus is on Move up.
    expect(document.activeElement).toBe(gateButton("Move Alpha up"));
  });

  it("refuses a rename to another gate's name inline, and hands focus back to Rename", () => {
    seed({ releases: [], gates: three.slice(0, 2) });
    renderPage();
    fireEvent.click(gateButton("Rename Alpha"));
    const editor = within(screen.getByRole("group", { name: "Edit gate Alpha" }));
    fireEvent.change(editor.getByLabelText(/^Gate name/), { target: { value: " beta " } });
    fireEvent.click(editor.getByRole("button", { name: "Save" }));
    expect(editor.getByText("There is a gate with that name already.")).toBeInTheDocument();
    expect(teamGates(doc()).map((g) => g.label)).toEqual(["Alpha", "Beta"]);

    fireEvent.change(editor.getByLabelText(/^Gate name/), { target: { value: "Smoke test" } });
    fireEvent.click(editor.getByRole("button", { name: "Save" }));
    expect(teamGates(doc()).map((g) => g.label)).toEqual(["Smoke test", "Beta"]);
    expect(document.activeElement).toBe(gateButton("Rename Smoke test"));

    fireEvent.click(gateButton("Rename Beta"));
    fireEvent.keyDown(screen.getByLabelText(/^Gate name/), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Edit gate Beta" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(gateButton("Rename Beta"));
  });

  it("a rename only changes pending checks and leaves shipped evidence intact", () => {
    const gates = three.slice(0, 2);
    const draft = release({ gates: { a: true, b: true } });
    const shipped = shipRelease({ ...draft, id: "sent", name: "v0" }, { gates }, {}, on(-1));
    seed({ releases: [shipped, draft], gates });
    renderPage();
    fireEvent.click(gateButton("Rename Alpha"));
    const editor = within(screen.getByRole("group", { name: "Edit gate Alpha" }));
    fireEvent.change(editor.getByLabelText(/^Gate name/), { target: { value: "Translation" } });
    fireEvent.click(editor.getByRole("button", { name: "Save" }));
    expect(gateResults(releases()[0], doc(), {})[0]).toMatchObject({
      label: "Alpha",
      passed: true,
    });
    expect(gateResults(releases()[1], doc(), {})[0]).toMatchObject({
      label: "Translation",
      passed: false,
    });
    expect(releases()[1].gates.b).toBe(true);
  });

  it("a rename keeps the meaning another tab gave the gate meanwhile", () => {
    seed({ releases: [], gates: three });
    renderPage();
    fireEvent.click(gateButton("Rename Alpha"));
    const editor = within(screen.getByRole("group", { name: "Edit gate Alpha" }));
    fireEvent.change(editor.getByLabelText(/^Gate name/), { target: { value: "Smoke test" } });
    act(() =>
      seed({ releases: [], gates: [{ ...three[0], description: "Checkout passes" }, three[1]] })
    );
    fireEvent.click(editor.getByRole("button", { name: "Save" }));
    expect(teamGates(doc())[0]).toMatchObject({
      label: "Smoke test",
      description: "Checkout passes",
    });
  });

  it("passes focus to the next gate after an archive, and to the Add gate field after the last", () => {
    seed({ releases: [], gates: three.slice(0, 2) });
    renderPage();
    fireEvent.click(gateButton("Archive Alpha"));
    expect(document.activeElement).toBe(gateButton("Archive Beta"));
    fireEvent.click(gateButton("Archive Beta"));
    expect(document.activeElement).toBe(screen.getByLabelText(/^New gate/));
  });
});
