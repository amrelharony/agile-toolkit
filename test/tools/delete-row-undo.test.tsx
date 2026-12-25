import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace, WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Five AI and survey tools deleted a row at one tap, for good: a finger on
 * the bin next to "Mark resolved" lost the incident. Each delete says so
 * now and can be undone, with the canvas cards it unpinned.
 */

const { toastSpy } = vi.hoisted(() => ({
  toastSpy: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({ isReady: false, openSettings: vi.fn() }),
}));
vi.mock("@/lib/auth/use-is-owner", () => ({ useIsOwner: () => false }));

import { AgenticWorkflowClient } from "@/app/(tools)/agentic-workflow/agentic-workflow-client";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";
import { DevexSurveyClient } from "@/app/(tools)/devex-survey/devex-survey-client";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";

const state = () => useWorkspaceStore.getState();
const ids = (list: readonly { id: string }[] | undefined) => (list ?? []).map((x) => x.id);
const undo = (at = -1) => {
  const { action } = toastSpy.mock.calls.at(at)![1] as { action: { onClick: () => void } };
  act(() => action.onClick());
};
const said = () => toastSpy.mock.calls.at(-1)![0];
const press = (name: string | RegExp, nth = 0) =>
  fireEvent.click(screen.getAllByRole("button", { name })[nth]);
const AT = "2026-12-01T09:00:00.000Z";

const card = (tool: string, entityId: string): WhiteboardObject =>
  ({
    id: `card-${entityId}`,
    boardId: "b",
    kind: "sticky",
    text: "Pinned",
    version: 1,
    updatedAt: AT,
    sourceRef: { tool, entityId },
  }) as unknown as WhiteboardObject;

const EMPTY: Partial<Workspace> = {
  hallucinations: [],
  redTeamFindings: [],
  hitlReviews: [],
  agentWorkflows: [],
  agentNodes: [],
  devexSurveys: [],
  whiteboardObjects: [],
};

beforeEach(() => {
  toastSpy.mockClear();
  useWorkspaceStore.setState(EMPTY);
});

describe("a deleted row can be brought back", () => {
  it("in the Hallucination Log, at its old place and with its canvas card pinned", () => {
    const row = (id: string, feature: string) => ({
      id,
      feature,
      input: "Question",
      actual: "Answer",
      severity: "high" as const,
      loggedAt: AT,
    });
    const rows = [row("a", "Refunds"), row("b", "Shipping"), row("c", "Returns")];
    useWorkspaceStore.setState({
      hallucinations: rows,
      whiteboardObjects: [card("hallucination", "b"), card("hallucination", "a")],
    });
    render(<HallucinationLogClient />);
    press("Remove hallucination: Shipping");
    expect(ids(state().hallucinations)).toEqual(["a", "c"]);
    expect(state().whiteboardObjects![0].sourceRef).toBeUndefined();
    expect(said()).toBe("Deleted “Shipping”");
    // One logged since stays.
    act(() => state().upsertHallucination(row("d", "Billing")));
    undo();
    expect(ids(state().hallucinations).filter((id) => id !== "d")).toEqual(["a", "b", "c"]);
    expect(ids(state().hallucinations)).toContain("d");
    expect(state().hallucinations!.find((x) => x.id === "b")).toEqual(rows[1]);
    expect(state().whiteboardObjects![0]).toMatchObject({
      sourceRef: { tool: "hallucination", entityId: "b" },
      version: 3,
    });
    expect(state().whiteboardObjects![1].version).toBe(1);
  });

  it("in AI Red Team", () => {
    const finding = {
      id: "f",
      attackVector: "Prompt injection",
      successful: true,
      severity: "high" as const,
      loggedAt: AT,
    };
    useWorkspaceStore.setState({ redTeamFindings: [finding] });
    render(<AIRedTeamClient />);
    press("Remove finding: Prompt injection");
    expect(state().redTeamFindings).toEqual([]);
    expect(said()).toBe("Deleted “Prompt injection”");
    undo();
    expect(state().redTeamFindings).toEqual([finding]);
  });

  it("in HITL Quality, also a review with no feature named", () => {
    const review = { id: "r", rating: 4 as const, agreedWithModel: true, loggedAt: AT };
    useWorkspaceStore.setState({ hitlReviews: [review] });
    render(<HitlQualityClient />);
    press("Remove review");
    expect(state().hitlReviews).toEqual([]);
    undo();
    expect(state().hitlReviews).toEqual([review]);
  });

  it("in Agentic Workflow: a workflow with its steps, open again, and one step with its links", () => {
    const step = (id: string, next?: string[]) => ({
      id,
      workflowId: "w",
      label: `Step ${id}`,
      kind: "tool" as const,
      ...(next ? { next } : {}),
    });
    const before = {
      agentWorkflows: [
        { id: "w", name: "Triage" },
        { id: "v", name: "Reply" },
      ],
      agentNodes: [step("1", ["2"]), step("2"), { ...step("3"), workflowId: "v" }],
    };
    useWorkspaceStore.setState(before);
    render(<AgenticWorkflowClient />);
    press("Remove step: Step 2");
    expect(state().agentNodes![0].next).toEqual([]);
    undo();
    expect(state().agentNodes).toEqual(before.agentNodes);

    press("Remove workflow Triage");
    expect(ids(state().agentWorkflows)).toEqual(["v"]);
    expect(ids(state().agentNodes)).toEqual(["3"]);
    expect(said()).toBe("Deleted “Triage”");
    expect(toastSpy.mock.calls.at(-1)![1]).toMatchObject({ description: "With its 2 steps." });
    expect(screen.queryByText("Step 1")).toBeNull();
    undo();
    expect(state().agentWorkflows).toEqual(before.agentWorkflows);
    expect(state().agentNodes).toEqual(before.agentNodes);
    expect(screen.getByRole("button", { name: "Triage" }).getAttribute("aria-pressed")).toBe(
      "true"
    );
    expect(screen.getByText("Step 1")).toBeTruthy();
  });

  it("in the DevEx Survey, and two deletes come back on their own", () => {
    const answer = (id: string, respondent: string) => ({
      id,
      respondent,
      date: "2026-12-01",
      flowState: 4,
      feedbackLoops: 3,
      cognitiveLoad: 2,
    });
    const before = [answer("a", "Mona"), answer("b", "Omar"), answer("c", "Sara")];
    useWorkspaceStore.setState({
      devexSurveys: [{ id: "devexSurvey:current", responses: before }],
    });
    const responses = () => state().devexSurveys![0].responses;
    render(<DevexSurveyClient />);
    press(/^Remove response from/, 0);
    press(/^Remove response from/, 0);
    expect(responses()).toHaveLength(1);
    undo(0);
    undo(1);
    expect(responses()).toEqual(before);
  });
});
