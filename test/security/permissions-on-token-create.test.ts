import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  prepare: vi.fn(() => "test-value"),
  insert: vi.fn(),
  error: null as null | { code: string },
}));

vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => ({
    user: { id: "first-account" },
    supabase: { from: () => ({ insert: h.insert }) },
  }),
}));

vi.mock("@/lib/mcp/pat", () => ({
  generateRawToken: h.prepare,
  generateSalt: () => "fixture",
  hashTokenWithSalt: () => "fixture",
  prefixOf: () => "fixture",
}));

import { POST } from "@/app/api/access-tokens/route";

const profile = "20000000-0000-4000-8000-000000000011";
const create = (options: Record<string, unknown>) =>
  POST({
    json: async () => ({ name: "Reports", ...options }),
  } as Parameters<typeof POST>[0]);

beforeEach(() => {
  vi.clearAllMocks();
  h.error = null;
  h.insert.mockImplementation(() => ({
    select: () => ({
      single: async () => ({ data: { name: "Reports" }, error: h.error }),
    }),
  }));
});

describe("Access restrictions on a new personal token", () => {
  it.each([
    { scope: "not a list" },
    { scope: null },
    { scope: [null] },
    { scope: [""] },
    { scope: [profile, "invalid"] },
  ])("rejects malformed profile selections before creating a token ($scope)", async ({ scope }) => {
    const res = await create({ squadProfileIds: scope });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_squad_scope" });
    expect(h.prepare).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it.each(["readonly", "", null, false])(
    "does not default an invalid level to full access (%s)",
    async (accessLevel) => {
      const res = await create({ accessLevel });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_access_level" });
      expect(h.prepare).not.toHaveBeenCalled();
    }
  );

  it("keeps the selected profile and operation limit and prevents caching the response", async () => {
    const res = await create({ accessLevel: "read", squadProfileIds: [" " + profile + " "] });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(h.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "first-account",
        access_level: "read",
        squad_profile_ids: [profile],
      })
    );
  });

  it("keeps the existing contract for callers omitting optional restrictions", async () => {
    expect((await create({})).status).toBe(200);
    expect(h.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        access_level: "full",
        squad_profile_ids: [],
      })
    );
  });

  it("does not retry a rejected scope with a broader grant", async () => {
    h.error = { code: "42501" };
    const res = await create({ squadProfileIds: [profile] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_squad_scope" });
    expect(h.insert).toHaveBeenCalledTimes(1);
  });
});
