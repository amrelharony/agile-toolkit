import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Inviting a squad again after its invite ran out. The unique index of
 * migration 0011 counts every row that isn't revoked, expired ones too, while
 * the owner's list and the guest lookups leave expired rows out. The table
 * below enforces that index; the route and the dialog are the real ones.
 */

const OWNER = "00000000-0000-4000-8000-000000000001";
const SQUAD = "00000000-0000-4000-8000-0000000000aa";
const SARA = "00000000-0000-4000-8000-0000000000b1";
const DAY = 86_400_000;

type Row = Record<string, unknown> & { id: string; revoked_at: string | null };

const h = vi.hoisted(() => ({
  invites: [] as Array<Record<string, unknown> & { id: string; revoked_at: string | null }>,
  nextId: 1,
  toasts: [] as string[],
}));

vi.mock("@/lib/utils/toast", () => ({
  toast: {
    success: (m: string) => h.toasts.push(m),
    info: (m: string) => h.toasts.push(m),
    error: (m: string) => h.toasts.push(m),
  },
}));

const slot = (r: Record<string, unknown>) =>
  [r.squad_id, r.tool_id, r.entity_id, r.profile_id ?? "anyone"].join("|");

function table(name: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let write: Partial<Row> | null = null;
  let inserted: { data: Row | null; error: { code: string } | null } | null = null;
  const run = () => {
    if (inserted) return inserted;
    if (name === "squads") return { data: [{ id: SQUAD }], error: null };
    if (name === "squad_profiles") {
      return { data: [{ id: SARA, display_name: "Sara", color: "#ff0000" }], error: null };
    }
    const rows = (h.invites as Row[]).filter((r) => filters.every((f) => f(r)));
    if (write) for (const r of rows) Object.assign(r, write);
    return { data: rows, error: null };
  };
  const one = async () => {
    const { data, error } = run();
    return { data: Array.isArray(data) ? (data[0] ?? null) : data, error };
  };
  const filter = (f: (r: Row) => boolean) => {
    filters.push(f);
    return b;
  };
  const b = {
    select: () => b,
    order: () => b,
    in: () => b,
    eq: (col: string, v: unknown) => filter((r) => r[col] === v),
    is: (col: string, v: unknown) => filter((r) => r[col] === v),
    lte: (col: string, v: string) =>
      filter((r) => typeof r[col] === "string" && (r[col] as string) <= v),
    // The list's `expires_at.is.null,expires_at.gt.<now>`.
    or: (expr: string) => {
      const now = expr.split("expires_at.gt.")[1];
      return filter((r) => r.expires_at === null || (r.expires_at as string) > now);
    },
    update: (patch: Partial<Row>) => {
      write = patch;
      return b;
    },
    insert: (raw: Record<string, unknown>) => {
      if (name !== "session_invites") {
        inserted = { data: null, error: null };
        return b;
      }
      const row: Row = {
        ...raw,
        id: `00000000-0000-4000-9000-${String(h.nextId++).padStart(12, "0")}`,
        created_at: new Date().toISOString(),
        revoked_at: null,
      };
      const taken = (h.invites as Row[]).some((r) => !r.revoked_at && slot(r) === slot(row));
      inserted = taken ? { data: null, error: { code: "23505" } } : { data: row, error: null };
      if (!taken) h.invites.push(row);
      return b;
    },
    single: one,
    maybeSingle: one,
    then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
  };
  return b;
}

vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => ({ user: { id: OWNER }, supabase: { from: table } }),
}));

import { GET, POST } from "@/app/api/sessions/route";
import { SessionShareContent } from "@/components/collab/session-share-modal";

const send = async (extra: Record<string, unknown> = {}) => {
  const res = await POST(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        squadId: SQUAD,
        toolId: "kudos",
        entityId: "workspace",
        role: "editor",
        ...extra,
      }),
    }) as never
  );
  return (await res.json()) as { existed: boolean; invite: { id: string; expiresAt: string } };
};

/** The stored invite, as it stands `days` after it was made. */
const age = (days: number) => {
  for (const r of h.invites) {
    r.created_at = new Date(Date.parse(r.created_at as string) - days * DAY).toISOString();
    if (r.expires_at) {
      r.expires_at = new Date(Date.parse(r.expires_at as string) - days * DAY).toISOString();
    }
  }
};

beforeEach(() => {
  h.invites = [];
  h.nextId = 1;
  h.toasts = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/sessions after an invite expired", () => {
  it("makes a fresh invite and retires the expired one", async () => {
    const first = await send({ ttlDays: 7 });
    age(8);
    const second = await send();
    expect(second.existed).toBe(false);
    expect(second.invite.id).not.toBe(first.invite.id);
    expect(second.invite.expiresAt).toBeNull();
    expect(h.invites.map((r) => r.revoked_at === null)).toEqual([false, true]);
  });

  it("does the same for an invite pinned to one person", async () => {
    await send({ ttlDays: 1, profileId: SARA });
    age(2);
    const again = await send({ ttlDays: 1, profileId: SARA });
    expect(again.existed).toBe(false);
    expect(h.invites.filter((r) => r.revoked_at === null)).toHaveLength(1);
  });

  it("still answers a repeat of a live invite with that invite", async () => {
    const first = await send({ ttlDays: 7 });
    const never = await send();
    expect(never).toMatchObject({ existed: true, invite: { id: first.invite.id } });
    expect(h.invites).toHaveLength(1);
    expect(h.invites[0].revoked_at).toBeNull();
  });
});

describe("Invite squad, eight days after a 7-day invite", () => {
  const wire = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/squads") {
          return Response.json({ squads: [{ id: SQUAD, name: "Payments", profileCount: 1 }] });
        }
        if (url.endsWith("/profiles")) return Response.json({ profiles: [] });
        const req = new Request(`http://localhost${url}`, init) as never;
        return init?.method === "POST" ? POST(req) : GET(req);
      })
    );

  it("lists the new invite instead of saying it already exists", async () => {
    wire();
    await send({ ttlDays: 7 });
    age(8);
    render(<SessionShareContent toolId="kudos" entityId="workspace" />);
    expect(await screen.findByText("Active invites (0)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));
    expect(await screen.findByText("Active invites (1)")).toBeInTheDocument();
    expect(h.toasts).toEqual(["Invite created"]);
  });

  it("says how to change an invite that is still live", async () => {
    wire();
    await send({ ttlDays: 7 });
    render(<SessionShareContent toolId="kudos" entityId="workspace" />);
    fireEvent.click(await screen.findByRole("button", { name: "Send invite" }));
    await waitFor(() =>
      expect(h.toasts).toEqual([
        "This invite already exists. To change its role or expiry, revoke it first.",
      ])
    );
  });
});
