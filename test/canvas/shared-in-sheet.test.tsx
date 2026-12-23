import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({
  edit: { addStickies: vi.fn(), importImages: vi.fn() },
  take: vi.fn(),
  note: vi.fn(),
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => api.edit,
}));
vi.mock("@/app/(tools)/canvas/hooks/use-board-management", () => ({
  useBoardManagement: () => ({ board: { name: "Retro" } }),
}));
vi.mock("@/lib/whiteboard/shared-in", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/shared-in")>()),
  takeShared: api.take,
}));
vi.mock("@/app/(tools)/canvas/lib/board-note", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/lib/board-note")>()),
  sayBoardNote: api.note,
}));

import { SharedInSheet } from "@/app/(tools)/canvas/components/shared-in-sheet";

const photo = new File(["x"], "wall.jpg", { type: "image/jpeg" });
const open = async (ready = true) => {
  await act(async () => void render(<SharedInSheet ready={ready} />));
};

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:wall");
  URL.revokeObjectURL = vi.fn();
  window.history.replaceState(null, "", "/canvas?shared=1");
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("what another app shared", () => {
  it("is shown first, and goes on the board only at a tap", async () => {
    api.take.mockResolvedValue({ photos: [photo], notes: ["Team wall"] });
    await open();
    expect(screen.getByRole("img", { name: "wall.jpg" })).toHaveAttribute("src", "blob:wall");
    expect(screen.getByText("Team wall")).toBeInTheDocument();
    expect(api.edit.addStickies).not.toHaveBeenCalled();
    // The address forgets it: a reload doesn't ask again.
    expect(window.location.search).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Add to Retro" }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
    expect(api.edit.addStickies).toHaveBeenCalledWith("Team wall");
    expect(api.edit.importImages).toHaveBeenCalledWith([photo]);
    expect(screen.queryByText("Team wall")).toBeNull();
  });

  it("goes nowhere with Not now", async () => {
    api.take.mockResolvedValue({ photos: [], notes: ["Buy this"] });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("Buy this")).toBeNull();
    expect(api.edit.addStickies).not.toHaveBeenCalled();
  });

  it("says so when nothing arrived, and nothing at all on an ordinary visit", async () => {
    api.take.mockResolvedValue(null);
    await open();
    expect(api.note).toHaveBeenCalledWith("Nothing arrived. Try sharing it again.");
    cleanup();
    vi.clearAllMocks();
    await open();
    expect(api.take).not.toHaveBeenCalled();
    expect(api.note).not.toHaveBeenCalled();
  });

  it("waits for a board it may change", async () => {
    await open(false);
    expect(api.take).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?shared=1");
  });
});
