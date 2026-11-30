import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { withSpellNote, type SpellNote } from "@/lib/flow/block-stamps";

/**
 * Kanban's block note dialog when the hand-off sender can't load (Phase 2
 * follow-up 7). The sender loads when the dialog opens, not with the board,
 * so a dropped connection can stop it: "Log as impediment" then says so,
 * writes nothing anywhere and logs nothing, and a later press loads it
 * again and sends. Its own file, because the mock of the sender's module
 * applies to every test in a file.
 */

const load = vi.hoisted(() => ({ fail: true, tries: 0 }));
vi.mock("@/lib/handoffs/send", async (importOriginal) => {
  load.tries++;
  if (load.fail) throw new Error("The sender's chunk didn't load.");
  return importOriginal<typeof import("@/lib/handoffs/send")>();
});
const toastSpy = vi.hoisted(() =>
  Object.assign(
    vi.fn(() => "t"),
    { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }
  )
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

import { BlockWhy, type BlockableItem } from "@/app/(tools)/kanban/block-note-dialog";

const FROM = "2026-11-28T09:00:00.000Z";

function Providers({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <LiveAnnouncerProvider>{children}</LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

beforeEach(() => {
  load.fail = true;
  load.tries = 0;
  toastSpy.mockClear();
  useWorkspaceStore.setState({ impediments: [], stories: [], kanbanBoards: [] });
});

describe("the block note when the sender can't load", () => {
  it("says to try again and writes nothing, then sends once it loads", async () => {
    let row: BlockableItem = {
      id: "w",
      title: "Wallet payments",
      blocked: true,
      blockLog: [{ from: FROM }],
    };
    // The board's writer, on a row held here.
    const writeNote = vi.fn((note: SpellNote) => {
      const next = withSpellNote(row, note);
      if (!next || next === row) return false;
      row = next;
      return true;
    });
    const log = vi.fn();
    render(
      <BlockWhy
        item={row}
        idKey="cardId"
        fresh={() => row}
        writeNote={writeNote}
        restoreLog={vi.fn()}
        log={log}
      />,
      { wrapper: Providers }
    );
    fireEvent.click(screen.getByRole("button", { name: "Add why: Wallet payments" }));
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", { name: "Log as impediment" });
    fireEvent.click(send);
    await waitFor(() =>
      expect(within(dialog).getByRole("status")).toHaveTextContent(
        "Couldn't log it just now. Try again."
      )
    );
    // Nothing went anywhere: no impediment, no link on the spell, no history, no toast.
    expect(useWorkspaceStore.getState().impediments).toEqual([]);
    expect(writeNote).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(toastSpy).not.toHaveBeenCalled();
    // The button is back for another try.
    expect(send).toBeEnabled();
    const failed = load.tries;
    expect(failed).toBeGreaterThan(0);

    // The connection is back: the next press loads the sender again and sends.
    load.fail = false;
    fireEvent.click(send);
    await waitFor(() =>
      expect(within(dialog).getByRole("status")).toHaveTextContent(
        "Logged as an impediment and linked here."
      )
    );
    expect(load.tries).toBeGreaterThan(failed);
    const made = useWorkspaceStore.getState().impediments ?? [];
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ title: "Wallet payments" });
    expect(writeNote).toHaveBeenLastCalledWith({
      sentTo: [{ route: "impediment", targetId: made[0].id, at: expect.any(String) }],
    });
    expect(row.blockLog?.[0].sentTo).toEqual([
      { route: "impediment", targetId: made[0].id, at: expect.any(String) },
    ]);
  });
});
