import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OpenSpaceEvent } from "@/lib/stores/workspace-types";

/**
 * Open Space's proceedings when the event is too big to save: keeping the
 * drafted summary, adding a note or an action, and typing the summary each
 * say the "too big to save" sentence, save nothing, log nothing, show no
 * Undo toast, and keep what the host wrote or was offered. `fitsRow` is
 * switched by the test, so no 480 KB row is built.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
const tooBig = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/open-space/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/open-space/model")>();
  return {
    ...actual,
    fitsRow: (e: OpenSpaceEvent) => !tooBig.on && actual.fitsRow(e),
  };
});

import { ProceedingsPanel } from "@/app/(tools)/open-space/proceedings";
import type { OpenSpaceHandle } from "@/app/(tools)/open-space/event-handle";
import { OPEN_SPACE_TOO_BIG, fitsRow, readOpenSpaceEvent } from "@/lib/open-space/model";

const AT = "2026-11-20T09:00:00.000Z";
const log = vi.fn();
const ws = () => useWorkspaceStore.getState();
const row = () =>
  readOpenSpaceEvent((ws().openSpaceEvents ?? []).find((e) => e.id === "ospace_1"))!;

const handle = (): OpenSpaceHandle => ({
  event: row(),
  example: false,
  read: () => row(),
  write: (fn) => {
    const cur = row();
    const next = fn(cur);
    if (!next || next === cur) return { ok: false, message: null };
    if (!fitsRow(next)) return { ok: false, message: OPEN_SPACE_TOO_BIG };
    ws().upsertOpenSpaceEvent(next);
    return { ok: true, event: next };
  },
  log,
});

function Panel() {
  useWorkspaceStore((s) => s.openSpaceEvents);
  return <ProceedingsPanel handle={handle()} />;
}

const renderPanel = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <Panel />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const event = (): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  spaces: [{ id: "big", name: "Big room", seats: 30 }],
  slots: [{ id: "s1", label: "10:00" }],
  sessions: [
    {
      id: "a",
      text: "Tests",
      col: "big",
      row: "s1",
      order: 0,
      interest: 5,
      notes: ["They block merges."],
    },
  ],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
});

beforeEach(() => {
  tooBig.on = false;
  toastSpy.mockClear();
  log.mockReset();
  useWorkspaceStore.setState({ openSpaceEvents: [event()], teamMembers: [] });
});
afterEach(() => cleanup());

describe("too big to save, in the proceedings", () => {
  it("keeps the drafted summary on offer, with the sentence, no toast and no log", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Draft without AI" }));
    const keep = await screen.findByRole("button", { name: "Keep: Summary" });
    tooBig.on = true;
    act(() => {
      fireEvent.click(keep);
    });
    expect(row().proceedings).toBeUndefined();
    expect(screen.getByText(OPEN_SPACE_TOO_BIG)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep: Summary" })).toBeInTheDocument();
    expect(toastSpy).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    // Once it fits again, the same suggestion is kept.
    tooBig.on = false;
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Keep: Summary" }));
    });
    expect(row().proceedings).toBe("1 session ran. The most wanted was “Tests”.");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("keeps a typed note and action in their boxes, and says why", async () => {
    renderPanel();
    tooBig.on = true;
    const note = await screen.findByRole("textbox", { name: "Note: Tests" });
    fireEvent.change(note, { target: { value: "Most fail on Mondays." } });
    fireEvent.click(screen.getByRole("button", { name: "Add note: Tests" }));
    expect(row().sessions[0].notes).toEqual(["They block merges."]);
    expect(note).toHaveValue("Most fail on Mondays.");
    expect(note).toHaveAccessibleDescription(OPEN_SPACE_TOO_BIG);
    expect(log).not.toHaveBeenCalled();

    const action = screen.getByRole("textbox", { name: "Action: Tests" });
    fireEvent.change(action, { target: { value: "Quarantine them" } });
    fireEvent.click(screen.getByRole("button", { name: "Add action: Tests" }));
    expect(row().sessions[0].actions).toBeUndefined();
    expect(action).toHaveValue("Quarantine them");
    expect(action).toHaveAccessibleDescription(OPEN_SPACE_TOO_BIG);

    // Room again: both save, and the boxes empty.
    tooBig.on = false;
    fireEvent.click(screen.getByRole("button", { name: "Add note: Tests" }));
    fireEvent.click(screen.getByRole("button", { name: "Add action: Tests" }));
    expect(row().sessions[0].notes).toEqual(["They block merges.", "Most fail on Mondays."]);
    expect(row().sessions[0].actions).toMatchObject([{ text: "Quarantine them" }]);
    expect(note).toHaveValue("");
    expect(action).toHaveValue("");
    expect(screen.queryByText(OPEN_SPACE_TOO_BIG)).toBeNull();
  });

  it("keeps a typed summary in its box, and says why", async () => {
    renderPanel();
    tooBig.on = true;
    const summary = await screen.findByRole("textbox", { name: "Summary" });
    fireEvent.change(summary, { target: { value: "Three themes came up." } });
    fireEvent.blur(summary);
    expect(row().proceedings).toBeUndefined();
    expect(summary).toHaveValue("Three themes came up.");
    expect(screen.getByRole("alert")).toHaveTextContent(OPEN_SPACE_TOO_BIG);
    expect(summary).toHaveAccessibleDescription(OPEN_SPACE_TOO_BIG);
    tooBig.on = false;
    fireEvent.change(summary, { target: { value: "Three themes came up again." } });
    fireEvent.blur(summary);
    expect(row().proceedings).toBe("Three themes came up again.");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
