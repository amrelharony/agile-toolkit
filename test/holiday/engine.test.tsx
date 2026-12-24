import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Every html object the overlay is rendered with, in order. */
const h = vi.hoisted(() => ({ overlayHtml: [] as unknown[] }));

/** Note what each <div data-holiday-overlay> is handed, and render it as usual. */
function watched<T extends object>(runtime: T): T {
  const note =
    (make: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      const props = args[1] as Record<string, unknown> | null;
      if (props?.["data-holiday-overlay"]) h.overlayHtml.push(props.dangerouslySetInnerHTML);
      return make(...args);
    };
  const out: Record<string, unknown> = { ...runtime };
  for (const name of ["jsx", "jsxs", "jsxDEV"]) {
    if (typeof out[name] === "function") out[name] = note(out[name] as () => unknown);
  }
  return out as T;
}
vi.mock("react/jsx-runtime", async (original) => watched(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => watched(await original<object>()));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

import { HolidayEngine } from "@/lib/holiday/engine";
import { useHolidayStore } from "@/lib/stores/holiday-store";
import { useMascotStore } from "@/lib/agent/mascot/store";

/** The page on a holiday, its theme up. */
async function onHoliday(when: string) {
  vi.setSystemTime(new Date(when));
  const page = render(<HolidayEngine />);
  await screen.findByRole("button", { name: /^Dismiss .* theme$/ });
  return page;
}

beforeEach(() => {
  h.overlayHtml = [];
  localStorage.clear();
  useHolidayStore.setState({ enabled: true, dismissedWindows: {}, previewThemeId: null });
  useMascotStore.getState().reset();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the holiday artwork", () => {
  it("says 2027 on 1 January 2027", async () => {
    await onHoliday("2027-01-01T10:00:00+02:00");
    expect(document.querySelector("[data-ny-year]")?.textContent).toBe("2027");
  });

  it("is written once per theme, however often the page renders", async () => {
    const page = await onHoliday("2027-01-07T12:00:00+02:00");
    for (let i = 0; i < 3; i++) page.rerender(<HolidayEngine />);
    // Next's own React writes innerHTML again for every new html object, even
    // one with the same markup, and the animation keeps moving the old nodes.
    // The React the tests run on compares the markup, so watch the object.
    expect(h.overlayHtml.length).toBeGreaterThan(3);
    expect(new Set(h.overlayHtml).size).toBe(1);

    act(() => useHolidayStore.getState().setPreview("ramadan"));
    await screen.findByRole("button", { name: "Dismiss Ramadan theme" });
    expect(new Set(h.overlayHtml).size).toBe(2);
  });
});

describe("the chip that dismisses the theme", () => {
  const RAMADAN = "2027-02-20T21:00:00+02:00";
  const chip = () => screen.queryByRole("button", { name: "Dismiss Ramadan theme" });
  /** The z-50 of `z-50`, the z-[45] of `z-[45]`. */
  const layer = (el: HTMLElement) => Number(el.className.match(/\bz-\[?(\d+)/)?.[1]);

  it("is gone while Amr's chat is open, so it never takes a tap on Send", async () => {
    await onHoliday(RAMADAN);
    for (const layout of ["sheet", "float", "side"] as const) {
      act(() => useMascotStore.getState().setPanel(layout));
      expect(chip()).toBeNull();
      act(() => useMascotStore.getState().setPanel(null));
      expect(chip()).not.toBeNull();
    }
  });

  it("stands beside Amr in his corner, never over him", async () => {
    await onHoliday(RAMADAN);
    // His box is 96 px wide on phones, 132 from sm, 8 px in from the edge.
    expect(chip()!.className).toContain("right-[calc(112px+env(safe-area-inset-right,0px))]");
    expect(chip()!.className).toContain("sm:right-[calc(148px+env(safe-area-inset-right,0px))]");
    // He and his chat are z-50.
    expect(layer(chip()!)).toBeLessThan(50);
    // Stepped aside for a control: his own corner stays free for him.
    act(() => useMascotStore.getState().setPlacement({ side: "left", edge: "bottom" }, 0));
    expect(chip()!.className).toContain("right-[calc(112px+");
  });

  it("has the right corner to itself once Amr is moved out of it", async () => {
    await onHoliday(RAMADAN);
    for (const corner of ["bottomLeft", "topLeft", "topRight"] as const) {
      act(() => useMascotStore.getState().setCorner(corner));
      expect(chip()!.className).toContain("md:right-4");
      expect(chip()!.className).not.toContain("112px");
    }
  });
});
