import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "@/components/shared/empty-state";
import { MASCOT_SPRITE_URL, MASCOT_WAITING_URL } from "@/components/agent/mascot/mascot-asset";

describe("EmptyState", () => {
  it("puts the call site's own words in a balloon, announced as status", () => {
    render(<EmptyState>No retro yet. Pick a format below.</EmptyState>);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No retro yet. Pick a format below.");
    expect(status.closest(".balloon")).not.toBeNull();
  });

  it("shows the same lazy waiting frame without fetching the full animation sheet", () => {
    render(<EmptyState>Nothing here.</EmptyState>);
    const amr = screen.getByRole<HTMLImageElement>("img", { name: "Amr, waiting" });
    expect(amr.getAttribute("src")).toBe(MASCOT_WAITING_URL);
    expect(amr.getAttribute("src")).not.toBe(MASCOT_SPRITE_URL);
    expect(amr).toHaveAttribute("loading", "lazy");
    expect(amr).toHaveAttribute("width", "72");
    expect(amr).toHaveAttribute("height", "78");
    expect(amr).toHaveAttribute("decoding", "async");
  });

  it("keeps the action inside the balloon", () => {
    render(<EmptyState action={<button>Load an example</button>}>Nothing here.</EmptyState>);
    expect(
      screen.getByRole("button", { name: "Load an example" }).closest(".balloon")
    ).not.toBeNull();
  });

  // Rendering here can't see this: jsdom has no server/client boundary, and a
  // page breaks only when a live request reaches it.
  it("can take an icon from a server page", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/components/shared/empty-state.tsx"),
      "utf8"
    );
    expect(source).not.toMatch(/^\s*["']use client["']/m);
  });
});
