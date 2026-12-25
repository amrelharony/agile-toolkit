import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * The squad invite dialog's backdrop. Selecting the text of a field and
 * letting go outside the panel ends in a click on the backdrop, which used to
 * close the dialog with what was typed in it.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { SessionShareModal } from "@/components/collab/session-share-modal";

function open() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ squads: [], invites: [] })))
  );
  const onClose = vi.fn();
  render(<SessionShareModal toolId="canvas" entityId="b1" onClose={onClose} />);
  const panel = screen.getByRole("dialog", { name: "Invite squad to session" });
  return { onClose, panel, backdrop: panel.parentElement! };
}

describe("the squad invite dialog", () => {
  it("stays open when a drag that began inside ends on the backdrop", () => {
    const { onClose, panel, backdrop } = open();
    fireEvent.pointerDown(panel);
    fireEvent.click(backdrop, { detail: 1 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes at a press and release on the backdrop", () => {
    const { onClose, backdrop } = open();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop, { detail: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
