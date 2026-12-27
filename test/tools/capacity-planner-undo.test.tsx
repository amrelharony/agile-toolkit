import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Capacity Planner: removing a member offers Undo that puts them back in
 * order; Reset asks first, with the member count, and is undoable. An Undo
 * puts back what its own change took, over whatever was done since.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
const undoes = vi.hoisted(() => [] as { label: string; revert: () => void }[]);
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    undoes.push(a);
    a.apply();
  },
}));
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

import { CapacityPlannerClient } from "@/app/(tools)/capacity-planner/capacity-planner-client";

const CP_ID = "capacity-planner:current";
const member = (id: string, name: string) => ({
  id,
  name,
  role: "Developer",
  availability: 100,
  daysOff: 0,
});

beforeEach(() => {
  undo.last = null;
  undoes.length = 0;
  useWorkspaceStore.setState({
    capacityPlans: [
      {
        id: CP_ID,
        members: [member("m1", "Ana"), member("m2", "Ben"), member("m3", "Cal")],
        config: {
          sprintDays: 10,
          ceremonyOverhead: 15,
          focusFactor: 0.8,
          hoursPerDay: 8,
          pointsCommitted: "",
        },
      },
    ],
  });
});

const names = () =>
  useWorkspaceStore
    .getState()
    .capacityPlans?.find((p) => p.id === CP_ID)
    ?.members.map((m) => m.name);

describe("Capacity Planner undo", () => {
  it("puts a removed member back at their old position", () => {
    render(<CapacityPlannerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove member Ben" }));

    expect(names()).toEqual(["Ana", "Cal"]);
    expect(screen.queryByRole("button", { name: "Remove member Ben" })).toBeNull();
    expect(undo.last?.label).toBe("Removed “Ben”");

    act(() => undo.last!.revert());
    expect(names()).toEqual(["Ana", "Ben", "Cal"]);
    act(() => undo.last!.revert());
    expect(names()).toEqual(["Ana", "Ben", "Cal"]);
  });

  it("confirms Reset with the member count, and Undo restores the team", () => {
    render(<CapacityPlannerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Reset the capacity plan?");
    expect(dialog).toHaveTextContent("All 3 team members are removed");
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset plan" }));
    // An empty team, not a blank row that would count a full person's hours.
    expect(names()).toEqual([]);

    act(() => undo.last!.revert());
    expect(names()).toEqual(["Ana", "Ben", "Cal"]);
  });

  /** Someone added while the Undo is on the screen. */
  const add = (name: string) =>
    act(() => {
      const plan = useWorkspaceStore.getState().capacityPlans!.find((p) => p.id === CP_ID)!;
      useWorkspaceStore
        .getState()
        .upsertCapacityPlan({ ...plan, members: [...plan.members, member("new", name)] });
    });
  const plan = () => useWorkspaceStore.getState().capacityPlans?.find((p) => p.id === CP_ID);

  it("Undo of Clear example keeps whoever was added since", () => {
    const own = plan()!;
    useWorkspaceStore.setState({
      capacityPlans: [
        { ...own, members: [member("example-1", "Priya"), ...own.members.slice(0, 1)] },
      ],
    });
    render(<CapacityPlannerClient />);
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(names()).toEqual(["Ana"]);
    // Ana goes and Amina joins: only the example's rows come back.
    fireEvent.click(screen.getByRole("button", { name: "Remove member Ana" }));
    const cleared = undoes.find((u) => u.label === "Cleared the example")!;
    add("Amina");
    act(() => cleared.revert());
    expect(names()).toEqual(["Priya", "Amina"]);
  });

  it("Undo of Reset keeps whoever was added and the settings typed since", () => {
    const before = plan()!;
    useWorkspaceStore.setState({
      capacityPlans: [{ ...before, config: { ...before.config, focusFactor: 0.6 } }],
    });
    render(<CapacityPlannerClient />);
    const reset = () => {
      fireEvent.click(screen.getByRole("button", { name: "Reset" }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Reset plan" })
      );
    };
    reset();
    expect(plan()?.config.focusFactor).toBe(0.8);
    add("Amina");
    act(() => undo.last!.revert());
    expect(names()).toEqual(["Ana", "Ben", "Cal", "Amina"]);
    expect(plan()?.config.focusFactor).toBe(0.6);

    reset();
    const hours = screen.getByLabelText("Hours per day");
    fireEvent.change(hours, { target: { value: "7" } });
    fireEvent.blur(hours);
    act(() => undo.last!.revert());
    expect(names()).toEqual(["Ana", "Ben", "Cal", "Amina"]);
    // The hours typed since stay, and the focus factor the reset took is back.
    expect(plan()?.config).toMatchObject({ hoursPerDay: 7, focusFactor: 0.6 });
  });
});
