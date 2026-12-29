import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PersonMark, TeamDot, markOf } from "@/components/boards/person-mark";

describe("a person's mark", () => {
  it("is a placeholder's number, a role's letter and number, or somebody's initials", () => {
    expect(markOf("Person 12")).toBe("12");
    expect(markOf("Developer 2")).toBe("D2");
    expect(markOf("Sam Lee")).toBe("SL");
    expect(markOf("Priya")).toBe("P");
    expect(markOf("7")).toBe("7");
    expect(markOf("")).toBe("?");
  });

  it("wears its team's paint, and none for somebody from no team", () => {
    const { container, rerender } = render(<PersonMark label="Priya" tone="wood" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".ink-fill-wood")).not.toBeNull();
    rerender(<PersonMark label="Priya" />);
    expect(container.querySelector(".ink-fill-wood")).toBeNull();
    expect(container.textContent).toBe("P");
  });
});

describe("a team's dot", () => {
  it("is filled in ink too, for high contrast, which has no paint", () => {
    const { container } = render(<TeamDot tone="plum" />);
    expect(container.querySelectorAll(".ink-fill-plum")).toHaveLength(2);
    expect(container.querySelectorAll(".ink-paint")).toHaveLength(1);
  });
});
