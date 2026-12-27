/**
 * The Picker on a page left open past midnight. It worked on the day of its
 * last render: the next morning yesterday's roles still counted as today's,
 * "Skip Amina, away today" was saved for yesterday, and whoever was away
 * yesterday was skipped again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

vi.mock("next/navigation", () => ({
  usePathname: () => "/picker",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, { dismiss: () => {}, error: () => {} }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/collab/show-room", () => ({ ShowRoomHost: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));

import { PickerClient } from "@/app/(tools)/picker/picker-client";
import { PICKER_INITIAL } from "@/lib/picker/model";
import { readPicker, usePickerStore } from "@/lib/picker/store";

const role = (name: string) => within(screen.getByRole("article", { name }));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function openRoles() {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <PickerClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await act(async () => {});
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Roles" }));
}

/** Night falls, and no timer has run yet. */
const nextMorning = () => vi.setSystemTime(new Date(2027, 0, 1, 9, 2));
const comeBack = () =>
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 31, 22, 0));
  localStorage.clear();
  usePickerStore.setState({ ...PICKER_INITIAL });
  useWorkspaceStore.setState({
    teamMembers: ["Amina", "Ben", "Chloé"].map((name, i) => ({ id: `m${i}`, name })),
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the Picker left open past midnight", () => {
  it("offers the roles again for the new day, to the next person", async () => {
    await openRoles();
    press("Give out 3 roles");
    expect(screen.queryByRole("button", { name: /^Give out/ })).toBeNull();

    nextMorning();
    comeBack();
    press("Give out 3 roles");
    const turns = readPicker().roleTurns;
    expect(turns.map((t) => t.day)).toEqual([
      ...Array(3).fill("2026-12-31"),
      ...Array(3).fill("2027-01-01"),
    ]);
    const facilitators = turns.filter((t) => t.roleId === "role-facilitator");
    expect(facilitators.map((t) => t.person)).toEqual(["Amina", "Ben"]);
  });

  it("brings back whoever was away the day before", async () => {
    await openRoles();
    fireEvent.click(role("Scribe").getByRole("button", { name: "Skip Amina, away today" }));
    expect(role("Scribe").getByRole("button", { name: "Give Ben the role" })).toBeInTheDocument();

    nextMorning();
    comeBack();
    expect(role("Scribe").getByRole("button", { name: "Give Amina the role" })).toBeInTheDocument();
  });

  it("saves the first click of the morning for that day, before the page has noticed", async () => {
    await openRoles();
    nextMorning();
    fireEvent.click(role("Scribe").getByRole("button", { name: "Skip Amina, away today" }));
    expect(readPicker().away.day).toBe("2027-01-01");
    expect(role("Scribe").getByRole("button", { name: "Give Ben the role" })).toBeInTheDocument();
  });

  it("gives a role on the day it is given, before the page has noticed", async () => {
    await openRoles();
    nextMorning();
    fireEvent.click(role("Scribe").getByRole("button", { name: "Give Amina the role" }));
    expect(readPicker().roleTurns.map((t) => t.day)).toEqual(["2027-01-01"]);
  });
});
