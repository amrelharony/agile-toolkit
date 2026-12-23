/**
 * A tool's drawing on a card (components/ink/tool-drawing.tsx): the icon first,
 * then the drawing once the card is near the screen, in the same box; never the
 * drawing under Save-Data.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saving = vi.hoisted(() => vi.fn(() => false));
vi.mock("@/lib/holiday/save-data", () => ({ isSaveData: saving }));
const quiet = vi.hoisted(() => vi.fn(() => false));
vi.mock("@/lib/notify/quiet-now", () => ({ isQuietNow: quiet }));

import { JobLauncher } from "@/components/home/job-launcher";
import { ToolDrawing } from "@/components/ink/tool-drawing";
import { JOBS } from "@/lib/constants/jobs";

let near: (() => void)[] = [];

class Observer {
  constructor(private readonly seen: IntersectionObserverCallback) {}
  observe(target: Element) {
    near.push(() =>
      this.seen(
        [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      )
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const card = (toolId: string) => (
  <ToolDrawing toolId={toolId} className="h-12 w-12">
    <svg data-testid="icon" />
  </ToolDrawing>
);

describe("ToolDrawing", () => {
  beforeEach(() => {
    near = [];
    saving.mockReturnValue(false);
    quiet.mockReturnValue(false);
    vi.stubGlobal("IntersectionObserver", Observer);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the icon until the card is near the screen, then the tool's drawing in the same box", async () => {
    const { container, queryByTestId } = render(card("quiz"));
    const box = container.firstElementChild!;
    const size = box.className;
    expect(queryByTestId("icon")).not.toBeNull();
    expect(container.querySelector(".ink-art")).toBeNull();
    act(() => near.forEach((fn) => fn()));
    await waitFor(() => expect(container.querySelector(".ink-art")).not.toBeNull());
    expect(queryByTestId("icon")).toBeNull();
    expect(container.firstElementChild).toBe(box);
    // The same classes, so the same size; `ink-slot` only matters in print.
    expect(box.className.replace("ink-slot ", "")).toBe(size);
    expect(box).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps the icon under Save-Data, and for a tool with no section", () => {
    saving.mockReturnValue(true);
    // A section no other test here loads: a loaded one needs no download.
    const thrifty = render(card("retro"));
    saving.mockReturnValue(false);
    const unknown = render(card("no-such-tool"));
    expect(near).toHaveLength(0);
    for (const view of [thrifty, unknown]) {
      expect(view.getAllByTestId("icon").length).toBeGreaterThan(0);
      expect(view.container.querySelector(".ink-art")).toBeNull();
    }
  });

  it("has the drawing at once, finished, when its set has loaded, with no icon first", async () => {
    const first = render(card("wsjf"));
    act(() => near.forEach((fn) => fn()));
    await waitFor(() => expect(first.container.querySelector(".ink-art")).not.toBeNull());
    expect(first.container.querySelector(".ink-still")).toBeNull();
    first.unmount();
    // The first render itself: render() below has run the effects by the time it returns.
    const paint = renderToStaticMarkup(card("wsjf"));
    expect(paint).toContain("ink-still");
    expect(paint).not.toContain('data-testid="icon"');
    const { container, queryByTestId } = render(card("wsjf"));
    expect(queryByTestId("icon")).toBeNull();
    expect(container.querySelector(".ink-art.ink-still")).not.toBeNull();
  });

  it("appears finished, not inking in, in a quiet context", async () => {
    quiet.mockReturnValue(true);
    const { container } = render(card("velocity"));
    act(() => near.forEach((fn) => fn()));
    await waitFor(() => expect(container.querySelector(".ink-art")).not.toBeNull());
    expect(container.querySelector(".ink-art")).toHaveClass("ink-still");
  });

  it("gives each job card its own scene, fetched once the cards are near", async () => {
    const { container } = render(<JobLauncher />);
    const plates = Array.from(container.querySelectorAll(".job-plate"));
    expect(plates).toHaveLength(JOBS.length);
    expect(container.querySelector(".ink-rich")).toBeNull();
    act(() => near.forEach((fn) => fn()));
    await waitFor(() => expect(container.querySelectorAll(".ink-rich")).toHaveLength(JOBS.length));
    const scenes = plates.map((p) => p.querySelector("[data-ink]")!.getAttribute("data-ink"));
    expect(new Set(scenes).size).toBe(JOBS.length);
  });
});
