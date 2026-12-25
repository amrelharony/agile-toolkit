import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ScalePicker } from "@/components/shared/scale-picker";
import type { Validation } from "@/lib/utils/form";

/**
 * Draft-then-save: nothing reaches onSave until the draft is valid, a
 * failed save names each problem and focuses the first, and fixing a
 * field clears its message as you type.
 */

interface Draft {
  title: string;
  size: number | null;
}
type Values = { title: string; size: number };

const validate = (d: Draft): Validation<Values, keyof Draft> => {
  const errors: Partial<Record<keyof Draft, string>> = {};
  if (!d.title.trim()) errors.title = "Enter a title.";
  if (d.size === null) errors.size = "Pick a size.";
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, values: { title: d.title.trim(), size: d.size as number } };
};

function Harness({ onSave, onCancel }: { onSave: (v: Values) => void; onCancel?: () => void }) {
  const form = useItemForm<Draft, Values, keyof Draft>({
    initial: { title: "", size: null },
    validate,
    onSave,
  });
  return (
    <ItemForm form={form} submitLabel="Add story" onCancel={onCancel}>
      <Field label="Title" error={form.errors.title}>
        {(p) => (
          <Input
            {...p}
            value={form.draft.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      <ScalePicker
        label="Size"
        steps={[
          { value: 1, meaning: "Small" },
          { value: 3, meaning: "Large" },
        ]}
        value={form.draft.size}
        onValueChange={(size) => form.update({ size })}
        onClear={() => form.update({ size: null })}
        error={form.errors.size}
      />
    </ItemForm>
  );
}

describe("useItemForm + ItemForm", () => {
  it("shows no errors before the first save attempt", () => {
    render(<Harness onSave={vi.fn()} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("blocks an incomplete save, names every problem and focuses the first", () => {
    const onSave = vi.fn();
    render(<Harness onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "Add story" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Enter a title.",
      "Pick a size.",
    ]);
    expect(screen.getByLabelText("Title")).toHaveFocus();
  });

  it("clears a field's error as soon as it's fixed, then saves and resets", () => {
    const onSave = vi.fn();
    render(<Harness onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "Add story" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  Login  " } });
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Pick a size."]);

    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "Add story" }));
    expect(onSave).toHaveBeenCalledWith({ title: "Login", size: 3 }, expect.anything());
    expect(screen.getByLabelText("Title")).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("saves on Enter in a field", () => {
    const onSave = vi.fn();
    render(<Harness onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Login" } });
    fireEvent.click(screen.getByRole("radio", { name: "1" }));
    fireEvent.submit(screen.getByLabelText("Title").closest("form")!);
    expect(onSave).toHaveBeenCalledWith({ title: "Login", size: 1 }, expect.anything());
  });

  it("cancels on Escape when there is a Cancel button", () => {
    const onCancel = vi.fn();
    render(<Harness onSave={vi.fn()} onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByLabelText("Title"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("lets a picked scale value go back to unset with Clear", () => {
    render(<Harness onSave={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Clear/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    expect(screen.getByRole("radio", { name: "3" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "Clear Size" }));
    expect(screen.getByRole("radio", { name: "3" })).toHaveAttribute("aria-checked", "false");
  });

  it("describes a scale's radio group by its error, as a Field's control", () => {
    render(<Harness onSave={vi.fn()} />);
    const size = screen.getByRole("radiogroup", { name: "Size" });
    expect(size).not.toHaveAttribute("aria-describedby");
    fireEvent.click(screen.getByRole("button", { name: "Add story" }));
    expect(size).toHaveAccessibleDescription("Pick a size.");
    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    expect(size).not.toHaveAttribute("aria-describedby");
  });
});

/** What a browser says of a box holding text it can't read (jsdom drops such text). */
function unreadable(el: HTMLElement, bad: boolean) {
  Object.defineProperty(el, "validity", { value: { badInput: bad }, configurable: true });
  fireEvent.input(el);
}

interface DueDraft {
  due: string;
  minutes: string;
}

function DueForm({ onSave }: { onSave: (v: DueDraft) => void }) {
  const form = useItemForm<DueDraft, DueDraft>({
    initial: { due: "2026-12-24", minutes: "" },
    validate: (d) => ({ ok: true, values: d }),
    onSave,
  });
  return (
    <ItemForm form={form} submitLabel="Save">
      <Field label="Due by">
        {(p) => (
          <Input
            {...p}
            type="date"
            value={form.draft.due}
            onChange={(e) => form.update({ due: e.target.value })}
          />
        )}
      </Field>
      <button type="button" onClick={() => form.update({ due: "2026-12-31" })}>
        Due 31 Dec
      </button>
      <Field label="Minutes">
        {(p) => (
          <Input
            {...p}
            type="number"
            value={form.draft.minutes}
            onChange={(e) => form.update({ minutes: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}

describe("typing", () => {
  it("renders once for each key, so a fast burst never nears React's update limit", () => {
    let renders = 0;
    function Note() {
      renders++;
      const form = useItemForm<{ text: string }, { text: string }>({
        initial: { text: "" },
        validate: (d) => ({ ok: true, values: d }),
        onSave: () => {},
      });
      return (
        <ItemForm form={form} submitLabel="Save">
          <Field label="Note">
            {(p) => (
              <Input
                {...p}
                value={form.draft.text}
                onChange={(e) => form.update({ text: e.target.value })}
              />
            )}
          </Field>
        </ItemForm>
      );
    }
    render(<Note />);
    const box = screen.getByLabelText("Note");
    const before = renders;
    for (const text of ["a", "ab", "abc", "abcd"])
      fireEvent.change(box, { target: { value: text } });
    expect(renders - before).toBe(4);
  });
});

describe("a box the browser can't read", () => {
  it("stops the save, says which box and focuses it, then clears as it is fixed", () => {
    const onSave = vi.fn();
    render(<DueForm onSave={onSave} />);
    const due = screen.getByLabelText("Due by");
    // Part of the saved date deleted: the box reads as "", like a cleared one.
    fireEvent.change(due, { target: { value: "" } });
    unreadable(due, true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Due by: finish the date, or clear it.");
    expect(due).toHaveFocus();

    unreadable(due, false);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ due: "", minutes: "" }, { due: "", minutes: "" });
  });

  it("takes the message away when a suggestion fills the box", () => {
    render(<DueForm onSave={vi.fn()} />);
    const due = screen.getByLabelText("Due by");
    fireEvent.change(due, { target: { value: "" } });
    unreadable(due, true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();

    // No input event comes from a value the page sets itself.
    Object.defineProperty(due, "validity", { value: { badInput: false }, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Due 31 Dec" }));
    expect(due).toHaveValue("2026-12-31");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for a number in a number box", () => {
    const onSave = vi.fn();
    render(<DueForm onSave={onSave} />);
    unreadable(screen.getByLabelText("Minutes"), true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Minutes: enter a number, or clear it.");
  });
});

describe("ScalePicker", () => {
  it("describes its radio group by the hint and the error, showing them as before", () => {
    const steps = [{ value: 1 }, { value: 2 }];
    const { rerender } = render(
      <ScalePicker
        label="Impact"
        steps={steps}
        value={null}
        onValueChange={vi.fn()}
        hint="1 low, 2 high"
      />
    );
    const group = screen.getByRole("radiogroup", { name: "Impact" });
    expect(group).toHaveAccessibleDescription("1 low, 2 high");
    rerender(
      <ScalePicker
        label="Impact"
        steps={steps}
        value={null}
        onValueChange={vi.fn()}
        hint="1 low, 2 high"
        error="Pick an impact."
      />
    );
    expect(group).toHaveAccessibleDescription("1 low, 2 high Pick an impact.");
    expect(screen.getByText("1 low, 2 high")).toHaveClass("text-xs", "text-sub");
    expect(screen.getByRole("alert")).toHaveTextContent("Pick an impact.");
  });
});
