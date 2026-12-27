import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { InlineItemEditor } from "@/components/shared/inline-item-editor";
import { ItemForm, useItemForm } from "@/components/shared/item-form";

/**
 * An edit form open on the phone while the same item changes on the PC: the
 * form held every field as it was when it opened, and Save put the old ones
 * back over the newer change.
 */

interface Row {
  title: string;
  owner: string;
}

function EditRow({ row, onSave }: { row: Row; onSave: (v: Row) => void }) {
  const form = useItemForm<Row, Row>({
    initial: () => ({ title: row.title, owner: row.owner }),
    validate: (d) => ({ ok: true, values: d }),
    onSave,
    resetOnSave: false,
  });
  return (
    <ItemForm form={form} submitLabel="Save">
      {(["title", "owner"] as const).map((k) => (
        <input
          key={k}
          aria-label={k}
          value={form.draft[k]}
          onChange={(e) => form.update({ [k]: e.target.value })}
        />
      ))}
    </ItemForm>
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("an edit form while its item changes elsewhere", () => {
  it("saves the edited field over the item as it is now", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <EditRow row={{ title: "Login", owner: "Sara" }} onSave={onSave} />
    );
    type("title", "Log in");
    rerender(<EditRow row={{ title: "Sign in", owner: "Omar" }} onSave={onSave} />);
    // The box in hand keeps what was typed; the other one shows the change.
    expect(screen.getByLabelText("title")).toHaveValue("Log in");
    expect(screen.getByLabelText("owner")).toHaveValue("Omar");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ title: "Log in", owner: "Omar" }, expect.anything());
  });

  it("has followed by the time the page shows the change", async () => {
    function Watch({ row }: { row: Row }) {
      const form = useItemForm<Row, Row>({
        initial: () => row,
        validate: (d) => ({ ok: true, values: d }),
        onSave: () => {},
        resetOnSave: false,
      });
      return <p>{`${row.title} / ${form.draft.title}`}</p>;
    }
    // Without act(), which runs every effect before anyone can look.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    const box = document.createElement("div");
    const root = createRoot(box);
    const shown: (string | null)[] = [];
    const watcher = new MutationObserver(() => shown.push(box.textContent));
    watcher.observe(box, { childList: true, characterData: true, subtree: true });
    try {
      root.render(<Watch row={{ title: "Login", owner: "" }} />);
      await vi.waitFor(() => expect(box.textContent).toBe("Login / Login"));
      root.render(<Watch row={{ title: "Sign in", owner: "" }} />);
      await vi.waitFor(() => expect(box.textContent).toBe("Sign in / Sign in"));
    } finally {
      watcher.disconnect();
      root.unmount();
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
    expect(shown).not.toContain("Sign in / Login");
  });

  it("starts from a kept draft once, and follows the item after it", () => {
    const kept: Row = { title: "Log in", owner: "Sara" };
    function Kept({ row }: { row: Row }) {
      const form = useItemForm<Row, Row>({
        initial: () => row,
        start: kept,
        validate: (d) => ({ ok: true, values: d }),
        onSave: () => {},
        resetOnSave: false,
      });
      return (
        <>
          <input
            aria-label="title"
            value={form.draft.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
          <output>{form.draft.owner}</output>
        </>
      );
    }
    const { rerender } = render(<Kept row={{ title: "Login", owner: "Sara" }} />);
    expect(screen.getByLabelText("title")).toHaveValue("Log in");
    type("title", "Log inn");
    type("title", "Log in");
    expect(screen.getByLabelText("title")).toHaveValue("Log in");
    rerender(<Kept row={{ title: "Sign in", owner: "Omar" }} />);
    expect(screen.getByLabelText("title")).toHaveValue("Log in");
    expect(screen.getByRole("status")).toHaveTextContent("Omar");
  });

  it("moves fields that belong together with the form's own rule", () => {
    interface Split {
      minutes: number[];
      total: number;
    }
    const seen = vi.fn();
    function Agenda({ row }: { row: Split }) {
      const form = useItemForm<Split, Split>({
        initial: () => row,
        validate: (d) => ({ ok: true, values: d }),
        onSave: () => {},
        resetOnSave: false,
        follow: (draft, was, now) => (JSON.stringify(draft) === JSON.stringify(was) ? now : draft),
      });
      seen(form.draft);
      return (
        <button type="button" onClick={() => form.update({ minutes: [20, 10], total: 30 })}>
          Swap
        </button>
      );
    }
    const { rerender } = render(<Agenda row={{ minutes: [10, 20], total: 30 }} />);
    rerender(<Agenda row={{ minutes: [10, 30], total: 40 }} />);
    expect(seen).toHaveBeenLastCalledWith({ minutes: [10, 30], total: 40 });
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    rerender(<Agenda row={{ minutes: [10, 50], total: 60 }} />);
    expect(seen).toHaveBeenLastCalledWith({ minutes: [20, 10], total: 30 });
  });

  it("settles when what it starts from reads otherwise every time", () => {
    let n = 0;
    function New() {
      const form = useItemForm({
        initial: () => ({ id: `row_${n++}`, title: "" }),
        validate: (d: { id: string; title: string }) => ({ ok: true as const, values: d }),
        onSave: () => {},
        resetOnSave: false,
      });
      return <output>{form.draft.id}</output>;
    }
    const { rerender } = render(<New />);
    const id = screen.getByRole("status").textContent;
    rerender(<New />);
    expect(screen.getByRole("status")).toHaveTextContent(id!);
    expect(n).toBeLessThan(20);
  });

  it("an add form keeps the defaults it opened with", () => {
    // Another tab logs Q3, so the next quarter to log is Q4: the numbers typed
    // here were Q3's and mustn't move.
    const onSave = vi.fn();
    function Add({ quarter }: { quarter: string }) {
      const form = useItemForm({
        initial: () => ({ quarter, deploys: "" }),
        validate: (d: { quarter: string; deploys: string }) => ({ ok: true as const, values: d }),
        onSave,
      });
      return (
        <ItemForm form={form} submitLabel="Add">
          <output>{form.draft.quarter}</output>
          <input
            aria-label="deploys"
            value={form.draft.deploys}
            onChange={(e) => form.update({ deploys: e.target.value })}
          />
        </ItemForm>
      );
    }
    const { rerender } = render(<Add quarter="Q3" />);
    type("deploys", "12");
    rerender(<Add quarter="Q4" />);
    expect(screen.getByRole("status")).toHaveTextContent("Q3");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onSave).toHaveBeenCalledWith({ quarter: "Q3", deploys: "12" }, expect.anything());
    // Started again, it takes the default of now.
    expect(screen.getByRole("status")).toHaveTextContent("Q4");
  });

  it("InlineItemEditor saves the edited text and the other one as it is now", () => {
    const onDone = vi.fn();
    const editor = (title: string, description: string) => (
      <InlineItemEditor
        withDescription
        title={title}
        description={description}
        titleLabel="Title"
        onDone={onDone}
      />
    );
    const { rerender } = render(editor("Login", "By email"));
    type("Title", "Log in");
    rerender(editor("Login", "By email or phone"));
    fireEvent.keyDown(screen.getByLabelText("Title"), { key: "Enter" });
    expect(onDone).toHaveBeenCalledWith(
      { title: "Log in", description: "By email or phone" },
      { refocus: true }
    );
  });

  it("InlineItemEditor left untouched doesn't put an old title back", () => {
    const onDone = vi.fn();
    const editor = (title: string) => (
      <InlineItemEditor title={title} titleLabel="Title" onDone={onDone} />
    );
    const { rerender } = render(editor("Login"));
    rerender(editor("Sign in"));
    act(() => screen.getByLabelText("Title").blur());
    expect(onDone).toHaveBeenCalledWith(null, { refocus: false });
  });
});
