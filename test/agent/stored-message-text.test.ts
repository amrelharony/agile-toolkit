/**
 * The owner's chat, saved (src/lib/agent/persist.ts). A chat is named after
 * its first message, cut to fit; cut through an emoji, the name was one the
 * database refuses, so the chat couldn't be created and nothing in it was
 * ever saved. A message a tool's long answer was cut in had the same end.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/agent/types";

const h = vi.hoisted(() => ({ inserted: [] as { table: string; row: unknown }[] }));
vi.mock("@/lib/auth/supabase-browser", () => ({
  getAuthBrowserClient: () => ({
    from: (table: string) => ({
      insert: async (row: unknown) => {
        h.inserted.push({ table, row });
        return { error: null };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  }),
}));

import { appendMessages, conversationTitle } from "@/lib/agent/persist";
import { jsonbBytes } from "@/lib/utils/json-bytes";

/** JSON.stringify writes half a pair as an escape, which jsonb refuses. */
const HALF = /\\ud[89a-f]/i;

beforeEach(() => {
  h.inserted = [];
});

describe("a chat's name", () => {
  it("is never cut through an emoji", () => {
    const first = `${"a".repeat(56)}🚀 and the rest of it`;
    const title = conversationTitle(first);
    expect(title).toBe(`${"a".repeat(56)}…`);
    expect(JSON.stringify(title)).not.toMatch(HALF);
  });

  it("holds nothing else the database refuses, pasted or cut before it came here", () => {
    expect(conversationTitle("\u0000Read\u0000 this 🚀 log \ud83d")).toBe("Read this 🚀 log");
    expect(conversationTitle("\u0000")).toBe("New conversation");
  });
});

describe("a message too long to save whole", () => {
  it("is saved without half an emoji where it was cut", async () => {
    const answer = `${"b".repeat(7999)}🚀${"c".repeat(260_000)}`;
    const message: ChatMessage = {
      id: "t1",
      role: "tool",
      content: [{ type: "tool_result", tool_use_id: "u1", content: answer }],
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    await appendMessages("c1", [message]);
    const sent = JSON.stringify(h.inserted);
    expect(sent).toContain(`${"b".repeat(7999)} …[truncated]`);
    expect(sent).not.toMatch(HALF);
  });

  it("is measured as the database measures it, a space after each comma included", async () => {
    // 200 KB as JSON, 300 KB as the jsonb text the limit is on.
    const input = { estimates: Array.from({ length: 100_000 }, () => 5) };
    const message: ChatMessage = {
      id: "a1",
      role: "assistant",
      content: [{ type: "tool_use", id: "u1", name: "bulk_estimate", input }],
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    await appendMessages("c1", [message]);
    const [row] = h.inserted[0].row as { content: unknown }[];
    expect(jsonbBytes(JSON.stringify(row.content))).toBeLessThanOrEqual(262_144);
  });
});
