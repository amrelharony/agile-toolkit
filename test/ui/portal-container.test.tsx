import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog } from "@/components/ui/alert-dialog";

/**
 * Popover, DropdownMenu, Dialog and AlertDialog take an optional
 * `container` for their Radix portal, so a board can keep its menus and
 * dialogs inside its own themed host instead of <body>. Left out, they
 * still portal to <body>.
 */

function host() {
  const el = document.createElement("div");
  el.dataset.testid = "host";
  document.body.append(el);
  return el;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("portal container", () => {
  it("puts a popover in the given container", () => {
    const el = host();
    render(
      <Popover open>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent container={el}>Popover body</PopoverContent>
      </Popover>
    );
    expect(el).toContainElement(screen.getByText("Popover body"));
  });

  it("puts a dropdown menu in the given container", () => {
    const el = host();
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent container={el}>
          <DropdownMenuItem>Item</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    expect(el).toContainElement(screen.getByRole("menuitem", { name: "Item" }));
  });

  it("puts a dialog in the given container", () => {
    const el = host();
    render(
      <Dialog open>
        <DialogContent container={el}>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Body</DialogDescription>
        </DialogContent>
      </Dialog>
    );
    expect(el).toContainElement(screen.getByRole("dialog"));
  });

  it("puts an alert dialog in the given container", () => {
    const el = host();
    render(
      <AlertDialog
        open
        onOpenChange={() => {}}
        title="Delete board?"
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {}}
        container={el}
      />
    );
    expect(el).toContainElement(screen.getByRole("alertdialog"));
  });

  it("still portals to <body> when no container is given", () => {
    const el = host();
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Item</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    const item = screen.getByRole("menuitem", { name: "Item" });
    expect(el).not.toContainElement(item);
    expect(document.body).toContainElement(item);
  });
});
