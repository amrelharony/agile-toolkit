import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useTypedDraft } from "@/hooks/use-typed-draft";

/**
 * The moments around a change made elsewhere: the one between the page
 * showing it and the box following it, and boxes that look the same.
 */

function Box({
  label = "Box",
  value,
  onCommit = () => {},
}: {
  label?: string;
  value: string;
  onCommit?: (text: string) => void;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  return (
    <>
      <input
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onCommit(draft);
        }}
      />
      <p>{`${value} / ${draft}`}</p>
    </>
  );
}

/** A page that takes a phone a while to draw: React then lets the page show before it runs the late effects. */
function Slow({ value }: { value: string }) {
  const end = performance.now() + 12;
  while (performance.now() < end);
  return <p>{value}</p>;
}

const box = (label = "Box") => screen.getByRole<HTMLInputElement>("textbox", { name: label });

function type(text: string, label?: string) {
  act(() => box(label).focus());
  fireEvent.change(box(label), { target: { value: text } });
}

afterEach(() => vi.restoreAllMocks());

describe("a box that saves as it is left", () => {
  it("has followed by the time the page shows the change, so leaving it then saves nothing", async () => {
    const onCommit = vi.fn();
    // Without act(), which runs every effect before anyone can look.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    const drawn = (value: string) => (
      <>
        <Box value={value} onCommit={onCommit} />
        <Slow value={value} />
      </>
    );
    const page = document.body.appendChild(document.createElement("div"));
    const root = createRoot(page);
    const shown: (string | null)[] = [];
    const watcher = new MutationObserver(() => {
      shown.push(page.textContent);
      // Left at the very moment the page changed.
      page.querySelector("input")?.blur();
    });
    try {
      root.render(drawn("Old"));
      await vi.waitFor(() => expect(page.textContent).toBe("Old / OldOld"));
      page.querySelector("input")!.focus();
      watcher.observe(page, { childList: true, characterData: true, subtree: true });
      root.render(drawn("New"));
      await vi.waitFor(() => expect(page.textContent).toBe("New / NewNew"));
    } finally {
      watcher.disconnect();
      root.unmount();
      page.remove();
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
    expect(shown).not.toContain("New / OldNew");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("isn't taken for the box being typed in when that one shows the same words", () => {
    const boxes = (second: string) => (
      <>
        <Box label="First" value="1" />
        <Box label="Second" value={second} />
      </>
    );
    const { rerender } = render(boxes("2"));
    // Left with a value its tool refused, then the same typed one box up.
    type("99", "Second");
    act(() => box("Second").blur());
    type("99", "First");
    rerender(boxes("5"));
    expect(box("Second")).toHaveValue("5");
    expect(box("First")).toHaveValue("99");
  });
});
