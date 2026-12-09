/**
 * The action bar's More menu (mobile-first Canvas PR 7): below a 44rem bar,
 * Share, Activity and Fit sit in it. A pick runs once the menu has closed,
 * with focus back on More, so what it opens keeps focus (the menu used to
 * hand focus back to More after Share's dialog had taken it) and has More
 * to return focus to when it closes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity, Maximize2, Share2 } from "lucide-react";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));

import { MoreBoardActions } from "@/app/(tools)/canvas/canvas-client";
import type { BoardAction, BoardActionId } from "@/app/(tools)/canvas/hooks/use-board-actions";

function action(id: BoardActionId, label: string, run: () => void): BoardAction {
  return {
    id,
    label,
    name: label,
    hint: label,
    icon: id === "share" ? Share2 : id === "activity" ? Activity : Maximize2,
    disabled: false,
    run: vi.fn(run),
  };
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function pick(label: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: "More board actions" }), {
    button: 0,
    pointerType: "mouse",
  });
  act(() => {
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
  });
}

describe("MoreBoardActions", () => {
  it("runs a pick once the menu has closed, with focus back on More", async () => {
    const seen: { focused: Element | null; menuOpen: boolean }[] = [];
    const fit = action("fit", "Fit to content", () => {
      seen.push({
        focused: document.activeElement,
        menuOpen: screen.queryByRole("menu") !== null,
      });
    });
    render(<MoreBoardActions actions={[fit]} />);
    pick("Fit to content");
    await waitFor(() => expect(fit.run).toHaveBeenCalledTimes(1));
    expect(seen).toEqual([
      { focused: screen.getByRole("button", { name: "More board actions" }), menuOpen: false },
    ]);
  });

  it("leaves focus in what the pick opens", async () => {
    // Share's dialog takes focus as it opens.
    const share = action("share", "Share", () => {
      const inside = document.createElement("button");
      inside.textContent = "Copy link";
      document.body.append(inside);
      inside.focus();
    });
    render(<MoreBoardActions actions={[share]} />);
    pick("Share");
    await waitFor(() => expect(share.run).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Copy link" }));
  });
});
