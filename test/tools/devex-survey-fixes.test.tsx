import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * DevEx Survey, audit T055: the three sliders started at 3, so Submit on an
 * untouched form (or one with a forgotten slider) saved 3/3/3, which can't
 * be told apart from deliberate midpoint answers and pulls the averages to
 * the middle. Each question now starts unanswered and Submit asks for all
 * three; the next response starts unanswered again.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { DevexSurveyClient } from "@/app/(tools)/devex-survey/devex-survey-client";

const responses = () =>
  (useWorkspaceStore.getState().devexSurveys ?? []).find((d) => d.id === "devexSurvey:current")
    ?.responses ?? [];
const question = (name: string) => screen.getByRole("radiogroup", { name });
const answer = (name: string, score: string) =>
  fireEvent.click(within(question(name)).getByRole("radio", { name: score }));
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Submit response" }));
const QUESTIONS = ["Flow state", "Feedback loops", "Cognitive load"];

function expectUnanswered() {
  for (const name of QUESTIONS) {
    for (const radio of within(question(name)).getAllByRole("radio")) {
      expect(radio, name).toHaveAttribute("aria-checked", "false");
    }
  }
}

beforeEach(() => {
  useWorkspaceStore.setState({ devexSurveys: [] });
});

describe("DevEx Survey: no answers the respondent didn't give (T055)", () => {
  it("starts with every question unanswered", () => {
    render(<DevexSurveyClient />);
    expectUnanswered();
  });

  it("an untouched Submit saves nothing and asks for each answer", () => {
    render(<DevexSurveyClient />);
    submit();
    expect(responses()).toEqual([]);
    for (const name of QUESTIONS) expect(screen.getByText(`Answer ${name}.`)).toBeInTheDocument();
    expect(within(question("Flow state")).getByRole("radio", { name: "1" })).toHaveFocus();
  });

  it("a forgotten question is not saved as 3", () => {
    render(<DevexSurveyClient />);
    answer("Flow state", "4");
    answer("Feedback loops", "2");
    submit();
    expect(responses()).toEqual([]);
    expect(screen.queryByText("Answer Flow state.")).not.toBeInTheDocument();
    expect(screen.getByText("Answer Cognitive load.")).toBeInTheDocument();
  });

  it("saves exactly what was answered, then starts the next response unanswered", () => {
    render(<DevexSurveyClient />);
    answer("Flow state", "4");
    answer("Feedback loops", "2");
    answer("Cognitive load", "5");
    submit();
    expect(responses()).toHaveLength(1);
    expect(responses()[0]).toMatchObject({ flowState: 4, feedbackLoops: 2, cognitiveLoad: 5 });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectUnanswered();
    expect(screen.getByText("Flow state (avg)").parentElement?.parentElement).toHaveTextContent(
      "4.00"
    );
  });
});
