// @vitest-environment node
/**
 * A story's own tool: what the portal may send, what a page shows, the owner
 * route, and the read that hides it before migration 0033 runs. A quiz stored
 * by an older portal is never read, written or shown.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  auth: null as Response | null,
  row: { try_tool: null } as { try_tool: unknown; quiz?: unknown } | null,
  error: null as { message: string; code?: string } | null,
  selects: [] as string[],
  updates: [] as unknown[],
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => h.revalidated.push(path) }));
vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => {
    if (h.auth) throw h.auth;
    return { user: { id: "owner" }, supabase: {} };
  },
}));
vi.mock("@/lib/squads/server", () => ({
  getSquadAdminClient: () => ({
    from: (table: string) => {
      expect(table).toBe("comic_stories");
      const chain: Record<string, unknown> = {
        select: (columns: string) => {
          h.selects.push(columns);
          return chain;
        },
        update: (value: unknown) => {
          h.updates.push(value);
          return chain;
        },
        eq: () => chain,
        lte: () => chain,
        abortSignal: () => chain,
        maybeSingle: async () => ({ data: h.error ? null : h.row, error: h.error }),
      };
      return chain;
    },
  }),
}));

import { GET, PUT } from "@/app/api/comics/stories/[ep]/extras/route";
import { checkExtras, pickableTool } from "@/lib/comics/extras";
import { getStoryExtras } from "@/lib/comics/store";
import { toolForStory } from "@/lib/comics/try-tool";

/** A quiz an older portal saved: still in its column, never read again. */
const Q = { question: "What comes first?", options: ["All of it", "One job"], answer: 1 };

function req(method: string, body?: unknown) {
  return new NextRequest("https://agile.test/api/comics/stories/30/extras", {
    method,
    headers: {
      host: "agile.test",
      origin: "https://agile.test",
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  h.auth = null;
  h.row = { try_tool: null };
  h.error = null;
  h.selects = [];
  h.updates = [];
  h.revalidated = [];
});

describe("a story's own tool", () => {
  it("is a main tool only", () => {
    expect(pickableTool("retro")?.id).toBe("retro");
    expect(pickableTool("ai-red-team")).toBeNull(); // on the More tools shelf
    expect(pickableTool("squad-session")).toBeNull(); // for VIPs
    expect(pickableTool("comics")).toBeNull(); // reading
    expect(pickableTool("nope")).toBeNull();
  });

  it("wins over the theme's, and falls back to it", () => {
    expect(toolForStory("retro", ["T10"])?.id).toBe("retro");
    expect(toolForStory(null, ["T10"])?.id).toBe("decision-log");
    expect(toolForStory("ai-red-team", ["T10"])?.id).toBe("decision-log");
  });
});

describe("what the portal may send", () => {
  it("clears the tool with null, and refuses one that isn't a main tool", () => {
    expect(checkExtras({ tryTool: null })).toEqual({ ok: true, extras: { tryTool: null } });
    expect(checkExtras({ tryTool: "kudos" })).toEqual({ ok: true, extras: { tryTool: "kudos" } });
    expect(checkExtras({ tryTool: "ai-red-team" })).toEqual({ ok: false, field: "tryTool" });
    expect(checkExtras({ tryTool: 7 })).toEqual({ ok: false, field: "tryTool" });
  });

  it("ignores a quiz, whole or broken, from a tab still on the older portal", () => {
    expect(checkExtras({ quiz: [Q], tryTool: "kudos" })).toEqual({
      ok: true,
      extras: { tryTool: "kudos" },
    });
    expect(checkExtras({ quiz: [{ ...Q, answer: 5 }] })).toEqual({
      ok: true,
      extras: { tryTool: null },
    });
  });
});

describe("the extras route", () => {
  it("refuses anyone but the owner", async () => {
    h.auth = Response.json({ error: "forbidden" }, { status: 403 });
    expect((await GET(req("GET"), { params: { ep: "30" } })).status).toBe(403);
    expect((await PUT(req("PUT", { tryTool: null }), { params: { ep: "30" } })).status).toBe(403);
    expect(h.updates).toEqual([]);
  });

  it("reads the tool alone, never the stored quiz", async () => {
    h.row = { try_tool: "kudos", quiz: [Q] };
    const res = await GET(req("GET"), { params: { ep: "30" } });
    expect(await res.json()).toEqual({ extras: { tryTool: "kudos" } });
    expect(h.selects).toEqual(["try_tool"]);
  });

  it("saves the tool alone and refreshes the story's pages, leaving its updated_at alone", async () => {
    h.row = { try_tool: "kudos" };
    const res = await PUT(req("PUT", { quiz: [Q], tryTool: "kudos" }), { params: { ep: "30" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ extras: { tryTool: "kudos" } });
    // The quiz column keeps whatever an older portal stored there.
    expect(h.updates).toEqual([{ try_tool: "kudos" }]);
    expect(h.selects).toEqual(["try_tool"]);
    expect(h.revalidated).toContain("/comics/ep/30");
  });

  it("answers a value the database refused as bad input, not as a missing migration", async () => {
    h.error = { message: "violates check constraint", code: "23514" };
    const res = await PUT(req("PUT", { tryTool: "kudos" }), { params: { ep: "30" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input", field: "tryTool" });
  });

  it("hands the portal no tool that's since been shelved", async () => {
    h.row = { try_tool: "ai-red-team" };
    const res = await GET(req("GET"), { params: { ep: "30" } });
    expect(await res.json()).toEqual({ extras: { tryTool: null } });
  });

  it("names what it refused", async () => {
    const res = await PUT(req("PUT", { tryTool: "ai-red-team" }), { params: { ep: "30" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input", field: "tryTool" });
    expect(h.updates).toEqual([]);
  });

  it("says the column isn't there yet, before migration 0033 runs", async () => {
    h.error = { message: "column comic_stories.try_tool does not exist" };
    const res = await GET(req("GET"), { params: { ep: "30" } });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "extras_unavailable" });
  });
});

describe("the page's read", () => {
  it("shows a main tool, and never the stored quiz", async () => {
    h.row = { try_tool: "kudos", quiz: [Q] };
    expect(await getStoryExtras(30)).toEqual({ tryTool: "kudos" });
    expect(h.selects).toEqual(["try_tool"]);
  });

  it("drops a tool that's since been shelved or removed", async () => {
    h.row = { try_tool: "ai-red-team" };
    expect(await getStoryExtras(30)).toEqual({ tryTool: null });
  });

  it("is none at all when the read fails, so the story page still works", async () => {
    h.error = { message: "column comic_stories.try_tool does not exist" };
    expect(await getStoryExtras(30)).toEqual({ tryTool: null });
  });
});
