import { vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { Activity, Crosshair, FileInput, LayoutTemplate, Search, Share2 } from "lucide-react";
import type { BoardAction, BoardActionId } from "@/app/(tools)/canvas/hooks/use-board-actions";

/** The bars of a wider board (board-bar, session-bar, zoom-controls), for tests. */

/** The board's actions, each a spy. */
export function boardActions(): Record<BoardActionId, BoardAction> {
  const make = (id: BoardActionId, label: string, icon: BoardAction["icon"]): BoardAction => ({
    id,
    label,
    name: label,
    hint: label,
    icon,
    disabled: false,
    run: vi.fn(),
  });
  return {
    templates: make("templates", "Templates", LayoutTemplate),
    import: make("import", "Import", FileInput),
    share: make("share", "Share", Share2),
    activity: make("activity", "Activity", Activity),
    fit: make("fit", "Fit", Crosshair),
    find: make("find", "Find", Search),
  };
}

/** Opens a bar's menu as a mouse does (Radix opens on a primary pointerdown). */
export function openMenu(name: string | RegExp): HTMLElement {
  fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, pointerType: "mouse" });
  return screen.getByRole("menu");
}

/** Picks a row of the open menu, and waits for the menu to go (its close is a timeout). */
export async function pickRow(name: string | RegExp): Promise<void> {
  act(() => {
    fireEvent.click(screen.getByRole("menuitem", { name }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

export const rows = (menu: HTMLElement) =>
  Array.from(menu.querySelectorAll('[role^="menuitem"]')).map((i) => i.textContent?.trim());
