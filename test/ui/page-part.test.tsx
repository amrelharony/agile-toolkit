import { Suspense, lazy } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { part } from "@/components/shared/page-part";

/**
 * A part of the page whose script doesn't arrive says so in its own place and
 * comes in later; it never takes the tool with it. Offline, the first item in
 * WSJF brought the tool's error screen up for the sake of its chart.
 */
const Chart = ({ label }: { label: string }) => <p>Chart of {label}</p>;

/** As next/dynamic loads one: React.lazy over the loader, a module or a component. */
function show(loader: () => Promise<typeof Chart>) {
  const Lazy = lazy(() =>
    loader().then((m) => ("default" in m ? (m as never) : { default: m as typeof Chart }))
  );
  return render(
    <Suspense fallback="loading">
      <h1>The tool</h1>
      <Lazy label="points" />
    </Suspense>
  );
}

const online = (value: boolean) =>
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("part()", () => {
  it("is the part itself when it loads", async () => {
    show(part(async () => Chart));
    expect(await screen.findByText("Chart of points")).toBeInTheDocument();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("keeps the rest of the page, and draws the part once Try again gets it", async () => {
    const load = vi
      .fn<() => Promise<typeof Chart>>()
      .mockRejectedValueOnce(new Error("Loading chunk 1 failed"))
      .mockResolvedValue(Chart);
    show(part(load));
    expect(await screen.findByText(/This part didn't load/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The tool" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByText("Chart of points")).toBeInTheDocument();
    expect(screen.queryByText(/didn't load/)).not.toBeInTheDocument();
  });

  it("offline, says so and comes in by itself once the connection is back", async () => {
    const isOnline = online(false);
    const load = vi
      .fn<() => Promise<typeof Chart>>()
      .mockRejectedValueOnce(new Error("Loading chunk 1 failed"))
      .mockResolvedValue(Chart);
    show(part(load));
    expect(await screen.findByText(/isn't saved on this device yet/)).toBeInTheDocument();
    isOnline.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByText("Chart of points")).toBeInTheDocument();
  });

  it("offers a reload when trying again fails too, as after a deploy", async () => {
    show(part(() => Promise.reject(new Error("Loading chunk 1 failed"))));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/still didn't load/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeEnabled();
  });

  it("shows nothing for a part the page doesn't need", async () => {
    const load = vi
      .fn<() => Promise<typeof Chart>>()
      .mockRejectedValueOnce(new Error("Loading chunk 1 failed"))
      .mockResolvedValue(Chart);
    show(part(load, { quiet: true }));
    await act(async () => {});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByText("Chart of points")).toBeInTheDocument();
  });
});
