import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  /** Every html object the overlay is rendered with, in order. */
  overlayHtml: [] as unknown[],
  /** How often the drifting dots were started, by the id of their layer. */
  dotsStarted: [] as string[],
}));

/** Note what each <div data-holiday-overlay> is handed, and render it as usual. */
function watched<T extends object>(runtime: T): T {
  const note =
    (make: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      const props = args[1] as Record<string, unknown> | null;
      if (props?.["data-holiday-overlay"]) h.overlayHtml.push(props.dangerouslySetInnerHTML);
      return make(...args);
    };
  const out = { ...runtime } as Record<string, unknown>;
  for (const name of ["jsx", "jsxs", "jsxDEV"]) {
    if (typeof out[name] === "function") out[name] = note(out[name] as () => unknown);
  }
  return out as T;
}
vi.mock("react/jsx-runtime", async (original) => watched(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => watched(await original<object>()));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
// The real one starts over in an effect on its props object, so whenever it
// renders again. jsdom has no canvas to draw the dots on.
vi.mock("@tsparticles/react", () => ({
  initParticlesEngine: async () => {},
  default: function Particles(props: { id: string }) {
    useEffect(() => {
      h.dotsStarted.push(props.id);
    }, [props]);
    return <div data-testid="dots" />;
  },
}));

import { HolidayEngine } from "@/lib/holiday/engine";
import { loadTheme } from "@/lib/holiday/themes";
import { useHolidayStore } from "@/lib/stores/holiday-store";
import { useMascotStore } from "@/lib/agent/mascot/store";

/** The page on a holiday, its theme up. */
async function onHoliday(when: string) {
  vi.setSystemTime(new Date(when));
  const page = render(<HolidayEngine />);
  await screen.findByRole("button", { name: /^Dismiss .* theme$/ });
  return page;
}

// A theme loads when its day comes: these are in before the first test, so
// none waits for a slow machine to load them.
beforeAll(async () => {
  await Promise.all(
    (["new-year", "coptic-christmas", "jan-25", "ramadan", "halloween"] as const).map(loadTheme)
  );
}, 60_000);

beforeEach(() => {
  h.overlayHtml = [];
  h.dotsStarted = [];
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

describe("the artwork over the top of the page", () => {
  const artwork = () => document.querySelector("[data-holiday-overlay]");
  beforeEach(() => {
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it("greets, then goes, and leaves the label and the colours", async () => {
    await onHoliday("2027-01-25T10:00:00+02:00");
    // The theme comes up outside act: let its effects run before the clock does.
    await act(async () => {});
    expect(artwork()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(7_100));
    expect(artwork()!.className).toContain("opacity-0");
    act(() => void vi.advanceTimersByTime(1_000));
    expect(artwork()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Dismiss January 25 Revolution theme" })
    ).toBeTruthy();
    expect(document.documentElement.getAttribute("data-holiday-theme")).toBe("jan-25");
  });

  it("stays for as long as it is previewed", async () => {
    useHolidayStore.setState({ previewThemeId: "ramadan" });
    await onHoliday("2026-12-10T10:00:00+02:00");
    act(() => void vi.advanceTimersByTime(60_000));
    expect(artwork()!.className).not.toContain("opacity-0");
  });
});

describe("the drifting dots", () => {
  it("drift on while Amr's panel opens and closes and the page renders", async () => {
    const page = await onHoliday("2027-02-20T21:00:00+02:00");
    await screen.findByTestId("dots");
    expect(h.dotsStarted).toEqual(["holiday-particles-ramadan"]);
    act(() => useMascotStore.getState().setPanel("sheet"));
    act(() => useMascotStore.getState().setPanel(null));
    act(() => useMascotStore.getState().setCorner("topLeft"));
    page.rerender(<HolidayEngine />);
    expect(h.dotsStarted).toHaveLength(1);

    act(() => useHolidayStore.getState().setPreview("halloween"));
    await screen.findByRole("button", { name: "Dismiss Halloween theme" });
    expect(h.dotsStarted).toEqual(["holiday-particles-ramadan", "holiday-particles-halloween"]);
  });
});

describe("the chip that dismisses the theme", () => {
  const RAMADAN = "2027-02-20T21:00:00+02:00";
  const chip = () => screen.queryByRole("button", { name: "Dismiss Ramadan theme" });
  /** The z-50 of `z-50`, the z-[45] of `z-[45]`. */
  const layer = (el: HTMLElement) => Number(el.className.match(/\bz-\[?(\d+)/)?.[1]);

  it("is gone while Amr's panel is open, so it never takes a tap meant for it", async () => {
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
