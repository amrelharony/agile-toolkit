/**
 * A light board: one person's own paper. What's written straight on it is
 * drawn dark, what stands on a fill keeps its colours, and nothing saved
 * changes.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { PaletteRow, PAINT_COLORS } from "@/app/(tools)/canvas/components/property-sections/shared";
import { useBoardPaperAttr } from "@/app/(tools)/canvas/hooks/use-board-paper";
import {
  applyCanvasSnapshot,
  canvasPrefsChanged,
  canvasSnapshot,
  useCanvasStore,
} from "@/app/(tools)/canvas/use-canvas-store";
import { setThemePreference } from "@/lib/theme/theme";
import { contrastRatio } from "@/lib/whiteboard/color-contrast";
import { inkOnLight, LIGHT_PAPER, onLightPaper, onPaper } from "@/lib/whiteboard/paper-ink";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { shapeFixture, stickyFixture, textFixture } from "./object-fixtures";

afterEach(() => {
  cleanup();
  act(() => {
    useCanvasStore.getState().setLightBoard(false);
    setThemePreference("system");
  });
});

const color = (o: WhiteboardObject) => (o as { color?: string }).color;

describe("ink on light paper", () => {
  it("reads: every colour offered, at 4.5:1 or more", () => {
    for (const c of PAINT_COLORS) {
      expect(contrastRatio(inkOnLight(c), LIGHT_PAPER)!, c).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("turns a grey over, and keeps a colour's hue", () => {
    expect(inkOnLight("#e5e7eb")).toBe("#14161a");
    expect(contrastRatio(inkOnLight("#94a3b8"), "#e5e7eb")!).toBeGreaterThan(4);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(inkOnLight("#f59e0b").slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it("leaves what reads already, and what it can't measure", () => {
    expect(inkOnLight("#0b0f17")).toBe("#0b0f17");
    expect(inkOnLight("transparent")).toBe("transparent");
    expect(inkOnLight("#e5e7eb80")).toBe("#14161a80");
  });
});

describe("a board on light paper", () => {
  const text = textFixture({ id: "t", x: 100, y: 100, w: 100, h: 20, z: 5, color: "#e5e7eb" });

  it("draws text on the paper dark, as the same copy every time, and the saved one stays", () => {
    const drawn = onLightPaper(text, [text]);
    expect(color(drawn)).toBe("#14161a");
    expect(onLightPaper(text, [text])).toBe(drawn);
    expect(text.color).toBe("#e5e7eb");
    expect(onPaper([text], "dark")).toEqual([text]);
  });

  it("keeps the colours of what stands on a fill, not on a tint or an outline", () => {
    const under = (o: object) =>
      shapeFixture("rect", { id: "u", x: 0, y: 0, w: 400, h: 300, z: 1, ...o });
    const on = (o: object) => color(onLightPaper(text, [under(o), text]));
    expect(on({ fill: "#0b0f17" })).toBe("#e5e7eb");
    expect(on({ fill: "#0b0f1722" })).toBe("#14161a");
    expect(on({ fill: "rgba(15, 23, 42, 0.1)" })).toBe("#14161a");
    expect(on({ fill: undefined })).toBe("#14161a");
    expect(on({ fill: "#0b0f17", z: 9 })).toBe("#14161a");
    expect(on({ fill: "#0b0f17", x: 500 })).toBe("#14161a");
    const note = stickyFixture({ id: "n", x: 0, y: 0, w: 400, h: 300, z: 2 });
    expect(color(onLightPaper(text, [note, text]))).toBe("#e5e7eb");
  });

  it("a shape's own words: dark with no fill, as picked on one", () => {
    const words = (o: object) =>
      (
        onLightPaper(shapeFixture("rect", { content: "Ship", ...o }), []) as {
          contentColor?: string;
        }
      ).contentColor;
    expect(words({ fill: undefined })).toBe("#14161a");
    expect(words({ fill: "#1e40af", contentColor: "#ffffff" })).toBe("#ffffff");
  });
});

describe("Light board", () => {
  const attr = () => document.documentElement.getAttribute("data-board-paper");

  it("is on the page while the board is open, and never in high contrast", () => {
    const { result, unmount } = renderHook(() => useBoardPaperAttr());
    expect(result.current).toBe("dark");
    expect(attr()).toBeNull();
    act(() => useCanvasStore.getState().setLightBoard(true));
    expect(result.current).toBe("light");
    expect(attr()).toBe("light");
    act(() => setThemePreference("hc"));
    expect(result.current).toBe("dark");
    expect(attr()).toBeNull();
    act(() => setThemePreference("dark"));
    expect(attr()).toBe("light");
    unmount();
    expect(attr()).toBeNull();
  });

  it("goes with the person to their other devices", () => {
    const before = useCanvasStore.getState();
    act(() => before.setLightBoard(true));
    expect(canvasPrefsChanged(useCanvasStore.getState(), before)).toBe(true);
    const sent = canvasSnapshot();
    act(() => useCanvasStore.getState().setLightBoard(false));
    act(() => applyCanvasSnapshot(sent));
    expect(useCanvasStore.getState().lightBoard).toBe(true);
    act(() => applyCanvasSnapshot({ ...sent, lightBoard: undefined }));
    expect(useCanvasStore.getState().lightBoard).toBe(true);
  });

  it("offers the inks as they show on it, with one black, and still saves the same colours", () => {
    const picked: string[] = [];
    act(() => useCanvasStore.getState().setLightBoard(true));
    render(<PaletteRow label="Color" ink colors={PAINT_COLORS} onPick={(c) => picked.push(c)} />);
    expect(screen.getAllByRole("button")).toHaveLength(PAINT_COLORS.length - 1);
    const black = screen.getByRole("button", { name: "Color Black" });
    expect(black.querySelector("[data-swatch-dot]")).toHaveStyle({ background: "#14161a" });
    act(() => black.click());
    expect(picked).toEqual(["#e5e7eb"]);
  });
});
