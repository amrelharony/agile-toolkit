import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";

/**
 * A kudos the AI marks as a repeat carries the first card's id as its group.
 * The wall stacks the two, whatever the length of the chain, keeps every
 * reply, and the server saves the repeat: its column holds only a uuid, so it
 * used to refuse the whole kudos, and any reaction to it.
 */

const SARA = "44444444-4444-4444-8444-444444444444";

const h = vi.hoisted(() => ({
  dupOf: null as string | null,
  rows: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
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
vi.mock("@/lib/kudos/llm/sentiment", () => ({ analyseSentiment: async () => null }));
vi.mock("@/lib/kudos/llm", () => ({
  analyseSentiment: async () => null,
  detectDuplicate: async () =>
    h.dupOf ? { isDup: true, dupId: h.dupOf, similarity: 0.9 } : { isDup: false, similarity: 0 },
  computeFairness: async () => null,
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
vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => ({
    user: { id: "owner-1" },
    supabase: {
      from: () => ({
        upsert: async (row: Record<string, unknown>) => {
          h.rows.push(row);
          return { error: null };
        },
      }),
    },
  }),
}));

import { KudosClient } from "@/app/(tools)/kudos/kudos-client";
import { KudosWall } from "@/app/(tools)/kudos/components/kudos-wall";
import { POST } from "@/app/api/kudos/route";

const kudos = (id: string, minute: number, over: Partial<Kudos> = {}): Kudos => ({
  id,
  version: 2,
  theme: "open-thank-you",
  toName: "Sara",
  toProfileId: SARA,
  fromName: "Mia",
  message: `Thanks for the deploy, ${id}`,
  sentAt: new Date(Date.UTC(2026, 11, 1, 9, minute)).toISOString(),
  ...over,
});

const stored = () => useWorkspaceStore.getState().kudos ?? [];
const similar = () => screen.queryByRole("button", { name: /similar/ });

beforeAll(async () => {
  // workspace-store lazy-imports the sync registry; wait for it here.
  await import("@/lib/sync/register");
});
beforeEach(() => {
  h.dupOf = null;
  h.rows = [];
  localStorage.clear();
  useWorkspaceStore.setState({ kudos: [], teamMembers: [], sprints: [], retroBoards: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe("the wall", () => {
  it("stacks a repeat with the card it repeats", () => {
    render(<KudosWall kudos={[kudos("a", 1), kudos("b", 2, { llmDedupGroup: "a" })]} />);
    fireEvent.click(similar()!);
    expect(screen.getByText(/deploy, a$/)).toBeInTheDocument();
  });

  it("keeps two cards that repeat nothing apart", () => {
    render(<KudosWall kudos={[kudos("a", 1), kudos("b", 2)]} />);
    expect(similar()).toBeNull();
  });

  it("still shows a reply to a card that a newer one has folded away", () => {
    render(
      <KudosWall
        kudos={[
          kudos("a", 1),
          kudos("r", 2, { replyTo: "a", message: "Any time" }),
          kudos("b", 3, { llmDedupGroup: "a" }),
        ]}
      />
    );
    expect(screen.getByText("Any time")).toBeInTheDocument();
  });
});

describe("sending a third kudos that repeats the second", () => {
  it("joins the first one's stack", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/squads") return Response.json({ squads: [{ id: "s", name: "Squad" }] });
        if (url.endsWith("/profiles")) {
          return Response.json({ profiles: [{ id: SARA, displayName: "Sara" }] });
        }
        return Response.json({}, { status: 404 });
      })
    );
    useWorkspaceStore.setState({
      kudos: [kudos("a", 1), kudos("b", 2, { llmDedupGroup: "a" })],
    });
    h.dupOf = "b";
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <KudosClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const to = await screen.findByRole("option", { name: /Sara/ });
    fireEvent.change(to.closest("select")!, {
      target: { value: (to as HTMLOptionElement).value },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /thank you for/i }), {
      target: { value: "Thanks for the deploy again" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Send/ }));
    await waitFor(() => expect(stored()).toHaveLength(3));
    expect(stored()[2].llmDedupGroup).toBe("a");
    expect(await screen.findByRole("button", { name: "Show +2 similar" })).toBeInTheDocument();
  });
});

describe("POST /api/kudos with a repeat", () => {
  const post = (k: Kudos) =>
    POST(
      new Request("http://localhost/api/kudos", {
        method: "POST",
        body: JSON.stringify(k),
      }) as never
    );

  it("saves the kudos, without a group its uuid column can't hold", async () => {
    const res = await post(
      kudos("kud_db2bf512925e4b39", 2, { llmDedupGroup: "kud_003eb0357f6b428e" })
    );
    expect(res.status).toBe(200);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ id: "kud_db2bf512925e4b39", llm_dedup_group: null });
  });

  it("keeps a group that is a uuid", async () => {
    expect((await post(kudos("kud_1", 2, { llmDedupGroup: SARA }))).status).toBe(200);
    expect(h.rows[0].llm_dedup_group).toBe(SARA);
  });
});
