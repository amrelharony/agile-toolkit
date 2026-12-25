import { describe, it, expect, vi, beforeEach } from "vitest";
import { createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Capacity Planner's fields: the general plan's commitment is saved once it
 * is a number, Tab always leaves it, a name of spaces is no name, and focus
 * stays in the list when a member goes.
 */

vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => a.apply(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
const predicted = vi.hoisted(() => ({
  value: { value: 0, confidence: "none" } as { value: number; confidence: string },
}));
vi.mock("@/lib/predictions/use-predicted-default", () => ({
  usePredictedDefault: () => predicted.value,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { CapacityPlannerClient } from "@/app/(tools)/capacity-planner/capacity-planner-client";
import { validateCommitment } from "@/app/(tools)/capacity-planner/model";

const CP_ID = "capacity-planner:current";
const member = (id: string, name: string) => ({
  id,
  name,
  role: "Developer",
  availability: 100,
  daysOff: 0,
});
const plan = () => useWorkspaceStore.getState().capacityPlans?.find((p) => p.id === CP_ID);
const points = () => screen.getByLabelText<HTMLInputElement>(/Points committed/);
/** Chrome gives text a number box can't read as "", with validity.badInput set. */
const typeUnreadable = (input: HTMLInputElement) => {
  fireEvent.change(input, { target: { value: "" } });
  Object.defineProperty(input, "validity", { configurable: true, value: { badInput: true } });
};

beforeEach(() => {
  predicted.value = { value: 0, confidence: "none" };
  useWorkspaceStore.setState({
    sprints: [],
    capacityPlans: [
      {
        id: CP_ID,
        members: [member("m1", "Ana"), member("m2", "Ben"), member("m3", "Cal")],
        config: {
          sprintDays: 10,
          ceremonyOverhead: 15,
          focusFactor: 0.8,
          hoursPerDay: 8,
          pointsCommitted: "30",
        },
      },
    ],
  });
});

describe("the general plan's commitment", () => {
  it("keeps the saved points when what was typed is no number, and says so", () => {
    render(<CapacityPlannerClient />);
    typeUnreadable(points());
    fireEvent.blur(points());
    expect(plan()?.config.pointsCommitted).toBe("30");
    expect(screen.getByRole("alert").textContent).toBe(
      "The points committed are a number, 0 or more. Still counting 30."
    );
  });

  it("refuses fewer than 0, saves a number on blur and a blank as none", () => {
    render(<CapacityPlannerClient />);
    fireEvent.change(points(), { target: { value: "-5" } });
    fireEvent.blur(points());
    expect(plan()?.config.pointsCommitted).toBe("30");
    fireEvent.change(points(), { target: { value: "24.5" } });
    expect(plan()?.config.pointsCommitted).toBe("30");
    fireEvent.blur(points());
    expect(plan()?.config.pointsCommitted).toBe("24.5");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(points(), { target: { value: "" } });
    fireEvent.blur(points());
    expect(plan()?.config.pointsCommitted).toBe("");
  });

  it("lets Tab leave the empty field when there is no suggestion to take", () => {
    render(<CapacityPlannerClient />);
    fireEvent.change(points(), { target: { value: "" } });
    const tab = createEvent.keyDown(points(), { key: "Tab" });
    fireEvent(points(), tab);
    expect(tab.defaultPrevented).toBe(false);
  });

  it("takes the suggestion with Tab, and drops the message when its chip is pressed", () => {
    predicted.value = { value: 30, confidence: "high" };
    render(<CapacityPlannerClient />);
    typeUnreadable(points());
    fireEvent.blur(points());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    // 30 is what is saved already, so no new value arrives to clear it.
    fireEvent.click(screen.getByRole("button", { name: "Predicted: 30, accept" }));
    expect(points()).toHaveValue(30);
    expect(screen.queryByRole("alert")).toBeNull();
    Object.defineProperty(points(), "validity", {
      configurable: true,
      value: { badInput: false },
    });
    fireEvent.change(points(), { target: { value: "" } });
    fireEvent.keyDown(points(), { key: "Tab" });
    expect(points()).toHaveValue(30);
  });

  it("names what is saved, or that nothing is", () => {
    expect(validateCommitment(" 8 ", "", false)).toEqual({ ok: true, value: "8" });
    expect(validateCommitment("", "", true)).toEqual({
      ok: false,
      error: "The points committed are a number, 0 or more. Nothing is saved yet.",
    });
  });
});

describe("member rows", () => {
  it("saves a name of spaces as no name", () => {
    render(<CapacityPlannerClient />);
    const [name] = screen.getAllByRole("combobox", { name: "Name" });
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.blur(name);
    expect(plan()?.members[0].name).toBe("");
  });

  it("keeps focus in the list when a member is removed", async () => {
    render(<CapacityPlannerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove member Ben" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove member Cal" }))
    );
  });
});
