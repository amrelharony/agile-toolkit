import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  ExampleNotice,
  LoadExampleButton,
  exampleId,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";

describe("example data helpers", () => {
  it("marks example rows by id so the user's own rows are never cleared", () => {
    expect(exampleId("r1")).toBe("example-r1");
    expect(isExampleId("example-r1")).toBe(true);
    expect(isExampleId("r1")).toBe(false);
    expect(isExampleId(undefined)).toBe(false);
    expect(hasExampleItems([{ id: "a" }, { id: exampleId(2) }])).toBe(true);
    expect(hasExampleItems([{ id: "a" }])).toBe(false);
    expect(hasExampleItems(null)).toBe(false);
  });

  it("offers loading and clearing as named buttons", async () => {
    const onLoad = vi.fn();
    const onClear = vi.fn();
    render(
      <>
        <LoadExampleButton onLoad={onLoad} />
        <ExampleNotice onClear={onClear} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Example data.");
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    // Focus is placed a moment later: not in the next test.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load an example" })).toHaveFocus()
    );
  });

  // T014, T107, T108: a read-only preview was told "edit it" right above
  // its own "read-only preview" line.
  it("invites editing only when the example can be edited", () => {
    const { rerender } = render(<ExampleNotice onClear={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Example data. Explore it, edit it, or clear it and start with your own."
    );
    rerender(<ExampleNotice onClear={vi.fn()} readOnly />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Example data. Explore it, or clear it and start with your own."
    );
    expect(screen.getByRole("status")).not.toHaveTextContent(/\bedit\b/i);
    expect(screen.getByRole("button", { name: "Clear example" })).toBeInTheDocument();
  });

  /** A tool that shows the notice and its rows in place of the empty state. */
  function Tool({ placesFocus = false, wait = 0 }: { placesFocus?: boolean; wait?: number }) {
    const [loaded, setLoaded] = useState(false);
    const add = useRef<HTMLButtonElement>(null);
    return (
      <>
        <h1>Tool</h1>
        <button ref={add}>Add</button>
        {loaded ? (
          <ExampleNotice
            onClear={() => {
              setLoaded(false);
              if (placesFocus) add.current?.focus();
            }}
          />
        ) : (
          <LoadExampleButton
            onLoad={() => (wait ? setTimeout(() => setLoaded(true), wait) : setLoaded(true))}
          />
        )}
      </>
    );
  }
  const press = (name: string) => {
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
  };

  it("keeps the keyboard's place when the pressed button goes", async () => {
    render(<Tool />);
    press("Load an example");
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    press("Clear example");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load an example" })).toHaveFocus()
    );
  });

  it("keeps it too when the example's code takes a while to arrive", async () => {
    render(<Tool wait={150} />);
    press("Load an example");
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
  });

  it("stays with the example pressed on a page that holds two", async () => {
    function Section() {
      const [loaded, setLoaded] = useState(false);
      return loaded ? (
        <section aria-label="Workflow">
          <ExampleNotice onClear={() => setLoaded(false)} />
        </section>
      ) : (
        <LoadExampleButton label="See an example workflow" onLoad={() => setLoaded(true)} />
      );
    }
    render(
      <>
        <h1>Board</h1>
        <ExampleNotice onClear={vi.fn()} />
        <Section />
      </>
    );
    press("See an example workflow");
    const section = within(await screen.findByRole("region", { name: "Workflow" }));
    await waitFor(() => expect(section.getByRole("status")).toHaveFocus());
    const clear = section.getByRole("button", { name: "Clear example" });
    clear.focus();
    fireEvent.click(clear);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "See an example workflow" })).toHaveFocus()
    );
  });

  it("leaves focus where the tool put it", async () => {
    render(<Tool placesFocus />);
    press("Load an example");
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    press("Clear example");
    await new Promise((done) => setTimeout(done, 60));
    expect(screen.getByRole("button", { name: "Add" })).toHaveFocus();
  });
});
