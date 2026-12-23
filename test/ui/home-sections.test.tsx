import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const prefs = vi.hoisted(() => ({
  favorites: [] as string[],
  recent: [] as { id: string; usedAt: number }[],
}));
vi.mock("@/lib/tools/tool-prefs", () => ({
  useToolPrefs: () => ({
    favorites: prefs.favorites,
    recent: prefs.recent,
    isFavorite: (id: string) => prefs.favorites.includes(id),
    toggleFavorite: () => {},
    recordUse: () => {},
  }),
}));
vi.mock("@/components/shared/mood-reveal", () => ({
  MoodReveal: ({ children, className }: { children: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitUiEvent: () => {} }));

import { ToolSections } from "@/components/home/tool-sections";
import { ContinueSection } from "@/components/home/continue-section";
import { SECTIONS } from "@/lib/constants/sections";
import { getVisibleTools } from "@/lib/tools/catalog";

describe("home: tools by job", () => {
  it("lists the job sections and renders a section's cards only once it is opened", () => {
    const { container } = render(<ToolSections />);
    const summaries = Array.from(container.querySelectorAll("summary")).map((s) => s.textContent);
    // A section appears when at least one of its tools is off the "More
    // tools" shelf; the all-shelved AI section stays out of the way.
    const visible = new Set(getVisibleTools().map((t) => t.id));
    for (const s of SECTIONS) {
      const shown = s.toolIds.some((id) => visible.has(id));
      expect(
        summaries.some((t) => t?.includes(s.label)),
        s.id
      ).toBe(shown);
    }
    expect(summaries.some((t) => t?.includes("AI product management"))).toBe(false);
    // Closed, a section holds only a plain link per tool, hidden (S16), and
    // no card.
    const wsjfCard = /Weighted Shortest Job First/;
    expect(screen.queryByText(wsjfCard)).toBeNull();
    const plain = screen.getByRole("link", { name: "WSJF Calculator" });
    expect(plain.closest("ul")).toHaveClass("group-open:hidden");

    const prioritize = Array.from(container.querySelectorAll("details")).find((d) =>
      d.querySelector("summary")?.textContent?.includes("Prioritize & decide")
    )!;
    prioritize.open = true;
    fireEvent(prioritize, new Event("toggle"));
    expect(screen.getByText(wsjfCard)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "WSJF Calculator" })).toHaveAttribute("href", "/wsjf");
  });
});

describe("home: continue where you left off", () => {
  it("is hidden on a first visit", () => {
    prefs.favorites = [];
    prefs.recent = [];
    const { container } = render(<ContinueSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows recent tools and favorites for returning visitors", () => {
    prefs.recent = [{ id: "retro", usedAt: Date.now() - 2 * 60 * 60 * 1000 }];
    prefs.favorites = ["wsjf"];
    render(<ContinueSection />);
    expect(
      screen.getByRole("heading", { name: "Continue where you left off" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retro Board.*2 h ago/ })).toHaveAttribute(
      "href",
      "/retro"
    );
    expect(screen.getByRole("link", { name: /WSJF Calculator/ })).toHaveAttribute("href", "/wsjf");
  });
});
