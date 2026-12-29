import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The AI logs cut the texts people pasted in to 200, 300 or 400 characters
 * with no way to read the rest, listed the latest 30 pairs with no way to the
 * others, and coloured a critical count of 0 as an alarm. The workflow designer
 * showed no workflow once the open one was deleted in another tab.
 */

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
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { PromptRegistryClient } from "@/app/(tools)/prompt-registry/prompt-registry-client";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RlhfPair } from "@/lib/stores/workspace-types";

const AT = "2026-12-01T09:00:00.000Z";
const LONG = `${"word ".repeat(120)}the last rule`;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** The page's words, without the parts that carry `className` (jsdom has no Tailwind to hide them). */
const wordsWithout = (className: string) => {
  const page = document.body.cloneNode(true) as HTMLElement;
  for (const el of Array.from(page.getElementsByClassName(className))) el.remove();
  return page.textContent ?? "";
};
/** What the screen shows: the rest of a cut text is there for paper only. */
const shown = () => wordsWithout("print:inline");
const printed = () => wordsWithout("print:hidden");

beforeEach(() => {
  useWorkspaceStore.setState({
    prompts: [],
    rlhfPairs: [],
    hallucinations: [],
    redTeamFindings: [],
    agentWorkflows: [],
    agentNodes: [],
  });
});

describe("a long text can be read whole", () => {
  it("a prompt's body, and cut again", () => {
    useWorkspaceStore.setState({
      prompts: [{ id: "a", name: "Greet", version: "1.0.0", body: LONG, status: "draft" }],
    });
    render(<PromptRegistryClient />);
    expect(shown()).not.toContain("the last rule");
    press("Show all of the body of Greet@1.0.0");
    expect(shown()).toContain("the last rule");
    press("Show less of the body of Greet@1.0.0");
    expect(shown()).not.toContain("the last rule");
  });

  it("on paper, where there is no button to press", () => {
    useWorkspaceStore.setState({
      prompts: [{ id: "a", name: "Greet", version: "1.0.0", body: LONG, status: "draft" }],
    });
    render(<PromptRegistryClient />);
    expect(shown()).not.toContain("the last rule");
    expect(printed()).toContain(LONG);
    expect(printed()).not.toContain("Show all");
  });

  it("an attack's prompt, and both answers of a pair", () => {
    useWorkspaceStore.setState({
      redTeamFindings: [
        {
          id: "f",
          attackVector: "Injection",
          promptUsed: LONG,
          successful: false,
          severity: "low",
          loggedAt: AT,
        },
      ],
      rlhfPairs: [
        { id: "p", prompt: "Q", responseA: "Yes", responseB: LONG, winner: "B", loggedAt: AT },
      ],
    });
    const { unmount } = render(<AIRedTeamClient />);
    expect(shown()).not.toContain("the last rule");
    press("Show all of the prompt: Injection");
    expect(shown()).toContain("the last rule");
    unmount();
    render(<RlhfLogClient />);
    expect(screen.queryByRole("button", { name: "Show all of response A" })).toBeNull();
    press("Show all of response B");
    expect(shown()).toContain("the last rule");
  });

  it("an incident's input", () => {
    useWorkspaceStore.setState({
      hallucinations: [{ id: "h", input: LONG, actual: "No", severity: "high", loggedAt: AT }],
    });
    render(<HallucinationLogClient />);
    press("Show all of the input");
    expect(shown()).toContain("the last rule");
  });
});

it("the RLHF Log shows the older pairs on request, so a wrong one can be removed", () => {
  const pairs = Array.from(
    { length: 33 },
    (_, i): RlhfPair => ({
      id: `p${i}`,
      prompt: `Question ${i}`,
      responseA: "a",
      responseB: "b",
      winner: "A",
      loggedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
    })
  );
  useWorkspaceStore.setState({ rlhfPairs: pairs });
  render(<RlhfLogClient />);
  expect(screen.getAllByRole("button", { name: "Remove pair" })).toHaveLength(30);
  press("Show all 33");
  expect(screen.getAllByRole("button", { name: "Remove pair" })).toHaveLength(33);
});

it("no critical incident open isn't shown as an alarm", () => {
  useWorkspaceStore.setState({
    hallucinations: [{ id: "h", input: "Q", actual: "A", severity: "low", loggedAt: AT }],
  });
  const { unmount } = render(<HallucinationLogClient />);
  const value = (tile: string) => screen.getByText(tile).nextElementSibling!;
  expect(value("Critical open")).toHaveTextContent("0");
  expect(value("Critical open").className).not.toContain("danger");
  unmount();
  render(<AIRedTeamClient />);
  expect(value("Of those, critical")).toHaveTextContent("0");
  expect(value("Of those, critical").className).not.toContain("danger");
});

it("the workflow designer opens another workflow when the open one goes in another tab", () => {
  useWorkspaceStore.setState({
    agentWorkflows: [
      { id: "w", name: "Triage" },
      { id: "v", name: "Reply" },
    ],
  });
  render(<AgenticWorkflowClient />);
  press("Triage");
  act(() => useWorkspaceStore.setState({ agentWorkflows: [{ id: "v", name: "Reply" }] }));
  expect(screen.getByRole("button", { name: "Reply" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Step label")).toBeInTheDocument();
});
