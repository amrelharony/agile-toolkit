import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoxWidth } from "@/hooks/use-box-width";

// How wide the box is now, and what the page's observer calls when that changes.
let wide = 0;
let changed: () => void = () => {};

class Watch {
  constructor(callback: () => void) {
    changed = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

function Box() {
  const [ref, width] = useBoxWidth<HTMLDivElement>();
  return (
    <div ref={ref} data-testid="box">
      {width}
    </div>
  );
}

const becomes = (width: number) => {
  wide = width;
  act(() => changed());
};

describe("useBoxWidth", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", Watch);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ width: wide }) as DOMRect
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads the width as the box is attached, and each time it changes", () => {
    wide = 622.6;
    render(<Box />);
    expect(screen.getByTestId("box")).toHaveTextContent("622");
    becomes(340);
    expect(screen.getByTestId("box")).toHaveTextContent("340");
  });

  it("keeps the last width while the box is hidden or squeezed to nothing", () => {
    wide = 622;
    render(<Box />);
    becomes(0);
    expect(screen.getByTestId("box")).toHaveTextContent("622");
    becomes(8);
    expect(screen.getByTestId("box")).toHaveTextContent("622");
    becomes(400);
    expect(screen.getByTestId("box")).toHaveTextContent("400");
  });

  it("stays at 0 until there is something to measure", () => {
    wide = 0;
    render(<Box />);
    expect(screen.getByTestId("box")).toHaveTextContent(/^0$/);
    becomes(500);
    expect(screen.getByTestId("box")).toHaveTextContent("500");
  });
});
