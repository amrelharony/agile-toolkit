import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Audit V3 T080: adding "kite" next to "Kite" made a second blip with no
 * word, and every new blip counted as recently moved for 30 days (adding
 * stamped movedAt). A name already on the radar, in any case, is now
 * refused with a message naming its ring, and Recently moved counts ring
 * moves only: a blip records when it was added, and one never moved since
 * is left out.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { TechRadarClient } from "@/app/(tools)/tech-radar/tech-radar-client";

const KEY = "agile-toolkit:tech-radar";
const KITE = {
  id: "b-kite",
  name: "Kite",
  ring: "trial",
  quadrant: "tools",
  movedAt: "2026-01-01T00:00:00.000Z",
};
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "[]") as { name: string }[];

/** The number on a KPI tile, by its label. */
const tileValue = (label: string) =>
  screen.getByText(label).parentElement!.nextElementSibling!.textContent;

function add(name: string) {
  fireEvent.change(screen.getByLabelText("Blip name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Add blip" }));
}

beforeEach(() => {
  toastSpy.mockClear();
  toastSpy.error.mockClear();
  localStorage.setItem(KEY, JSON.stringify([KITE]));
});

describe("Tech Radar (T080)", () => {
  it("refuses a name already on the radar, whatever its case", async () => {
    render(<TechRadarClient />);
    await screen.findAllByText("Kite");
    add("  kite ");
    expect(toastSpy.error).toHaveBeenCalledWith("“Kite” is already on the radar, in Trial.");
    await waitFor(() => expect(stored()).toHaveLength(1));
    // The name stays in the box, to change.
    expect(screen.getByLabelText("Blip name")).toHaveValue("  kite ");
  });

  it("doesn't count a blip just added as recently moved", async () => {
    render(<TechRadarClient />);
    await screen.findAllByText("Kite");
    expect(tileValue("Recently moved")).toBe("0");
    add("Bun");
    await waitFor(() => expect(stored().map((b) => b.name)).toEqual(["Kite", "Bun"]));
    expect(toastSpy.error).not.toHaveBeenCalled();
    expect(tileValue("Recently moved")).toBe("0");
  });

  it("still counts a blip moved in the last 30 days, and an old blip without an added day", async () => {
    const now = new Date().toISOString();
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { ...KITE, addedAt: "2026-01-01T00:00:00.000Z", movedAt: now },
        { ...KITE, id: "b-old", name: "Old", movedAt: now },
        { ...KITE, id: "b-new", name: "New", addedAt: now, movedAt: now },
      ])
    );
    render(<TechRadarClient />);
    await screen.findAllByText("Old");
    expect(tileValue("Recently moved")).toBe("2");
  });
});
