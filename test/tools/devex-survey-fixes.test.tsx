import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 25, 12));
  useWorkspaceStore.setState({ devexSurveys: [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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

describe("DevEx Survey: the day of the answers", () => {
  const day = () => screen.getByLabelText("Date") as HTMLInputElement;
  const answerAll = () => QUESTIONS.forEach((name) => answer(name, "4"));

  it("asks for a whole date instead of saving a half-typed one as today", () => {
    render(<DevexSurveyClient />);
    answerAll();
    // A browser reports a date with a part missing as "" with validity.badInput.
    fireEvent.change(day(), { target: { value: "" } });
    Object.defineProperty(day(), "validity", { value: { badInput: true }, configurable: true });
    submit();
    expect(responses()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
    expect(day()).toHaveFocus();

    Object.defineProperty(day(), "validity", { value: { badInput: false }, configurable: true });
    submit();
    expect(responses().map((r) => r.date)).toEqual(["2026-12-25"]);
  });

  it("refuses a day after today, which would stay the latest round, and a half-typed year", () => {
    render(<DevexSurveyClient />);
    answerAll();
    fireEvent.change(day(), { target: { value: "2099-01-01" } });
    submit();
    expect(responses()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Pick today or an earlier day.");
    fireEvent.change(day(), { target: { value: "0026-12-25" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Check the year.");
    fireEvent.change(day(), { target: { value: "2026-12-24" } });
    submit();
    expect(responses().map((r) => r.date)).toEqual(["2026-12-24"]);
  });

  it("lets today be picked in a page built on an earlier day", () => {
    // React says the date box differs from the built page's: that is the point here.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = renderToString(<DevexSurveyClient />);
    vi.setSystemTime(new Date(2026, 11, 28, 12));
    render(<DevexSurveyClient />, { container: host, hydrate: true });
    expect([day().max, day().value]).toEqual(["2026-12-28", "2026-12-28"]);
    host.remove();
  });
});

describe("DevEx Survey: removing a response", () => {
  it("moves the keyboard on to the next response, then to Submit response", async () => {
    const response = (id: string, respondent: string, date: string) => ({
      id,
      respondent,
      date,
      flowState: 3,
      feedbackLoops: 3,
      cognitiveLoad: 3,
    });
    useWorkspaceStore.setState({
      devexSurveys: [
        {
          id: "devexSurvey:current",
          responses: [response("a", "Ann", "2026-12-01"), response("b", "", "2026-12-01")],
        },
      ],
    });
    render(<DevexSurveyClient />);
    const remove = (who: string) =>
      screen.getByRole("button", { name: `Remove response from ${who}, 2026-12-01` });
    fireEvent.click(remove("anon"));
    await waitFor(() => expect(remove("Ann")).toHaveFocus());
    fireEvent.click(remove("Ann"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Submit response" })).toHaveFocus()
    );
    expect(responses()).toEqual([]);
  });
});
