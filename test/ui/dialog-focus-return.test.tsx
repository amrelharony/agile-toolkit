/**
 * Where focus goes when a dialog closes (audit V3 S05). Radix returns focus
 * only to a Dialog.Trigger; the app's dialogs mostly open from state (the
 * header's search button, Ctrl/Cmd+K, a menu), so on close focus fell to
 * <body> and the next Tab started again at "Skip to content". DialogContent
 * now sends it back to what held it when the dialog opened, unless the caller
 * placed it, the opener is gone, or it is a text field on a touch screen.
 * That holds too for a dialog whose content focuses a child with autoFocus
 * (ConfirmDialog's Cancel): React focuses it as the box commits, so Radix's
 * open autofocus never fires there, and the opener is taken as the box first
 * renders instead.
 */
import { afterEach, describe, expect, it } from "vitest";
import { StrictMode, useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

const matchMediaBefore = window.matchMedia;

afterEach(() => {
  cleanup();
  window.matchMedia = matchMediaBefore;
});

/** Radix moves focus on close in a setTimeout(0) after the box leaves the page. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

/** A touch screen, as `(pointer: coarse)` says. */
function touchScreen() {
  window.matchMedia = ((query: string) => ({
    ...matchMediaBefore(query),
    matches: query === "(pointer: coarse)",
  })) as typeof window.matchMedia;
}

type ContentProps = ComponentProps<typeof DialogContent>;

/** A dialog opened from state, as the app shell's are: no Dialog.Trigger. */
function Host({
  content,
  opener = "button",
  keepOpener = true,
}: {
  content?: Partial<ContentProps>;
  opener?: "button" | "field";
  keepOpener?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a href="#main">Skip to content</a>
      {keepOpener || !open ? (
        opener === "button" ? (
          <button type="button" onClick={() => setOpen(true)}>
            Open settings
          </button>
        ) : (
          <input
            aria-label="Name"
            onKeyDown={(e) => {
              if (e.key === "Enter") setOpen(true);
            }}
          />
        )
      ) : null}
      <button type="button">Elsewhere</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} {...content}>
          <DialogTitle>Settings</DialogTitle>
          <input aria-label="Inside" />
        </DialogContent>
      </Dialog>
    </>
  );
}

async function openFrom(el: HTMLElement) {
  el.focus();
  if (el.tagName === "INPUT") fireEvent.keyDown(el, { key: "Enter" });
  // A key press on a button clicks it with detail 0.
  else fireEvent.click(el, { detail: 0 });
  await screen.findByRole("dialog", { name: "Settings" });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Inside" })).toHaveFocus());
}

async function closeWithEscape() {
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await settle();
}

describe("DialogContent: focus after closing", () => {
  it("goes back to the button that opened it, after Escape", async () => {
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Open settings" });
    await openFrom(opener);
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });

  it("goes back to the button that opened it, after the Close button", async () => {
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Open settings" });
    await openFrom(opener);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it("leaves focus where the caller's own onCloseAutoFocus put it", async () => {
    render(
      <Host
        content={{
          onCloseAutoFocus: () => screen.getByRole("button", { name: "Elsewhere" }).focus(),
        }}
      />
    );
    await openFrom(screen.getByRole("button", { name: "Open settings" }));
    await closeWithEscape();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });

  it("moves nothing when the caller prevents the default", async () => {
    render(<Host content={{ onCloseAutoFocus: (e) => e.preventDefault() }} />);
    await openFrom(screen.getByRole("button", { name: "Open settings" }));
    await closeWithEscape();
    expect(document.activeElement).toBe(document.body);
  });

  it("throws nothing when the opener has left the page", async () => {
    render(<Host keepOpener={false} />);
    await openFrom(screen.getByRole("button", { name: "Open settings" }));
    expect(screen.queryByRole("button", { name: "Open settings" })).toBeNull();
    await closeWithEscape();
    expect(document.activeElement).toBe(document.body);
  });

  it("goes back to a text field that opened it, with a mouse and keyboard", async () => {
    render(<Host opener="field" />);
    const field = screen.getByRole("textbox", { name: "Name" });
    await openFrom(field);
    await closeWithEscape();
    expect(document.activeElement).toBe(field);
  });

  it("doesn't refocus a text field on a touch screen, which would raise the keyboard", async () => {
    touchScreen();
    render(<Host opener="field" />);
    await openFrom(screen.getByRole("textbox", { name: "Name" }));
    await closeWithEscape();
    expect(document.activeElement).toBe(document.body);
  });

  it("still goes back to a button on a touch screen", async () => {
    touchScreen();
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Open settings" });
    await openFrom(opener);
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });
});

/** ConfirmDialog opened from state, as its callers do. Its Cancel has autoFocus. */
function ConfirmHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a href="#main">Skip to content</a>
      <button type="button" onClick={() => setOpen(true)}>
        Clear board
      </button>
      <button type="button">Elsewhere</button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Clear this board?"
        confirmLabel="Clear"
        onConfirm={() => {}}
      />
    </>
  );
}

async function openConfirm() {
  const opener = screen.getByRole("button", { name: "Clear board" });
  opener.focus();
  fireEvent.click(opener, { detail: 0 });
  await screen.findByRole("dialog", { name: "Clear this board?" });
  // React's autoFocus, not Radix, put focus here.
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  return opener;
}

describe("DialogContent: focus after closing a dialog that autofocuses a child", () => {
  it("goes back to the opener after Escape", async () => {
    render(<ConfirmHost />);
    const opener = await openConfirm();
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });

  it("goes back to the opener after Cancel", async () => {
    render(<ConfirmHost />);
    const opener = await openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it("goes back to the opener after the action, and again on a second open", async () => {
    render(<ConfirmHost />);
    let opener = await openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(document.activeElement).toBe(opener);

    screen.getByRole("button", { name: "Elsewhere" }).focus();
    opener = await openConfirm();
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });

  it("goes back to the opener under React's development double mount", async () => {
    render(
      <StrictMode>
        <ConfirmHost />
      </StrictMode>
    );
    const opener = await openConfirm();
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });

  it("goes back to the opener of a plain DialogContent with an autoFocus field", async () => {
    function AutoHost() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Rename
          </button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Rename</DialogTitle>
              <input aria-label="First" />
              <input aria-label="New name" autoFocus />
            </DialogContent>
          </Dialog>
        </>
      );
    }
    render(<AutoHost />);
    const opener = screen.getByRole("button", { name: "Rename" });
    opener.focus();
    fireEvent.click(opener, { detail: 0 });
    await screen.findByRole("dialog", { name: "Rename" });
    expect(screen.getByRole("textbox", { name: "New name" })).toHaveFocus();
    await closeWithEscape();
    expect(document.activeElement).toBe(opener);
  });
});
