import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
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
import { loadTheme, themeLoaders } from "@/lib/holiday/themes";
import { useHolidayStore } from "@/lib/stores/holiday-store";
import { useMascotStore } from "@/lib/agent/mascot/store";

/** The page on a holiday, its theme up. */
async function onHoliday(when: string) {
  vi.setSystemTime(new Date(when));
  // Let the persisted settings resolve and React commit the active theme
  // before checking the button. Plugin imports can overlap this effect.
  const page = await act(async () => render(<HolidayEngine />));
  await screen.findByRole("button", { name: /^Dismiss .* theme$/ }, { timeout: 5000 });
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
  window.history.replaceState(null, "", "/");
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

it("drops stale artwork after a failed load and retries when back online", async () => {
  await onHoliday("2027-01-01T10:00:00+02:00");
  const loader = vi.spyOn(themeLoaders, "ramadan").mockRejectedValueOnce(new Error("offline"));
  try {
    act(() => useHolidayStore.getState().setPreview("ramadan"));
    await waitFor(() => expect(document.querySelector("[data-holiday-greeting]")).toBeNull());
    expect(document.documentElement.hasAttribute("data-holiday-theme")).toBe(false);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await screen.findByRole("button", { name: "Dismiss Ramadan theme" });
    expect(loader).toHaveBeenCalledTimes(2);
  } finally {
    loader.mockRestore();
  }
});

it("keeps the Halloween scene inside the same short greeting as other themes", async () => {
  await onHoliday("2027-10-31T18:00:00+02:00");
  const art = document.querySelector('[data-holiday-overlay="halloween"]');
  expect(art).toBeInTheDocument();
  expect(art!.className).not.toMatch(/(?:h|w)-screen/);
  expect(art!.className).toContain("h-10");
  expect(art!.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 320 120");
});

describe("the artwork in the greeting row", () => {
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
    await waitFor(() => expect(h.dotsStarted).toEqual(["holiday-particles-ramadan"]));
    act(() => useMascotStore.getState().setPanel("sheet"));
    act(() => useMascotStore.getState().setPanel(null));
    act(() => useMascotStore.getState().setCorner("topLeft"));
    page.rerender(<HolidayEngine />);
    expect(h.dotsStarted).toHaveLength(1);

    act(() => useHolidayStore.getState().setPreview("halloween"));
    await screen.findByRole("button", { name: "Dismiss Halloween theme" });
    await waitFor(() =>
      expect(h.dotsStarted).toEqual(["holiday-particles-ramadan", "holiday-particles-halloween"])
    );
  });
});

describe("the chip that dismisses the theme", () => {
  const RAMADAN = "2027-02-20T21:00:00+02:00";
  const chip = () => screen.queryByRole("button", { name: "Dismiss Ramadan theme" });

  it("is gone while Amr's panel is open, so it never takes a tap meant for it", async () => {
    await onHoliday(RAMADAN);
    for (const layout of ["sheet", "float", "side"] as const) {
      act(() => useMascotStore.getState().setPanel(layout));
      expect(chip()).toBeNull();
      act(() => useMascotStore.getState().setPanel(null));
      expect(chip()).not.toBeNull();
    }
  });

  it("keeps the artwork and dismiss control out of the tool's reading and tapping area", async () => {
    await onHoliday(RAMADAN);
    for (const corner of ["bottomRight", "bottomLeft", "topLeft", "topRight"] as const) {
      act(() => useMascotStore.getState().setCorner(corner));
      const row = document.querySelector('[data-holiday-greeting="ramadan"]');
      expect(row).not.toBeNull();
      const artwork = row!.querySelector("[data-holiday-overlay]")!;
      expect(row!.contains(chip())).toBe(true);
      expect(artwork.className).toContain("overflow-hidden");
      for (const item of [row!, artwork, chip()!])
        expect(item.className).not.toMatch(/\b(?:fixed|absolute)\b/);
    }
  });

  it("removes a linked preview without losing other query parameters or the bookmark", async () => {
    history.replaceState(null, "", "/book?tab=two&previewHoliday=new-year#volume-2");
    const page = await onHoliday("2026-12-10T10:00:00+02:00");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss New Year theme" }));
    expect(location.pathname + location.search + location.hash).toBe("/book?tab=two#volume-2");
    page.rerender(<HolidayEngine />);
    expect(document.querySelector("[data-holiday-overlay]")).toBeNull();
    expect(useHolidayStore.getState().dismissedWindows).toEqual({});
  });

  it("does not let an unknown preview key disable dismissal on an actual holiday", async () => {
    history.replaceState(null, "", "/book?previewHoliday=unknown");
    await onHoliday(RAMADAN);
    fireEvent.click(chip()!);
    expect(chip()).toBeNull();
    expect(Object.keys(useHolidayStore.getState().dismissedWindows)).toHaveLength(1);
  });
});
