import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InTray, MatrixMiniature, TRAY_SHOWS } from "@/app/(tools)/eisenhower/matrix-art";
import { TaskRow } from "@/app/(tools)/eisenhower/rows";
import { eisGroups, eisRows } from "@/app/(tools)/eisenhower/model";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/** What the matrix's drawings say: the pane, the day, the person, the tasks that wait. */

const TODAY = "2026-10-27";
const slip = (fields: Record<string, string>) => {
  const row = {
    id: "t",
    framework: "eisenhower",
    title: "Board pack",
    fields,
    status: "scored",
    updatedAt: "2026-10-20T09:00:00.000Z",
  } as PrioritizationItem;
  const group = eisGroups(eisRows([row], TODAY), TODAY).find((g) => g.tasks.length > 0)!;
  const { container } = render(
    <TooltipProvider>
      <TaskRow
        task={group.tasks[0]}
        inDelegate={group.id === "delegate"}
        onEdit={() => {}}
        onRemove={() => {}}
      />
    </TooltipProvider>
  );
  return container;
};

describe("Eisenhower's drawings", () => {
  it("shades the half a first answer leaves open, and paints only the pane both lead to", () => {
    const { container, rerender } = render(<MatrixMiniature quadrant={null} />);
    const shading = () => container.querySelector(".ink-rule")?.getAttribute("d") ?? null;
    const painted = () =>
      Array.from(container.querySelectorAll("rect"), (r) => [
        Number(r.getAttribute("x")),
        Number(r.getAttribute("y")),
      ]);
    expect([shading(), painted()]).toEqual([null, []]);

    const halves = [{ important: true }, { important: false }, { urgent: true }, { urgent: false }];
    const shaded = halves.map((answers) => {
      rerender(<MatrixMiniature {...answers} quadrant={null} />);
      expect(painted()).toEqual([]);
      return shading();
    });
    expect(new Set(shaded).size).toBe(4);
    expect(shaded.every((d) => d && !/NaN/.test(d))).toBe(true);

    // Urgent to the left, important on top.
    const corners = (["do", "schedule", "delegate", "delete"] as const).map((quadrant) => {
      rerender(<MatrixMiniature important urgent quadrant={quadrant} />);
      expect(shading()).toBeNull();
      expect(painted()).toHaveLength(1);
      return painted()[0];
    });
    expect(corners).toEqual([
      [5, 5],
      [48, 5],
      [5, 48],
      [48, 48],
    ]);
  });

  it("puts a slip in the tray for each task that waits, up to what it holds", () => {
    const slips = (count: number) => {
      const { container, unmount } = render(<InTray count={count} />);
      const n = container.querySelectorAll("[data-slip]").length;
      unmount();
      return n;
    };
    expect([1, 3, TRAY_SHOWS, 60].map(slips)).toEqual([1, 3, TRAY_SHOWS, TRAY_SHOWS]);
  });

  it("shows a task's own due day on a leaf, hanging when it is overdue, and none without a day", () => {
    const leaf = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-leaf]");
    const late = leaf(slip({ urgent: "true", important: "true", dueAt: "2026-10-25" }))!;
    expect(late.textContent).toBe("Oct25");
    expect(late.className).toContain("-rotate-");
    const later = leaf(slip({ urgent: "false", important: "true", dueAt: "2026-11-03" }))!;
    expect(later.textContent).toBe("Nov3");
    expect(later.className).not.toContain("-rotate-");
    expect(leaf(slip({ urgent: "false", important: "true" }))).toBeNull();
  });

  it("leaves a place open where nobody takes a delegated task", () => {
    const open = (c: HTMLElement) => c.querySelectorAll(".border-dashed").length;
    expect(open(slip({ urgent: "true", important: "false" }))).toBe(1);
    expect(open(slip({ urgent: "true", important: "false", delegateTo: "Priya" }))).toBe(0);
  });
});
