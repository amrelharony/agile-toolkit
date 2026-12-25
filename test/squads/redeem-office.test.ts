// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/**
 * POST /api/guest/redeem from one office. Everyone there shares one public
 * address, so the hourly cap per address and code must let a whole team in,
 * and still stop a leaked code from being turned into endless profiles.
 */

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({ names: new Set<string>() }));

vi.mock("@/lib/auth/guest-session", () => ({ setGuestSessionCookie: vi.fn() }));
vi.mock("@/lib/squads/server", async () => ({
  ...(await vi.importActual<typeof import("@/lib/squads/validate")>("@/lib/squads/validate")),
  isValidColor: () => true,
  getSquadAdminClient: () => ({}),
  findActiveSquadByCode: async () => ({ id: "squad-1", name: "Payments" }),
  createSquadProfile: async ({ displayName }: { displayName: string }) => {
    if (h.names.has(displayName)) return { row: null, cookieSecret: null, error: "name_taken" };
    h.names.add(displayName);
    return {
      row: { id: displayName, display_name: displayName, color: "#ff0000", avatar_seed: "x" },
      cookieSecret: "secret",
      error: null,
    };
  },
}));

import { POST } from "@/app/api/guest/redeem/route";
import { GUEST_REDEEM_LIMIT } from "@/app/api/guest/_rate-limit";

const join = async (displayName: string, ip: string) =>
  (
    await POST(
      new Request("http://localhost/api/guest/redeem", {
        method: "POST",
        headers: { "x-real-ip": ip },
        body: JSON.stringify({ code: "abcdEFGH", displayName, color: "#ff0000" }),
      }) as never
    )
  ).status;

describe("joining a squad from one office", () => {
  it("lets a team of forty in within the hour, taken names included", async () => {
    vi.useFakeTimers();
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 40; i++) {
        statuses.push(await join(`Person ${i}`, "203.0.113.7"));
        vi.advanceTimersByTime(2_000);
      }
      expect(statuses).toEqual(Array(40).fill(200));
      expect(await join("Person 3", "203.0.113.7")).toBe(409);
      expect(await join("Person 3 K", "203.0.113.7")).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still refuses one address that keeps making profiles, until the hour is over", async () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < GUEST_REDEEM_LIMIT; i++) {
        expect(await join(`Bot ${i}`, "198.51.100.9")).toBe(200);
        vi.advanceTimersByTime(2_000);
      }
      expect(await join("Bot more", "198.51.100.9")).toBe(429);
      expect(await join("Someone else", "198.51.100.10")).toBe(200);
      vi.advanceTimersByTime(60 * 60_000);
      expect(await join("Next hour", "198.51.100.9")).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
