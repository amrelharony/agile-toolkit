import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * The board's Export menu. It was a hand-built list under the action bar's
 * Export button that only closed when the mouse left it or a format was
 * picked: a tap elsewhere on a phone left it open, and its own capture-phase
 * Escape handler was the only thing keeping the board's Escape from also
 * clearing the selection. Now it's a Radix DropdownMenu.
 */

const h = vi.hoisted(() => ({
  auth: { status: "anonymous", user: null } as Partial<AuthContextValue>,
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/lib/whiteboard/export", () => ({
  exportPng: vi.fn(),
  exportSvg: vi.fn(),
  exportJson: vi.fn(),
  exportJpg: vi.fn(),
  exportPdf: vi.fn(),
  exportCsv: vi.fn(),
  exportPptx: vi.fn(),
  preloadImageExport: vi.fn(),
}));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", () => ({
  WhiteboardCanvas: () => <div data-testid="whiteboard" />,
}));
vi.mock("@/app/(tools)/canvas/components/toolbar-left", () => ({ ToolbarLeft: () => null }));
vi.mock("@/app/(tools)/canvas/components/toolbar-top", () => ({ ToolbarTop: () => null }));
vi.mock("@/app/(tools)/canvas/components/zoom-controls", () => ({ ZoomControls: () => null }));
vi.mock("@/app/(tools)/canvas/components/template-gallery", () => ({
  TemplateGallery: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/import-modal", () => ({ ImportModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/find-bar", () => ({ FindBar: () => null }));
vi.mock("@/app/(tools)/canvas/components/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/activity-stream", () => ({
  ActivityStream: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/tag-filter-row", () => ({ TagFilterRow: () => null }));
vi.mock("@/app/(tools)/canvas/components/voice-input-button", () => ({
  VoiceTrigger: () => null,
  VoiceStatus: () => null,
}));

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { BOARD_EXPORT_FORMATS, ExportMenu } from "@/app/(tools)/canvas/components/export-menu";
import { exportJson, exportSvg, preloadImageExport } from "@/lib/whiteboard/export";
import { defaultCanvasShortcuts, makeShortcutHandler } from "@/lib/whiteboard/keyboard";

beforeAll(() => {
  // Radix menus lean on layout APIs jsdom doesn't have.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(() => {
  cleanup();
  vi.mocked(exportSvg).mockClear();
  vi.mocked(exportJson).mockClear();
  vi.mocked(preloadImageExport).mockClear();
});

/** A press as Radix reads it (a click alone doesn't open its menus). */
function press(el: Element, pointerType = "mouse") {
  fireEvent.pointerDown(el, { button: 0, ctrlKey: false, pointerType });
}

/** The Export button. `hidden`: while the menu is open, Radix hides the
 *  rest of the page from screen readers, the button included. */
function trigger() {
  return screen.getByRole("button", { name: "Export the board", hidden: true });
}

const menu = () => screen.queryByRole("menu");

describe("ExportMenu", () => {
  it("lists every format, in order", () => {
    render(<ExportMenu onExport={() => {}} />);
    press(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(
      BOARD_EXPORT_FORMATS.map((f) => f.label)
    );
    expect(BOARD_EXPORT_FORMATS.map((f) => f.id)).toEqual([
      "png",
      "svg",
      "jpg",
      "pdf",
      "csv",
      "pptx",
      "json",
    ]);
  });

  it("starts fetching the image library as it opens, not before", () => {
    // "PDF (print)" opens its window after the capture: a library still
    // downloading then would give a popup blocker a late window to refuse.
    render(<ExportMenu onExport={() => {}} />);
    expect(preloadImageExport).not.toHaveBeenCalled();
    press(trigger());
    expect(menu()).not.toBeNull();
    expect(preloadImageExport).toHaveBeenCalledTimes(1);
  });

  it("exports the picked format and closes, focus back on the button", async () => {
    const onExport = vi.fn();
    render(<ExportMenu onExport={onExport} />);
    press(trigger());
    fireEvent.click(screen.getByRole("menuitem", { name: "SVG vector" }));
    expect(onExport).toHaveBeenCalledWith("svg");
    await waitFor(() => expect(menu()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it("closes on a press outside it", async () => {
    render(
      <>
        <ExportMenu onExport={() => {}} />
        <button type="button">elsewhere</button>
      </>
    );
    press(trigger());
    expect(menu()).not.toBeNull();
    // Radix starts listening for outside presses a tick after opening.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    press(screen.getByRole("button", { name: "elsewhere", hidden: true }));
    await waitFor(() => expect(menu()).toBeNull());
  });

  it("moves through the formats with the arrow keys", async () => {
    render(<ExportMenu onExport={() => {}} />);
    trigger().focus();
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "PNG image" }))
    );
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "SVG vector" }))
    );
  });

  it("closes on Escape without clearing the board's selection", async () => {
    // The board's Escape listens on window and was there first.
    const cancel = vi.fn();
    const boardKeys = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
    window.addEventListener("keydown", boardKeys);
    try {
      render(<ExportMenu onExport={() => {}} />);
      trigger().focus();
      fireEvent.keyDown(trigger(), { key: "ArrowDown" });
      await waitFor(() => expect(menu()).not.toBeNull());
      fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
      await waitFor(() => expect(menu()).toBeNull());
      expect(cancel).not.toHaveBeenCalled();
      await waitFor(() => expect(document.activeElement).toBe(trigger()));
    } finally {
      window.removeEventListener("keydown", boardKeys);
    }
  });

  it("gives every format a 44 px row on touch", () => {
    render(<ExportMenu onExport={() => {}} />);
    press(trigger(), "touch");
    for (const item of screen.getAllByRole("menuitem")) {
      expect(item).toHaveClass("pointer-coarse:min-h-11");
    }
  });
});

describe("the canvas page's Export", () => {
  it("runs the picked export for the open board", async () => {
    render(<CanvasClient />);
    // The board exists once the whiteboard mounts.
    await screen.findByTestId("whiteboard");
    press(trigger());
    fireEvent.click(screen.getByRole("menuitem", { name: "SVG vector" }));
    expect(exportSvg).toHaveBeenCalledTimes(1);
    expect(vi.mocked(exportSvg).mock.calls[0][2]).toMatch(/\.svg$/);
    press(trigger());
    fireEvent.click(screen.getByRole("menuitem", { name: "JSON data" }));
    expect(exportJson).toHaveBeenCalledTimes(1);
  });

  it("has no hand-built list left behind", async () => {
    render(<CanvasClient />);
    await screen.findByTestId("whiteboard");
    expect(screen.queryByRole("group", { name: "Export formats" })).toBeNull();
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
  });
});
