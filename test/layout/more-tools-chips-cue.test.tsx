import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { setScroll } from "../canvas/scroll-metrics";

/**
 * Audit V3 S08 (the part D05 left): below lg, More tools' category chips
 * are one sideways-scrolling row, and on a phone, which hides the
 * scrollbar, nothing showed that more chips lay past the edge. The row now
 * fades its hidden end on touch, as the canvas strips do; with a mouse it
 * keeps its scrollbar and looks as before.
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

import { MoreToolsClient } from "@/app/(meta)/more-tools/more-tools-client";
import { COARSE_SCROLL_FADE, scrollFadeMask } from "@/app/(tools)/canvas/hooks/use-scroll-edges";

describe("More tools: the category chips show they scroll (S08)", () => {
  it("fades the end that still hides chips, on touch", () => {
    render(<MoreToolsClient />);
    const row = screen.getByRole("navigation", { name: "Jump to a category" }).querySelector("ul")!;
    expect(row).toHaveClass(...COARSE_SCROLL_FADE.split(" "));
    expect(row.style.getPropertyValue("--scroll-fade")).toBe("none");

    setScroll(row, { scrollLeft: 0, clientWidth: 320, scrollWidth: 900 });
    fireEvent.scroll(row);
    expect(row.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: false, after: true })
    );

    setScroll(row, { scrollLeft: 580 });
    fireEvent.scroll(row);
    expect(row.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: true, after: false })
    );
  });
});
