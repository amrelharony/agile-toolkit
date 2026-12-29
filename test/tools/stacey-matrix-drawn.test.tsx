import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { StaceyItem } from "@/lib/stores/workspace-types";
import {
  BORDERS,
  along,
  isAside,
  nextPin,
  placeLabels,
  placePins,
} from "@/app/(tools)/stacey-matrix/place";
import { listedIn, regionOf } from "@/app/(tools)/stacey-matrix/regions";
import { StaceyMap } from "@/app/(tools)/stacey-matrix/stacey-map";

const item = (n: number, agreement: number, certainty: number): StaceyItem => ({
  id: `i${n}`,
  title: `Item ${n}`,
  agreement,
  certainty,
  region: regionOf(agreement, certainty),
  loggedAt: "2026-12-01T10:00:00.000Z",
});
const same = (n: number, a: number, c: number) =>
  placePins(Array.from({ length: n }, (_, i) => item(i, a, c)));

describe("where a pin stands", () => {
  it("runs evenly from 0 to 1, both whole on the map, and never leaves it", () => {
    expect(along(0)).toBeGreaterThan(4);
    expect(along(1)).toBeLessThan(96);
    expect(along(0.5)).toBe(50);
    expect(along(0.25) - along(0)).toBeCloseTo(along(1) - along(0.75));
    expect(along(7)).toBe(along(1));
    expect(along(-1)).toBe(along(0));
  });

  it("puts more agreement higher and more certainty further right, exactly", () => {
    const [low, high] = placePins([item(1, 0, 0), item(2, 0.9, 0.7)]);
    expect(low.place).toEqual({ x: along(0), y: 100 - along(0) });
    expect(high.place).toEqual({ x: along(0.7), y: 100 - along(0.9) });
    expect(high.head).toEqual(high.place);
  });

  it("has the painted lines where the sorting divides", () => {
    for (const [a, c] of [
      [0.66, 0.66],
      [0.65, 0.66],
      [0.33, 0.33],
      [0.34, 0.33],
      [0.66, 0.32],
      [0.32, 0.66],
      [0.5, 0.5],
    ]) {
      const { x, y } = placePins([item(1, a, c)])[0].place;
      const inCorner =
        (x <= BORDERS.left + 1e-9 || x >= BORDERS.right - 1e-9) &&
        (y <= BORDERS.top + 1e-9 || y >= BORDERS.bottom - 1e-9);
      expect(inCorner, `${a} ${c}`).toBe(regionOf(a, c) !== "complex");
    }
  });

  it("lets pins on one place stand aside in their own region, and counts the ones without room", () => {
    const three = same(3, 0.5, 0.5);
    expect(three.map(isAside)).toEqual([false, true, true]);
    const many = same(60, 0, 0);
    for (const p of many) {
      expect(p.head.x).toBeLessThanOrEqual(BORDERS.left);
      expect(p.head.y).toBeGreaterThanOrEqual(BORDERS.bottom);
    }
    for (const p of many)
      for (const q of many)
        if (p !== q)
          expect(Math.hypot(p.head.x - q.head.x, p.head.y - q.head.y)).toBeGreaterThan(8);
    expect(many.reduce((sum, p) => sum + 1 + p.more, 0)).toBe(60);
    expect(nextPin(many, 0, 0)).toBeNull();
  });

  it("keeps the names and the pictures off the pins", () => {
    const pins = placePins([item(1, 1, 1), item(2, 0.9, 0.1), item(3, 0.5, 0.1), item(4, 0, 0)]);
    const labels = placeLabels(pins);
    expect(labels.map((l) => l.region).sort()).toEqual(
      ["chaotic", "complex", "complicated", "complicated", "simple"].sort()
    );
    for (const { region, name, picture } of labels) {
      expect(picture, region).toBeDefined();
      for (const box of [name, picture!])
        for (const { head } of pins) {
          const dx = Math.max(box.x - head.x, head.x - box.x - box.w, 0);
          const dy = Math.max(box.y - head.y, head.y - box.y - box.h, 0);
          // A pin is 4.2 from its middle to its edge; a drawing's own margin is 1.
          expect(Math.max(dx, dy)).toBeGreaterThan(3.1);
        }
    }
  });

  it("draws a picture smaller where one pin leaves no room for it", () => {
    const chaotic = placeLabels(placePins([item(1, 0.1, 0.15)])).find(
      (l) => l.region === "chaotic"
    );
    const simple = placeLabels([]).find((l) => l.region === "simple");
    expect(chaotic?.picture?.w).toBeGreaterThan(10);
    expect(chaotic!.picture!.w).toBeLessThan(simple!.picture!.w);
  });

  it("leaves a picture out where pins stand all over its region", () => {
    const full = Array.from({ length: 16 }, (_, i) =>
      item(i, 0.7 + (i % 4) * 0.1, 0.7 + Math.floor(i / 4) * 0.1)
    );
    const simple = placeLabels(placePins(full)).find((l) => l.region === "simple");
    expect(simple?.picture).toBeUndefined();
  });
});

describe("the map", () => {
  it("is a picture only, with each item's number and where the typed one would land", () => {
    const { container, rerender } = render(
      <StaceyMap items={[item(1, 1, 1), item(2, 0, 0)]} agreement={0.5} certainty={0.2} />
    );
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector('[data-pin="2"]')).toHaveTextContent("2");
    expect(container.querySelector("[data-next-pin]")).toHaveStyle({ left: "23%", top: "50%" });
    rerender(<StaceyMap items={[]} certainty={0.2} />);
    expect(container.querySelector("[data-next-pin], [data-pin]")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("lists an item with a region it doesn't know under complex", () => {
    expect(listedIn({ region: "unknown" as never })).toBe("complex");
    expect(listedIn({ region: "simple" })).toBe("simple");
  });
});
