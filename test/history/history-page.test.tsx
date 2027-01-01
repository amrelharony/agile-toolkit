import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { HistoryEvent } from "@/lib/history/types";

/**
 * The History page: a second export of one format downloads again, and the
 * words on a row find it.
 */

const history = vi.hoisted(() => ({ events: [] as unknown[] }));
const files = vi.hoisted(() => ({ downloads: [] as Blob[], saved: [] as string[] }));
vi.mock("@/lib/history/use-history", () => ({
  useHistory: () => ({ events: history.events, total: history.events.length }),
}));
vi.mock("@/lib/auth/auth-provider", () => {
  const read = () => ({ profile: null, status: "anonymous", user: null, error: null });
  return { useAuth: read, useAuthOptional: read };
});
vi.mock("file-saver", () => ({
  saveAs: (blob: Blob, name: string) => {
    files.downloads.push(blob);
    files.saved.push(name);
  },
}));

import HistoryPage from "@/app/(meta)/history/page";
import { useHistoryStore } from "@/lib/history/history-store";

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
  files.downloads.length = 0;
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
  it("limits the header JSON to the same search results as the menu", async () => {
    render(<HistoryPage />);
    search("item_added");
    fireEvent.click(screen.getByRole("button", { name: "Export JSON (1)" }));
    await exportAs("JSON");
    expect(files.downloads).toHaveLength(2);
    for (const blob of files.downloads) {
      const reader = new FileReader();
      const result = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsText(blob);
      });
      expect(JSON.parse(result).map((row: HistoryEvent) => row.toolId)).toEqual(["wsjf"]);
    }
  });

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

describe("the History page's search", () => {
  it.each([
    ["Card Added", 1],
    ["card added ", 1],
    ["Retro Board", 2],
    ["WSJF Calculator", 1],
    // The ids and the payload still match, as before.
    ["card_added", 1],
    ["retro", 2],
    ["late standups", 1],
    ["nothing like it", 0],
  ])("finds the rows that say %s", (text, count) => {
    render(<HistoryPage />);
    search(text);
    expect(screen.getByText(`${count} / 3 events`)).toBeInTheDocument();
  });
});

describe("the History page's words", () => {
  afterEach(() => useHistoryStore.setState({ events: [] }));

  it("don't say nothing was recorded when the range hides older events", () => {
    history.events = [];
    useHistoryStore.setState({ events: [event("retro", "card_added")] });
    render(<HistoryPage />);
    expect(screen.getByText("No matches")).toBeInTheDocument();
    expect(screen.queryByText("Nothing here yet")).toBeNull();
    // Nor "0 / 0 events".
    expect(screen.getByText("0 events")).toBeInTheDocument();
  });

  it("give an opened row what the event carried in words, never its ids", () => {
    history.events = [
      event("retro", "card_added", { cardId: "card_V1StGXR8", text: "Late standups" }),
    ];
    render(<HistoryPage />);
    const row = screen.getByRole("button", { expanded: false, name: /Card Added/ });
    fireEvent.click(row);
    const details = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect(details).toHaveTextContent(/^Text: Late standups$/);
  });

  it("say so when nothing was recorded at all", () => {
    history.events = [];
    render(<HistoryPage />);
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });

  it("count one event as one, and put no event in the future", () => {
    // A clock that ran two days fast and was put right.
    const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString();
    history.events = [{ ...event("retro", "card_added"), occurredAt: ahead }];
    render(<HistoryPage />);
    expect(screen.getByText("1 / 1 event")).toBeInTheDocument();
    expect(screen.getByText("0s ago")).toBeInTheDocument();
  });
});
