import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";

/**
 * The Onboarding Tracker, upgraded: an editable milestone template (marks
 * instead of names for the KPIs), backdated completion, a ramp curve that
 * counts each day only for the people who have reached it, averages from
 * three people, roster people (and the buddy), edits in place, Undo on
 * deletes and resets, an in-memory example, and a Markdown export. Old
 * saved people still load.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
// Recharts has nothing to measure in jsdom; the curve's text is tested directly.
vi.mock("@/app/(tools)/onboarding-tracker/charts", () => ({
  RampCurveChart: () => <div data-testid="ramp-chart" />,
}));

import { OnboardingTrackerClient } from "@/app/(tools)/onboarding-tracker/onboarding-tracker-client";
import { buildExample } from "@/app/(tools)/onboarding-tracker/example";
import {
  markStatText,
  onboardingCsvRows,
  onboardingToMarkdown,
  rampText,
} from "@/app/(tools)/onboarding-tracker/markdown";
import { validatePerson } from "@/app/(tools)/onboarding-tracker/person-form";
import { dayLabel } from "@/app/(tools)/onboarding-tracker/person-card";
import { validateTemplate, withMark } from "@/app/(tools)/onboarding-tracker/template-section";
import {
  BUILT_IN_TEMPLATES,
  STORAGE_KEY,
  TEMPLATES_KEY,
  markOf,
  milestoneStatus,
  milestonesFrom,
  normalizeOnboardees,
  normalizeTemplates,
  onboardingStats,
  onboardingVerdict,
  plottedPoints,
  rampCurve,
  type Milestone,
  type MilestoneTemplate,
  type Onboardee,
} from "@/app/(tools)/onboarding-tracker/model";

const TODAY = todayIso();
const ago = (n: number) => addDays(TODAY, -n) as string;

/** A person `daysIn` days in, with milestones reached on the given days. */
const person = (
  id: string,
  daysIn: number,
  milestones: Partial<Milestone>[],
  over: Partial<Onboardee> = {}
): Onboardee => ({
  id,
  name: id,
  startDate: ago(daysIn),
  milestones: milestones.map((m, i) => ({
    id: `${id}-${i}`,
    name: `M${i}`,
    targetDays: 10,
    ...m,
  })),
  ...over,
});
const reachedOn = (startDaysAgo: number, day: number) => ago(startDaysAgo - day);

const seed = (people: unknown, templates?: unknown) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(people));
  if (templates !== undefined) localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates));
};
const stored = (): Onboardee[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
const storedTemplates = (): MilestoneTemplate[] | null =>
  JSON.parse(localStorage.getItem(TEMPLATES_KEY) ?? "null");

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <OnboardingTrackerClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

/** Text of the compact StatCard whose label is `label`. */
const card = (label: string) => screen.getByText(label).parentElement!.parentElement!.textContent;

const undoLast = () => {
  const [, opts] = toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
  act(() => opts.action.onClick());
};

beforeEach(() => {
  localStorage.clear();
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({ teamMembers: [] });
});

/* ── The model ──────────────────────────────────────────────────────── */

describe("normalize", () => {
  it("links a legacy name-only milestone to its built-in, and is safe twice", () => {
    const legacy = [
      {
        id: "p1",
        name: "Ana",
        startDate: ago(10),
        milestones: [
          { id: "a", name: "First PR", targetDays: 7, completedAt: ago(5) },
          { id: "b", name: "Pair with QA", targetDays: 5 },
          "junk",
        ],
        future: "kept",
      },
      null,
    ];
    const once = normalizeOnboardees(legacy);
    expect(once).toHaveLength(1);
    expect(once[0].milestones.map((m) => m.templateId)).toEqual(["first-pr", undefined]);
    expect(markOf(once[0].milestones[0])).toBe("first-pr");
    expect(once[0]).toHaveProperty("future", "kept");
    expect(normalizeOnboardees(once)).toEqual(once);
    expect(normalizeOnboardees("nope")).toEqual([]);
  });

  it("reads a saved template, else the built-ins, one milestone per mark", () => {
    expect(normalizeTemplates(null)).toBeNull();
    expect(normalizeTemplates({})).toBeNull();
    expect(
      normalizeTemplates([
        { id: "t1", name: "A", targetDays: 5, marks: "first-pr" },
        { id: "t2", name: "B", targetDays: 9, marks: "first-pr" },
        { id: "t3", name: "", targetDays: 5 },
        { id: "t4", name: "C", targetDays: 0 },
        { id: "t1", name: "dup", targetDays: 5 },
      ])
    ).toEqual([
      { id: "t1", name: "A", targetDays: 5, marks: "first-pr" },
      { id: "t2", name: "B", targetDays: 9 },
    ]);
    expect(withMark(BUILT_IN_TEMPLATES, "first-pr", "first-merge").map((t) => t.marks)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      "productive",
      undefined,
    ]);
  });
});

describe("KPIs and the ramp", () => {
  it("finds the first PR by its mark, through a rename", () => {
    const renamed = milestonesFrom(
      BUILT_IN_TEMPLATES.map((t) =>
        t.id === "first-pr" ? { ...t, name: "First pull request" } : t
      ),
      () => crypto.randomUUID()
    );
    expect(renamed.find((m) => m.name === "First pull request")?.marks).toBe("first-pr");
    const people = ["a", "b", "c"].map((id, i) =>
      person(id, 20, [], {
        milestones: renamed.map((m) =>
          m.marks === "first-pr" ? { ...m, completedAt: reachedOn(20, 4 + i) } : m
        ),
      })
    );
    expect(onboardingStats(people, TODAY).firstPr).toMatchObject({ n: 3, avg: 5 });
  });

  it("counts a mark moved in the template only on its new milestone", () => {
    // "Productive" moves to a new milestone; "First PR" is set to No KPI.
    const edited = withMark(
      [
        ...BUILT_IN_TEMPLATES.map((t) => {
          if (t.id !== "first-pr") return t;
          const next = { ...t };
          delete next.marks;
          return next;
        }),
        { id: "on-call", name: "On-call shadow", targetDays: 21, marks: "productive" as const },
      ],
      "productive",
      "on-call"
    );
    const fresh = milestonesFrom(edited, () => crypto.randomUUID());
    const byTemplate = (id: string) => fresh.find((m) => m.templateId === id)!;
    expect(markOf(byTemplate("independent-feature"))).toBeUndefined();
    expect(markOf(byTemplate("first-pr"))).toBeUndefined();
    expect(markOf(byTemplate("on-call"))).toBe("productive");
    // Three joiners reach "Independent feature" on day 5 and the new one on
    // day 20: productivity reads 20 days, and there's no first PR.
    const people = ["a", "b", "c"].map((id) =>
      person(id, 30, [], {
        milestones: fresh.map((m) =>
          m.templateId === "independent-feature" || m.templateId === "first-pr"
            ? { ...m, completedAt: reachedOn(30, 5) }
            : m.templateId === "on-call"
              ? { ...m, completedAt: reachedOn(30, 20) }
              : m
        ),
      })
    );
    const stats = onboardingStats(normalizeOnboardees(people), TODAY);
    expect(stats.productive).toMatchObject({ n: 3, avg: 20 });
    expect(stats.firstPr).toMatchObject({ n: 0, avg: null });
  });

  it("gives a legacy milestone its built-in's mark once, when it is read", () => {
    const [p] = normalizeOnboardees([
      {
        id: "p1",
        name: "Ana",
        startDate: ago(70),
        milestones: [{ id: "x", name: "Independent feature", targetDays: 60 }],
      },
    ]);
    expect(p.milestones[0]).toMatchObject({
      templateId: "independent-feature",
      marks: "productive",
    });
    // A milestone that already has a template keeps what it has: none.
    const [q] = normalizeOnboardees([
      {
        id: "p2",
        name: "Ben",
        startDate: ago(70),
        milestones: [{ id: "y", templateId: "first-pr", name: "First PR", targetDays: 7 }],
      },
    ]);
    expect(markOf(q.milestones[0])).toBeUndefined();
  });

  it("shows an average only from three people", () => {
    const two = ["a", "b"].map((id) =>
      person(id, 20, [{ marks: "productive", completedAt: reachedOn(20, 10) }])
    );
    expect(onboardingStats(two, TODAY).productive).toMatchObject({ n: 2, avg: null });
    expect(onboardingStats(two, TODAY).productive.values).toEqual([
      { name: "a", days: 10 },
      { name: "b", days: 10 },
    ]);
  });

  // Three got there in 30, 35 and 40 days while three more waited at day 120,
  // and the page said "35.0 days (3 people)": best while people were stuck.
  it("says who is still waiting beside an average, which they aren't in", () => {
    const productive = (id: string, daysIn: number, day: number | null) =>
      person(id, daysIn, [
        {
          marks: "productive",
          targetDays: 60,
          ...(day === null ? {} : { completedAt: reachedOn(daysIn, day) }),
        },
        { targetDays: 90 },
      ]);
    const there = [productive("a", 90, 30), productive("b", 90, 35), productive("c", 90, 40)];
    const waiting = [productive("d", 120, null), productive("e", 80, null)];
    const stat = (people: Onboardee[]) => onboardingStats(people, TODAY).productive;
    expect(stat([...there, ...waiting])).toMatchObject({
      n: 3,
      avg: 35,
      waiting: 2,
      longestWait: 120,
    });
    const text = (people: Onboardee[]) => markStatText(stat(people));
    expect(text([...there, ...waiting])).toBe(
      "35.0 days (3 people); 2 more are still waiting, the longest 120 days so far"
    );
    expect(text(there)).toBe("35.0 days (3 people)");
    expect(text(waiting)).toBe("no one yet; 2 are still waiting, the longest 120 days so far");
    expect(text([...there.slice(1), waiting[0]])).toBe(
      "not enough data (2 of 3 people); 1 more is still waiting, 120 days so far"
    );
    expect(text([productive("f", 1, null)])).toBe("no one yet; 1 is still waiting, 1 day so far");
    expect(text([productive("g", 0, null)])).toBe("no one yet; 1 is still waiting, since today");
  });

  it("counts nobody as waiting who hasn't started, has no start date or hasn't the milestone", () => {
    const stat = (p: Onboardee) => onboardingStats([p], TODAY).productive;
    const open: Partial<Milestone>[] = [{ marks: "productive", targetDays: 60 }];
    expect(stat(person("ahead", -7, open)).waiting).toBe(0);
    expect(stat(person("undated", 5, open, { startDate: "" })).waiting).toBe(0);
    expect(stat(person("other", 40, [{ targetDays: 30 }])).waiting).toBe(0);
    expect(stat(person("empty", 40, [])).waiting).toBe(0);
    expect(stat(person("here", 40, open))).toMatchObject({ waiting: 1, longestWait: 40 });
  });

  it("counts each day only for the people who have reached it", () => {
    const veterans = ["a", "b", "c"].map((id) =>
      person(id, 40, [{ completedAt: reachedOn(40, 5) }, { targetDays: 30 }])
    );
    const newcomer = person("new", 3, [{}, { targetDays: 30 }]);
    const curve = rampCurve([...veterans, newcomer], TODAY);
    expect(curve.map((p) => p.day)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    const day30 = curve.find((p) => p.day === 30)!;
    // The day-3 newcomer hasn't reached day 30: only the three count.
    expect(day30).toEqual({ day: 30, avgPct: 50, reached: 3 });
    expect(curve[0]).toEqual({ day: 0, avgPct: 0, reached: 4 });
    expect(rampCurve([newcomer, veterans[0]], TODAY).every((p) => p.avgPct === null)).toBe(true);
  });

  it("draws a lone day-0 point as a dot: everyone started under five days ago", () => {
    const people = ["a", "b", "c"].map((id) => person(id, 3, [{}, { targetDays: 30 }]));
    const curve = rampCurve(people, TODAY);
    expect(curve[0]).toMatchObject({ day: 0, reached: 3 });
    expect(plottedPoints(curve)).toBe(1);
    expect(plottedPoints(rampCurve(buildExample(TODAY), TODAY))).toBeGreaterThan(1);
    expect(plottedPoints([])).toBe(0);
  });

  it("runs to the longest target, and counts a completion before the start as day 0", () => {
    const people = ["a", "b", "c"].map((id) =>
      person(id, 200, [{ targetDays: 120, completedAt: ago(205) }])
    );
    const curve = rampCurve(people, TODAY);
    expect(curve[curve.length - 1].day).toBe(120);
    expect(curve[0]).toEqual({ day: 0, avgPct: 100, reached: 3 });
    expect(rampCurve([], TODAY)).toEqual([]);
  });

  it("says who has milestones overdue in one sentence", () => {
    expect(onboardingVerdict([], TODAY)).toBe("No new joiners yet.");
    const late = person("Ana", 10, [{ targetDays: 3 }, { targetDays: 5 }]);
    const fine = person("Ben", 1, [{ targetDays: 30 }]);
    expect(onboardingVerdict([late, fine], TODAY)).toBe(
      "Ana has 2 milestones overdue; Ben is on track."
    );
    const done = person("Cleo", 10, [{ completedAt: ago(1) }]);
    expect(onboardingVerdict([done], TODAY)).toBe("Cleo has reached every milestone.");
    const soon = person("Dev", 9, [{ targetDays: 10 }]);
    expect(onboardingVerdict([soon], TODAY)).toBe("Dev is on track; 1 milestone is due soon.");
    // Overdue and due soon at once: both are counted, and nobody is called two things.
    expect(onboardingVerdict([late, soon], TODAY)).toBe(
      "Ana has 2 milestones overdue; Dev is on track; 1 more milestone is due soon."
    );
    // After a list of people "1 more" alone would read as a person.
    const cas = person("Cas", 9, [{ targetDays: 10 }, { targetDays: 60 }]);
    expect(onboardingVerdict([late, soon, cas], TODAY)).toBe(
      "Ana has 2 milestones overdue; Dev and Cas are on track; 2 more milestones are due soon."
    );
    expect(onboardingVerdict([fine, soon], TODAY)).toBe(
      "All 2 new joiners are on track; 1 milestone is due soon."
    );
  });

  // Half of a target, counted from the start date, used to be "at risk".
  it("calls nobody late or at risk who keeps the plan, and says due soon only near a target", () => {
    /** Somebody with the built-in plan on day `day`, each milestone reached on `at` of its target. */
    const keeping = (day: number, at: (target: number) => number) =>
      person("Ana", day, [], {
        milestones: milestonesFrom(BUILT_IN_TEMPLATES, () => crypto.randomUUID()).map((m) =>
          at(m.targetDays) <= day ? { ...m, completedAt: reachedOn(day, at(m.targetDays)) } : m
        ),
      });
    const days = (at: (target: number) => number) =>
      Array.from({ length: 90 }, (_, i) => onboardingStats([keeping(i + 1, at)], TODAY));
    const onPlan = days((t) => t);
    expect(onPlan.filter((s) => s.overdue > 0)).toHaveLength(0);
    // Days 13, 27 to 29, 55 to 59 and 85 to 89.
    expect(onPlan.filter((s) => s.dueSoon > 0)).toHaveLength(14);
    expect(days((t) => Math.round(t * 0.8)).filter((s) => s.dueSoon > 0)).toHaveLength(0);
    expect(onboardingVerdict([keeping(31, (t) => t)], TODAY)).toBe("Ana is on track.");
  });

  it("counts a milestone's step from the target before it", () => {
    const plan = [{ targetDays: 7 }, { targetDays: 7 }, { targetDays: 14 }];
    const on = (day: number, m: Partial<Milestone> & { targetDays: number }) =>
      milestoneStatus(day, m, plan);
    expect([12, 13, 14, 15].map((d) => on(d, { targetDays: 14 }))).toEqual([
      "on-track",
      "due-soon",
      "due-soon",
      "overdue",
    ]);
    // The first step, and two milestones on one day, count from day 0.
    expect([5, 6, 7, 8].map((d) => on(d, { targetDays: 7 }))).toEqual([
      "on-track",
      "due-soon",
      "due-soon",
      "overdue",
    ]);
    expect(on(60, { targetDays: 14, completedAt: TODAY })).toBe("done");
    // No target, or a start that is still ahead: neither late nor soon.
    for (const targetDays of [0, -3, Number.NaN]) expect(on(400, { targetDays })).toBe("on-track");
    expect(on(-5, { targetDays: 7 })).toBe("on-track");
    expect(milestoneStatus(1, { targetDays: 1 }, [])).toBe("due-soon");
  });

  it("tells two people of one name apart, and says on track beside what is due soon", () => {
    const late = person("Ana 1", 10, [{ targetDays: 3 }], { name: "Ana" });
    const fine = person("Ana 2", 1, [{ targetDays: 30 }], { name: "Ana" });
    expect(onboardingVerdict([late, fine], TODAY)).toBe(
      "Ana has 1 milestone overdue; Ana is on track."
    );
    // Day 9 of 10: due soon, which is on plan.
    const soon = person("Dev", 9, [{ targetDays: 10 }]);
    expect(onboardingVerdict([late, soon], TODAY)).toBe(
      "Ana has 1 milestone overdue; Dev is on track; 1 more milestone is due soon."
    );
    expect(onboardingVerdict([late, fine, soon], TODAY)).toBe(
      "Ana has 1 milestone overdue; Ana and Dev are on track; 1 more milestone is due soon."
    );
  });

  it("labels a future start", () => {
    expect(dayLabel(-3)).toBe("Starts in 3 days");
    expect(dayLabel(0)).toBe("Day 0");
    expect(dayLabel(null)).toBe("No start date");
  });

  it("counts a joiner who hasn't started as upcoming: not active, on track or in the averages", () => {
    // A milestone ticked ahead of the start would read as reached on day 0.
    const ana = person("Ana", -31, [{ marks: "first-pr", completedAt: ago(-20) }, {}]);
    const ben = person("Ben", 2, [{ targetDays: 30 }]);
    expect(onboardingStats([ana, ben], TODAY)).toMatchObject({
      active: 1,
      finished: 0,
      upcoming: 1,
      overdue: 0,
      dueSoon: 0,
    });
    expect(onboardingStats([ana], TODAY).firstPr.n).toBe(0);
    expect(onboardingVerdict([ana], TODAY)).toBe("Ana starts later: no milestone is due yet.");
    expect(onboardingVerdict([ana, ben], TODAY)).toBe("Ben is on track. Ana starts later.");
    const md = onboardingToMarkdown([ana], TODAY);
    expect(md).toContain("- Active: 0 (1 not started yet)");
    expect(md).toContain(`starts ${ago(-31)} · starts in 31 days`);
    expect(md).not.toContain(`started ${ago(-31)}`);
    expect(onboardingToMarkdown([person("Cleo", -1, [])], TODAY)).toContain("starts in 1 day\n");
  });

  it("shows a future start as Starts on the card and out of Active onboardees", () => {
    seed([person("Ana", -31, [{}]), person("Ben", 2, [{ targetDays: 30 }])]);
    renderPage();
    expect(card("Active onboardees")).toMatch(/^Active onboardees1/);
    expect(card("Active onboardees")).toContain("1 not started yet");
    expect(
      screen.getByText(new RegExp(`^Starts ${ago(-31)} · Starts in 31 days`))
    ).toBeInTheDocument();
    expect(screen.getByText("Ben is on track. Ana starts later.")).toBeInTheDocument();
  });
});

describe("forms", () => {
  it("needs a name and a real start date, and a buddy who is someone else", () => {
    expect(
      validatePerson({ name: " ", role: "", buddy: "", startDate: "", description: "" })
    ).toEqual({
      ok: false,
      errors: { name: "Who is joining?", startDate: "Pick their start date." },
    });
    const self = validatePerson({
      name: "Ana",
      role: "",
      buddy: " ana",
      startDate: TODAY,
      description: "",
    });
    expect(self.ok).toBe(false);
  });

  it("needs a template milestone's name and a whole number of days", () => {
    expect(validateTemplate({ name: "", targetDays: "", marks: "" })).toEqual({
      ok: false,
      errors: { name: "Name the milestone.", targetDays: "Give it a target in days." },
    });
    expect(validateTemplate({ name: "On-call", targetDays: "2.5", marks: "" }).ok).toBe(false);
    expect(validateTemplate({ name: "On-call", targetDays: "45", marks: "productive" })).toEqual({
      ok: true,
      values: { name: "On-call", targetDays: 45, marks: "productive" },
    });
  });
});

describe("Markdown", () => {
  it("exports the KPIs, each person's milestones and the ramp", () => {
    const md = onboardingToMarkdown(buildExample(TODAY), TODAY);
    expect(md).toContain("> Ana has 1 milestone overdue; Ben and Cleo are on track.");
    expect(md).toContain(
      "- Time to first PR: 5.0 days (3 people); 1 more is still waiting, 5 days so far"
    );
    expect(md).toContain(
      "- Time to productivity: not enough data (1 of 3 people); 3 more are still waiting, the longest 45 days so far"
    );
    expect(md).toContain("### Ana");
    expect(md).toContain("| First commit | 3 | — | — | overdue |");
    expect(md).toContain(`| First PR | 7 | ${addDays(ago(95), 4)} | 4 | done |`);
    expect(md).toContain("## Ramp");
    expect(md).toContain("| 20 | 3 |");
    const ramp = rampText(rampCurve(buildExample(TODAY), TODAY));
    expect(ramp.summary).toMatch(/^By day 20, the 3 people who have reached it/);
  });

  it("keeps a joiner with no milestones in the CSV", () => {
    const ana = person("Ana", 2, [], { role: "Designer", buddy: "Ben" });
    const cleo = person("Cleo", 9, [{ name: "First PR", targetDays: 7, completedAt: ago(4) }]);
    expect(onboardingCsvRows([ana, cleo])).toEqual([
      ["Ana", "Designer", "Ben", ago(2), "", "", "", "", "", ""],
      ["Cleo", "", "", ago(9), "", "First PR", 7, ago(4), 5, ""],
    ]);
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

describe("Onboarding page", () => {
  it("adds nobody until there's a name and a start date", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add onboardee" }));
    expect(await screen.findByText("Who is joining?")).toBeInTheDocument();
    expect(screen.getByText("Pick their start date.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Name" })).toHaveFocus());
    expect(stored()).toEqual([]);
  });

  it("says beside each average how many are still waiting for it", () => {
    seed([
      ...[30, 35, 40].map((day) =>
        person(`d${day}`, 90, [{ marks: "productive", completedAt: reachedOn(90, day) }])
      ),
      person("late", 120, [{ marks: "productive", targetDays: 60 }]),
    ]);
    renderPage();
    expect(card("Avg time-to-productivity")).toContain("35.0d");
    expect(card("Avg time-to-productivity")).toContain(
      "3 people; 1 more is still waiting, 120 days so far"
    );
    expect(card("Avg time-to-first-PR")).toMatch(/no one yet$/);
  });

  it("adds a backdated joiner from the roster, with the role filled in and the template's milestones", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m-ana", name: "Ana", role: "Frontend Engineer" },
        { id: "m-ben", name: "Ben" },
      ],
    });
    seed([], [{ id: "t1", name: "Laptop ready", targetDays: 1 }]);
    renderPage();
    fireEvent.change(screen.getByRole("combobox", { name: "Name" }), { target: { value: "ana" } });
    expect(screen.getByLabelText("Role")).toHaveValue("Frontend Engineer");
    fireEvent.change(screen.getByRole("combobox", { name: "Buddy (optional)" }), {
      target: { value: "ben" },
    });
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: ago(12) } });
    fireEvent.click(screen.getByRole("button", { name: "Add onboardee" }));
    expect(stored()[0]).toMatchObject({
      name: "Ana",
      memberId: "m-ana",
      role: "Frontend Engineer",
      buddy: "Ben",
      buddyMemberId: "m-ben",
      startDate: ago(12),
      milestones: [{ templateId: "t1", name: "Laptop ready", targetDays: 1 }],
    });
    expect(screen.getByText(/Day 12/)).toBeInTheDocument();
  });

  it("ticks a milestone today, backdates it, and unticks it", () => {
    seed([person("Ana", 10, [{ name: "First commit", targetDays: 3 }])]);
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: "First commit (Ana)" }));
    expect(stored()[0].milestones[0].completedAt).toBe(TODAY);
    const reached = screen.getByLabelText("First commit (Ana) reached on");
    fireEvent.change(reached, { target: { value: ago(8) } });
    expect(stored()[0].milestones[0].completedAt).toBe(ago(8));
    expect(screen.getByText("done in 2d")).toBeInTheDocument();
    // Neither after today nor before the start (day 10 ago) is saved; the
    // field keeps what was typed until focus leaves, then shows the saved day.
    fireEvent.change(reached, { target: { value: ago(-2) } });
    expect(stored()[0].milestones[0].completedAt).toBe(ago(8));
    fireEvent.change(reached, { target: { value: ago(12) } });
    expect(stored()[0].milestones[0].completedAt).toBe(ago(8));
    expect(reached).toHaveValue(ago(12));
    expect(reached).toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(reached);
    expect(reached).toHaveValue(ago(8));
    fireEvent.click(screen.getByRole("checkbox", { name: "First commit (Ana)" }));
    expect(stored()[0].milestones[0]).not.toHaveProperty("completedAt");
    expect(logs.map((l) => l.action)).toEqual(["milestone_logged", "milestone_uncompleted"]);
  });

  it("lets a long milestone name wrap instead of widening a phone", () => {
    // Its text alone may shrink, but the inline-flex button around it took the
    // width of the longest word: 683 px on a 360 px screen.
    seed([person("Ana", 2, [{ name: "https://wiki.example.com/onboarding", targetDays: 3 }])]);
    renderPage();
    expect(screen.getByRole("button", { name: /^Rename https/ })).toHaveClass("max-w-full");
  });

  it("renames and retargets a person's milestone in place", () => {
    seed([person("Ana", 2, [{ name: "First commit", targetDays: 3 }])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Rename First commit (Ana)" }));
    const field = screen.getByRole("textbox", { name: "Milestone name" });
    fireEvent.change(field, { target: { value: "First commit merged" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(stored()[0].milestones[0].name).toBe("First commit merged");
    const target = screen.getByLabelText("Target days for First commit merged (Ana)");
    fireEvent.change(target, { target: { value: "0" } });
    fireEvent.blur(target);
    expect(stored()[0].milestones[0].targetDays).toBe(3);
    fireEvent.change(target, { target: { value: "5" } });
    fireEvent.blur(target);
    expect(stored()[0].milestones[0].targetDays).toBe(5);
  });

  it("removes a person with Undo, and clears everyone only after a confirm", async () => {
    seed([person("Ana", 2, []), person("Ben", 4, [])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove Ana" }));
    expect(stored().map((p) => p.id)).toEqual(["Ben"]);
    undoLast();
    expect(stored().map((p) => p.id)).toEqual(["Ana", "Ben"]);

    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove everyone" }));
    expect(stored()).toEqual([]);
    undoLast();
    expect(stored().map((p) => p.id)).toEqual(["Ana", "Ben"]);
  });

  it("keeps a keyboard's place when a person or a template milestone is removed", async () => {
    seed([person("Ana", 2, []), person("Ben", 4, [])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove Ana" }));
    // The next person's first control, then the Add form's name once nobody is left.
    await waitFor(() =>
      expect(document.activeElement?.closest("[data-person]")).toHaveAttribute("data-person", "Ben")
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove Ben" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Name" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Remove First PR from the template" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Remove First merge from the template" })
      ).toHaveFocus()
    );
  });

  it("says what a joiner starts with when the template holds one milestone or none", () => {
    seed([person("Ana", 2, [])], [{ id: "t1", name: "Laptop ready", targetDays: 1 }]);
    renderPage();
    expect(
      screen.getByText("They start with the 1 milestone of the template below.")
    ).toBeInTheDocument();
    expect(screen.getByText(/Day 2 · no milestones/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Laptop ready from the template" }));
    expect(
      screen.getByText("They start with no milestones: the template below is empty.")
    ).toBeInTheDocument();
  });

  it("keeps someone added since when Clear all is undone", async () => {
    seed([person("Ana", 2, [])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove everyone" }));
    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Omar" } });
    fireEvent.click(screen.getByRole("button", { name: "Add onboardee" }));
    expect(stored().map((p) => p.name)).toEqual(["Omar"]);
    act(() => opts.action.onClick());
    expect(stored().map((p) => p.name)).toEqual(["Ana", "Omar"]);
  });

  it("edits the template: add, mark one milestone, remove with Undo, back to the built-ins", async () => {
    renderPage();
    const template = screen.getByRole("list", { name: "Milestone template" });
    expect(within(template).getAllByRole("listitem")).toHaveLength(6);
    fireEvent.change(screen.getByLabelText("Milestone"), { target: { value: "On-call shadow" } });
    fireEvent.change(screen.getByLabelText("Target (days)"), { target: { value: "21" } });
    fireEvent.change(screen.getByLabelText("KPI"), { target: { value: "productive" } });
    fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
    const saved = storedTemplates()!;
    expect(saved).toHaveLength(7);
    expect(saved[6]).toMatchObject({ name: "On-call shadow", targetDays: 21, marks: "productive" });
    // The mark moved: "Independent feature" no longer counts as productive.
    expect(saved.find((t) => t.id === "independent-feature")).not.toHaveProperty("marks");

    fireEvent.click(screen.getByRole("button", { name: "Remove Mentor a peer from the template" }));
    expect(storedTemplates()!.map((t) => t.id)).not.toContain("mentor-peer");
    undoLast();
    expect(storedTemplates()!.map((t) => t.id)).toContain("mentor-peer");

    fireEvent.click(screen.getByRole("button", { name: "Use the built-ins" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Use the built-ins" }));
    expect(storedTemplates()).toBeNull();
    undoLast();
    expect(storedTemplates()).toHaveLength(7);
  });

  it("keeps a milestone added to the built-ins since when Use the built-ins is undone", async () => {
    renderPage();
    const add = (name: string) => {
      fireEvent.change(screen.getByLabelText("Milestone"), { target: { value: name } });
      fireEvent.change(screen.getByLabelText("Target (days)"), { target: { value: "21" } });
      fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
    };
    add("On-call shadow");
    fireEvent.click(screen.getByRole("button", { name: "Use the built-ins" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Use the built-ins" })
    );
    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    add("Meet the customers");
    act(() => opts.action.onClick());
    const names = storedTemplates()!.map((t) => t.name);
    expect(names).toContain("On-call shadow");
    expect(names).toContain("Meet the customers");
    expect(names).toHaveLength(8);
  });

  it("keeps a built-in milestone's days set since when Use the built-ins is undone, and says so", async () => {
    renderPage();
    const days = (n: string) => {
      const field = screen.getByLabelText("Target days for Mentor a peer");
      fireEvent.change(field, { target: { value: n } });
      fireEvent.blur(field);
    };
    days("50");
    fireEvent.click(screen.getByRole("button", { name: "Use the built-ins" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Use the built-ins" })
    );
    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    days("70");
    act(() => opts.action.onClick());
    expect(storedTemplates()!.find((t) => t.id === "mentor-peer")?.targetDays).toBe(70);
    await waitFor(() =>
      expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on the template since.", {
        kind: "warning",
      })
    );
  });

  it("shows an example in memory only, gated averages and the reached-only ramp", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(card("Avg time-to-first-PR")).toContain("5.0d");
    expect(card("Avg time-to-first-PR")).toContain("3 people");
    expect(card("Avg time-to-productivity")).toContain("—");
    expect(card("Avg time-to-productivity")).toContain("1 of 3 needed");
    // The chart loads with next/dynamic.
    expect(await screen.findByTestId("ramp-chart")).toBeInTheDocument();
    expect(screen.getByText(/^By day 20, the 3 people who have reached it/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "First commit (Ana)" }));
    expect(localStorage.getItem(STORAGE_KEY) ?? "[]").toBe("[]");
    expect(logs).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(screen.getByRole("button", { name: "Load an example" })).toBeInTheDocument();
  });

  it("asks for more people before drawing the ramp", () => {
    seed([person("Ana", 10, [{}]), person("Ben", 10, [{}])]);
    renderPage();
    expect(screen.queryByTestId("ramp-chart")).toBeNull();
    expect(
      screen.getByText(
        "Add 1 more new joiner to see the ramp curve (each day counts the people who have reached it)."
      )
    ).toBeInTheDocument();
  });

  it("keeps the template the user's own while the example is shown", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      screen.getByText(
        "While the example is shown, edits here change the example's copy of the template, not yours."
      )
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Milestone"), { target: { value: "On-call shadow" } });
    fireEvent.change(screen.getByLabelText("Target (days)"), { target: { value: "21" } });
    fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
    const template = screen.getByRole("list", { name: "Milestone template" });
    expect(within(template).getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Remove Mentor a peer from the template" }));
    expect(within(template).getAllByRole("listitem")).toHaveLength(6);
    // Nothing reached the saved template, and there's no "Use the built-ins".
    expect(storedTemplates()).toBeNull();
    expect(screen.queryByRole("button", { name: "Use the built-ins" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(
      within(screen.getByRole("list", { name: "Milestone template" })).getAllByRole("listitem")
    ).toHaveLength(6);
    expect(screen.queryByText("On-call shadow")).toBeNull();
  });

  it("follows a Team-page rename through the member ids, and never re-adds them", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m-kim", name: "Kimberly" },
        { id: "m-ben", name: "Benjamin" },
      ],
    });
    seed([
      person("p1", 4, [{}], {
        name: "Kim",
        memberId: "m-kim",
        buddy: "Ben",
        buddyMemberId: "m-ben",
      }),
    ]);
    renderPage();
    const card = screen.getByRole("list", { name: "Milestones for Kimberly" }).closest("div")!;
    expect(card.textContent).toContain("Kimberly");
    expect(card.textContent).toContain("buddy Benjamin");
    // The export reads the same names.
    expect(screen.getByTestId("export-markdown").textContent).toContain("Kimberly");
    expect(screen.queryByRole("button", { name: /to the team/ })).toBeNull();
    expect(useWorkspaceStore.getState().teamMembers).toHaveLength(2);
  });

  it("opens Edit with focus in the form, and gives it back on Cancel", async () => {
    seed([person("Ana", 2, [])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Ana" }));
    const name = screen.getAllByRole("combobox", { name: "Name" });
    // The add form's Name comes first; the card's form is the second.
    await waitFor(() => expect(name[name.length - 1]).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Ana" })).toHaveFocus());
  });

  it("links someone to the team on an explicit click", () => {
    seed([person("Kim", 2, [])]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add Kim to the team" }));
    const member = useWorkspaceStore.getState().teamMembers?.[0];
    expect(member?.name).toBe("Kim");
    expect(stored()[0].memberId).toBe(member?.id);
    expect(screen.queryByRole("button", { name: "Add Kim to the team" })).toBeNull();
  });
});
