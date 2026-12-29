/** A sprint's last day typed with the wrong year: a year too long, it froze Burndown and Burnup. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { lastDayProblem } from "@/lib/sprints/cadence";
import { NewSprintDialog } from "@/components/sprints/new-sprint-dialog";
import { SprintHeader } from "@/components/sprints/sprint-header";
import { dayAxisInterval, dayAxisTicks } from "@/app/(tools)/burndown/charts";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint } from "@/lib/stores/workspace-types";

const TOO_LONG = "A sprint lasts 60 days at most, and this makes it 378. Check the year.";

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ sprints: [] });
});

describe("lastDayProblem", () => {
  it("takes a sprint of up to 60 days, over New Year too", () => {
    expect(lastDayProblem("2026-12-24", "2027-01-06")).toBeNull();
    expect(lastDayProblem("2026-12-01", "2027-01-30")).toBeNull();
  });

  it("names what's wrong with a last day before the first, or a year too far", () => {
    expect(lastDayProblem("2026-12-24", "2026-01-06")).toBe("The last day comes after the first.");
    expect(lastDayProblem("2026-12-24", "2028-01-06")).toBe(TOO_LONG);
    expect(lastDayProblem("2026-12-01", "2027-01-31")).toContain("this makes it 61");
    expect(lastDayProblem("0026-12-24", "0027-01-06")).toBe("Check the year.");
  });
});

describe("the forms", () => {
  it("New sprint: refuses a last day a year too far, then takes the right one", () => {
    const onCreated = vi.fn();
    render(
      <NewSprintDialog open onOpenChange={() => {}} onCreated={onCreated} defaultName="Sprint 9" />
    );
    fireEvent.change(screen.getByLabelText(/First day/), { target: { value: "2026-12-24" } });
    const last = screen.getByLabelText(/Last day/);
    fireEvent.change(last, { target: { value: "2028-01-06" } });
    fireEvent.click(screen.getByRole("button", { name: "Create sprint" }));
    expect(screen.getByText(TOO_LONG)).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().sprints).toEqual([]);

    fireEvent.change(last, { target: { value: "2027-01-06" } });
    fireEvent.click(screen.getByRole("button", { name: "Create sprint" }));
    expect(onCreated).toHaveBeenCalledOnce();
    expect(useWorkspaceStore.getState().sprints).toMatchObject([
      { name: "Sprint 9", startDate: "2026-12-24", endDate: "2027-01-06" },
    ]);
  });

  const sprint: Sprint = {
    id: "spr_1",
    name: "Sprint 9",
    startDate: "2026-12-24",
    endDate: "2027-01-06",
    pointsPlanned: 20,
    status: "active",
  };
  const header = (s: Sprint, onEdit: (patch: Partial<Omit<Sprint, "id">>) => void) =>
    render(
      <SprintHeader
        sprint={s}
        today="2026-12-24"
        detailsOpen
        onDetailsOpenChange={() => {}}
        onEdit={onEdit}
        onRequestClose={() => {}}
        onReopen={() => {}}
      />
    );

  it("the cockpit's details: the same, and the right year saves", () => {
    const onEdit = vi.fn();
    header(sprint, onEdit);
    const last = screen.getByLabelText("Last day");
    fireEvent.change(last, { target: { value: "2028-01-06" } });
    fireEvent.blur(last);
    expect(screen.getByText(TOO_LONG)).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();

    fireEvent.change(last, { target: { value: "2027-01-08" } });
    fireEvent.blur(last);
    expect(screen.queryByText(TOO_LONG)).toBeNull();
    expect(onEdit).toHaveBeenCalledExactlyOnceWith({
      startDate: "2026-12-24",
      endDate: "2027-01-08",
    });
  });

  it("a sprint saved too long before isn't nagged about until its dates change", () => {
    const onEdit = vi.fn();
    header({ ...sprint, endDate: "2028-01-06" }, onEdit);
    const last = screen.getByLabelText("Last day");
    fireEvent.blur(last);
    expect(screen.queryByText(TOO_LONG)).toBeNull();
    fireEvent.change(last, { target: { value: "2027-01-06" } });
    fireEvent.blur(last);
    expect(onEdit).toHaveBeenCalledExactlyOnceWith({
      startDate: "2026-12-24",
      endDate: "2027-01-06",
    });
  });
});

describe("a sprint saved too long before", () => {
  it("keeps the first and last day visible and distributes intermediate labels evenly", () => {
    for (const days of [1, 2, 15, 31, 61, 366, 20000]) {
      const rows = Array.from({ length: days }, (_, day) => ({ day }));
      for (const width of [200, 280, 390, 512, 1280]) {
        const ticks = dayAxisTicks(rows, width);
        expect(ticks[0]).toBe(0);
        expect(ticks.at(-1)).toBe(days - 1);
        expect(new Set(ticks).size).toBe(ticks.length);
        if (days > 120) expect(ticks.length).toBeLessThanOrEqual(8);
        if (days > 1) {
          const gaps = ticks.slice(1).map((d, i) => d - ticks[i]);
          expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  it("has a few of its days named, with no measuring of each", () => {
    expect(dayAxisInterval(15)).toBe("preserveEnd");
    expect(dayAxisInterval(61)).toBe("preserveEnd");
    for (const days of [366, 1105, 20_000]) {
      const every = (dayAxisInterval(days) as number) + 1;
      expect(Math.ceil(days / every)).toBeLessThanOrEqual(8);
    }
  });
});
