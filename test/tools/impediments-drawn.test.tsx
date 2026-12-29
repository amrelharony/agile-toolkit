import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  ImpedimentPicture,
  SideTube,
  levelOf,
} from "@/app/(tools)/impediments/components/impediment-art";
import { IMPEDIMENT_SEVERITIES } from "@/lib/impediments/model";

/** What the tracker draws: the barrier by severity, its state, and the two sides' shares. */

describe("an impediment's picture", () => {
  it("paints more of the barrier the worse it is, and none for a severity nobody knows", () => {
    expect(["low", "medium", "high", "critical"].map(levelOf)).toEqual([1, 2, 3, 4]);
    expect(IMPEDIMENT_SEVERITIES.every((s) => levelOf(s) > 0)).toBe(true);
    expect(levelOf("urgent!")).toBe(0);
    expect(levelOf(undefined)).toBe(0);
  });

  it("marks an escalated one, and opens the gate for a resolved one", () => {
    const { container, rerender } = render(<ImpedimentPicture severity="high" status="open" />);
    expect(container.querySelector("[data-escalated]")).toBeNull();
    const open = container.innerHTML;
    rerender(<ImpedimentPicture severity="high" status="escalated" />);
    expect(container.querySelector("[data-escalated]")).not.toBeNull();
    rerender(<ImpedimentPicture severity="high" status="resolved" />);
    expect(container.querySelector("[data-escalated]")).toBeNull();
    expect(container.innerHTML).not.toBe(open);
    expect(container.textContent).toBe("");
  });
});

describe("inside the team against outside it", () => {
  const widths = (inside: number, outside: number) => {
    const { container, unmount } = render(<SideTube inside={inside} outside={outside} />);
    const out = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill")).map(
      (e) => e.style.width
    );
    unmount();
    return out;
  };

  it("is shared out exactly, and isn't drawn with nothing on either side", () => {
    expect(widths(5, 3)).toEqual(["62.5%", "37.5%"]);
    expect(widths(0, 7)).toEqual(["0%", "100%"]);
    expect(widths(1, 0)).toEqual(["100%", "0%"]);
    expect(widths(0, 0)).toEqual([]);
  });
});
