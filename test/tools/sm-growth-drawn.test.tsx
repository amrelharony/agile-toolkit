import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

/** What the audit and the growth plan draw: a box per answer, the lowest section's flag, a plant per group. */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { AuditTab, lowestSections } from "@/app/(tools)/sm-growth/audit-tab";
import { PlanTab } from "@/app/(tools)/sm-growth/plan-tab";
import { SM_AUDIT_ITEMS, SM_AUDIT_SECTIONS, SM_AUDIT_VERSION } from "@/lib/sm-growth/audit";
import type { SmGrowthStep, SmGrowthStepStatus } from "@/lib/stores/workspace-types";

const CONTENT = {
  sections: SM_AUDIT_SECTIONS,
  items: SM_AUDIT_ITEMS,
  version: SM_AUDIT_VERSION,
} as never;

describe("Scrum audit", () => {
  it("flags the lowest sections, and none when they all score the same", () => {
    const s = (...pcts: (number | null)[]) => pcts.map((pct, i) => ({ id: "abcd"[i], pct }));
    expect(lowestSections(s(90, 50, 70))).toEqual(["b"]);
    expect(lowestSections(s(50, 50, 70, null))).toEqual(["a", "b"]);
    expect(lowestSections(s(100, 100))).toEqual([]);
    expect(lowestSections(s(0, null))).toEqual([]);
    expect(lowestSections(s(null, null))).toEqual([]);
    expect(lowestSections([])).toEqual([]);
  });

  it("keeps the answers' names, fills the meter as they come and ticks a finished section", () => {
    const { container } = render(
      <LiveAnnouncerProvider>
        <AuditTab
          content={CONTENT}
          status="ready"
          retry={() => {}}
          audits={[]}
          shownId={null}
          onShow={() => {}}
          today="2026-12-28"
          log={() => {}}
        />
      </LiveAnnouncerProvider>
    );
    const groups = screen.getAllByRole("radiogroup");
    expect(
      within(groups[0])
        .getAllByRole("radio")
        .map((r) => r.textContent)
    ).toEqual(["Yes", "Partly", "No", "Not sure"]);

    const filled = () => container.querySelector<HTMLElement>(".meter-fill")!.style.width;
    const ticks = () => container.querySelectorAll("legend svg").length;
    expect(filled()).toBe("0%");
    expect(ticks()).toBe(0);

    const first = SM_AUDIT_ITEMS.filter((i) => i.section === SM_AUDIT_SECTIONS[0].id).length;
    groups
      .slice(0, first)
      .forEach((g) => fireEvent.click(within(g).getByRole("radio", { name: "Not sure" })));
    expect(parseFloat(filled())).toBeCloseTo((first / SM_AUDIT_ITEMS.length) * 100, 3);
    expect(ticks()).toBe(1);
  });
});

describe("Growth plan", () => {
  const step = (id: string, status: SmGrowthStepStatus, over: Partial<SmGrowthStep> = {}) =>
    ({
      id,
      area: "a",
      text: `Step ${id}`,
      source: "own",
      status,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      ...over,
    }) as SmGrowthStep;

  it("heads each group that has steps with its plant, and hangs dates on the slips", () => {
    render(
      <LiveAnnouncerProvider>
        <PlanTab
          instrument={{ dimensions: [{ id: "a", label: "Area" }], items: [], bands: [] } as never}
          status="ready"
          steps={[
            step("1", "todo", { due: "2026-12-05" }),
            step("2", "todo"),
            step("3", "done", {
              due: "2026-12-09",
              doneAt: "2026-12-08",
              evidence: [
                { id: "e1", day: "2026-12-02", text: "Tried it" },
                { id: "e2", day: "2026-12-07", text: "Again" },
              ],
            }),
          ]}
          today="2026-12-28"
          log={() => {}}
          focusStepId={null}
          onFocused={() => {}}
        />
      </LiveAnnouncerProvider>
    );
    expect(screen.queryByRole("region", { name: "Doing" })).toBeNull();
    const todo = screen.getByRole("region", { name: "To do" });
    // Only the step with a day has a leaf; the late one still says so.
    expect(todo.querySelectorAll("[data-leaf]")).toHaveLength(1);
    expect(within(todo).getByText(/\(overdue\)/)).toBeInTheDocument();
    // A done step hangs its evidence's days, not its due day.
    const done = screen.getByRole("region", { name: "Done" });
    expect(done.querySelectorAll("[data-leaf]")).toHaveLength(2);
    expect(within(done).getAllByRole("listitem")).toHaveLength(3);
  });
});
