import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CardDrawer, drawerFill } from "@/app/(tools)/vector-store-inventory/card-drawer";

describe("a collection's box of cards", () => {
  it("is measured against the fullest collection", () => {
    expect(drawerFill(1_250_000, 1_250_000)).toBe(1);
    expect(drawerFill(625_000, 1_250_000)).toBe(0.5);
    expect(drawerFill(0, 1_250_000)).toBe(0);
    // Every collection empty: empty boxes, not full ones.
    expect(drawerFill(0, 0)).toBe(0);
  });

  it("shows a card for any document at all, none for none, and says nothing", () => {
    const { container, rerender } = render(<CardDrawer docs={3} most={1_000_000} />);
    const cards = () => container.querySelector<HTMLElement>("[data-drawer]")!;
    expect(cards().style.minWidth).toBe("4px");
    rerender(<CardDrawer docs={0} most={1_000_000} />);
    expect(cards().style.width).toBe("0%");
    expect(cards().style.minWidth).toBe("");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container).toHaveTextContent("");
  });
});
