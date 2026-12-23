/**
 * Export PNG loads html-to-image on first use (lib/utils/export), and its
 * menu fetches the library as it opens (export-button). A library that
 * can't load (offline, or a chunk that failed to download) fails the export
 * the way a failed capture does: nothing is saved, the error toast shows,
 * and the menu's early fetch leaves no unhandled rejection behind.
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";

const h = vi.hoisted(() => ({ saveAs: vi.fn(), toastError: vi.fn() }));
vi.mock("html-to-image", () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("file-saver", () => ({ saveAs: h.saveAs }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: vi.fn() }));
vi.mock("@/lib/sonification/emit", () => ({ emitUiEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { error: h.toastError, success: vi.fn(), info: vi.fn() }),
}));

import { exportToPNG } from "@/lib/utils/export";
import { ExportButton } from "@/components/shared/export-button";

function Chart() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={ref}>Velocity chart</div>
      <ExportButton filename="velocity" targetRef={ref} />
    </div>
  );
}

describe("Export PNG without its library", () => {
  it("fails the export and saves nothing", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    await expect(exportToPNG(el, "kudos-wall")).rejects.toThrow();
    expect(h.saveAs).not.toHaveBeenCalled();
    el.remove();
  });

  it("says the export failed, from a menu that fetched the library as it opened", async () => {
    render(<Chart />);
    fireEvent.pointerDown(screen.getByRole("button", { name: /Export/ }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export PNG" }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Failed to export PNG"));
    expect(h.saveAs).not.toHaveBeenCalled();
  });
});
