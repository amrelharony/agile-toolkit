import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  AssessmentRound,
  SmAudit,
  SmAuditAnswer,
  SmGrowthStep,
} from "@/lib/stores/workspace-types";
import type { AssessmentInstrument } from "@/lib/assessments/types";

/**
 * Scrum Master Growth's page: the empty state and the example (cleared
 * with Undo, only its own rows); My check through the base's run panel
 * (stubbed at its props): the self save with its day, results compared
 * with the check before, delete with Undo, the summary's kept focus lines
 * joining the plan in one write with one Undo (refused on a full plan),
 * and the Feedback Studio and Coaching Studio links; the Scrum audit's
 * missing-line error, Not sure saved and shown again, bars, Needs work
 * sent through both routes with its own sourceRef and sentTo, examples
 * greyed with their line; the plan's own-step checks, ideas by area with
 * "On your plan", the 30 open cap, moves announced, Done's cheer and log in
 * one tick, evidence and its cap, delete with Undo; `?round=`, `?step=`
 * and `?tab=`; the saving line for a visitor and the owner on Audit and
 * Plan only; the export.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const undo = vi.hoisted(() => ({
  all: [] as { label: string; id?: string; apply: () => void; revert: () => void }[],
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; id?: string; apply: () => void; revert: () => void }) => {
    undo.all.push(a);
    a.apply();
  },
}));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (...args: unknown[]) => cheers.push([...args, logs.length]),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/sm-growth",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
const signedIn = vi.hoisted(() => ({
  value: null as { status: string; user: { id: string } } | null,
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => signedIn.value }));
const hiddenTools = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/constants/tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/constants/tools")>();
  return {
    ...actual,
    getToolById: (id: string) => (hiddenTools.has(id) ? undefined : actual.getToolById(id)),
  };
});

/** The base's run panel, faked at its props: Fake save hands over a self draft. */
const panel = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
  value: 4,
  undo: null as null | false | (() => void),
}));
vi.mock("@/components/assessments/run-panel", () => ({
  AssessmentRunPanel: (props: Record<string, unknown>) => {
    panel.props = props;
    const inst = props.instrument as AssessmentInstrument;
    return (
      <div data-testid="run-panel">
        {typeof props.selfProblem === "string" && <p>{props.selfProblem}</p>}
        <button
          type="button"
          onClick={() => {
            const counts = Object.fromEntries(
              inst.items.map((i) => {
                const row = [0, 0, 0, 0, 0];
                row[panel.value - 1] = 1;
                return [i.id, row];
              })
            );
            panel.undo = (props.onSave as (d: unknown, m: unknown) => false | (() => void))(
              {
                instrumentId: inst.id,
                version: inst.version,
                audience: "self",
                source: "self",
                responses: 1,
                minN: 1,
                counts,
              },
              {}
            );
          }}
        >
          Fake save
        </button>
      </div>
    );
  },
}));

import { SmGrowthClient } from "@/app/(tools)/sm-growth/sm-growth-client";
import { NO_CHECK_YET, keptLineSource } from "@/app/(tools)/sm-growth/check-tab";
import { EVIDENCE_FULL, STEP_ON_PLAN } from "@/app/(tools)/sm-growth/plan-tab";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { SM_GROWTH_ACTIONS } from "@/lib/history/event-actions";
import { SM_AUDIT_ITEMS } from "@/lib/sm-growth/audit";
import { SM_GROWTH_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const rounds = () => ws().assessmentRounds ?? [];
const steps = () => ws().smGrowthSteps ?? [];
const audits = () => ws().smAudits ?? [];
const LOADED = { timeout: 5000 };
const AT = "2026-11-01T10:00:00.000Z";
const lastUndo = () => undo.all[undo.all.length - 1];

beforeAll(async () => {
  await loadSendToMenuItems();
  await import("@/components/assessments/summary-panel");
  await import("@/lib/sm-growth/audit");
  await import("@/app/(tools)/sm-growth/example");
});

/** A self-check: every statement at 3, those starting with a `low` prefix at 1, a `high` one at 5. */
function check(
  id: string,
  date: string,
  o: { low?: string; high?: string; toolId?: AssessmentRound["toolId"] } = {}
): AssessmentRound {
  const counts = Object.fromEntries(
    SM_STATEMENTS.map((s) => {
      const row = [0, 0, 0, 0, 0];
      const v = o.low && s.startsWith(o.low) ? 1 : o.high && s.startsWith(o.high) ? 5 : 3;
      row[v - 1] = 1;
      return [s, row];
    })
  );
  return {
    id,
    toolId: o.toolId ?? "sm-growth",
    instrumentId: "sm-competency",
    version: 1,
    name: `Round ${id.slice(-1)}`,
    date,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts,
    createdAt: AT,
    updatedAt: AT,
  };
}

const SM_STATEMENTS = [
  "emp-visible",
  "emp-explain",
  "emp-evidence",
  "emp-adapt",
  "evt-purpose",
  "evt-timebox",
  "evt-quiet",
  "evt-outcome",
  "self-assign",
  "self-questions",
  "self-conflict",
  "self-skills",
  "done-shared",
  "done-hold",
  "done-revisit",
  "done-debt",
  "clear-track",
  "clear-escalate",
  "clear-protect",
  "clear-coach",
  "prod-goal",
  "prod-backlog",
  "prod-stakeholders",
  "prod-refine",
  "org-teach",
  "org-barriers",
  "org-network",
  "org-measures",
  "refl-feedback",
  "refl-learn",
  "refl-try",
  "refl-notes",
];

function step(o: Partial<SmGrowthStep> = {}): SmGrowthStep {
  return {
    id: "gstep_s1",
    area: "events",
    text: "Open every event with its purpose",
    source: "own",
    status: "todo",
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

function audit(except: Record<string, SmAuditAnswer> = {}, o: Partial<SmAudit> = {}): SmAudit {
  return {
    id: "saud_a1",
    version: 1,
    day: "2026-11-20",
    lines: SM_AUDIT_ITEMS.map((i) => ({ itemId: i.id, answer: except[i.id] ?? "yes" })),
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

const text = (id: string) => SM_AUDIT_ITEMS.find((i) => i.id === id)!.text;

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <SmGrowthClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));

function stubResizeObserver() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
}

beforeEach(() => {
  stubResizeObserver();
  undo.all = [];
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  panel.props = null;
  panel.value = 4;
  panel.undo = null;
  signedIn.value = null;
  hiddenTools.clear();
  toastSpy.mockClear();
  toastSpy.error.mockClear();
  window.history.replaceState(null, "", "/sm-growth");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    assessmentRounds: [],
    smAudits: [],
    smGrowthSteps: [],
    retroBoards: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Scrum Master Growth: empty state and the example", () => {
  it("starts empty on My check, with Load an example and no saving line of its own", async () => {
    renderPage();
    expect(screen.getByText(NO_CHECK_YET)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load an example" })).toBeInTheDocument();
    expect(await screen.findByTestId("run-panel", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My check" })).toHaveAttribute("data-state", "active");
    expect(screen.queryByText(SM_GROWTH_SAVED_LINE.visitor)).toBeNull();
  });

  it("loads the example and clears only its own rows with Undo", async () => {
    const other = check(exampleId("other-tool"), "2026-11-01", { toolId: "team-topologies" });
    useWorkspaceStore.setState({ assessmentRounds: [{ ...other, instrumentId: "_sample" }] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(steps()).toHaveLength(4));
    expect(rounds()).toHaveLength(3);
    expect(audits()).toHaveLength(1);
    expect(await screen.findByText(/Example data\./)).toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: "Since your last check" }, LOADED)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(rounds().map((r) => r.id)).toEqual([other.id]);
    expect(steps()).toEqual([]);
    expect(audits()).toEqual([]);
    expect(lastUndo()).toMatchObject({
      label: "Cleared the example",
      id: "sm-growth-example-cleared",
    });
    act(() => lastUndo().revert());
    expect(rounds()).toHaveLength(3);
    expect(steps()).toHaveLength(4);
    expect(audits()).toHaveLength(1);
  });

  it("focuses the example's check on load, and the tab on Clear example from Audit or Plan", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(screen.getByText("Your check")).toHaveFocus(), LOADED);

    openTab("Scrum audit");
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Scrum audit" })).toHaveFocus());
    act(() => lastUndo().revert());

    openTab("Growth plan");
    fireEvent.click(await screen.findByRole("button", { name: "Clear example" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Growth plan" })).toHaveFocus());
  });
});

describe("Scrum Master Growth: My check", () => {
  it("runs the base's self way with no room, saves today's round as Round 1, and Undo removes it", async () => {
    renderPage();
    await screen.findByTestId("run-panel", {}, LOADED);
    expect(panel.props).toMatchObject({
      ways: ["self"],
      audience: "self",
      toolName: "Scrum Master Growth",
    });
    expect(panel.props?.tool).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(rounds()).toHaveLength(1);
    const row = rounds()[0];
    expect(row).toMatchObject({
      toolId: "sm-growth",
      instrumentId: "sm-competency",
      name: "Round 1",
      date: todayLocalISO(),
      audience: "self",
      responses: 1,
    });
    expect(row.id).toMatch(/^asmt_/);
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.CHECK_SAVED,
      payload: { roundId: row.id, items: 32 },
    });
    expect(await screen.findByText("Your check")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Your check")).toHaveFocus());
    act(() => (panel.undo as () => void)());
    expect(rounds()).toEqual([]);
  });

  it("names the first own check Round 1 while the example is loaded, and it stays so once cleared", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(rounds()).toHaveLength(2));
    await screen.findByTestId("run-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    const own = rounds().find((r) => !r.id.startsWith("example-"))!;
    expect(own.name).toBe("Round 1");
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(rounds()).toEqual([own]);
    expect(screen.getByText(/^Round 1, /)).toBeInTheDocument();
  });

  it("dates a check by its day field, and holds the save while the day is in the future", async () => {
    renderPage();
    await screen.findByTestId("run-panel", {}, LOADED);
    const field = screen.getByLabelText("Day of this check");
    fireEvent.change(field, { target: { value: "2026-01-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(rounds()[0].date).toBe("2026-01-15");
    fireEvent.change(screen.getByLabelText("Day of this check"), {
      target: { value: "2999-01-01" },
    });
    expect(await screen.findAllByText("Pick today or a day before it.")).not.toHaveLength(0);
    expect(panel.props?.selfProblem).toBe("Pick today or a day before it.");
  });

  it("shows the newest check against the one before, and the picker shows an older one", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [
        check("asmt_c1", "2026-08-01", { low: "evt-" }),
        check("asmt_c2", "2026-11-01", { high: "evt-" }),
      ],
    });
    renderPage();
    const since = await screen.findByRole("region", { name: "Since your last check" }, LOADED);
    expect(since).toBeInTheDocument();
    const picker = screen.getByLabelText("Check") as HTMLSelectElement;
    expect(Array.from(picker.options).map((o) => o.value)).toEqual(["asmt_c2", "asmt_c1"]);
    fireEvent.change(picker, { target: { value: "asmt_c1" } });
    expect(screen.getByText(/^Round 1, 1 Aug 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Since your last check" })).toBeNull();
  });

  it("deletes a check with Undo and moves focus to the empty state when none is left", async () => {
    useWorkspaceStore.setState({ assessmentRounds: [check("asmt_c1", "2026-11-01")] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete this check" }));
    expect(rounds()).toEqual([]);
    expect(lastUndo()).toMatchObject({ id: "sm-growth-check-deleted" });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.CHECK_REMOVED,
      payload: { roundId: "asmt_c1" },
    });
    await waitFor(() =>
      expect(screen.getByText(NO_CHECK_YET).closest("[tabindex='-1']")).toHaveFocus()
    );
    act(() => lastUndo().revert());
    expect(rounds()).toHaveLength(1);
  });

  it("keeps the summary and adds each kept focus line to the plan, in one write with one Undo", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [check("asmt_c1", "2026-11-01", { low: "prod-" })],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    expect(steps()).toEqual([]);
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    const focus = rounds()[0].summary!.focus;
    expect(focus.length).toBeGreaterThan(0);
    expect(focus[0].dimensionId).toBe("product");
    expect(steps().map((s) => [s.area, s.text, s.source, s.status, s.roundId])).toEqual(
      focus.map((f) => [f.dimensionId, f.text, "fallback", "todo", "asmt_c1"])
    );
    expect(logs.filter((l) => l.action === SM_GROWTH_ACTIONS.STEP_ADDED)).toHaveLength(
      focus.length
    );
    expect(lastUndo()).toMatchObject({ id: "assessment-summary-kept" });
    act(() => lastUndo().revert());
    expect(rounds()[0].summary).toBeUndefined();
    expect(steps()).toEqual([]);
  });

  it("never stamps a focus line kept on its own with an earlier summary's source", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [
        {
          ...check("asmt_c1", "2026-11-01", { low: "prod-" }),
          summary: { text: "Kept from Ask Amr earlier.", focus: [], source: "ai", at: AT },
        },
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    // [0] is the paragraph; [1] the first focus line, kept on its own.
    fireEvent.click(within(list).getAllByRole("button", { name: /^Keep: / })[1]);
    expect(rounds()[0].summary?.source).toBe("ai");
    expect(steps()).toHaveLength(1);
    // The panel names this keep's way for the line, so it is labelled truly.
    expect(steps()[0].source).toBe("fallback");
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.STEP_ADDED,
      payload: { stepId: steps()[0].id, area: "product", source: "fallback" },
    });
    openTab("Growth plan");
    await screen.findByText(steps()[0].text, {}, LOADED);
    expect(screen.queryByText("Suggested by Amr")).toBeNull();
    expect(screen.getByText("Suggested without AI")).toBeInTheDocument();
  });

  it("takes a kept line's own source first, else the summary this keep wrote", () => {
    expect(keptLineSource({ kind: "focus", source: "ai" }, "fallback")).toBe("ai");
    expect(keptLineSource({ kind: "focus", source: "fallback" }, null)).toBe("fallback");
    expect(keptLineSource({ kind: "focus", source: "junk" }, "ai")).toBe("ai");
    expect(keptLineSource({ kind: "focus" }, "fallback")).toBe("fallback");
    expect(keptLineSource({ kind: "focus" }, null)).toBe("own");
  });

  it("keeps nothing when the plan can't take the focus lines", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [check("asmt_c1", "2026-11-01", { low: "prod-" })],
      smGrowthSteps: Array.from({ length: 30 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nothing was kept: your plan keeps 30 open steps at most. Keep the summary on its own, or finish or drop a step first."
    );
    expect(rounds()[0].summary).toBeUndefined();
    expect(steps()).toHaveLength(30);
    // The summary on its own goes in; a focus line after it is refused alone.
    fireEvent.click(within(list).getAllByRole("button", { name: /^Keep: / })[0]);
    expect(rounds()[0].summary?.text).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(within(list).getAllByRole("button", { name: /^Keep: / })[0]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nothing was kept: your plan keeps 30 open steps at most. Finish or drop a step first."
    );
    expect(steps()).toHaveLength(30);
    // Dismiss leaves nothing pending: the refusal goes with the suggestions.
    fireEvent.click(within(list).getByRole("button", { name: "Dismiss suggestions" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops a refused keep's alert when another check is shown", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [
        check("asmt_c1", "2026-08-01"),
        check("asmt_c2", "2026-11-01", { low: "prod-" }),
      ],
      smGrowthSteps: Array.from({ length: 30 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/^Nothing was kept/);
    fireEvent.change(screen.getByLabelText("Check"), { target: { value: "asmt_c1" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("Check"), { target: { value: "asmt_c2" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("links to Feedback Studio and Coaching Studio's stances, each only while the tool exists", async () => {
    useWorkspaceStore.setState({ assessmentRounds: [check("asmt_c1", "2026-11-01")] });
    renderPage();
    const card = await screen.findByRole("region", { name: "Beyond your own view" }, LOADED);
    expect(within(card).getByRole("link", { name: "Feedback Studio" })).toHaveAttribute(
      "href",
      "/feedback-studio"
    );
    expect(within(card).getByRole("link", { name: "Coaching Studio" })).toHaveAttribute(
      "href",
      "/coaching-studio?tab=stances"
    );
    cleanup();
    hiddenTools.add("feedback-studio");
    hiddenTools.add("coaching-studio");
    renderPage();
    await screen.findByText("Your check");
    expect(screen.queryByRole("region", { name: "Beyond your own view" })).toBeNull();
  });
});

describe("Scrum Master Growth: Scrum audit", () => {
  it("names and focuses the first missing line, and saves nothing until every line is answered", async () => {
    renderPage();
    openTab("Scrum audit");
    const save = await screen.findByRole("button", { name: "Save the audit" }, LOADED);
    for (const yes of screen.getAllByRole("radio", { name: "Yes" }).slice(1)) fireEvent.click(yes);
    fireEvent.click(save);
    expect(audits()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      `1 line has no answer yet, starting with: ${text("sprint-goal-known")}`
    );
    const group = screen.getByRole("radiogroup", { name: text("sprint-goal-known") });
    expect(within(group).getAllByRole("radio")[0]).toHaveFocus();
    // Answered, the count of missing lines no longer holds.
    fireEvent.click(within(group).getByRole("radio", { name: "Yes" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("puts the answers back in the form when a save is undone", async () => {
    renderPage();
    openTab("Scrum audit");
    await screen.findByRole("button", { name: "Save the audit" }, LOADED);
    for (const yes of screen.getAllByRole("radio", { name: "Yes" })) fireEvent.click(yes);
    const answer = (name: string) =>
      within(screen.getByRole("radiogroup", { name: text("daily-goal") })).getByRole("radio", {
        name,
      });
    fireEvent.click(answer("Partly"));
    fireEvent.click(screen.getByRole("button", { name: "Save the audit" }));
    expect(audits()).toHaveLength(1);
    act(() => lastUndo().revert());
    expect(audits()).toEqual([]);
    await screen.findByRole("button", { name: "Save the audit" });
    expect(answer("Partly")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save the audit" }));
    expect(audits()[0].lines.find((l) => l.itemId === "daily-goal")!.answer).toBe("partly");
    // A new audit starts blank all the same.
    fireEvent.click(screen.getByRole("button", { name: "Answer the audit again" }));
    expect(answer("Partly")).not.toBeChecked();
    // Undone with that blank form open, the answers go in it.
    act(() => lastUndo().revert());
    expect(audits()).toEqual([]);
    expect(answer("Partly")).toBeChecked();
  });

  it("saves Not sure as an answer, shows bars and Needs work, and shows Not sure again", async () => {
    renderPage();
    openTab("Scrum audit");
    await screen.findByRole("button", { name: "Save the audit" }, LOADED);
    for (const yes of screen.getAllByRole("radio", { name: "Yes" })) fireEvent.click(yes);
    const pick = (id: string, answer: string) =>
      fireEvent.click(
        within(screen.getByRole("radiogroup", { name: text(id) })).getByRole("radio", {
          name: answer,
        })
      );
    pick("sprint-length", "No");
    pick("daily-goal", "Partly");
    pick("review-next", "Not sure");
    fireEvent.click(screen.getByRole("button", { name: "Save the audit" }));
    expect(audits()).toHaveLength(1);
    const saved = audits()[0];
    expect(saved.lines.find((l) => l.itemId === "review-next")!.answer).toBe("not-sure");
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.AUDIT_SAVED,
      payload: { auditId: saved.id, lines: 28, no: 1 },
    });
    expect(lastUndo()).toMatchObject({ id: "sm-growth-audit-saved" });
    expect(screen.getByText("75%, 6 of 8 points")).toBeInTheDocument();
    const needs = screen.getByRole("region", { name: "Needs work" });
    expect(
      within(needs)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual([
      expect.stringContaining(text("sprint-length")),
      expect.stringContaining(text("daily-goal")),
    ]);

    // Opened again, the Not sure line comes back.
    cleanup();
    renderPage();
    openTab("Scrum audit");
    const unsure = await screen.findByRole("region", { name: "Not sure" }, LOADED);
    expect(within(unsure).getByText(text("review-next"))).toBeInTheDocument();
    expect(screen.getByText("100%, 4 of 4 points, 1 not sure")).toBeInTheDocument();
  });

  it("sends a line through both retro routes, each with its own sourceRef and sentTo", async () => {
    useWorkspaceStore.setState({
      smAudits: [audit({ "sprint-length": "no", "daily-goal": "partly" })],
    });
    renderPage();
    openTab("Scrum audit");
    fireEvent.keyDown(
      await screen.findByRole("button", { name: `Send to… ${text("sprint-length")}` }, LOADED),
      { key: "Enter" }
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Fix at the next retro" }));
    const card = (ws().retroBoards ?? [])[0].cards.at(-1)!;
    expect(card).toMatchObject({
      isActionItem: true,
      sourceRef: { tool: "sm-growth", id: "saud_a1:sprint-length", doc: "saud_a1" },
    });
    const line = () => audits()[0].lines.find((l) => l.itemId === "sprint-length")!;
    expect(line().sentTo).toEqual([
      expect.objectContaining({ route: "retro-action", targetId: card.id }),
    ]);
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.AUDIT_LINE_SENT,
      payload: { auditId: "saud_a1", route: "retro-action" },
    });

    fireEvent.keyDown(
      screen.getByRole("button", { name: new RegExp(`^Send to… ${text("daily-goal")}`) }),
      { key: "Enter" }
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Talk about it at the retro" }));
    const topic = (ws().retroBoards ?? [])[0].cards.at(-1)!;
    expect(topic.sourceRef).toEqual({
      tool: "sm-growth",
      id: "saud_a1:daily-goal",
      doc: "saud_a1",
    });
    expect(audits()[0].lines.find((l) => l.itemId === "daily-goal")!.sentTo).toEqual([
      expect.objectContaining({ route: "retro-topic", targetId: topic.id }),
    ]);
    // The other line's links are its own.
    expect(line().sentTo).toHaveLength(1);
  });

  it("greys an example audit's sends and says why once", async () => {
    useWorkspaceStore.setState({
      smAudits: [audit({ "sprint-length": "no", "daily-goal": "partly" }, { id: exampleId("a") })],
    });
    renderPage();
    openTab("Scrum audit");
    const sends = await screen.findAllByRole("button", { name: /^Send to… / }, LOADED);
    expect(sends).toHaveLength(2);
    for (const s of sends) expect(s).toBeDisabled();
    expect(screen.getAllByText("Example lines can't be sent.")).toHaveLength(1);
  });

  it("deletes an audit with Undo", async () => {
    useWorkspaceStore.setState({ smAudits: [audit()] });
    renderPage();
    openTab("Scrum audit");
    fireEvent.click(await screen.findByRole("button", { name: "Delete this audit" }, LOADED));
    expect(audits()).toEqual([]);
    expect(lastUndo()).toMatchObject({ id: "sm-growth-audit-deleted" });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.AUDIT_REMOVED,
      payload: { auditId: "saud_a1" },
    });
    act(() => lastUndo().revert());
    expect(audits()).toHaveLength(1);
  });

  it("numbers two audits of one day in the picker and the delete toast", async () => {
    useWorkspaceStore.setState({
      smAudits: [
        audit({}, { id: "saud_old", day: "2026-11-01" }),
        audit({}, { id: "saud_a1", createdAt: "2026-11-20T09:00:00.000Z" }),
        audit({ "sprint-length": "no" }, { id: "saud_a2", createdAt: "2026-11-20T15:00:00.000Z" }),
      ],
    });
    renderPage();
    openTab("Scrum audit");
    const picker = (await screen.findByLabelText("Audit", {}, LOADED)) as HTMLSelectElement;
    expect(Array.from(picker.options).map((o) => [o.value, o.text])).toEqual([
      ["saud_a2", "20 Nov 2026 (2)"],
      ["saud_a1", "20 Nov 2026 (1)"],
      ["saud_old", "1 Nov 2026"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Delete this audit" }));
    expect(lastUndo()).toMatchObject({ label: "Deleted the audit of 20 Nov 2026 (2)" });
    expect(audits().map((a) => a.id)).toEqual(["saud_old", "saud_a1"]);
  });
});

describe("Scrum Master Growth: Growth plan", () => {
  it("checks an own step: an area, its text and no duplicate", async () => {
    useWorkspaceStore.setState({ smGrowthSteps: [step()] });
    renderPage();
    openTab("Growth plan");
    const add = await screen.findByRole("button", { name: "Add step" }, LOADED);
    fireEvent.click(add);
    expect(screen.getByText("Pick an area.")).toBeInTheDocument();
    expect(screen.getByText("Write the step.")).toBeInTheDocument();
    expect(screen.getByLabelText("Step")).toHaveAttribute(
      "placeholder",
      "e.g. try one open question per 1:1"
    );
    fireEvent.change(screen.getByLabelText("Area"), { target: { value: "events" } });
    fireEvent.change(screen.getByLabelText("Step"), {
      target: { value: " open EVERY event with its purpose " },
    });
    fireEvent.click(add);
    expect(screen.getByText(STEP_ON_PLAN)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Step"), {
      target: { value: "Ask one open question per 1:1" },
    });
    fireEvent.click(add);
    expect(steps()).toHaveLength(2);
    expect(steps()[1]).toMatchObject({
      area: "events",
      text: "Ask one open question per 1:1",
      source: "own",
      status: "todo",
    });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.STEP_ADDED,
      payload: { stepId: steps()[1].id, area: "events", source: "own" },
    });
  });

  it("offers each area's ideas with their bands, adds one, then says it's on your plan", async () => {
    renderPage();
    openTab("Growth plan");
    fireEvent.click(await screen.findByRole("button", { name: "Show the ideas" }, LOADED));
    fireEvent.change(screen.getByLabelText("Ideas for"), { target: { value: "product" } });
    const ideas = screen.getByRole("list", { name: "Ideas for Helping the Product Owner" });
    expect(within(ideas).getByText("Starting out")).toBeInTheDocument();
    expect(within(ideas).getByText("Growing")).toBeInTheDocument();
    expect(within(ideas).getByText("Strong")).toBeInTheDocument();
    const [first] = within(ideas).getAllByRole("button", { name: /^Add: / });
    fireEvent.click(first);
    expect(steps()).toHaveLength(1);
    expect(steps()[0]).toMatchObject({ area: "product", source: "idea" });
    const onPlan = within(ideas).getByText("On your plan");
    expect(onPlan).toHaveTextContent(`On your plan: ${steps()[0].text}`);
    // The Add button left with the add: focus moves to what took its place.
    await waitFor(() => expect(onPlan).toHaveFocus());
    expect(within(ideas).getAllByRole("button", { name: /^Add: / })).toHaveLength(2);
  });

  it("keeps at most 30 steps open", async () => {
    useWorkspaceStore.setState({
      smGrowthSteps: [
        ...Array.from({ length: 30 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
        step({ id: "closed", text: "Closed one", status: "dropped" }),
      ],
    });
    renderPage();
    openTab("Growth plan");
    fireEvent.click(await screen.findByRole("button", { name: "Show the ideas" }, LOADED));
    fireEvent.click(screen.getAllByRole("button", { name: /^Add: / })[0]);
    expect(screen.getByRole("alert")).toHaveTextContent("Finish or drop a step first.");
    fireEvent.click(screen.getByRole("button", { name: "Reopen: Closed one" }));
    expect(steps().find((s) => s.id === "closed")!.status).toBe("dropped");
    expect(steps()).toHaveLength(31);
  });

  it("moves a step, announcing it once, and Done cheers and logs in the same tick", async () => {
    useWorkspaceStore.setState({ smGrowthSteps: [step()] });
    renderPage();
    openTab("Growth plan");
    fireEvent.click(await screen.findByRole("button", { name: `Start: ${step().text}` }, LOADED));
    expect(steps()[0].status).toBe("doing");
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.STEP_UPDATED,
      payload: { stepId: "gstep_s1", status: "doing" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        `Moved "${step().text}" to Doing.`
      )
    );
    expect(screen.getByRole("region", { name: "Doing" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `Done: ${step().text}` }));
    expect(steps()[0]).toMatchObject({ status: "done", doneAt: todayLocalISO() });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.STEP_DONE,
      payload: { stepId: "gstep_s1", area: "events" },
    });
    // The cheer came right after the log, in the same handler.
    expect(cheers).toEqual([["sm-growth", "done", logs.length]]);
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("data-step-heading", "gstep_s1")
    );
  });

  it("adds evidence with its day, up to ten a step", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({
      id: `e${i}`,
      day: "2026-11-01",
      text: `Tried ${i}`,
    }));
    useWorkspaceStore.setState({ smGrowthSteps: [step({ evidence: nine })] });
    renderPage();
    openTab("Growth plan");
    fireEvent.click(
      await screen.findByRole("button", { name: `Add evidence: ${step().text}` }, LOADED)
    );
    const box = screen.getByLabelText(`What you tried, for: ${step().text}`);
    expect(box).toHaveAttribute("placeholder", "e.g. what I tried and what changed");
    fireEvent.click(screen.getByRole("button", { name: "Save evidence" }));
    expect(screen.getByText("Write what you tried.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "Asked one open question in every 1:1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save evidence" }));
    expect(steps()[0].evidence).toHaveLength(10);
    expect(steps()[0].evidence![9]).toMatchObject({
      day: todayLocalISO(),
      text: "Asked one open question in every 1:1",
    });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.EVIDENCE_ADDED,
      payload: { stepId: "gstep_s1" },
    });
    fireEvent.click(screen.getByRole("button", { name: `Add evidence: ${step().text}` }));
    expect(screen.getByText(EVIDENCE_FULL)).toBeInTheDocument();
  });

  it("deletes a step with Undo and moves focus to the next one", async () => {
    useWorkspaceStore.setState({
      smGrowthSteps: [step(), step({ id: "gstep_s2", text: "Second step" })],
    });
    renderPage();
    openTab("Growth plan");
    fireEvent.click(await screen.findByRole("button", { name: `Delete: ${step().text}` }, LOADED));
    expect(steps().map((s) => s.id)).toEqual(["gstep_s2"]);
    expect(lastUndo()).toMatchObject({ id: "sm-growth-step-deleted" });
    expect(logs.at(-1)).toEqual({
      action: SM_GROWTH_ACTIONS.STEP_REMOVED,
      payload: { stepId: "gstep_s1" },
    });
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("data-step-heading", "gstep_s2")
    );
    act(() => lastUndo().revert());
    expect(steps()).toHaveLength(2);
  });
});

describe("Scrum Master Growth: links, saving lines and the export", () => {
  it("opens a check or an audit from ?round=", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [check("asmt_c1", "2026-08-01"), check("asmt_c2", "2026-11-01")],
      smAudits: [audit({}, { id: "saud_old", day: "2026-10-01" }), audit({}, { id: "saud_new" })],
    });
    window.history.replaceState(null, "", "/sm-growth?round=asmt_c1");
    renderPage();
    expect(await screen.findByText(/^Round 1, 1 Aug 2026/, {}, LOADED)).toBeInTheDocument();
    expect(window.location.search).toBe("");
    cleanup();
    window.history.replaceState(null, "", "/sm-growth?round=saud_old");
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Scrum audit" })).toHaveAttribute(
        "data-state",
        "active"
      )
    );
    expect(await screen.findByText(/^Answered on 1 Oct 2026/, {}, LOADED)).toBeInTheDocument();
  });

  it("opens the plan on ?step= with that step focused, and a tab on ?tab=", async () => {
    useWorkspaceStore.setState({
      smGrowthSteps: [step(), step({ id: "gstep_s2", text: "Second step" })],
    });
    window.history.replaceState(null, "", "/sm-growth?step=gstep_s2");
    renderPage();
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("data-step-heading", "gstep_s2")
    );
    cleanup();
    window.history.replaceState(null, "", "/sm-growth?tab=plan");
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Growth plan" })).toHaveAttribute(
        "data-state",
        "active"
      )
    );
  });

  it("says where the audits and plan are saved, for a visitor and the owner, on Audit and Plan only", async () => {
    renderPage();
    await screen.findByTestId("run-panel", {}, LOADED);
    expect(screen.queryByText(SM_GROWTH_SAVED_LINE.visitor)).toBeNull();
    openTab("Growth plan");
    expect(await screen.findByText(SM_GROWTH_SAVED_LINE.visitor, {}, LOADED)).toBeInTheDocument();
    cleanup();
    signedIn.value = { status: "authenticated", user: { id: "owner" } };
    renderPage();
    openTab("Scrum audit");
    expect(await screen.findByText(SM_GROWTH_SAVED_LINE.owner, {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByText(SM_GROWTH_SAVED_LINE.visitor)).toBeNull();
  });

  it("exports the check, the audit and the plan once they have loaded", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(exported.markdown).toContain("| The Sprint and its goal |"), LOADED);
    expect(exported.filename).toBe("scrum-master-growth");
    expect(exported.markdown).toContain("# Scrum Master Growth");
    expect(exported.markdown).toContain("### Round 2");
    expect(exported.markdown).toContain("## Growth plan");
  });
});
