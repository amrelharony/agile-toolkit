/**
 * The bar's fields that save as they are left (a timer's length, a vote's
 * options, a column's limit, a text size) and a frame's speaker notes, while
 * a teammate or another tab changes the same thing. What's being typed stays
 * and is saved; a field nobody types in shows the change and puts nothing
 * old back; and what was typed for one object never goes to another.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  frameFixture,
  kanbanFixture,
  textFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { FramePresenterNotesAffordance } from "@/app/(tools)/canvas/components/objects/object-render-primitives";
import { PropertySections } from "@/app/(tools)/canvas/components/property-sections";
import type { PatchStyles } from "@/app/(tools)/canvas/components/property-sections/shared";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

type Entries = Parameters<PatchStyles>[0];

/** What's selected, changed by the test as a teammate does. */
let setSelection: (next: WhiteboardObject[]) => void;
const patched = vi.fn<(entries: Entries) => void>();

function Sheet({ first }: { first: WhiteboardObject[] }) {
  const [selection, set] = useState(first);
  setSelection = set;
  return (
    <BoardPortalHost>
      <PropertySections
        selection={selection}
        layout="sheet"
        onPatch={(entries) => {
          patched(entries);
          set((all) =>
            all.map((o) => {
              const own = entries.find((e) => e.id === o.id);
              return own ? ({ ...o, ...own.patch } as WhiteboardObject) : o;
            })
          );
        }}
      />
    </BoardPortalHost>
  );
}

interface FieldCase {
  name: string;
  /** An object with one of three values: at first, set here, and set elsewhere. */
  make: (id: string, which: 0 | 1 | 2) => WhiteboardObject;
  /** The field's text for each. */
  texts: [string, string, string];
  /** As a hurried person types the second one, and what Enter leaves of it. */
  typed: string;
  patch: Partial<WhiteboardObject>;
  /** The button of the popover it is in. */
  opens?: string | RegExp;
}

const cases: [string, FieldCase][] = [
  [
    "a timer's length",
    {
      name: "Timer length, minutes and seconds",
      make: (id, i) => timerFixture({ id, durationSec: [300, 420, 600][i] }),
      texts: ["5:00", "7:00", "10:00"],
      typed: "7",
      patch: { durationSec: 420 } as Partial<WhiteboardObject>,
    },
  ],
  [
    "a vote's scale",
    {
      name: "Vote options, separated by commas",
      make: (id, i) =>
        votingFixture({
          id,
          options: [
            ["1", "2", "3"],
            ["0", "5", "8"],
            ["2", "4", "6"],
          ][i],
        }),
      texts: ["1, 2, 3", "0, 5, 8", "2, 4, 6"],
      typed: "0,5,8",
      patch: { options: ["0", "5", "8"] } as Partial<WhiteboardObject>,
    },
  ],
  [
    "a vote's list",
    {
      name: "Vote options, one a line",
      make: (id, i) =>
        votingFixture({
          id,
          options: [
            ["Tea", "Coffee"],
            ["Cake", "Fruit"],
            ["Here", "There"],
          ][i],
        }),
      texts: ["Tea\nCoffee", "Cake\nFruit", "Here\nThere"],
      typed: "Cake\n\nFruit\n",
      patch: { options: ["Cake", "Fruit"] } as Partial<WhiteboardObject>,
    },
  ],
  [
    "a column's limit",
    {
      name: "Card limit for doing",
      make: (id, i) => kanbanFixture({ id, limits: { doing: [3, 5, 8][i] } }),
      texts: ["3", "5", "8"],
      typed: "4.6",
      patch: { limits: { doing: 5 } } as Partial<WhiteboardObject>,
      opens: "Edit columns",
    },
  ],
  [
    "a text's size",
    {
      name: "Font size in px",
      make: (id, i) => textFixture({ id, fontSize: [15, 30, 50][i] }),
      texts: ["15", "30", "50"],
      typed: "30.2",
      patch: { fontSize: 30 } as Partial<WhiteboardObject>,
      opens: /^Custom/,
    },
  ],
];

afterEach(() => cleanup());
beforeEach(() => patched.mockClear());

describe.each(cases)("%s", (_name, c) => {
  const field = () => screen.getByLabelText<HTMLInputElement>(c.name);
  const show = async (...objects: WhiteboardObject[]) => {
    render(<Sheet first={objects} />);
    if (c.opens) fireEvent.click(screen.getByRole("button", { name: c.opens }));
    await screen.findByLabelText(c.name);
  };
  const type = (text: string) => {
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: text } });
  };
  const elsewhere = (...objects: WhiteboardObject[]) => act(() => setSelection(objects));

  it("keeps what's being typed when a teammate sets another, and saves it when left", async () => {
    await show(c.make("a", 0));
    type(c.typed);
    elsewhere(c.make("a", 2));
    expect(field()).toHaveFocus();
    expect(field().value).toBe(c.typed);
    act(() => field().blur());
    expect(patched).toHaveBeenCalledTimes(1);
    expect(patched.mock.calls[0][0]).toMatchObject([{ id: "a", patch: c.patch }]);
  });

  it("shows a teammate's change where nobody types, and puts nothing old back", async () => {
    await show(c.make("a", 0));
    elsewhere(c.make("a", 1));
    expect(field().value).toBe(c.texts[1]);
    act(() => field().focus());
    elsewhere(c.make("a", 2));
    expect(field().value).toBe(c.texts[2]);
    act(() => field().blur());
    expect(patched).not.toHaveBeenCalled();
  });

  it("reads as it was set after Enter, and follows again with the cursor still there", async () => {
    await show(c.make("a", 0));
    type(c.typed);
    fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true });
    expect(patched).toHaveBeenCalledTimes(1);
    expect(field()).toHaveFocus();
    expect(field().value).toBe(c.texts[1]);
    elsewhere(c.make("a", 2));
    expect(field().value).toBe(c.texts[2]);
    act(() => field().blur());
    expect(patched).toHaveBeenCalledTimes(1);
  });

  it("never gives what was typed for one object to the one that takes its place", async () => {
    await show(c.make("a", 0));
    type(c.typed);
    // The same value, so nothing but the object tells them apart.
    elsewhere(c.make("b", 0));
    const left = screen.queryByLabelText<HTMLInputElement>(c.name);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(patched).not.toHaveBeenCalled();
    // A popover it was in may have closed with the object.
    if (left) expect(left.value).toBe(c.texts[0]);
  });
});

describe("a field over several objects", () => {
  const field = () =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Timer length, minutes and seconds" });

  it("keeps the cursor and what's typed while a teammate deletes one, and saves the rest", () => {
    const [a, b] = [timerFixture({ id: "a" }), timerFixture({ id: "b", durationSec: 600 })];
    render(<Sheet first={[a, b]} />);
    expect(field().value).toBe("");
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "7:30" } });
    act(() => setSelection([b]));
    expect(field()).toHaveFocus();
    expect(field().value).toBe("7:30");
    act(() => field().blur());
    expect(patched.mock.calls).toMatchObject([[[{ id: "b", patch: { durationSec: 450 } }]]]);
  });

  it("starts again once another object joins the selection", () => {
    const a = timerFixture({ id: "a" });
    render(<Sheet first={[a]} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "7:30" } });
    act(() => setSelection([a, timerFixture({ id: "b" })]));
    expect(field().value).toBe("5:00");
    expect(patched).not.toHaveBeenCalled();
  });
});

it("puts back the size there is now, not the one it opened with, on Escape", async () => {
  render(<Sheet first={[textFixture({ id: "a", fontSize: 15 })]} />);
  const custom = () => screen.getByRole("button", { name: /^Custom/ });
  fireEvent.click(custom());
  const field = await screen.findByLabelText<HTMLInputElement>("Font size in px");
  act(() => field.focus());
  fireEvent.change(field, { target: { value: "30" } });
  act(() => setSelection([textFixture({ id: "a", fontSize: 50 })]));
  fireEvent.keyDown(field, { key: "Escape" });
  expect(patched).not.toHaveBeenCalled();
  fireEvent.click(custom());
  expect(await screen.findByLabelText("Font size in px")).toHaveValue(50);
});

describe("a frame's speaker notes", () => {
  const notes = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Speaker notes" });
  const save = vi.fn<(text: string) => void>();
  const pill = (text: string) => <FramePresenterNotesAffordance notes={text} onCommit={save} />;
  beforeEach(() => save.mockClear());

  it("keep what's being typed when a teammate writes some, and are saved as the field goes", () => {
    const { rerender, unmount } = render(pill(frameFixture().presenterNotes ?? ""));
    fireEvent.click(screen.getByRole("button", { name: "Add speaker notes" }));
    act(() => notes().focus());
    fireEvent.change(notes(), { target: { value: "Say hello" } });
    rerender(pill("Written there"));
    expect(notes().value).toBe("Say hello");
    // A press on the board takes the field away before any blur.
    unmount();
    expect(save.mock.calls).toEqual([["Say hello"]]);
  });

  it("show a teammate's where nobody types, and put nothing old back", () => {
    const { rerender } = render(pill("Old"));
    fireEvent.click(screen.getByRole("button", { name: "Edit speaker notes" }));
    act(() => notes().focus());
    rerender(pill("Written there"));
    expect(notes().value).toBe("Written there");
    act(() => notes().blur());
    expect(save).not.toHaveBeenCalled();
  });
});
