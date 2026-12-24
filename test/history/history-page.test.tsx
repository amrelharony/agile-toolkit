import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { HistoryEvent } from "@/lib/history/types";

/**
 * The History page's Export menu: a
 * second export of one format downloads again.
 */

const history = vi.hoisted(() => ({ events: [] as unknown[] }));
const files = vi.hoisted(() => ({ saved: [] as string[] }));
vi.mock("@/lib/history/use-history", () => ({
  useHistory: () => ({ events: history.events, total: history.events.length }),
}));
vi.mock("@/lib/auth/auth-provider", () => {
  const read = () => ({ profile: null, status: "anonymous", user: null, error: null });
  return { useAuth: read, useAuthOptional: read };
});
vi.mock("file-saver", () => ({
  saveAs: (_blob: Blob, name: string) => files.saved.push(name),
}));

import HistoryPage from "@/app/(meta)/history/page";

const event = (toolId: string, action: string, payload: unknown = {}): HistoryEvent =>
  ({
    id: `e-${toolId}-${action}`,
    clientEventId: `ce-${toolId}-${action}`,
    clientId: "c1",
    toolRunId: "r1",
    userId: null,
    toolId,
    action,
    payload,
    isMilestone: false,
    occurredAt: new Date().toISOString(),
    syncedAt: null,
  }) as HistoryEvent;

beforeEach(() => {
  history.events = [
    event("retro", "card_added", { text: "Late standups" }),
    event("retro", "phase_changed"),
    event("wsjf", "item_added"),
  ];
});

afterEach(() => {
  cleanup();
  files.saved.length = 0;
});

const search = (text: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Search history" }), {
    target: { value: text },
  });

/** Picks a format the way a keyboard does: jsdom has no pointer events. */
async function exportAs(format: string) {
  const trigger = screen.getByLabelText("Export events");
  await act(async () => {
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
  });
  const items = Array.from(
    document.querySelectorAll<HTMLElement>("[role=menuitem], [role=option]")
  );
  await act(async () => {
    fireEvent.keyDown(items.find((el) => el.textContent === format)!, { key: "Enter" });
  });
}

describe("the History page's Export", () => {
  it("downloads the same format again after the search changes", async () => {
    render(<HistoryPage />);
    await exportAs("JSON");
    expect(files.saved).toEqual(["agile-history.json"]);
    search("item_added");
    await exportAs("JSON");
    expect(files.saved).toEqual(["agile-history.json", "agile-history.json"]);
    // The button still says what it does, not the last format picked.
    expect(screen.getByLabelText("Export events")).toHaveTextContent(/^Export$/);
    await exportAs("Markdown");
    expect(files.saved.at(-1)).toBe("agile-history.md");
  });
});
