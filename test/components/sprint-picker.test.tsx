import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SprintPicker } from "@/components/sprints/sprint-picker";
import type { Sprint } from "@/lib/stores/workspace-types";

/**
 * A long sprint name held the picker at its full width: past the edge of a
 * phone, with the whole page sliding sideways. Measured in a browser at 360,
 * 390 and 412 px; jsdom has no layout, so the classes that hold it are pinned.
 */
describe("SprintPicker with a long name", () => {
  it("may shrink to the screen, and cuts the name with an ellipsis", () => {
    const sprint: Sprint = {
      id: "s1",
      name: "Checkout refunds and the payments API clean-up",
      status: "active",
      startDate: "2026-12-14",
      endDate: "2026-12-25",
      pointsPlanned: 30,
    };
    const { container } = render(
      <SprintPicker sprints={[sprint]} selectedId="s1" onSelect={() => {}} allowCreate={false} />
    );
    expect(container.firstElementChild).toHaveClass("min-w-0", "max-w-full");
    const trigger = screen.getByRole("combobox", { name: "Sprint" });
    expect(trigger).toHaveTextContent(/^Checkout refunds and the payments API clean-up · /);
    expect(trigger).toHaveClass("max-w-full", "[&>span]:truncate");
    // In the name's own direction, or an Arabic one loses its first words.
    expect(trigger.querySelector("span")).toHaveAttribute("dir", "auto");
  });
});
