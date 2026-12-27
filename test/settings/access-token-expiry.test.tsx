import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * A token stops working 90 days after it is made. The page says so when one
 * is made, and marks the ones that already have, which otherwise look exactly
 * like working ones while the agent gets a 401.
 */

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({
    status: "authenticated",
    user: { id: "owner-1", email: "owner@example.com" } as AuthContextValue["user"],
  }),
}));

import { AccessTokensClient } from "@/app/settings/access-tokens/access-tokens-client";
import { formatDate } from "@/lib/utils/formatters";

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const shown = (iso: string) => new Date(iso).toLocaleDateString();

const token = (name: string, expires_at: string | null, revoked_at: string | null = null) => ({
  id: name,
  name,
  prefix: "atk_abcd",
  created_at: inDays(-100),
  last_used_at: null,
  expires_at,
  revoked_at,
  access_level: "full",
});

const row = async (name: string) => (await screen.findByText(name)).closest("li")!;

let tokens: ReturnType<typeof token>[];

beforeEach(() => {
  tokens = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json({ token: token("New one", inDays(90)), rawToken: "atk_abcd1234" })
        : Response.json({ tokens })
    )
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Access tokens that run out", () => {
  it("marks an expired token and keeps its Revoke button", async () => {
    const past = inDays(-10);
    tokens = [token("Claude Desktop", past)];
    render(<AccessTokensClient />);
    const li = await row("Claude Desktop");
    expect(li).toHaveTextContent(/Claude Desktopexpired/);
    expect(li).toHaveTextContent(`expired ${shown(past)}`);
    expect(screen.getByRole("button", { name: "Revoke Claude Desktop" })).toBeInTheDocument();
  });

  it("says when a working token will expire, and nothing for one that never does", async () => {
    const soon = inDays(50);
    tokens = [token("Claude Code", soon), token("Old forever", null)];
    render(<AccessTokensClient />);
    const li = await row("Claude Code");
    expect(li).toHaveTextContent(`expires ${shown(soon)}`);
    expect(li).not.toHaveTextContent("expired");
    expect(await row("Old forever")).not.toHaveTextContent("expire");
  });

  it("says only revoked for a token that is both", async () => {
    tokens = [token("Gone", inDays(-10), inDays(-20))];
    render(<AccessTokensClient />);
    const li = await row("Gone");
    expect(li).toHaveTextContent("revoked");
    expect(li).not.toHaveTextContent("expired");
  });

  it("tells you about the 90 days before and after you make one", async () => {
    render(<AccessTokensClient />);
    expect(screen.getByText("A token works for 90 days, then it expires.")).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText("Token name"), { target: { value: "New one" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    const panel = (await screen.findByText(/Token created/)).closest("section")!;
    expect(panel).toHaveTextContent(`It expires on ${formatDate(inDays(90))}.`);
  });
});
