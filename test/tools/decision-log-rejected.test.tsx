/**
 * A proposal that is turned down. "Rewrite billing in Rust: no, not worth
 * the cost" could only be saved as accepted, under the title of the thing
 * refused, or left open and chased after two weeks.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/daci";
import "@/lib/actions/tools/decision-log";
import "@/lib/actions/tools/rapid-decision";
import { generateDaciPrompts } from "@/lib/ai-prompts/daci";
import { generateDecisionLogPrompts } from "@/lib/ai-prompts/decision-log";
import { generateRapidPrompts } from "@/lib/ai-prompts/rapid-decision";
import {
  decisionIssues,
  decisionVerdict,
  isDecided,
  legacyStatusOf,
  reopen,
  supersede,
  timeToDecide,
  turnDown,
} from "@/lib/decisions/model";
import { getNextStepRule } from "@/lib/tools/next-steps";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Decision, Workspace } from "@/lib/stores/workspace-types";
import { decisionToMarkdown } from "@/app/(tools)/decision-log/markdown";
import { validateDecide } from "@/app/(tools)/decision-log/decide-form";
import { replacementError, replacementsFor } from "@/app/(tools)/decision-log/view";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { DecisionLogClient } from "@/app/(tools)/decision-log/decision-log-client";

const TODAY = "2026-12-23";
const RUST: Decision = {
  id: "d2",
  number: 2,
  template: "adr",
  title: "Rewrite billing in Rust",
  decision: "",
  status: "proposed",
  date: "2026-12-01",
  options: [{ id: "o1", text: "Rust" }],
};
const POSTGRES: Decision = {
  ...RUST,
  id: "d1",
  number: 1,
  title: "Use Postgres",
  options: undefined,
};
const DECIDED: Decision = {
  ...POSTGRES,
  status: "accepted",
  decision: "We will use Postgres.",
  decidedAt: "2026-12-10",
};
const NO = { outcome: "Not worth the cost.", decider: "Priya", date: "2026-12-05" };
const stored = (id = "d2") => useWorkspaceStore.getState().decisions.find((d) => d.id === id)!;
const act2 = (id: string, params: object) =>
  registry.get(id)!.handler(params as never, {} as never) as Promise<Record<string, unknown>>;

function Providers({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <LiveAnnouncerProvider>{children}</LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 12));
  toastSpy.mockClear();
  localStorage.clear();
  useWorkspaceStore.setState({
    decisions: [{ ...RUST }],
    daciDecisions: [],
    rapidDecisions: [],
    teamMembers: [],
  });
});
afterEach(() => vi.useRealTimers());

describe("the record", () => {
  const no = turnDown(RUST, NO);

  it("is rejected, with the reason, who and when, and no option", () => {
    expect(no).toMatchObject({
      status: "rejected",
      decision: "Not worth the cost.",
      decider: "Priya",
      decidedAt: "2026-12-05",
      number: 2,
    });
    expect(turnDown({ ...RUST, chosenOptionId: "o1" }, NO)).not.toHaveProperty("chosenOptionId");
    expect(decisionVerdict([no], TODAY)).toBe("1 decision: 1 rejected.");
    // Left open it was "Proposed 22 days ago and still not decided."
    expect(decisionIssues(no, TODAY)).toEqual([]);
    expect(decisionIssues({ ...no, decision: " " }, TODAY)[0].message).toBe(
      "Turned down, but why isn't written down."
    );
  });

  it("counts as decided for the tools it came from and for the time decisions take", () => {
    expect(isDecided("rejected")).toBe(true);
    expect([legacyStatusOf(no, "daci"), legacyStatusOf(no, "rapid")]).toEqual([
      "decided",
      "decided",
    ]);
    expect(timeToDecide([no, no, no])).toEqual({ medianDays: 4, n: 3 });
  });

  it("replaces nothing, and is reopened with its reason still there", () => {
    expect(replacementError([no, POSTGRES], POSTGRES, "d2")).toBe("not_in_force");
    expect(replacementsFor([no, POSTGRES], POSTGRES)).toEqual([]);
    expect(reopen(no, TODAY)).toMatchObject({
      status: "proposed",
      reopenedAt: TODAY,
      decision: "Not worth the cost.",
    });
  });

  it("leaves what it replaced with nothing in force, and says so", () => {
    // ADR-0001 was replaced by the proposal that was then turned down: the log
    // read "1 rejected, 1 superseded" with nothing left to do.
    const old = supersede({ ...POSTGRES, status: "accepted", decision: "Postgres." }, "d2")!;
    const log = [no, old];
    expect(decisionIssues(old, TODAY, log)).toEqual([
      {
        kind: "replacement_rejected",
        message:
          "Replaced by ADR-0002, which was turned down: reopen this one, or name another replacement.",
      },
    ]);
    // Still open or accepted, the replacement stands.
    expect(decisionIssues(old, TODAY, [RUST, old])).toEqual([]);
    expect(decisionIssues(old, TODAY, [{ ...no, status: "accepted" }, old])).toEqual([]);
    expect(decisionToMarkdown(old, log)).toContain(
      "- **Superseded by:** ADR-0002 · Rewrite billing in Rust (turned down since, so it replaces nothing)"
    );
    const rule = getNextStepRule("decision-log")!;
    expect(rule.steps(rule.select({ decisions: log } as Partial<Workspace> as Workspace))).toEqual([
      expect.objectContaining({
        id: "decision-replacement",
        label: "Reopen “Use Postgres”, or name its replacement",
      }),
    ]);
    const [prompt] = generateDecisionLogPrompts({ decisions: log, today: TODAY });
    expect(prompt.prompt).toContain("- ADR-0001: Replaced by ADR-0002, which was turned down");
  });

  it("is in the lifecycle the three AI prompts describe", () => {
    // "proposed → accepted → deprecated or superseded" over a table with Rejected in it.
    const life =
      "proposed → accepted, or rejected with the reason; an accepted one can be deprecated or superseded later.";
    const one = (template: Decision["template"]) => ({
      decisions: [{ ...no, template }],
      today: TODAY,
    });
    for (const [p] of [
      generateDecisionLogPrompts(one("adr")),
      generateDaciPrompts(one("daci")),
      generateRapidPrompts(one("rapid")),
    ]) {
      expect(p.prompt).toContain(life);
      expect(p.prompt).toContain("Rejected");
    }
  });

  it("heads a reopened record's old text as last time's, in the export and the prompt", () => {
    const again = reopen(turnDown(RUST, NO), TODAY);
    const md = decisionToMarkdown(again, [again]);
    expect(md).toContain(`### Last decided\n\n${NO.outcome}`);
    expect(md).not.toContain("### Decision");
    const [prompt] = generateDecisionLogPrompts({ decisions: [again], today: TODAY });
    expect(prompt.prompt).toContain(`Last time: ${NO.outcome}`);
    // Decided, and a proposal with nothing written, read as before.
    expect(decisionToMarkdown(DECIDED, [DECIDED])).toContain("### Decision\n\nWe will use");
    expect(decisionToMarkdown(RUST, [RUST])).toContain("### Decision\n\n_Not decided yet._");
  });

  it("says so in Markdown", () => {
    const md = decisionToMarkdown(no, [no]);
    expect(md).toContain("- **Status:** Rejected");
    expect(md).toContain("### Why not\n\nNot worth the cost.");
    expect(md).not.toContain("(chosen)");
  });

  it("needs a reason, and DACI its Approver", () => {
    const draft = { outcome: "", chosenOptionId: "", decider: "", date: TODAY };
    expect(validateDecide(RUST, draft, TODAY, [], true)).toMatchObject({
      ok: false,
      errors: { outcome: "Write down why not." },
    });
    expect(
      validateDecide({ ...RUST, template: "daci" }, { ...draft, outcome: "No" }, TODAY, [], true)
    ).toMatchObject({ ok: false, errors: { decider: "Name the Approver before deciding." } });
  });
});

describe("on the page", () => {
  const openRecord = () => {
    render(<DecisionLogClient />, { wrapper: Providers });
    fireEvent.click(
      screen.getByRole("button", { name: /Rewrite billing in Rust/, expanded: false })
    );
  };

  it("is turned down with why, undone from the toast, and reopened", () => {
    openRecord();
    fireEvent.click(screen.getByRole("button", { name: "Turn it down" }));
    const form = screen.getByLabelText(/^Why not/).closest("form")!;
    // The button that had focus is gone: the form takes it.
    expect(screen.getByLabelText(/^Why not/)).toHaveFocus();
    // A no picks none of the options.
    expect(within(form).queryByLabelText("Option chosen")).toBeNull();
    fireEvent.submit(form);
    expect(within(form).getByText("Write down why not.")).toBeInTheDocument();
    expect(stored().status).toBe("proposed");
    fireEvent.change(within(form).getByLabelText(/^Why not/), {
      target: { value: "Not worth the cost." },
    });
    fireEvent.submit(form);
    expect(stored()).toMatchObject({ status: "rejected", decidedAt: TODAY });
    expect(screen.getByText("1 decision: 1 rejected.")).toBeInTheDocument();
    expect(toastSpy.mock.calls.at(-1)![0]).toBe("Turned down ADR-0002");
    expect(screen.queryByRole("button", { name: "Deprecate" })).toBeNull();

    const undo = toastSpy.mock.calls.at(-1)![1].action.onClick;
    act(() => undo());
    expect(stored().status).toBe("proposed");
  });

  it("shows the reason and Reopen on a rejected record", () => {
    useWorkspaceStore.setState({ decisions: [turnDown(RUST, NO)] });
    openRecord();
    expect(screen.getByText("Why not")).toBeInTheDocument();
    expect(screen.queryByText("Option chosen")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(stored().status).toBe("proposed");
    expect(screen.getByText(/Last decided: Not worth the cost\./)).toBeInTheDocument();
  });

  it("asks for the new decision after a refusal, never offers the old reason as it", () => {
    useWorkspaceStore.setState({ decisions: [reopen(turnDown(RUST, NO), TODAY)] });
    openRecord();
    fireEvent.click(screen.getByRole("button", { name: "Record the decision" }));
    const box = screen.getByLabelText(/^What was decided/);
    expect(box).toHaveValue("");
    // One press used to accept "Not worth the cost." as what was decided.
    fireEvent.submit(box.closest("form")!);
    expect(stored()).toMatchObject({ status: "proposed", decision: "Not worth the cost." });
  });

  it("takes another replacement for a record whose first one was turned down", () => {
    const old = supersede({ ...POSTGRES, status: "accepted", decision: "Postgres." }, "d2")!;
    const mysql: Decision = { ...RUST, id: "d3", number: 3, title: "Use MySQL" };
    useWorkspaceStore.setState({ decisions: [mysql, turnDown(RUST, NO), old] });
    render(<DecisionLogClient />, { wrapper: Providers });
    fireEvent.click(screen.getByRole("button", { name: /Use Postgres/, expanded: false }));
    expect(screen.getByText(/^Replaced by ADR-0002, which was turned down/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("The record that replaces ADR-0001"), {
      target: { value: "d3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Supersede" }));
    expect(stored("d1")).toMatchObject({ status: "superseded", supersededBy: "d3" });
    // One that stands is replaced: no picker on the old record.
    expect(screen.queryByLabelText("The record that replaces ADR-0001")).toBeNull();
  });

  it("gives focus to the form it opens, and back to its own button when cancelled", () => {
    openRecord();
    fireEvent.click(screen.getByRole("button", { name: "Record the decision" }));
    expect(screen.getByLabelText(/^What was decided/)).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Record the decision" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Turn it down" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Turn it down" })).toHaveFocus();
  });
});

describe("the agent", () => {
  it("turns a proposal down with decide, never with an option", async () => {
    expect(
      await act2("tool.decision_log.decide", {
        id: "d2",
        outcome: "Not worth it.",
        rejected: true,
        chosenOption: "Rust",
      })
    ).toMatchObject({ decided: false, reason: "invalid" });
    expect(
      await act2("tool.decision_log.decide", { id: "d2", outcome: "Not worth it.", rejected: true })
    ).toMatchObject({ decided: true, label: "ADR-0002" });
    expect(stored()).toMatchObject({ status: "rejected", decision: "Not worth it." });
    expect(await act2("tool.decision_log.list_state", {})).toMatchObject({
      byStatus: { rejected: 1, accepted: 0 },
      verdict: "1 decision: 1 rejected.",
    });
  });

  it.each([
    ["daci", "tool.daci.set_status", "revisit"],
    ["rapid", "tool.rapid_decision.set_status", "open"],
  ] as const)("can't carry out a %s that was turned down", async (template, verb, again) => {
    // It came back accepted and carried out, with "Not worth the cost." as the decision.
    const no = { ...turnDown(RUST, NO), template };
    useWorkspaceStore.setState({ decisions: [no] });
    expect(await act2(verb, { id: "d2", status: "implemented" })).toMatchObject({
      updated: false,
      reason: "rejected",
      message: expect.stringMatching(/^It was turned down, so there is nothing to carry out\./),
    });
    expect(stored()).toEqual(no);
    expect(await act2(verb, { id: "d2", status: again })).toMatchObject({ updated: true });
    // Reopened, the reason for the no is still its text: it isn't what gets decided.
    for (const status of ["decided", "implemented"]) {
      expect(await act2(verb, { id: "d2", status })).toMatchObject({
        updated: false,
        reason: "needs_outcome",
        message:
          "Its text is from last time, not what is decided now: use tool.decision_log.decide, which writes the outcome with the status.",
      });
    }
    expect(stored()).toMatchObject({ status: "proposed", decision: NO.outcome });
    expect(
      await act2("tool.decision_log.decide", { id: "d2", outcome: "Rewrite the ledger only." })
    ).toMatchObject({ decided: true });
    expect(await act2(verb, { id: "d2", status: "implemented" })).toMatchObject({ updated: true });
    expect(stored()).toMatchObject({
      status: "accepted",
      implementedAt: TODAY,
      decision: "Rewrite the ledger only.",
    });
  });

  it("never lets a status alone turn a reason into a decision, or a decision into a reason", async () => {
    const set = (d: Decision, status: string) => {
      useWorkspaceStore.setState({ decisions: [d] });
      return act2("tool.decision_log.set_status", { id: d.id, status });
    };
    const no = turnDown(RUST, NO);
    const refused: [Decision, string, RegExp][] = [
      [no, "accepted", /^Its text says why it was turned down, not what is decided now:/],
      [reopen(no, TODAY), "accepted", /^Its text is from last time, not what is decided now:/],
      [DECIDED, "rejected", /^Its text says what was decided, not why not:/],
      [reopen(DECIDED, TODAY), "rejected", /^Its text is from last time, not why not:/],
      [{ ...RUST, decision: "Rewrite it." }, "rejected", /^Its text says what was proposed, not/],
    ];
    for (const [d, status, message] of refused) {
      expect(await set(d, status)).toMatchObject({
        updated: false,
        reason: "needs_outcome",
        message: expect.stringMatching(message),
      });
      expect(stored(d.id)).toEqual(d);
    }
    // Nothing written, a first proposal's own text, or a decision back in force: as before.
    const fine: [Decision, string][] = [
      [{ ...no, decision: "" }, "accepted"],
      [{ ...DECIDED, decision: " " }, "rejected"],
      [{ ...RUST, decision: "Rewrite it." }, "accepted"],
      [{ ...DECIDED, status: "deprecated" }, "accepted"],
      [no, "proposed"],
    ];
    for (const [d, status] of fine) {
      expect(await set(d, status)).toMatchObject({ updated: true });
      expect(stored(d.id)?.status).toBe(status);
    }
  });

  it("reads and sets the status as one of the lifecycle's", async () => {
    expect(
      await act2("tool.decision_log.set_status", { id: "d2", status: "rejected" })
    ).toMatchObject({ updated: true });
    expect(stored()).toMatchObject({ status: "rejected", decidedAt: TODAY });
    useWorkspaceStore.setState({ decisions: [turnDown(RUST, NO), { ...POSTGRES }] });
    expect(
      await act2("tool.decision_log.supersede", { id: "d1", supersededBy: "d2" })
    ).toMatchObject({ superseded: false, reason: "replacement_not_in_force" });
  });
});
