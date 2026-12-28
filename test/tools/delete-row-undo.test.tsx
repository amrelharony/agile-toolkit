import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType, ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  LLMEval,
  ModelEntry,
  PromptVersion,
  RlhfPair,
  TokenSpend,
  VectorCollection,
  WhiteboardObject,
  Workspace,
} from "@/lib/stores/workspace-types";

/**
 * These AI and survey tools deleted a row at one tap, for good: a finger on
 * the bin next to "Mark resolved" lost the incident. Each delete says so
 * now and can be undone, with the canvas cards it unpinned, and the
 * keyboard's place goes to the row beside it.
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
import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";
import { ModelCardClient } from "@/app/(tools)/model-card/model-card-client";
import { ModelComparisonClient } from "@/app/(tools)/model-comparison/model-comparison-client";
import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";
import { PromptRegistryClient } from "@/app/(tools)/prompt-registry/prompt-registry-client";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";
import { VectorStoreInventoryClient } from "@/app/(tools)/vector-store-inventory/vector-store-inventory-client";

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
  rlhfPairs: [],
  prompts: [],
  models: [],
  llmEvals: [],
  tokenSpend: [],
  vectorCollections: [],
  modelCards: [],
  modelMigrations: [],
  whiteboardObjects: [],
};

/** One tool's rows: what it lists, the page, and the box the next row is typed in. */
interface RowTool {
  tool: string;
  list: "rlhfPairs" | "prompts" | "models" | "llmEvals" | "tokenSpend" | "vectorCollections";
  /** The canvas card's name for it. */
  pin: string;
  rows: [{ id: string }, { id: string }];
  Page: ComponentType;
  /** The remove button of the first row, in the order the page lists them. */
  remove: string | RegExp;
  /** What the notice calls it. */
  called: string;
  firstBox: string;
}

const ROW_TOOLS: RowTool[] = [
  {
    tool: "the RLHF Log",
    list: "rlhfPairs",
    pin: "rlhfPair",
    rows: [
      { id: "a", prompt: "Refund?", responseA: "x", responseB: "y", winner: "A", loggedAt: AT },
      { id: "b", prompt: "Ship?", responseA: "x", responseB: "y", winner: "tie", loggedAt: AT },
    ] as [RlhfPair, RlhfPair],
    Page: RlhfLogClient,
    remove: "Remove pair",
    called: "Refund?",
    firstBox: "Prompt",
  },
  {
    tool: "the Prompt Registry",
    list: "prompts",
    pin: "prompt",
    rows: [
      { id: "a", name: "Greet", version: "1.0.0", body: "Hi", status: "production" },
      { id: "b", name: "Reply", version: "1.0.0", body: "Yes", status: "draft" },
    ] as [PromptVersion, PromptVersion],
    Page: PromptRegistryClient,
    remove: /^Remove /,
    called: "Greet@1.0.0",
    firstBox: "Prompt name",
  },
  {
    tool: "Model Comparison",
    list: "models",
    pin: "model",
    rows: [
      { id: "a", name: "Atlas", vendor: "Acme", evalScore: 0.9, status: "production", version: 3 },
      { id: "b", name: "Borea", vendor: "Acme", evalScore: 0.8, status: "evaluation" },
    ] as [ModelEntry, ModelEntry],
    Page: ModelComparisonClient,
    remove: /^Remove /,
    called: "Atlas",
    firstBox: "Model name",
  },
  {
    tool: "the LLM Eval Tracker",
    list: "llmEvals",
    pin: "llmEval",
    rows: [
      { id: "a", model: "atlas", dataset: "refunds", score: 0.9, recordedAt: AT },
      { id: "b", model: "atlas", dataset: "returns", score: 0.8, recordedAt: AT },
    ] as [LLMEval, LLMEval],
    Page: LLMEvalTrackerClient,
    remove: /^Remove eval/,
    called: "atlas on refunds",
    firstBox: "Model",
  },
  {
    tool: "the Token-Cost Tracker",
    list: "tokenSpend",
    pin: "tokenSpend",
    rows: [
      ["a", "Search"],
      ["b", "Chat"],
    ].map(([id, feature]) => ({
      id,
      feature,
      model: "atlas",
      date: "2026-12-01",
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 2,
    })) as [TokenSpend, TokenSpend],
    Page: TokenCostTrackerClient,
    remove: /^Remove spend entry/,
    called: "Search on 2026-12-01",
    firstBox: "Feature",
  },
  {
    tool: "the Vector Store Inventory",
    list: "vectorCollections",
    pin: "vectorCollections",
    rows: [
      { id: "a", name: "docs", embeddingModel: "e", dim: 8, docCount: 1 },
      { id: "b", name: "tickets", embeddingModel: "e", dim: 8, docCount: 1 },
    ] as [VectorCollection, VectorCollection],
    Page: VectorStoreInventoryClient,
    remove: /^Remove collection/,
    called: "docs",
    firstBox: "Collection name",
  },
];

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

  it.each(ROW_TOOLS)(
    "in $tool, with its canvas card, and the focus stays in the list",
    async ({ list, pin, rows, Page, remove, called, firstBox }) => {
      useWorkspaceStore.setState({ [list]: rows, whiteboardObjects: [card(pin, "a")] });
      render(<Page />);
      press(remove);
      expect(ids(state()[list])).toEqual(["b"]);
      expect(state().whiteboardObjects![0].sourceRef).toBeUndefined();
      expect(said()).toBe(`Deleted “${called}”`);
      await waitFor(() => expect(screen.getByRole("button", { name: remove })).toHaveFocus());

      press(remove);
      expect(state()[list]).toEqual([]);
      await waitFor(() => expect(screen.getByLabelText(firstBox)).toHaveFocus());

      undo(1);
      undo(0);
      expect(state()[list]).toEqual(rows);
      expect(state().whiteboardObjects![0].sourceRef).toEqual({ tool: pin, entityId: "a" });
    }
  );

  it("in Model Migration: a step at its old place, ticked as it was", async () => {
    render(<ModelMigrationClient />);
    press("Run the eval suite on the new model with today's prompt");
    const steps = () => state().modelMigrations![0].steps;
    const before = steps();
    press("Remove step Run the eval suite on the new model with today's prompt");
    expect(steps()).toHaveLength(before.length - 1);
    expect(said()).toMatch(/^Deleted “Run the eval suite on the new model/);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: `Remove step ${before[2].text}` })).toHaveFocus()
    );
    undo();
    expect(steps()).toEqual(before);
    expect(steps()[1].done).toBe(true);
  });

  it("and the focus stays in the list in the tools that had an Undo already", async () => {
    const log = { loggedAt: AT, severity: "high" as const };
    useWorkspaceStore.setState({
      hallucinations: ["Refunds", "Returns"].map((feature, i) => ({
        ...log,
        id: `h${i}`,
        feature,
        input: "Q",
        actual: "A",
      })),
      redTeamFindings: ["Injection", "Jailbreak"].map((attackVector, i) => ({
        ...log,
        id: `r${i}`,
        attackVector,
        successful: true,
      })),
      hitlReviews: [4, 5].map((rating, i) => ({
        id: `q${i}`,
        rating: rating as 4 | 5,
        agreedWithModel: true,
        loggedAt: AT,
      })),
      modelCards: ["Atlas", "Borea"].map((modelName, i) => ({
        id: `m${i}`,
        modelName,
        updatedAt: AT,
      })) as Workspace["modelCards"],
      agentWorkflows: [{ id: "w", name: "Triage" }],
      agentNodes: ["Read", "Reply"].map((label, i) => ({
        id: `n${i}`,
        workflowId: "w",
        label,
        kind: "tool" as const,
      })),
    });
    const cases: [ComponentType, RegExp, string][] = [
      [HallucinationLogClient, /^Remove hallucination/, "Feature (optional)"],
      [AIRedTeamClient, /^Remove finding/, "Attack vector"],
      [HitlQualityClient, /^Remove review/, "Feature"],
      [ModelCardClient, /^Remove model card/, "Model name"],
      [AgenticWorkflowClient, /^Remove step/, "Step label"],
    ];
    for (const [Page, name, box] of cases) {
      const { unmount } = render(<Page />);
      press(name);
      await waitFor(() => expect(screen.getByRole("button", { name })).toHaveFocus());
      press(name);
      await waitFor(() =>
        expect(screen.getByLabelText(new RegExp(`^${box.replace(/[()]/g, "\\$&")}`))).toHaveFocus()
      );
      unmount();
    }
  });
});
