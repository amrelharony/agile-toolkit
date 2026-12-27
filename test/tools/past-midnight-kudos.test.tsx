/**
 * Kudos on a page left open past midnight. "Not thanked yet" and its export
 * counted up to the day the page was opened, so somebody thanked after
 * midnight stayed on the list.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, { dismiss: () => {}, error: () => {}, success: () => {} }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/components/collab/session-share-button", () => ({ SessionShareButton: () => null }));
vi.mock("@/app/(tools)/kudos/components/kudos-beacon", () => ({ KudosBeacon: () => null }));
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
// The signed-in owner: the list is theirs alone.
vi.mock("@/lib/auth/use-is-owner", () => ({
  useIsOwner: () => true,
  useOwnerState: () => ({ isOwner: true, settled: true, unverified: false, visitor: false }),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => ({
    status: "authenticated",
    user: { id: "owner-1", user_metadata: {} },
    profile: { display_name: "Mia" },
  }),
}));
vi.mock("@/lib/realtime/use-room", () => ({
  useRoom: () => ({
    isConnected: true,
    isLocalOnly: false,
    userId: "owner-1",
    members: [],
    broadcast: () => {},
    subscribeToEvent: () => () => undefined,
  }),
}));

import { KudosClient } from "@/app/(tools)/kudos/kudos-client";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 31, 23, 50));
  localStorage.clear();
  resetSelectedSprint();
  window.history.replaceState(null, "", "/kudos");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }))
  );
  useWorkspaceStore.setState({
    kudos: [],
    teamMembers: ["Sam", "Omar"].map((name) => ({ id: `m-${name}`, name })),
    sprints: [],
    retroBoards: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("takes somebody thanked after midnight off Not thanked yet, and off the export", () => {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KudosClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  const names = () =>
    within(screen.getByRole("list", { name: "Not thanked yet" }))
      .getAllByRole("listitem")
      .map((li) => li.firstChild?.textContent);
  expect(names()).toEqual(["Sam", "Omar"]);

  vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 20));
  act(() => {
    useWorkspaceStore.setState({
      kudos: [
        {
          id: "kud_1",
          theme: "thank-you",
          toName: "Sam",
          fromName: "Mia",
          message: "Thanks for staying late",
          sentAt: new Date().toISOString(),
        },
      ],
    });
  });
  expect(names()).toEqual(["Omar"]);
  expect(screen.getByTestId("export-markdown").textContent).toMatch(
    /## Not thanked yet[^\n]*\n\n- Omar\n\n/
  );
});
