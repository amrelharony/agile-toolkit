import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * SLO builder: "Add SLO" and "Log burn" used to return silently on blank
 * or invalid input (and a blank target / blank minutes parsed as 0). They
 * now say what's wrong and save nothing until it's fixed.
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

import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";
import { bootstrapPredictions } from "@/lib/predictions/bootstrap";
import { lookupPredictor } from "@/lib/predictions/registry";
import { getToolById } from "@/lib/constants/tools";
import { todayLocalISO } from "@/lib/utils/formatters";

const doc = () => (useWorkspaceStore.getState().sloBuilders ?? [])[0];

/** NumericField commits on blur, like a real user tabbing out. */
function typeNumber(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

beforeEach(() => {
  useWorkspaceStore.setState({ sloBuilders: [] });
});

describe("SLO builder validation", () => {
  it("explains why a blank SLO can't be added, then clears once fixed", () => {
    render(<SloBuilderClient />);
    typeNumber("Target (%)", "");
    fireEvent.click(screen.getByRole("button", { name: /Add SLO/ }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Name is required.");
    expect(alert).toHaveTextContent("SLI description is required.");
    expect(alert).toHaveTextContent(/Target must be a percentage from 0 to 100/);
    expect(doc()?.slos ?? []).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "checkout" } });
    fireEvent.change(screen.getByLabelText("SLI description"), {
      target: { value: "2xx on /checkout" },
    });
    typeNumber("Target (%)", "99.9");
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Add SLO/ }));
    expect(doc()?.slos).toHaveLength(1);
    expect(doc()?.slos[0].target).toBeCloseTo(0.999);
  });

  it("rejects a window under one day with a message", () => {
    render(<SloBuilderClient />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "api" } });
    fireEvent.change(screen.getByLabelText("SLI description"), { target: { value: "2xx" } });
    typeNumber("Window (days)", "0");
    fireEvent.click(screen.getByRole("button", { name: /Add SLO/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Window must be at least 1 day.");
    expect(doc()?.slos ?? []).toHaveLength(0);
  });

  it("refuses a blank or negative burn instead of logging 0 minutes", () => {
    useWorkspaceStore.setState({
      sloBuilders: [
        {
          id: "sloBuilder:current",
          slos: [{ id: "s1", name: "api", sliDescription: "2xx", target: 0.999, windowDays: 30 }],
          burns: [],
        },
      ] as never,
    });
    render(<SloBuilderClient />);

    fireEvent.click(screen.getByRole("button", { name: /Log burn/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Error minutes must be a number/);
    expect(doc()?.burns).toHaveLength(0);

    typeNumber("Error minutes", "-3");
    fireEvent.click(screen.getByRole("button", { name: /Log burn/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Error minutes must be a number/);
    expect(doc()?.burns).toHaveLength(0);

    typeNumber("Error minutes", "4.5");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Log burn/ }));
    expect(doc()?.burns).toHaveLength(1);
    expect(doc()?.burns[0].errorMinutes).toBe(4.5);
  });
});

/**
 * T056 and the missed SLO defects: the "Predicted: 43" chip came from a
 * constant predictor labelled medium confidence. It offered the 99.9 % /
 * 30-day budget whatever was typed, overwrote a typed 99.99 with 99.9, set
 * 99.6 on a 7-day window and 100 % (no budget) on 60 days or more, and
 * showed a "Tab" hint nothing was bound to. A labelled preset sets both
 * fields now, and a live line shows the budget the fields allow.
 */
describe("SLO builder budget preset and preview", () => {
  const target = () => (screen.getByLabelText("Target (%)") as HTMLInputElement).value;
  const windowDays = () => (screen.getByLabelText("Window (days)") as HTMLInputElement).value;
  const preview = () => document.getElementById("slo-budget-preview")?.textContent ?? "";
  const preset = () => screen.getByRole("button", { name: "Use 99.9% over 30 days (43.2 min)" });

  it("offers no prediction chip and no Tab hint, even with every predictor registered", () => {
    bootstrapPredictions();
    render(<SloBuilderClient />);
    expect(screen.queryByRole("button", { name: /^(Predicted|Suggested):/ })).toBeNull();
    expect(screen.queryByText("Tab")).toBeNull();
    // Nothing left to pass a constant off as a prediction.
    expect(lookupPredictor("slo-builder", "errorBudgetMinutes")).toBeUndefined();
    expect(getToolById("slo-builder")?.predictedDefaults).toBeUndefined();
  });

  it("shows the budget the typed target and window allow, live", () => {
    render(<SloBuilderClient />);
    expect(preview()).toBe("Budget: 43.2 min over 30 days");
    typeNumber("Target (%)", "99.99");
    expect(preview()).toBe("Budget: 4.3 min over 30 days");
    typeNumber("Window (days)", "7");
    expect(preview()).toBe("Budget: 1.0 min over 7 days");
    typeNumber("Window (days)", "1");
    expect(preview()).toBe("Budget: 0.1 min over 1 day");
    typeNumber("Target (%)", "99.9999");
    expect(preview()).toBe("Budget: under 0.1 min over 1 day");
    // Nothing to show while a field is not a valid number yet.
    typeNumber("Target (%)", "");
    expect(preview()).toBe("");
  });

  it("follows each keystroke while the field still has focus, before it commits", () => {
    // The fields commit on blur; the line used to wait for that, so a
    // focused Target reading 100 sat next to "Budget: 43.2 min".
    render(<SloBuilderClient />);
    const targetInput = screen.getByLabelText("Target (%)");
    targetInput.focus();
    fireEvent.change(targetInput, { target: { value: "100" } });
    expect(document.activeElement).toBe(targetInput);
    expect(target()).toBe("100");
    expect(preview()).toBe("Budget: 0.0 min over 30 days. A 100% target allows no errors at all.");
    fireEvent.change(targetInput, { target: { value: "99.99" } });
    expect(preview()).toBe("Budget: 4.3 min over 30 days");
    fireEvent.change(targetInput, { target: { value: "" } });
    expect(preview()).toBe("");
    // Committing keeps the line on what the field holds.
    fireEvent.change(targetInput, { target: { value: "99.99" } });
    act(() => targetInput.blur());
    expect(document.activeElement).not.toBe(targetInput);
    expect(preview()).toBe("Budget: 4.3 min over 30 days");

    const windowInput = screen.getByLabelText("Window (days)");
    windowInput.focus();
    fireEvent.change(windowInput, { target: { value: "7" } });
    expect(document.activeElement).toBe(windowInput);
    expect(preview()).toBe("Budget: 1.0 min over 7 days");

    // After the field commits, the preset still sets both and the line follows it.
    act(() => windowInput.blur());
    expect(preview()).toBe("Budget: 1.0 min over 7 days");
    fireEvent.click(preset());
    expect(target()).toBe("99.9");
    expect(windowDays()).toBe("30");
    expect(preview()).toBe("Budget: 43.2 min over 30 days");
  });

  it("says a 100% target allows no errors", () => {
    render(<SloBuilderClient />);
    typeNumber("Target (%)", "100");
    expect(preview()).toBe("Budget: 0.0 min over 30 days. A 100% target allows no errors at all.");
  });

  it("the preset sets both fields to what it names, whatever was typed", () => {
    render(<SloBuilderClient />);
    typeNumber("Target (%)", "99.99");
    typeNumber("Window (days)", "90");
    fireEvent.click(preset());
    expect(target()).toBe("99.9");
    expect(windowDays()).toBe("30");
    expect(preview()).toBe("Budget: 43.2 min over 30 days");

    typeNumber("Window (days)", "7");
    fireEvent.click(preset());
    expect(target()).toBe("99.9");
    expect(windowDays()).toBe("30");
  });

  it("never sets the target by itself: typing a long window keeps the typed target", () => {
    render(<SloBuilderClient />);
    typeNumber("Target (%)", "99.95");
    typeNumber("Window (days)", "90");
    expect(target()).toBe("99.95");
    expect(windowDays()).toBe("90");
    expect(preview()).toBe("Budget: 64.8 min over 90 days");
  });
});

/**
 * Missed SLO defect: a zero budget (a 100% target, which the old chip set
 * on any window of 60 days or more) showed "Remaining 0.0% / Healthy" with
 * a full green bar, and a burn against it never read as burned.
 */
describe("SLO builder snapshot of a zero error budget", () => {
  const seed = (target: number, burns: { errorMinutes: number }[] = []) =>
    useWorkspaceStore.setState({
      sloBuilders: [
        {
          id: "sloBuilder:current",
          slos: [{ id: "s1", name: "api", sliDescription: "2xx", target, windowDays: 30 }],
          burns: burns.map((b, i) => ({
            id: `b${i}`,
            sloId: "s1",
            date: todayLocalISO(),
            errorMinutes: b.errorMinutes,
          })),
        },
      ] as never,
    });

  it("reads No error budget, not Healthy, and is named in the alert", () => {
    seed(1);
    render(<SloBuilderClient />);
    expect(screen.queryByText("Healthy")).toBeNull();
    expect(screen.getByText("No error budget")).toBeInTheDocument();
    expect(screen.getByText(/Error budget alert:/).parentElement).toHaveTextContent(
      "api (no error budget)"
    );
  });

  it("reads Budget burned once any error minute is logged against it", () => {
    seed(1, [{ errorMinutes: 1 }]);
    render(<SloBuilderClient />);
    expect(screen.queryByText("Healthy")).toBeNull();
    expect(screen.getByText("Budget burned")).toBeInTheDocument();
    expect(screen.getByText(/Error budget alert:/).parentElement).toHaveTextContent("api (BURNED)");
  });

  it("CONTROL: an SLO with budget left and no burns still reads Healthy, with no alert", () => {
    seed(0.999);
    render(<SloBuilderClient />);
    expect(screen.getByText("Healthy")).toBeInTheDocument();
    expect(screen.queryByText(/Error budget alert:/)).toBeNull();
  });
});
