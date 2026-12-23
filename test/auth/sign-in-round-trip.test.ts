import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * One sign-in through both Supabase clients, the installed libraries and all:
 * the browser starts it and leaves the code verifier in a cookie, Google sends
 * the code to /auth/callback, and the server exchanges the two for a session
 * cookie. Two packages (@supabase/ssr and auth-js) agree on those cookies'
 * names and shape, so an upgrade of either can break sign-in with every
 * mocked test still passing.
 */

const SUPABASE_URL = "https://abcd.supabase.co";
const jar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: ({ name, value }: { name: string; value: string }) =>
      value ? jar.set(name, value) : jar.delete(name),
  }),
}));

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "owner", exp: expiresAt })}.sig`,
  refresh_token: "refresh",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: expiresAt,
  user: { id: "owner", aud: "authenticated", email: "owner@example.test" },
};

const network = vi.fn<typeof fetch>(async () => Response.json(session));

beforeEach(() => {
  jar.clear();
  network.mockClear();
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubGlobal("fetch", network);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("a sign-in the browser starts ends as a session cookie the server set", async () => {
  const { getAuthBrowserClient } = await import("@/lib/auth/supabase-browser");
  const browser = getAuthBrowserClient()!;
  const { data: start } = await browser.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: "https://site.test/auth/callback?next=%2F", skipBrowserRedirect: true },
  });
  await browser.auth.stopAutoRefresh();
  const asked = new URL(start.url!).searchParams;
  // The site's own address comes back as it was sent: Supabase only allows the listed one.
  expect(asked.get("redirect_to")).toBe("https://site.test/auth/callback?next=%2F");
  expect(asked.get("code_challenge_method")).toBe("s256");

  // The browser sends its cookies along with Google's code.
  for (const part of document.cookie.split("; ")) {
    const [name, ...value] = part.split("=");
    jar.set(name, decodeURIComponent(value.join("=")));
  }
  vi.stubGlobal("window", undefined);
  const { getAuthServerClient } = await import("@/lib/auth/supabase-server");
  const server = getAuthServerClient()!;
  const { data, error } = await server.auth.exchangeCodeForSession("google-code");
  expect(error).toBeNull();
  expect(data.user?.id).toBe("owner");

  const [url, init] = network.mock.calls.find(([u]) => String(u).includes("grant_type=pkce"))!;
  expect(String(url)).toContain(`${SUPABASE_URL}/auth/v1/token`);
  const sent = JSON.parse(String(init!.body)) as { auth_code: string; code_verifier: string };
  expect(sent.auth_code).toBe("google-code");
  expect(createHash("sha256").update(sent.code_verifier).digest("base64url")).toBe(
    asked.get("code_challenge")
  );

  // The session is in a cookie, and the verifier can't be used twice.
  const names = Array.from(jar.keys());
  expect(names.some((n) => /^sb-abcd-auth-token(\.0)?$/.test(n))).toBe(true);
  expect(names).not.toContain("sb-abcd-auth-token-code-verifier");

  // The next request reads the session back from it.
  const { data: next } = await getAuthServerClient()!.auth.getSession();
  expect(next.session?.user.id).toBe("owner");
});
