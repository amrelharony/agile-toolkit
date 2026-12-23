import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PresentButton,
  PresentationController,
  usePresentation,
} from "@/components/presentation/presentation-mode";

/**
 * Presentation mode (audit V3 D06): Present hides its own button (it sits in
 * the tool's data-chrome toolbar), so focus moves to Exit presentation, and
 * back to Present when presenting ends, by Exit or by Escape.
 */

function Harness() {
  return (
    <>
      <div data-chrome="tool-toolbar">
        <PresentButton />
      </div>
      <main>
        <input aria-label="Note" />
      </main>
      <PresentationController />
    </>
  );
}

beforeEach(() => {
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
  act(() => usePresentation.getState().set(false));
});
afterEach(() => {
  act(() => usePresentation.getState().set(false));
});

const present = () => screen.getByRole("button", { name: "Present" });
const exit = () => screen.getByRole("button", { name: /^Exit presentation/ });

describe("Presentation mode: where focus goes", () => {
  it("moves focus to Exit, and back to Present after Exit", () => {
    render(<Harness />);
    act(() => present().focus());
    fireEvent.click(present());
    expect(document.activeElement).toBe(exit());
    act(() => exit().click());
    expect(screen.queryByRole("button", { name: /^Exit presentation/ })).toBeNull();
    expect(document.activeElement).toBe(present());
  });

  it("goes back to Present after Escape too", () => {
    render(<Harness />);
    act(() => present().focus());
    fireEvent.click(present());
    expect(document.activeElement).toBe(exit());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(present());
  });

  it("leaves focus alone when presenting starts from elsewhere, and where the user put it", () => {
    render(<Harness />);
    const note = screen.getByRole("textbox", { name: "Note" });
    act(() => note.focus());
    act(() => usePresentation.getState().set(true));
    expect(document.activeElement).toBe(note);
    act(() => usePresentation.getState().set(false));
    expect(document.activeElement).toBe(note);

    act(() => present().focus());
    fireEvent.click(present());
    act(() => note.focus());
    act(() => usePresentation.getState().set(false));
    expect(document.activeElement).toBe(note);
  });
});
