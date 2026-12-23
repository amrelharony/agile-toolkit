import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";

/**
 * Audit V3 S16: the home page's "tools by job" sections start closed and
 * render their cards only once opened, so the server HTML linked none of
 * the tools in them (only those elsewhere on the page). Each closed section
 * now holds a plain list of its tools' links: the closed section hides it,
 * it hides the moment the section opens, and the cards replace it, so the
 * page looks as it did.
 */

vi.mock("@/lib/tools/tool-prefs", () => ({
  useToolPrefs: () => ({
    favorites: [],
    recent: [],
    showAllTools: false,
    isFavorite: () => false,
    toggleFavorite: () => {},
    recordUse: () => {},
    setShowAllTools: () => {},
  }),
}));
vi.mock("@/components/shared/mood-reveal", () => ({
  MoodReveal: ({ children, className }: { children: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { ToolSections } from "@/components/home/tool-sections";
import { SECTIONS } from "@/lib/constants/sections";
import { getVisibleTools } from "@/lib/tools/catalog";

/** Every tool the sections list: the visible tools that belong to a section. */
const sectionTools = () => {
  const inSection = new Set(SECTIONS.flatMap((s) => s.toolIds));
  return getVisibleTools().filter((t) => inSection.has(t.id));
};

describe("home tool sections in the server HTML (S16)", () => {
  it("link every tool in a section before any is opened", () => {
    const html = renderToString(<ToolSections />);
    const hrefs = new Set(Array.from(html.matchAll(/<a\b[^>]*href="([^"]+)"/g), (m) => m[1]));
    const expected = sectionTools();
    expect(expected.length).toBeGreaterThan(20);
    for (const t of expected) expect(hrefs.has(t.path), t.path).toBe(true);
  });

  it("hide the plain list while open, and swap it for the cards once opened", () => {
    const { container } = render(<ToolSections />);
    const prioritize = Array.from(container.querySelectorAll("details")).find((d) =>
      d.querySelector("summary")?.textContent?.includes("Prioritize & decide")
    )!;
    const list = prioritize.querySelector("ul")!;
    expect(list).toHaveClass("group-open:hidden");
    expect(list.querySelector('a[href="/wsjf"]')).toHaveTextContent("WSJF Calculator");

    prioritize.open = true;
    fireEvent(prioritize, new Event("toggle"));
    expect(prioritize.querySelector("ul")).toBeNull();
    const wsjf = prioritize.querySelectorAll('a[href="/wsjf"]');
    expect(wsjf).toHaveLength(1);
  });
});
