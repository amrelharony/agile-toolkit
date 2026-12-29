import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Textarea } from "@/components/ui/textarea";

const least = () => screen.getByRole("textbox").getAttribute("style") ?? "";

describe("Textarea grows with its words", () => {
  it("takes its height from them, up to a limit", () => {
    render(<Textarea aria-label="Goal" />);
    expect(screen.getByRole("textbox")).toHaveClass("[field-sizing:content]", "max-h-96");
    expect(least()).toBe("");
  });

  it("still starts as tall as the rows it asks for", () => {
    render(<Textarea aria-label="Goal" rows={4} className="min-h-[80px]" />);
    expect(screen.getByRole("textbox")).toHaveAttribute("rows", "4");
    expect(least()).toContain("4lh");
  });

  it("leaves a one or two line box its own lower floor", () => {
    render(<Textarea aria-label="Goal" rows={2} className="min-h-9" />);
    expect(least()).toBe("");
  });
});
