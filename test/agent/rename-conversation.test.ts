// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * renameConversation (src/lib/agent/persist.ts) over a stand-in for the
 * database's threads: a plain rename always saves, and one that names the title
 * it replaces saves only while the thread still has it.
 */

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], down: false }));

vi.mock("@/lib/auth/supabase-browser", () => ({
  getAuthBrowserClient: () => ({
    from: () => ({
      update: (patch: Record<string, unknown>) => {
        const filters: [string, unknown][] = [];
        const query = {
          eq: (column: string, value: unknown) => (filters.push([column, value]), query),
          select: async () => {
            if (h.down) return { data: null, error: { message: "offline" } };
            const hit = h.rows.filter((r) => filters.every(([c, v]) => r[c] === v));
            hit.forEach((r) => Object.assign(r, patch));
            return { data: hit.map((r) => ({ id: r.id })), error: null };
          },
        };
        return query;
      },
    }),
  }),
}));

import { renameConversation } from "@/lib/agent/persist";

const title = (id: string) => h.rows.find((r) => r.id === id)?.title;

beforeEach(() => {
  h.down = false;
  h.rows = [
    { id: "c1", title: "Help me plan" },
    { id: "c2", title: "Help me plan" },
  ];
});

describe("renameConversation", () => {
  it("saves the owner's name whatever the thread was called", async () => {
    expect(await renameConversation("c1", "  Q1   kickoff ")).toBe(true);
    expect(title("c1")).toBe("Q1 kickoff");
    expect(title("c2")).toBe("Help me plan");
  });

  it("replaces the title it was told about, and nothing given since", async () => {
    expect(await renameConversation("c1", "Kickoff help", "Help me plan")).toBe(true);
    expect(title("c1")).toBe("Kickoff help");
    expect(await renameConversation("c1", "Planning help", "Help me plan")).toBe(false);
    expect(title("c1")).toBe("Kickoff help");
  });

  it("says when it couldn't save", async () => {
    h.down = true;
    expect(await renameConversation("c1", "Q1 kickoff")).toBe(false);
  });
});
