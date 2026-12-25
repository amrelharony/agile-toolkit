import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import { useTypedDraft } from "@/hooks/use-typed-draft";

/**
 * A box that saves as it is left follows what is stored. Another device or
 * an agent can change that while someone is typing in it: the words typed
 * stay in the box, and are saved when it is left.
 */

function Box({ value, onCommit }: { value: string; onCommit: (text: string) => void }) {
  const [draft, setDraft] = useTypedDraft(value);
  return (
    <input
      aria-label="Box"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onCommit(draft);
      }}
    />
  );
}

const boxes = [
  ["the hook's own box", Box],
  ["BlurInput", (p) => <BlurInput {...p} aria-label="Box" />],
  ["BlurTextarea", (p) => <BlurTextarea {...p} aria-label="Box" />],
] as [string, typeof Box][];

/**
 * Sources that still fill a box from the stored value on every change, and
 * why. The first ones hold nothing unsaved but a value that can't be saved,
 * or aren't typed in; the last are other pages' boxes, still to change.
 */
const FOLLOWS_AT_ONCE = [
  "(tools)/health-check/day-field.tsx",
  "(tools)/risk-register/risk-row.tsx",
  "(tools)/stakeholder-map/stakeholder-row.tsx",
  "(tools)/team-mixer/fields.tsx",
  "(tools)/adkar/components/note-input.tsx",
  "(tools)/canvas/components/objects/object-render-primitives.tsx",
  "(tools)/canvas/components/property-sections/widget-sections.tsx",
  "(tools)/hypothesis-tracker/hypothesis-card.tsx",
  "(tools)/prioritizer/components/name-cell.tsx",
  "(tools)/sprint-planning/board.tsx",
  "(tools)/sprint-planning/buffer-field.tsx",
  "(tools)/sprint-planning/story-list.tsx",
];

const sources = ["src/app", "src/components"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => join(root, name))
);

/** `const [x, setX] = useState(A)`, then an effect whose first act is `setX(A)`, A being a value handed in. */
const FILLS_FROM_STORED =
  /const \[\w+, (set\w+)\] = useState(?:<\w+>)?\((?:\(\) => )?(?!false|true|null|"|Date)([^;\n]+)\);[^]{0,400}?useEffect\(\(\) => \{?\s*\1\(\2\)/;

const box = () => screen.getByRole("textbox", { name: "Box" });

function type(text: string) {
  act(() => box().focus());
  fireEvent.change(box(), { target: { value: text } });
}

afterEach(() => vi.restoreAllMocks());

describe.each(boxes)("%s", (_name, Shown) => {
  it("keeps the words being typed when the stored value changes, and saves them", () => {
    const onCommit = vi.fn();
    const { rerender } = render(<Shown value="Old" onCommit={onCommit} />);
    type("Old and more");
    rerender(<Shown value="Written elsewhere" onCommit={onCommit} />);
    expect(box()).toHaveValue("Old and more");
    act(() => box().blur());
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("Old and more");
  });

  it("follows the stored value where nobody has typed, with or without the cursor in it", () => {
    const onCommit = vi.fn();
    const { rerender } = render(<Shown value="Old" onCommit={onCommit} />);
    rerender(<Shown value="Second" onCommit={onCommit} />);
    expect(box()).toHaveValue("Second");
    act(() => box().focus());
    rerender(<Shown value="Third" onCommit={onCommit} />);
    expect(box()).toHaveValue("Third");
    act(() => box().blur());
    expect(onCommit).not.toHaveBeenCalled();
  });
});

it("shows a value as it was tidied when it was saved, whether or not the box was left", () => {
  function Page() {
    const [value, setValue] = useState("Old");
    return <Box value={value} onCommit={(t) => setValue(t.trim().slice(0, 6))} />;
  }
  render(<Page />);
  // The window loses focus: the box is told it was left, and stays the active one.
  type("  New  ");
  act(() => void box().dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(box()).toHaveValue("New");
  type("Longer than six");
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  act(() => void box().dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(box()).toHaveValue("Longer");
});

it("doesn't hold on to words left unsaved in a box that isn't being typed in", () => {
  const { rerender } = render(<Box value="Old" onCommit={() => {}} />);
  type("Never saved");
  act(() => box().blur());
  rerender(<Box value="Written elsewhere" onCommit={() => {}} />);
  expect(box()).toHaveValue("Written elsewhere");
});

it("is what every tool's box uses that saves as it is left", () => {
  const wiping = sources
    .filter((path) => {
      const text = readFileSync(path, "utf8");
      return /onBlur=/.test(text) && FILLS_FROM_STORED.test(text);
    })
    .map((path) => path.replace("src/app/", ""));
  expect(wiping.filter((path) => !FOLLOWS_AT_ONCE.includes(path))).toEqual([]);
});
