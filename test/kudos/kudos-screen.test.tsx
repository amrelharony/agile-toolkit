import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import type { Kudos } from "@/lib/stores/workspace-types";
import {
  SCREEN_PER_PAGE,
  onlyExamples,
  pageIndex,
  pageText,
  pickedKudos,
  quickPick,
  screenCandidates,
  screenPages,
  screenShownPayload,
} from "@/lib/kudos/screen";
import { lastDaysWindow } from "@/lib/kudos/recognition";
import { todayLocalISO } from "@/lib/utils/formatters";
import { usePresentation } from "@/components/presentation/presentation-mode";

/**
 * Kudos' screen (the tools plan's phase 3, P3.10): only the signed-in owner
 * can start it; nothing is ticked at first; quick picks tick the sprint's or
 * the last 30 days' kudos, never a reply or an example; who sent each one
 * stays hidden unless shown; the screen opens in the click (so the browser
 * lets it go fullscreen), turns its pages with the refresh, and forgets the
 * picks when it closes; the history line holds counts only, and nothing is
 * stored, synced or sent.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/collab/session-share-button", () => ({ SessionShareButton: () => null }));
vi.mock("@/app/(tools)/kudos/components/kudos-beacon", () => ({ KudosBeacon: () => null }));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => undefined }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: () => undefined }));
vi.mock("@/lib/gamification/ledger", () => ({
  recordOutcome: () => ({ awarded: false, xp: 0, reason: "unknown" }),
}));
vi.mock("@/lib/predictions/use-predicted-default", () => ({
  usePredictedDefault: () => ({ confidence: "none", value: "" }),
}));
vi.mock("@/lib/kudos/llm", () => ({
  analyseSentiment: async () => null,
  detectDuplicate: async () => null,
  computeFairness: async () => null,
  installFairnessInvalidator: () => () => undefined,
  primeRecipientSuggestion: async () => undefined,
}));
const owner = vi.hoisted(() => ({ isOwner: true, settled: true }));
vi.mock("@/lib/auth/use-is-owner", () => ({
  useIsOwner: () => owner.isOwner,
  useOwnerState: () => ({
    isOwner: owner.isOwner,
    settled: owner.settled,
    unverified: false,
    visitor: owner.settled && !owner.isOwner,
  }),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () =>
    owner.isOwner
      ? {
          status: owner.settled ? "authenticated" : "loading",
          user: { id: "owner-1", user_metadata: {} },
          profile: { display_name: "Mia" },
        }
      : null,
}));
const room = vi.hoisted(() => ({ broadcast: vi.fn() }));
vi.mock("@/lib/realtime/use-room", () => ({
  useRoom: () => ({
    isConnected: true,
    isLocalOnly: false,
    userId: "owner-1",
    members: [],
    broadcast: room.broadcast,
    subscribeToEvent: () => () => undefined,
  }),
}));
// The screen's opening click: it must start presenting itself, in the click.
const presenting = vi.hoisted(() => ({ calls: [] as boolean[] }));
vi.mock("@/components/presentation/presentation-mode", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/presentation/presentation-mode")>();
  return {
    ...actual,
    startPresenting: () => {
      // Whether the screen was already drawn when presenting started.
      presenting.calls.push(document.querySelector("[data-wall-view]") !== null);
      actual.startPresenting();
    },
  };
});

import { KudosClient } from "@/app/(tools)/kudos/kudos-client";

const DAY_MS = 86_400_000;
const daysAgo = (n: number) => {
  const d = new Date(Date.now() - n * DAY_MS);
  d.setHours(10, 0, 0, 0);
  return d.toISOString();
};

let seq = 0;
const kudo = (toName: string, over: Partial<Kudos> = {}): Kudos => ({
  id: `kud_${(seq++).toString().padStart(8, "0")}`,
  theme: "thank-you",
  toName,
  fromName: "Mia Sender",
  teamName: "Checkout Squad",
  message: `Thanks ${toName} for the release notes`,
  sentAt: daysAgo(2),
  ...over,
});

const seed = (kudos: Kudos[]) =>
  useWorkspaceStore.setState({ kudos, teamMembers: [], sprints: [], retroBoards: [] });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KudosClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const openPicker = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Show on a screen" }));
  return screen.findByRole("dialog", { name: "Show kudos on a screen" });
};

beforeEach(() => {
  seq = 0;
  owner.isOwner = true;
  owner.settled = true;
  presenting.calls = [];
  logs.length = 0;
  toastSpy.mockReset();
  room.broadcast.mockReset();
  localStorage.clear();
  resetSelectedSprint();
  window.history.replaceState(null, "", "/kudos");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }))
  );
  seed([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => usePresentation.getState().set(false));
});

/* ── The pure module ─────────────────────────────────────────────────── */

describe("lib/kudos/screen", () => {
  it("offers recognition only, newest first, and picks a window's kudos", () => {
    const old = kudo("Sam", { sentAt: daysAgo(40) });
    const recent = kudo("Priya", { sentAt: daysAgo(1) });
    const reply = kudo("Mia", { replyTo: recent.id });
    const example = kudo("Omar", { id: "example-kudos-1" });
    const list = screenCandidates([old, reply, recent, example]);
    expect(list.map((k) => k.id)).toEqual([recent.id, old.id]);
    expect(quickPick(list, lastDaysWindow(todayLocalISO()))).toEqual([recent.id]);
    expect(pickedKudos(list, new Set([old.id, "gone"])).map((k) => k.id)).toEqual([old.id]);
    expect(onlyExamples([example, reply])).toBe(true);
    expect(onlyExamples([])).toBe(false);
  });

  it("pages six at a time and turns with the refresh", () => {
    const pages = screenPages(Array.from({ length: 13 }, (_, i) => i));
    expect(SCREEN_PER_PAGE).toBe(6);
    expect(pages.map((p) => p.length)).toEqual([6, 6, 1]);
    expect([0, 1, 2, 3, 4].map((n) => pageIndex(n, 3))).toEqual([0, 1, 2, 0, 1]);
    expect(pageText(1, 3)).toBe("Page 2 of 3");
    expect(screenShownPayload(4, false)).toEqual({ count: 4, showFrom: false });
  });
});

/* ── The page ────────────────────────────────────────────────────────── */

describe("Show on a screen", () => {
  it("is the signed-in owner's only: never for a visitor, nor while sign-in settles", () => {
    owner.isOwner = false;
    const visitor = renderPage();
    expect(screen.queryByRole("button", { name: "Show on a screen" })).toBeNull();
    visitor.unmount();
    owner.isOwner = true;
    owner.settled = false;
    const settling = renderPage();
    expect(screen.queryByRole("button", { name: "Show on a screen" })).toBeNull();
    settling.unmount();
    owner.settled = true;
    renderPage();
    expect(screen.getByRole("button", { name: "Show on a screen" })).toBeInTheDocument();
  });

  it("ticks nothing at first, says what goes on the screen, and leaves replies and examples out", async () => {
    const recent = kudo("Priya", { sentAt: daysAgo(1) });
    const older = kudo("Sam", { sentAt: daysAgo(3) });
    const stale = kudo("Omar", { sentAt: daysAgo(45) });
    seed([
      recent,
      older,
      stale,
      kudo("Mia", { replyTo: recent.id, message: "A reply" }),
      kudo("Lee", { id: "example-kudos-x", message: "An example" }),
    ]);
    renderPage();
    const dialog = await openPicker();
    expect(
      within(dialog).getByText(/^Only the kudos you tick go on the screen/)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Ask people first if their kudos is personal.")
    ).toBeInTheDocument();
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    for (const b of boxes) expect(b).not.toBeChecked();
    expect(within(dialog).queryByText(/A reply/)).toBeNull();
    expect(within(dialog).queryByText(/An example/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Show on the screen" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Last 30 days" }));
    expect(within(dialog).getByLabelText(/To Priya/)).toBeChecked();
    expect(within(dialog).getByLabelText(/To Sam/)).toBeChecked();
    expect(within(dialog).getByLabelText(/To Omar/)).not.toBeChecked();
    // A quick pick can still be unticked.
    fireEvent.click(within(dialog).getByLabelText(/To Sam/));
    expect(within(dialog).getByLabelText(/To Sam/)).not.toBeChecked();
  });

  it("says example kudos don't go on the screen when the wall has only examples", async () => {
    seed([kudo("Lee", { id: "example-kudos-1" })]);
    renderPage();
    const dialog = await openPicker();
    expect(
      within(dialog).getByText("Example kudos don't go on the screen. Send a real one first.")
    ).toBeInTheDocument();
  });

  it("opens the screen in the click, hides who sent each one, and logs counts only", async () => {
    const before = [kudo("Priya", { sentAt: daysAgo(1) })];
    seed(before);
    const kudosBefore = useWorkspaceStore.getState().kudos;
    renderPage();
    const dialog = await openPicker();
    fireEvent.click(within(dialog).getByLabelText(/To Priya/));
    fireEvent.click(within(dialog).getByRole("button", { name: "Show on the screen" }));
    expect(presenting.calls).toEqual([false]);
    const layer = document.querySelector("[data-wall-view]") as HTMLElement;
    expect(layer).not.toBeNull();
    expect(within(layer).getByRole("heading", { name: "Kudos" })).toBeInTheDocument();
    expect(layer.textContent).toContain("Thanks Priya for the release notes");
    expect(layer.textContent).not.toContain("Mia Sender");
    expect(layer.textContent).not.toContain("Checkout Squad");
    expect(logs).toEqual([{ action: "screen_shown", payload: { count: 1, showFrom: false } }]);
    // Nothing stored, synced or sent.
    expect(useWorkspaceStore.getState().kudos).toBe(kudosBefore);
    expect(room.broadcast).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/kudos"),
      expect.anything()
    );
  });

  it("shows the sender when asked", async () => {
    seed([kudo("Priya", { sentAt: daysAgo(1) })]);
    renderPage();
    const dialog = await openPicker();
    fireEvent.click(within(dialog).getByLabelText(/To Priya/));
    fireEvent.click(within(dialog).getByRole("switch", { name: "Show who sent each one" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Show on the screen" }));
    const layer = document.querySelector("[data-wall-view]") as HTMLElement;
    expect(layer.textContent).toContain("Mia Sender, Checkout Squad");
    expect(logs.at(-1)).toEqual({ action: "screen_shown", payload: { count: 1, showFrom: true } });
  });

  it("turns the page with the refresh, then forgets the picks when it closes", async () => {
    seed(Array.from({ length: 7 }, (_, i) => kudo(`Person ${i}`, { sentAt: daysAgo(1) })));
    renderPage();
    const dialog = await openPicker();
    fireEvent.click(within(dialog).getByRole("button", { name: "Last 30 days" }));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    fireEvent.click(within(dialog).getByRole("button", { name: "Show on the screen" }));
    const layer = () => document.querySelector("[data-wall-view]") as HTMLElement;
    expect(layer().textContent).toContain("Page 1 of 2");
    expect(within(layer()).getAllByText(/^Thanks Person/)).toHaveLength(6);
    act(() => vi.advanceTimersByTime(20_000));
    expect(layer().textContent).toContain("Page 2 of 2");
    expect(within(layer()).getAllByText(/^Thanks Person/)).toHaveLength(1);
    vi.useRealTimers();
    // Escape closes the screen (its onClose); the picks are gone on reopening.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector("[data-wall-view]")).toBeNull();
    const again = await openPicker();
    for (const b of within(again).getAllByRole("checkbox")) expect(b).not.toBeChecked();
  });
});
