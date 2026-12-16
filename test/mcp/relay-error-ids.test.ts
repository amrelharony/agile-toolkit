// @vitest-environment node
/**
 * The stdio relay (mcp-server/src/index.ts) answers a refused request under
 * the request's own id (SYS-07).
 *
 * The route answers every refusal (401 on a missing, revoked or expired PAT,
 * 413, 400, 429) with a JSON-RPC envelope carrying `id: null`, because it
 * often decides before it has read the body. The relay used to pass that
 * envelope on as it was, so the client got a reply it could match to no
 * request and waited for good. The relay forwards one request at a time and
 * knows its id, so it must answer under that id.
 *
 * The relay is a script with no exports and is not part of any tsconfig the
 * tests compile, so the test transpiles the real source and runs it in a vm
 * with a stand-in `process` (stdin, stdout, stderr). Its `fetch` hands the
 * relay's exact request to the real POST handler of /api/mcp, so the refusals
 * are the route's own; only verifyBearer (the Supabase PAT lookup) is doubled.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { EventEmitter } from "node:events";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/mcp/pat", () => ({ verifyBearer: vi.fn() }));

import { POST } from "@/app/api/mcp/route";
import { verifyBearer } from "@/lib/mcp/pat";
import { registry } from "@/lib/actions/registry";
import { __resetRateLimit } from "@/lib/mcp/rate-limit";

const mockVerify = vi.mocked(verifyBearer);

const RELAY_JS = ts.transpileModule(
  readFileSync(join(process.cwd(), "mcp-server", "src", "index.ts"), "utf8").replace(
    /^#!.*\r?\n/,
    ""
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText;

const BASE_URL = "https://agile.test";
const READ_ID = "__relaytest.read_thing";
const INTENT_ID = "intent.__relaytest_compose";

interface Rpc {
  jsonrpc: "2.0";
  id?: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: { httpStatus?: number; retryAfter?: string } };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** The route itself, behind the relay's fetch. The relay's abort signal stays
 *  behind: it comes from the vm's realm, which `Request` would refuse. */
const toRoute: FetchLike = async (url, init) =>
  POST(new Request(url, { method: init.method, headers: init.headers, body: init.body }) as never);

/** Starts the real relay; `send` writes lines to its stdin. */
function startRelay(fetchImpl: FetchLike = toRoute) {
  const out: Rpc[] = [];
  const err: string[] = [];
  const stdin = Object.assign(new EventEmitter(), { setEncoding() {} });
  const proc = Object.assign(new EventEmitter(), {
    stdin,
    env: { AGILE_TOOLKIT_PAT: "pat_relaytest", AGILE_TOOLKIT_URL: BASE_URL },
    stdout: { write: (s: string) => out.push(JSON.parse(s) as Rpc) },
    stderr: { write: (s: string) => err.push(String(s).trim()) },
    exit: (code: number) => {
      throw new Error(`relay exited ${code}`);
    },
  });
  vm.runInNewContext(RELAY_JS, {
    exports: {},
    process: proc,
    fetch: fetchImpl,
    URL,
    setTimeout,
    clearTimeout,
    AbortController,
  });
  const send = (msgs: object[]) =>
    stdin.emit("data", msgs.map((m) => JSON.stringify(m) + "\n").join(""));
  return { out, err, send };
}

/** Waits until `done` holds, then one more beat so a stray extra line shows. */
async function settle(done: () => boolean, ms = 3000) {
  const t0 = Date.now();
  while (!done() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 30));
}

const call = (id: number | string | null, name: string) => ({
  jsonrpc: "2.0" as const,
  id,
  method: "tools/call",
  params: { name, arguments: {} },
});
const initialized = { jsonrpc: "2.0" as const, method: "notifications/initialized" };

beforeEach(() => {
  __resetRateLimit();
  mockVerify.mockResolvedValue({
    userId: "u1",
    tokenId: "tok-relaytest",
    squadProfileIds: [],
    accessLevel: "full",
  });
  registry.register({
    id: READ_ID,
    toolId: "__relaytest",
    name: "read_thing",
    category: "read",
    description: "read",
    paramsSchema: z.object({}),
    handler: async () => ({ ok: true }),
  });
  registry.register({
    id: INTENT_ID,
    toolId: "intent",
    name: "compose",
    category: "intent",
    description: "intent",
    paramsSchema: z.object({}),
    handler: async () => ({ done: true }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  registry.unregister(READ_ID);
  registry.unregister(INTENT_ID);
  mockVerify.mockReset();
});

describe("MCP relay: a refused request settles under its own id", () => {
  it("answers every request under its own id when the PAT no longer verifies (401), and says what to do", async () => {
    mockVerify.mockResolvedValue(null);
    const r = startRelay();
    r.send([
      { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
      { jsonrpc: "2.0", id: "abc", method: "tools/list" },
      call(0, READ_ID),
      initialized,
    ]);
    await settle(() => r.out.length >= 3);

    expect(r.out).toHaveLength(3);
    expect(r.out.map((m) => m.id).sort()).toEqual([0, 1, "abc"].sort());
    for (const m of r.out) {
      // The route's own code survives; the message names the fix.
      expect(m.error?.code).toBe(-32001);
      expect(m.error?.message).toContain("HTTP 401: Invalid or revoked PAT.");
      expect(m.error?.message).toContain(`${BASE_URL}/settings/access-tokens`);
      expect(m.error?.message).toContain("AGILE_TOOLKIT_PAT");
      expect(m.error?.data).toEqual({ httpStatus: 401 });
    }
    // Each failure leaves a line in the developer console, and none of them
    // carries the token.
    expect(r.err.filter((l) => /refused: HTTP 401/.test(l))).toHaveLength(3);
    expect(r.err.join("\n")).toMatch(/notification notifications\/initialized got HTTP 401/);
    expect(r.err.join("\n")).not.toContain("pat_relaytest");
  });

  it("answers the rate-limited call (429) under its own id, with when to try again", async () => {
    // Date only, so the intent bucket gets no refill between the bursts.
    vi.useFakeTimers({ toFake: ["Date"] });
    const r = startRelay();
    r.send(Array.from({ length: 29 }, (_, i) => call(1000 + i, INTENT_ID)));
    await settle(() => r.out.length >= 29);
    expect(r.out).toHaveLength(29);
    r.out.length = 0;

    // One intent is left in the minute: 17 gets it, 18 is refused.
    r.send([call(17, INTENT_ID)]);
    await settle(() => r.out.length >= 1);
    r.send([call(18, INTENT_ID)]);
    await settle(() => r.out.length >= 2);

    expect(r.out.map((m) => m.id).sort()).toEqual([17, 18]);
    expect(r.out.find((m) => m.id === 17)?.error).toBeUndefined();
    const busy = r.out.find((m) => m.id === 18)?.error;
    expect(busy?.code).toBe(-32002);
    expect(busy?.message).toMatch(/^HTTP 429: Rate limit exceeded/);
    expect(busy?.message).toMatch(/Try again in 60 seconds\.$/);
    expect(busy?.data).toEqual({ httpStatus: 429, retryAfter: "60" });
  });

  it("keeps an explicit id:null request answered under id:null", async () => {
    mockVerify.mockResolvedValue(null);
    const r = startRelay();
    r.send([{ jsonrpc: "2.0", id: null, method: "tools/list" }]);
    await settle(() => r.out.length >= 1);
    expect(r.out).toHaveLength(1);
    expect(r.out[0].id).toBeNull();
    expect(r.out[0].error?.code).toBe(-32001);
  });

  it("answers a refusal whose body is not JSON-RPC under its own id, with the body's start", async () => {
    const r = startRelay(async () => new Response("<html>Bad gateway</html>", { status: 502 }));
    r.send([call(7, READ_ID)]);
    await settle(() => r.out.length >= 1);
    expect(r.out).toEqual([
      {
        jsonrpc: "2.0",
        id: 7,
        error: {
          code: -32000,
          message: "HTTP 502: <html>Bad gateway</html>",
          data: { httpStatus: 502 },
        },
      },
    ]);
  });

  it("still relays a successful reply untouched", async () => {
    const r = startRelay();
    r.send([call(5, READ_ID), initialized]);
    await settle(() => r.out.length >= 1);
    expect(r.out).toHaveLength(1);
    expect(r.out[0].id).toBe(5);
    expect(r.out[0].error).toBeUndefined();
    expect(r.err).toEqual([]);
  });
});
