/**
 * The name of the owner's new chat (src/components/agent/agent-conversation.tsx):
 * made from its first message, then a short generated title once the first
 * answer is in. A name the owner gave it meanwhile stays, whether they gave it
 * while Amr was answering, while the generated title was on its way, or in
 * another tab, which only the saved thread knows about.
 */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationMeta } from "@/lib/agent/types";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useAgentStore } from "@/lib/agent/store";

const h = vi.hoisted(() => ({
  /** The threads' names as saved. */
  saved: {} as Record<string, string>,
  created: 0,
  titleAsked: 0,
  giveTitle: (() => {}) as (title: string | null) => void,
}));
vi.mock("@/lib/agent/persist", () => ({
  listConversations: async () => ({ ok: true, data: [] }),
  loadMessages: async () => ({ ok: true, data: [] }),
  createConversation: async ({ title }: { title: string }): Promise<ConversationMeta> => {
    const id = `c${++h.created}`;
    h.saved[id] = title;
    return {
      id,
      title,
      toolId: null,
      createdAt: "2026-11-16T09:00:00.000Z",
      updatedAt: "2026-11-16T09:00:00.000Z",
      lastMessageAt: "2026-11-16T09:00:00.000Z",
    };
  },
  appendMessages: async () => {},
  deleteConversation: async () => {},
  // As the database does it (persist.ts, rename-conversation.test.ts).
  renameConversation: async (id: string, title: string, whileNamed?: string) => {
    if (whileNamed !== undefined && h.saved[id] !== whileNamed) return false;
    h.saved[id] = title;
    return true;
  },
  conversationTitle: (t: string) => t,
}));
vi.mock("@/lib/agent/client", () => ({
  sendUserMessage: async (text: string) => {
    const s = useAgentStore.getState();
    const createdAt = "2026-11-16T09:00:01.000Z";
    s.appendMessage({ id: "u1", role: "user", content: [{ type: "text", text }], createdAt });
    s.appendMessage({
      id: "a1",
      role: "assistant",
      content: [{ type: "text", text: "Start with a goal." }],
      createdAt,
    });
    s.setStreaming(true);
  },
  abortInFlight: () => {},
  generateTitle: () => {
    h.titleAsked++;
    return new Promise<string | null>((resolve) => {
      h.giveTitle = resolve;
    });
  },
  retryLastTurn: async () => true,
  goOn: async () => true,
  canRetryLastTurn: () => false,
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuth: () => ({ user: { id: "owner-1" } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/retro" }));

import { AgentConversation } from "@/components/agent/agent-conversation";

/** The first message of a new chat is sent, and Amr is answering. */
async function firstMessage() {
  render(
    <LiveAnnouncerProvider>
      <AgentConversation />
    </LiveAnnouncerProvider>
  );
  await act(async () => {});
  const box = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(box, { target: { value: "Help me plan the kickoff" } });
  await act(async () => void fireEvent.keyDown(box, { key: "Enter" }));
  expect(useAgentStore.getState().activeMeta?.title).toBe("Help me plan the kickoff");
  return useAgentStore.getState().activeConversationId!;
}
const answerEnds = () => act(async () => useAgentStore.getState().setStreaming(false));
const titleArrives = () => act(async () => h.giveTitle("Kickoff planning help"));
/** What History does as a rename is saved (conversation-list commitRename). */
const rename = (id: string, title: string) =>
  act(async () => {
    h.saved[id] = title;
    useAgentStore.getState().retitleConversation(id, title);
  });
const shown = () => useAgentStore.getState().activeMeta?.title;

beforeEach(() => {
  h.saved = {};
  h.titleAsked = 0;
  useAgentStore.getState().reset();
  if (typeof Element.prototype.scrollTo !== "function") {
    Element.prototype.scrollTo = () => {};
  }
});

describe("the name of a new chat", () => {
  it("becomes the generated title once the first answer is in", async () => {
    const id = await firstMessage();
    await answerEnds();
    await titleArrives();
    expect(h.saved[id]).toBe("Kickoff planning help");
    expect(shown()).toBe("Kickoff planning help");
  });

  it("stays the owner's when they renamed it while Amr was answering", async () => {
    const id = await firstMessage();
    await rename(id, "Q1 kickoff");
    await answerEnds();
    expect(h.titleAsked).toBe(0);
    expect(shown()).toBe("Q1 kickoff");
  });

  it("stays the owner's when they renamed it while the title was on its way", async () => {
    const id = await firstMessage();
    await answerEnds();
    expect(h.titleAsked).toBe(1);
    await rename(id, "Q1 kickoff");
    await titleArrives();
    expect(h.saved[id]).toBe("Q1 kickoff");
    expect(shown()).toBe("Q1 kickoff");
  });

  it("stays the owner's when only the saved thread has it: another tab, or a rename still under way", async () => {
    const id = await firstMessage();
    h.saved[id] = "Q1 kickoff";
    await answerEnds();
    await titleArrives();
    expect(h.saved[id]).toBe("Q1 kickoff");
    // Nor does this tab's header claim a name that wasn't saved.
    expect(shown()).toBe("Help me plan the kickoff");
  });
});
