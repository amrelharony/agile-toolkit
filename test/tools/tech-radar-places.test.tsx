import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * Tech Radar's dots and the keyboard. Every dot has room for its number: two
 * blips of one ring and quadrant were drawn over each other wherever their
 * ids happened to put them. And adding, moving or removing a blip leaves the
 * keyboard at the box for the next one, or beside the row that moved or went.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// Radix Select needs a real browser: a box that takes the value stands in.
vi.mock("@/components/ui/select", async () => {
  const { createContext, forwardRef, useContext } = await import("react");
  const Ctx = createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  return {
    Select: (props: {
      value?: string;
      onValueChange?: (v: string) => void;
      children: ReactNode;
    }) => <Ctx.Provider value={props}>{props.children}</Ctx.Provider>,
    SelectTrigger: forwardRef<HTMLInputElement, { "aria-label"?: string }>(
      function SelectTrigger(props, ref) {
        const { value, onValueChange } = useContext(Ctx);
        return (
          <input
            ref={ref}
            aria-label={props["aria-label"]}
            value={value ?? ""}
            onChange={(e) => onValueChange?.(e.target.value)}
          />
        );
      }
    ),
    SelectValue: () => null,
    SelectContent: () => null,
    SelectItem: () => null,
  };
});

import { TechRadarClient } from "@/app/(tools)/tech-radar/tech-radar-client";
import {
  DOT_RADIUS,
  RADAR_CENTER,
  RADAR_RADIUS,
  placeBlips,
} from "@/app/(tools)/tech-radar/place-blips";

const KEY = "agile-toolkit:tech-radar";
const AT = "2026-01-01T00:00:00.000Z";
const blip = (id: string, ring: string, quadrant = "tools") => ({
  id,
  name: id,
  ring,
  quadrant,
  movedAt: AT,
  addedAt: AT,
});

describe("where the dots go", () => {
  /** `n` blips in one wedge, by ids of a kind. */
  const wedge = (n: number, ring: number, sector: number, kind: string) =>
    Array.from({ length: n }, (_, i) => ({ id: `${kind}-${i}`, ring, sector }));
  const closest = (spots: readonly { x: number; y: number }[]) =>
    Math.min(
      ...spots.flatMap((a, i) => spots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))
    );
  const side = 2 * DOT_RADIUS;

  it("keeps the dots of one wedge apart, whatever their ids", () => {
    for (const kind of ["a", "blip", "kite", "7f3c"]) {
      for (const sector of [0, 1, 2, 3]) {
        expect(closest(placeBlips(wedge(4, 0, sector, kind)))).toBeGreaterThan(side - 0.5);
        expect(closest(placeBlips(wedge(6, 1, sector, kind)))).toBeGreaterThan(side - 0.5);
        expect(closest(placeBlips(wedge(10, 3, sector, kind)))).toBeGreaterThan(side - 0.5);
      }
    }
  });

  it("parts two blips that share one id's spot", () => {
    const twin = { id: "same", ring: 2, sector: 1 };
    expect(closest(placeBlips([twin, twin]))).toBeGreaterThan(side - 0.5);
  });

  it("keeps each dot in its own ring and quadrant", () => {
    for (const ring of [0, 1, 2, 3]) {
      for (const sector of [0, 1, 2, 3]) {
        for (const { x, y } of placeBlips(wedge(9, ring, sector, "k"))) {
          const [dx, dy] = [x - RADAR_CENTER, y - RADAR_CENTER];
          expect(Math.floor((Math.hypot(dx, dy) / RADAR_RADIUS) * 4)).toBe(ring);
          expect([dx > 0, dy > 0]).toEqual([sector < 2, sector === 1 || sector === 2]);
        }
      }
    }
  });

  it("keeps clear of the rings' names, along the top right quadrant's lower edge", () => {
    for (const ring of [1, 2, 3]) {
      for (const { y } of placeBlips(wedge(4, ring, 0, "n"))) {
        expect(y + DOT_RADIUS).toBeLessThan(RADAR_CENTER - 10);
      }
    }
  });
});

describe("keeping your place", () => {
  const focusOn = (find: () => HTMLElement) => waitFor(() => expect(find()).toHaveFocus());
  const press = (name: string) => {
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
  };

  beforeEach(() => {
    localStorage.setItem(
      KEY,
      JSON.stringify([blip("Kite", "trial"), blip("Bun", "trial"), blip("Zig", "hold")])
    );
  });

  it("goes to the name box once a blip is added", async () => {
    render(<TechRadarClient />);
    await screen.findByText("Kite");
    fireEvent.change(screen.getByLabelText("Blip name"), { target: { value: "Rust" } });
    press("Add blip");
    await focusOn(() => screen.getByLabelText("Blip name"));
  });

  it("follows a blip to its new ring", async () => {
    render(<TechRadarClient />);
    await screen.findByText("Kite");
    const picker = screen.getByLabelText("Move Kite to ring");
    picker.focus();
    fireEvent.change(picker, { target: { value: "adopt" } });
    expect(screen.getByText("Adopt (1)")).toBeInTheDocument();
    await focusOn(() => screen.getByLabelText("Move Kite to ring"));
  });

  it("stays beside a removed blip, also in the next ring, and goes to the name box when none is left", async () => {
    render(<TechRadarClient />);
    await screen.findByText("Kite");
    press("Remove Kite");
    await focusOn(() => screen.getByRole("button", { name: "Remove Bun" }));
    press("Remove Bun");
    await focusOn(() => screen.getByRole("button", { name: "Remove Zig" }));
    press("Remove Zig");
    await focusOn(() => screen.getByLabelText("Blip name"));
  });
});
