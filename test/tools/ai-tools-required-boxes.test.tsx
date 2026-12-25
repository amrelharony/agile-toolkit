import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * The AI tools' add forms: with a required box empty, the save button did
 * nothing and said nothing. Now every such box says what it needs, the first
 * takes the focus, and nothing is saved until they are all filled in
 * (hooks/use-required-boxes; Model Comparison beside its measurement rules).
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }),
}));
vi.mock("@/lib/signals/signal-bus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/signals/signal-bus")>()),
  emitSignal: () => {},
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

import { AgenticWorkflowClient } from "@/app/(tools)/agentic-workflow/agentic-workflow-client";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { ModelCardClient } from "@/app/(tools)/model-card/model-card-client";
import { ModelComparisonClient } from "@/app/(tools)/model-comparison/model-comparison-client";
import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";
import { PromptRegistryClient } from "@/app/(tools)/prompt-registry/prompt-registry-client";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";

const ws = () => useWorkspaceStore.getState();
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const messages = () => screen.queryAllByRole("alert").map((el) => el.textContent);

function choose(select: string, option: string) {
  fireEvent.pointerDown(screen.getByRole("combobox", { name: select }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
}

interface Case {
  form: string;
  Tool: ComponentType;
  save: string;
  /** [the box, what it says when empty], in the form's order. */
  boxes: [string, string][];
  saved: () => number;
  /** Fills a box in; typing, unless the box is a menu. */
  fill?: (box: string) => void;
}

const CASES: Case[] = [
  {
    form: "Model Comparison",
    Tool: ModelComparisonClient,
    save: "Add model",
    boxes: [
      ["Model name", "Enter the model's name."],
      ["Vendor", "Enter the model's vendor."],
    ],
    saved: () => (ws().models ?? []).length,
  },
  {
    form: "Hallucination Log",
    Tool: HallucinationLogClient,
    save: "Log incident",
    boxes: [
      ["Input (what was sent to the model)", "Enter what was sent to the model."],
      ["Actual response (the bad output)", "Enter what the model answered."],
    ],
    saved: () => (ws().hallucinations ?? []).length,
  },
  {
    form: "AI Red Team",
    Tool: AIRedTeamClient,
    save: "Log finding",
    boxes: [["Attack vector", "Enter the attack vector."]],
    saved: () => (ws().redTeamFindings ?? []).length,
  },
  {
    form: "Model Card",
    Tool: ModelCardClient,
    save: "Save card",
    boxes: [["Model name", "Enter the model's name."]],
    saved: () => (ws().modelCards ?? []).length,
  },
  {
    form: "Prompt Registry",
    Tool: PromptRegistryClient,
    save: "Save draft",
    boxes: [
      ["Prompt name", "Enter the prompt's name."],
      ["Prompt body", "Enter the prompt's body."],
    ],
    saved: () => (ws().prompts ?? []).length,
  },
  {
    form: "RLHF Log",
    Tool: RlhfLogClient,
    save: "Log pair",
    boxes: [
      ["Prompt", "Enter the prompt."],
      ["Response A", "Enter response A."],
      ["Response B", "Enter response B."],
      ["Winner", "Choose the winner."],
    ],
    saved: () => (ws().rlhfPairs ?? []).length,
    fill: (box) => (box === "Winner" ? choose("Winner", "Tie") : type(box, "Some words")),
  },
  {
    form: "Agentic Workflow, a workflow",
    Tool: AgenticWorkflowClient,
    save: "Create",
    boxes: [["Workflow name", "Enter the workflow's name."]],
    saved: () => (ws().agentWorkflows ?? []).filter((w) => w.id !== "w1").length,
  },
  {
    form: "Agentic Workflow, a step",
    Tool: AgenticWorkflowClient,
    save: "Add step",
    boxes: [["Step label", "Enter the step's label."]],
    saved: () => (ws().agentNodes ?? []).length,
  },
  {
    form: "Model Migration, a step",
    Tool: ModelMigrationClient,
    save: "Add step",
    boxes: [["New step", "Enter the step."]],
    saved: () => (ws().modelMigrations ?? []).length,
  },
];

beforeEach(() => {
  useWorkspaceStore.setState({
    models: [],
    hallucinations: [],
    redTeamFindings: [],
    modelCards: [],
    prompts: [],
    rlhfPairs: [],
    agentWorkflows: [{ id: "w1", name: "Triage" }],
    agentNodes: [],
    modelMigrations: [],
  });
});

describe("the AI tools' add forms", () => {
  it.each(CASES)("$form: every empty required box says so", (c) => {
    render(<c.Tool />);
    const press = () => fireEvent.click(screen.getByRole("button", { name: c.save }));
    const fill = c.fill ?? ((box: string) => type(box, "Some words"));
    expect(messages()).toEqual([]);

    press();
    expect(c.saved()).toBe(0);
    expect(messages()).toEqual(c.boxes.map(([, message]) => message));
    for (const [box, message] of c.boxes) {
      const el = screen.getByLabelText(box);
      expect(el).toHaveAttribute("aria-invalid", "true");
      expect(el).toHaveAccessibleDescription(message);
    }
    expect(screen.getByLabelText(c.boxes[0][0])).toHaveFocus();

    // Each message goes as its box is filled in; the others stay, and saving
    // goes to the first box still empty.
    c.boxes.forEach(([box], i) => {
      fill(box);
      const left = c.boxes.slice(i + 1);
      expect(messages()).toEqual(left.map(([, message]) => message));
      expect(screen.getByLabelText(box)).not.toHaveAttribute("aria-invalid");
      if (left.length === 0) return;
      press();
      expect(c.saved()).toBe(0);
      expect(screen.getByLabelText(left[0][0])).toHaveFocus();
    });

    press();
    expect(c.saved()).toBe(1);
    // The empty form that comes next has missed nothing yet.
    expect(messages()).toEqual([]);
  });

  it("treats a box of spaces as empty", () => {
    render(<ModelCardClient />);
    type("Model name", "   ");
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    expect(ws().modelCards).toEqual([]);
    expect(messages()).toEqual(["Enter the model's name."]);
  });

  it("names an empty vendor beside a measurement that can't be saved", () => {
    render(<ModelComparisonClient />);
    type("Model name", "Atlas");
    type("Eval score (0-1)", "87");
    fireEvent.click(screen.getByRole("button", { name: "Add model" }));
    expect(ws().models).toEqual([]);
    expect(messages()).toHaveLength(2);
    expect(messages()[0]).toBe("Enter the model's vendor.");
    expect(screen.getByLabelText("Vendor")).toHaveFocus();
  });

  it("goes to the step's own box, and starts another workflow's steps without a message", () => {
    render(<AgenticWorkflowClient />);
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    expect(screen.getByLabelText("Step label")).toHaveFocus();
    expect(messages()).toEqual(["Enter the workflow's name.", "Enter the step's label."]);

    type("Workflow name", "Refunds");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText('Steps in "Refunds" (0)')).toBeInTheDocument();
    expect(messages()).toEqual([]);
  });

  it("Enter in Model Migration's empty step box asks for the step too", () => {
    render(<ModelMigrationClient />);
    const box = screen.getByLabelText("New step");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(messages()).toEqual(["Enter the step."]);
    type("New step", "Tell support");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByText("Tell support")).toBeInTheDocument();
    expect(box).toHaveValue("");
    expect(messages()).toEqual([]);
  });
});
