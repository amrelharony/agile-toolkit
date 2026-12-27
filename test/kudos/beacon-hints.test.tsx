import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * The beacon on the Kudos page lists the teammates the fairness check found.
 * The check answers with squad profile ids, and the list printed those; its
 * Send opened the form without picking anyone.
 */

const NADIA = "3f2b8c1e-9a4d-4c55-8f10-2d7e6b9a1c33";
const h = vi.hoisted(() => ({
  result: {
    underRecognised: [
      { profileId: "left-the-squad", score: 0.9, reason: "No kudos in a month" },
      {
        profileId: "3f2b8c1e-9a4d-4c55-8f10-2d7e6b9a1c33",
        score: 0.8,
        reason: "Closed 3 impediments, no kudos",
      },
    ],
  },
  dispatch: vi.fn(),
  /** What the page's AI prompts say, by prompt id. */
  prompts: new Map<string, string>(),
}));

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { id: string; prompt: string }[] } }) => {
    for (const p of config.prompts) h.prompts.set(p.id, p.prompt);
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/collab/session-share-button", () => ({ SessionShareButton: () => null }));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => undefined }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: h.dispatch }));
vi.mock("@/lib/gamification/ledger", () => ({
  recordOutcome: () => ({ awarded: false, xp: 0, reason: "unknown" }),
}));
vi.mock("@/lib/predictions/use-predicted-default", () => ({
  usePredictedDefault: () => ({ confidence: "none", value: "" }),
}));
vi.mock("@/lib/kudos/llm/sentiment", () => ({ analyseSentiment: async () => null }));
vi.mock("@/lib/kudos/llm", () => ({
  analyseSentiment: async () => null,
  detectDuplicate: async () => null,
  computeFairness: async () => h.result,
  getLastFairnessResult: () => h.result,
  installFairnessInvalidator: () => () => undefined,
  primeRecipientSuggestion: async () => undefined,
}));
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

import { KudosClient } from "@/app/(tools)/kudos/kudos-client";
import { KudosBeacon } from "@/app/(tools)/kudos/components/kudos-beacon";

/** Long enough for the popover to have closed and given the focus back. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

async function openBeacon() {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KudosClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("option", { name: /Nadia Fouad/ });
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Kudos beacon" }));
  return screen.findByRole("dialog");
}

beforeEach(() => {
  h.dispatch.mockClear();
  useWorkspaceStore.setState({ kudos: [], teamMembers: [], sprints: [] });
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url === "/api/squads"
        ? Response.json({ squads: [{ id: "s1", name: "Payments" }] })
        : url === "/api/squads/s1/profiles"
          ? Response.json({ profiles: [{ id: NADIA, displayName: "Nadia Fouad" }] })
          : Response.json({}, { status: 404 })
    )
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  useWorkspaceStore.setState({ kudos: [] });
});

describe("the beacon's under-recognized teammates", () => {
  it("are named, without anyone who has left the squad", async () => {
    const list = await openBeacon();
    expect(await screen.findByText("Under-recognized teammates")).toBeInTheDocument();
    expect(list).toHaveTextContent("Nadia FouadClosed 3 impediments, no kudos");
    expect(list).not.toHaveTextContent(NADIA);
    expect(list).not.toHaveTextContent("left-the-squad");
  });

  it("are named in the AI prompt too, not by their profile ids", async () => {
    await openBeacon();
    const prompt = h.prompts.get("kudos-under-recognised");
    expect(prompt).toContain("## Under-recognized teammates\n- Nadia Fouad\n");
    expect(prompt).not.toContain(NADIA);
    expect(prompt).not.toContain("left-the-squad");
  });

  it("are picked in the form by Send, which goes on to the message", async () => {
    await openBeacon();
    fireEvent.click(await screen.findByRole("button", { name: "Send to Nadia Fouad" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("To")).toHaveValue(`squad:${NADIA}`);
    expect(screen.getByLabelText("Thank you for")).toHaveFocus();
    expect(h.dispatch).toHaveBeenCalledWith({
      name: "tool:kudos:llm-suggested-pick",
      meta: { suggested: true, profileId: NADIA },
    });
  });

  it("leave Open the form to start at To, not at the first button in it", async () => {
    await openBeacon();
    fireEvent.click(await screen.findByRole("button", { name: "Open the form" }));
    await settle();
    expect(screen.getByLabelText("To")).toHaveFocus();
  });

  it("are not hinted at on a guest's page", async () => {
    render(<KudosBeacon />);
    fireEvent.click(screen.getByRole("button", { name: "Kudos beacon" }));
    expect(await screen.findByText(/No fairness hints right now/)).toBeInTheDocument();
    await settle();
    expect(screen.queryByText("Under-recognized teammates")).toBeNull();
  });
});
