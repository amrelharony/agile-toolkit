/**
 * A kudos that points at something gone: a reply to a card taken off the
 * wall, or to one for someone since removed from the squad. The database
 * refuses the row over that id (checked on Postgres: 23503 and 42501), so
 * the card never came up under the header's Recent kudos.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const SARA = "44444444-4444-4444-8444-444444444444";
const LEFT = "55555555-5555-4555-8555-555555555555";
const h = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), tries: 0 }));

/** The table's two rules on ids, in the order Postgres comes to them. */
function refusalOf(row: Row) {
  if (row.to_profile_id && row.to_profile_id !== SARA) {
    return {
      code: "42501",
      message: 'new row violates row-level security policy for table "kudos"',
    };
  }
  if (row.reply_to && !h.rows.has(row.reply_to as string)) {
    return { code: "23503", message: 'violates foreign key constraint "kudos_reply_to_fkey"' };
  }
  return null;
}

vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => ({
    user: { id: "owner-1" },
    supabase: {
      from: () => ({
        upsert: async (row: Row) => {
          h.tries += 1;
          const error = refusalOf(row);
          if (!error) h.rows.set(row.id as string, { ...row });
          return { error };
        },
      }),
    },
  }),
}));

import { POST } from "@/app/api/kudos/route";

const send = (over: Row) =>
  POST(
    new Request("http://localhost/api/kudos", {
      method: "POST",
      body: JSON.stringify({
        id: "kud_reply",
        theme: "open-thank-you",
        toName: "Sara",
        fromName: "Mia",
        message: "Thanks to you too",
        sentAt: "2026-12-01T09:00:00.000Z",
        ...over,
      }),
    }) as never
  );

beforeEach(() => {
  h.rows.clear();
  h.tries = 0;
});

describe("the owner's kudos", () => {
  it("keep the card and the person they name", async () => {
    await send({ id: "kud_card", toProfileId: SARA });
    expect((await send({ toProfileId: SARA, replyTo: "kud_card" })).status).toBe(200);
    expect(h.rows.get("kud_reply")).toMatchObject({ to_profile_id: SARA, reply_to: "kud_card" });
    expect(h.tries).toBe(2);
  });

  it("are saved when the card they answer is gone", async () => {
    expect((await send({ toProfileId: SARA, replyTo: "kud_gone" })).status).toBe(200);
    expect(h.rows.get("kud_reply")).toMatchObject({ to_profile_id: SARA, reply_to: null });
  });

  it("are saved when the person has left, and still answer their card", async () => {
    await send({ id: "kud_card" });
    expect((await send({ toProfileId: LEFT, replyTo: "kud_card" })).status).toBe(200);
    expect(h.rows.get("kud_reply")).toMatchObject({
      to_name: "Sara",
      to_profile_id: null,
      reply_to: "kud_card",
    });
  });

  it("are saved when both are gone", async () => {
    expect((await send({ toProfileId: LEFT, replyTo: "kud_gone" })).status).toBe(200);
    expect(h.rows.get("kud_reply")).toMatchObject({ to_profile_id: null, reply_to: null });
  });
});
