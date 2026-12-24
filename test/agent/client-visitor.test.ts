/**
 * The agent client's visitor path (visitor AI): sendUserMessage with
 * profile "visitor", against a scripted visitor route.
 *
 *  - Every request is a POST to VISITOR_AI_PATH with no cookies, carrying only
 *    the conversation (no system message), the turn's tools and the page's
 *    tool id; the route owns the model, the prompt and the limits.
 *  - No GET probe of /api/agent/stream, and nothing touches Supabase: the
 *    owner's persistence is mocked and must never be called.
 *  - The allowance headers are read on every response; a "no more AI for now"
 *    refusal sets visitorFallback, a busy or failing AI service only errors.
 *  - Every change asks first (autoApprove is ignored), only the tools offered
 *    with the request may run, tool results are cut, the history is trimmed,
 *    and a turn stops after VISITOR_LIMITS.maxToolRounds requests.
 *  - A call runs only when the next request can carry it back; the others
 *    leave the history unrun, so they are never offered through it either.
 *  - While the browser has a visitor live room open, in this tab or another,
 *    no tools are sent and no call runs, not even one offered or approved
 *    just before the room opened.
 *  - Every body the browser posts is one the route accepts: each is run
 *    through the server's own parseVisitorBody (see afterEach).
 *
 * fetch is stubbed; the real executeToolUse runs a few probe actions.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { z } from "zod";

const h = vi.hoisted(() => ({
  persist: {
    fetchChatUsage: vi.fn(async () => null),
    listConversations: vi.fn(async () => ({ ok: true, data: [] })),
    createConversation: vi.fn(async () => null),
    loadMessages: vi.fn(async () => ({ ok: true, data: [] })),
    appendMessages: vi.fn(async () => {}),
    recordChatUsage: vi.fn(async () => {}),
    deleteConversation: vi.fn(async () => {}),
    renameConversation: vi.fn(async () => {}),
  },
  getAuthBrowserClient: vi.fn(() => null),
  added: [] as string[],
  wiped: 0,
  bigRead: false,
  /** Runs when the zorblax read does. */
  onRead: null as (() => void) | null,
}));

vi.mock("@/lib/agent/persist", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agent/persist")>()),
  ...h.persist,
}));
vi.mock("@/lib/auth/supabase-browser", () => ({
  getAuthBrowserClient: h.getAuthBrowserClient,
}));

import { registry } from "@/lib/actions/registry";
import { resetRegistryKbIndex } from "@/lib/agent/mascot/kb";
import {
  abortInFlight,
  cutToolResult,
  goOn,
  retryLastTurn,
  sendUserMessage,
  trimVisitorHistory,
} from "@/lib/agent/client";
import {
  LIVE_ROOM_KEY_PREFIX,
  enterLiveVisitorRoom,
  inLiveVisitorRoom,
} from "@/lib/realtime/live-visitor-room";
import { parseVisitorBody } from "@/lib/visitor-ai/request";
import { parseVisitorQuota } from "@/lib/agent/rate-limit";
import { useAgentStore } from "@/lib/agent/store";
import { todayLocalISO } from "@/lib/utils/formatters";
import {
  VISITOR_AI_PATH,
  VISITOR_FALLBACK_CODES,
  VISITOR_HEADERS,
  VISITOR_LIMITS,
  VISITOR_TIME_LIMIT_FINISH,
  type VisitorErrorCode,
  type VisitorRequestBody,
} from "@/lib/visitor-ai/contract";
import { timeLimitTail } from "@/lib/visitor-ai/time-limit";
import type { ChatMessage } from "@/lib/agent/types";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

registry.register({
  id: "tool.zorblax.read_state",
  toolId: "tool.zorblax",
  name: "read_state",
  category: "read",
  description: "Read the zorblax board and its cards.",
  paramsSchema: z.object({}),
  handler: async () => {
    h.onRead?.();
    return h.bigRead ? "x".repeat(20_000) : { cards: h.added };
  },
});
registry.register({
  id: "tool.zorblax.add_card",
  toolId: "tool.zorblax",
  name: "add_card",
  category: "write",
  // Runs unasked for the owner; a visitor is asked anyway.
  requiresConfirmation: false,
  description: "Add a card to the zorblax board.",
  paramsSchema: z.object({ text: z.string() }),
  handler: async ({ text }: { text: string }) => {
    h.added.push(text);
    return { added: text };
  },
});
registry.register({
  id: "tool.flimflam.break_it",
  toolId: "tool.flimflam",
  name: "break_it",
  category: "read",
  description: "Check the flimflam board for breakage.",
  paramsSchema: z.object({}),
  handler: async () => {
    throw new Error("the flimflam board is broken");
  },
});
// A known action, open to visitors, that the zorblax requests below never offer.
registry.register({
  id: "tool.quuxly.wipe_vault",
  toolId: "tool.quuxly",
  name: "wipe_vault",
  category: "read",
  description: "Erase every gizmo in the quuxly vault.",
  paramsSchema: z.object({}),
  handler: async () => {
    h.wiped += 1;
    return { wiped: true };
  },
});
resetRegistryKbIndex();

type Call = { url: string; init?: RequestInit };

const QUOTA_HEADERS = {
  [VISITOR_HEADERS.remaining]: "62",
  [VISITOR_HEADERS.limit]: "100",
  [VISITOR_HEADERS.peak]: "0",
};

function sse(events: unknown[], headers: Record<string, string> = QUOTA_HEADERS): Response {
  const text = events
    .map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`)
    .join("");
  return new Response(text, {
    status: 200,
    headers: { "content-type": "text/event-stream", ...headers },
  });
}

const delta = (d: Record<string, unknown>, finish: string | null = null) => ({
  choices: [{ delta: d, finish_reason: finish }],
});

function textTurn(text: string, headers?: Record<string, string>): Response {
  return sse(
    [delta({ reasoning_content: "hmm" }), delta({ content: text }), delta({}, "stop"), "[DONE]"],
    headers
  );
}

function toolTurn(id: string, name: string, args: Record<string, unknown> = {}): Response {
  return toolsTurn([{ id, name, args }]);
}

/** One round calling several tools, with optional text before the calls. An id of "" sends none. */
function toolsTurn(
  calls: Array<{ id: string; name: string; args?: Record<string, unknown> }>,
  text?: string
): Response {
  return sse([
    ...(text ? [delta({ content: text })] : []),
    delta({
      tool_calls: calls.map((c, index) => ({
        index,
        ...(c.id ? { id: c.id } : {}),
        type: "function",
        function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
      })),
    }),
    delta({}, "tool_calls"),
    "[DONE]",
  ]);
}

function refusal(status: number, error: VisitorErrorCode, headers: Record<string, string> = {}) {
  return Response.json({ error }, { status, headers });
}

let queue: Response[];
let calls: Call[];
/** Bodies posted to the visitor route that the route's own parser refused. */
let refusedBodies: Array<{ error: string; body: unknown }>;
const posts = (): VisitorRequestBody[] =>
  calls
    .filter((c) => c.init?.method === "POST")
    .map((c) => JSON.parse(String(c.init?.body)) as VisitorRequestBody);

const askVisitor = (text: string, toolId: string | null = null) =>
  sendUserMessage(text, { userId: "visitor", profile: "visitor", toolId });

/** Wait for the visitor's confirmation card. */
const confirmation = () =>
  vi.waitFor(() => {
    const p = useAgentStore.getState().pendingToolUse;
    expect(p).not.toBeNull();
    return p as NonNullable<typeof p>;
  });

beforeEach(() => {
  queue = [];
  calls = [];
  refusedBodies = [];
  h.added = [];
  h.wiped = 0;
  h.bigRead = false;
  h.onRead = null;
  Object.values(h.persist).forEach((fn) => fn.mockClear());
  h.getAuthBrowserClient.mockClear();
  useAgentStore.getState().reset();
  useAgentStore.setState({ visitorQuota: null, chatProfile: "owner", autoApprove: false });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url === VISITOR_AI_PATH) {
        const body: unknown = JSON.parse(String(init?.body));
        const parsed = parseVisitorBody(body);
        if (!parsed.ok) refusedBodies.push({ error: parsed.error, body });
      }
      const next = queue.shift();
      if (!next) throw new Error(`unexpected request to ${url}`);
      return next;
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  // What the browser sends, the route takes: never a 400 of the client's own making.
  expect(refusedBodies).toEqual([]);
});

describe("the visitor's requests", () => {
  it("posts to the visitor route with no cookies, no system message and only the allowed fields", async () => {
    queue.push(textTurn("Start with what went well. See [Retro](/retro)."));
    await askVisitor("How do I run a retro?", "retro");

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(VISITOR_AI_PATH);
    expect(calls[0].init?.method).toBe("POST");
    expect(calls[0].init?.credentials).toBe("omit");
    const body = posts()[0];
    expect(Object.keys(body).sort()).toEqual(["context", "messages"]);
    expect(body.messages).toEqual([{ role: "user", content: "How do I run a retro?" }]);
    expect(body.context).toEqual({ toolId: "retro", today: todayLocalISO() });

    const s = useAgentStore.getState();
    expect(s.chatProfile).toBe("visitor");
    expect(s.streaming).toBe(false);
    expect(s.notice).toBeNull();
    const reply = s.messages.at(-1);
    expect(reply?.role).toBe("assistant");
    expect(reply?.content).toEqual([
      { type: "text", text: "Start with what went well. See [Retro](/retro)." },
    ]);
  });

  it("never writes a visitor's chat to a conversation, even when handed one", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_read_state"), textTurn("Your board is empty."));
    await sendUserMessage("read my zorblax board", {
      userId: "visitor",
      profile: "visitor",
      conversationId: "c1",
    });
    expect(posts()).toHaveLength(2);
    expect(h.persist.appendMessages).not.toHaveBeenCalled();
    expect(h.persist.createConversation).not.toHaveBeenCalled();
  });

  it("never probes the owner's route and never touches Supabase or the owner's persistence", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_read_state"), textTurn("Your board is empty."));
    await askVisitor("read my zorblax board");

    expect(calls.map((c) => c.url)).toEqual([VISITOR_AI_PATH, VISITOR_AI_PATH]);
    expect(calls.every((c) => c.init?.method === "POST")).toBe(true);
    expect(calls.some((c) => c.url.includes("/api/agent/stream"))).toBe(false);
    for (const [name, fn] of Object.entries(h.persist)) {
      expect(fn, name).not.toHaveBeenCalled();
    }
    expect(h.getAuthBrowserClient).not.toHaveBeenCalled();
  });

  it("offers the turn's tools and names the page's tool, never a VIP one", async () => {
    queue.push(textTurn("ok"));
    await askVisitor("add a zorblax card saying hi");
    const body = posts()[0];
    expect(body.tools?.map((t) => t.function.name).sort()).toEqual([
      "tool_zorblax_add_card",
      "tool_zorblax_read_state",
    ]);
    expect(body.tools?.length).toBeLessThanOrEqual(VISITOR_LIMITS.maxTools);
    expect(body.context).toEqual({ today: todayLocalISO() });
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("says what day it is for a visitor in %s, and the route believes it", (zone, now, day) =>
    inZone(zone, async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      try {
        queue.push(textTurn("ok"));
        await askVisitor("log a sale for today");
        expect(posts()[0].context).toEqual({ today: day });
        const parsed = parseVisitorBody(posts()[0]);
        expect(parsed.ok && parsed.body.today).toBe(day);
      } finally {
        vi.useRealTimers();
      }
    })
  );

  it("cuts a long message to VISITOR_LIMITS.userChars", async () => {
    queue.push(textTurn("ok"));
    await askVisitor("a".repeat(VISITOR_LIMITS.userChars + 500));
    expect(posts()[0].messages[0]).toEqual({
      role: "user",
      content: "a".repeat(VISITOR_LIMITS.userChars),
    });
  });
});

describe("the visitor's allowance and refusals", () => {
  it("reads the allowance, busy hours included, from every response", async () => {
    const ends = "2026-11-09T10:00:00.000Z";
    queue.push(
      textTurn("hi", {
        [VISITOR_HEADERS.remaining]: "61",
        [VISITOR_HEADERS.limit]: "100",
        [VISITOR_HEADERS.peak]: "1",
        [VISITOR_HEADERS.peakRemaining]: "20",
        [VISITOR_HEADERS.peakLimit]: "25",
        [VISITOR_HEADERS.peakEnds]: ends,
      })
    );
    await askVisitor("What is WSJF?");
    expect(useAgentStore.getState().visitorQuota).toEqual({
      remaining: 61,
      limit: 100,
      peak: true,
      peakRemaining: 20,
      peakLimit: 25,
      peakEndsAt: ends,
      receivedAt: expect.any(Number),
    });
  });

  it.each(Array.from(VISITOR_FALLBACK_CODES))(
    "falls back to the tool finder on %s",
    async (code) => {
      queue.push(
        refusal(code === "disabled" || code === "meter_unavailable" ? 503 : 429, code, {
          [VISITOR_HEADERS.remaining]: "0",
          [VISITOR_HEADERS.limit]: "100",
          [VISITOR_HEADERS.peak]: "0",
        })
      );
      await askVisitor("What is WSJF?");
      const s = useAgentStore.getState();
      expect(s.visitorFallback).toBe(code);
      expect(s.error).toBeTruthy();
      // Said by the read-only footer (or the guide's note): the chat's announcer stays quiet.
      expect(s.notice).toMatchObject({ tone: "error", kind: code, quiet: true });
      expect(s.streaming).toBe(false);
      expect(s.messages.map((m) => m.role)).toEqual(["user"]);
      expect(calls).toHaveLength(1);
    }
  );

  it("reads the allowance on a refusal too", async () => {
    queue.push(
      refusal(429, "visitor_limit", {
        [VISITOR_HEADERS.remaining]: "0",
        [VISITOR_HEADERS.limit]: "100",
        [VISITOR_HEADERS.peak]: "0",
      })
    );
    await askVisitor("What is WSJF?");
    expect(useAgentStore.getState().visitorQuota).toMatchObject({ remaining: 0, limit: 100 });
  });

  it.each([
    [503, "upstream_busy"],
    [502, "upstream_error"],
    [504, "timeout"],
    [429, "slow_down"],
    [400, "bad_request"],
  ] as const)("only shows an error on %i %s", async (status, code) => {
    queue.push(refusal(status, code));
    await askVisitor("What is WSJF?");
    const s = useAgentStore.getState();
    expect(s.visitorFallback).toBeNull();
    expect(s.error).toBeTruthy();
    expect(s.notice).toMatchObject({ tone: "error", kind: code });
    // Nothing else says it: the chat's announcer does.
    expect(s.notice?.quiet).toBeUndefined();
    expect(s.streaming).toBe(false);
  });

  it("shows an error for a refusal without a code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      queue.push(new Response("gateway down", { status: 502 }));
      await askVisitor("What is WSJF?");
      expect(useAgentStore.getState().visitorFallback).toBeNull();
      expect(useAgentStore.getState().error).toMatch(/error/i);
      expect(warn).toHaveBeenCalledWith("[visitor-ai] the request was refused (502)");
    } finally {
      warn.mockRestore();
    }
  });

  it("names no status code in a refusal's words: that goes to the console", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      queue.push(new Response("not here", { status: 404 }));
      await askVisitor("What is WSJF?");
      const s = useAgentStore.getState();
      expect(s.notice).toEqual({
        tone: "error",
        kind: "request_failed",
        text: "Amr couldn't answer that. Try again in a moment.",
      });
      expect(s.notice?.text).not.toMatch(/d{3}/);
      expect(warn).toHaveBeenCalledWith("[visitor-ai] the request was refused (404)");
    } finally {
      warn.mockRestore();
    }
  });

  it("calls a turn that grew too long a note, not an error, when the route says so", async () => {
    queue.push(refusal(413, "round_limit"));
    await askVisitor("What is WSJF?");
    const s = useAgentStore.getState();
    expect(s.notice).toMatchObject({ tone: "note", kind: "round_limit" });
    expect(s.error).toBeNull();
  });
});

describe("a round with no usable reply", () => {
  it("says so when the whole budget went on reasoning", async () => {
    queue.push(
      sse([delta({ reasoning_content: "hmm ".repeat(50) }), delta({}, "length"), "[DONE]"])
    );
    await askVisitor("What is WSJF?");
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice?.text).toMatch(/ran out of room/);
    // A note, not an error: the store's error stays clear, so Amr doesn't frown.
    expect(s.notice).toMatchObject({ tone: "note", kind: "no_answer" });
    expect(s.error).toBeNull();
    expect(s.streaming).toBe(false);
  });

  it("says so when a tool call was cut off half-way", async () => {
    queue.push(
      sse([
        delta({
          tool_calls: [
            {
              index: 0,
              id: "c1",
              type: "function",
              function: { name: "tool_zorblax_add_card", arguments: '{"text":"fla' },
            },
          ],
        }),
        delta({}, "length"),
        "[DONE]",
      ])
    );
    await askVisitor("add a zorblax card saying flaky CI");
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(useAgentStore.getState().messages.map((m) => m.role)).toEqual(["user"]);
    expect(useAgentStore.getState().notice?.text).toMatch(/ran out of room/);
  });

  it("keeps a reply cut off by length, and says it was cut", async () => {
    queue.push(sse([delta({ content: "Start with what" }), delta({}, "length"), "[DONE]"]));
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(s.messages.at(-1)?.content).toEqual([{ type: "text", text: "Start with what" }]);
    expect(s.notice?.text).toMatch(/cut short/);
    expect(s.notice).toMatchObject({ tone: "note", kind: "cut_off" });
    expect(s.error).toBeNull();
  });

  it("says nothing extra after a complete reply", async () => {
    queue.push(textTurn("All good."));
    await askVisitor("How do I run a retro?");
    expect(useAgentStore.getState().notice).toBeNull();
  });
});

describe("an answer that stops before its end", () => {
  /** The chat's one console line: the real error behind a visitor's plain-words note. */
  let warn: MockInstance<typeof console.warn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
  });

  const lastText = () => {
    const last = useAgentStore.getState().messages.at(-1);
    return last?.role === "assistant"
      ? last.content.map((c) => (c.type === "text" ? c.text : "")).join("")
      : null;
  };

  /**
   * A response whose body delivers `events` one read at a time and then fails,
   * as a dropped connection or the route's 30 s without a chunk does. A string
   * ("[DONE]") goes out as it is.
   */
  function brokenStream(error: Error, ...events: unknown[]): Response {
    const enc = new TextEncoder();
    const pending = [...events];
    const body = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          const e = pending.shift();
          if (e === undefined) c.error(error);
          else c.enqueue(enc.encode(`data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`));
        },
      },
      { highWaterMark: 0 }
    );
    return new Response(body, {
      status: 200,
      headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
    });
  }

  it("keeps the reply and says the time ran out when the route ends it at its time limit", async () => {
    queue.push(
      sse([delta({ content: "Start with what" }), delta({}, VISITOR_TIME_LIMIT_FINISH), "[DONE]"])
    );
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(lastText()).toBe("Start with what");
    expect(s.notice?.text).toMatch(/ran out of time, so his answer stops here/);
    expect(s.streaming).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("says the time ran out when it did before any reply", async () => {
    queue.push(
      sse([
        delta({ reasoning_content: "hmm ".repeat(50) }),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ])
    );
    await askVisitor("What is WSJF?");
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice?.text).toMatch(/ran out of time before he could answer/);
  });

  it("reads the route's last bytes as they are sent, even after an event cut in half", async () => {
    const sent =
      `data: ${JSON.stringify(delta({ content: "Start with what" }))}\n\n` +
      'data: {"choices":[{"delta":{"content":" went w' +
      new TextDecoder().decode(timeLimitTail());
    queue.push(
      new Response(sent, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    await askVisitor("How do I run a retro?");
    // The half event is dropped whole, never shown as broken text.
    expect(lastText()).toBe("Start with what");
    expect(useAgentStore.getState().notice?.text).toMatch(
      /ran out of time, so his answer stops here/
    );
  });

  // The limit can land when the gateway's last event is whole but its closing
  // blank line isn't out yet: the route's own blank line closes it.
  it.each([
    ["no line end after it yet", ""],
    ["one line end after it", "\n"],
    ["a lone carriage return after it", "\r"],
  ])("keeps the gateway's last whole event, sent with %s", async (_name, ending) => {
    const sent =
      `data: ${JSON.stringify(delta({ content: "Start with what" }))}\n\n` +
      `data: ${JSON.stringify(delta({ content: " went well." }))}${ending}` +
      new TextDecoder().decode(timeLimitTail());
    queue.push(
      new Response(sent, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("Start with what went well.");
    expect(useAgentStore.getState().notice?.text).toMatch(
      /ran out of time, so his answer stops here/
    );
  });

  it("drops a tool call the time limit cut off, and never runs it", async () => {
    queue.push(
      sse([
        delta({
          tool_calls: [
            {
              index: 0,
              id: "c1",
              type: "function",
              function: { name: "tool_zorblax_add_card", arguments: '{"text":"fla' },
            },
          ],
        }),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ])
    );
    await askVisitor("add a zorblax card saying flaky CI");
    const s = useAgentStore.getState();
    expect(h.added).toEqual([]);
    expect(s.pendingToolUse).toBeNull();
    expect(calls).toHaveLength(1);
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice?.text).toMatch(/ran out of time before he could answer/);
  });

  it("takes a reply as complete when the time limit lands after the model's own finish", async () => {
    queue.push(
      sse([
        delta({ content: "All good." }),
        delta({}, "stop"),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ])
    );
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("All good.");
    expect(useAgentStore.getState().notice).toBeNull();
  });

  it("still says a reply was cut by length when the time limit lands after that", async () => {
    queue.push(
      sse([
        delta({ content: "Start with what" }),
        delta({}, "length"),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ])
    );
    await askVisitor("How do I run a retro?");
    expect(useAgentStore.getState().notice?.text).toMatch(/cut short/);
  });

  it("still runs a finished round's tools when the time limit lands after its finish", async () => {
    queue.push(
      sse([
        delta({
          tool_calls: [
            {
              index: 0,
              id: "c1",
              type: "function",
              function: { name: "tool_zorblax_read_state", arguments: "{}" },
            },
          ],
        }),
        delta({}, "tool_calls"),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ]),
      textTurn("Your board is empty.")
    );
    await askVisitor("read my zorblax board");
    expect(calls).toHaveLength(2);
    expect(posts()[1].messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1" });
    expect(lastText()).toBe("Your board is empty.");
    expect(useAgentStore.getState().notice).toBeNull();
  });

  it("says a reply may be cut off when the stream ends with neither a finish nor [DONE]", async () => {
    // What the platform's own stop looks like: the stream just closes.
    queue.push(sse([delta({ content: "Start with what" })]));
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("Start with what");
    expect(useAgentStore.getState().notice?.text).toMatch(/may have been cut off/);
  });

  it("drops the tool call of a stream that just ends, and never runs it", async () => {
    queue.push(
      sse([
        delta({ content: "Adding it." }),
        delta({
          tool_calls: [
            {
              index: 0,
              id: "c1",
              type: "function",
              function: { name: "tool_zorblax_read_state", arguments: "{}" },
            },
          ],
        }),
      ])
    );
    await askVisitor("read my zorblax board");
    expect(calls).toHaveLength(1);
    expect(useAgentStore.getState().messages.at(-1)?.content).toEqual([
      { type: "text", text: "Adding it." },
    ]);
    expect(useAgentStore.getState().notice?.text).toMatch(/may have been cut off/);
  });

  it.each([
    ["[DONE] but no finish reason", [delta({ content: "All good." }), "[DONE]"]],
    ["a finish reason but no [DONE]", [delta({ content: "All good." }), delta({}, "stop")]],
  ])("takes a reply as complete with %s", async (_what, events) => {
    queue.push(sse(events));
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("All good.");
    expect(useAgentStore.getState().notice).toBeNull();
  });

  it("drops an event cut in half by a stream that just ends, and says the reply may be cut off", async () => {
    const sent =
      `data: ${JSON.stringify(delta({ content: "Start with what" }))}\n\n` +
      'data: {"choices":[{"delta":{"content":" went w';
    queue.push(
      new Response(sent, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("Start with what");
    expect(useAgentStore.getState().notice?.text).toMatch(/may have been cut off/);
  });

  // The model's side can stop a reply early with a reason of its own
  // (OpenAI's content_filter, GLM's sensitive and network_error).
  it.each(["content_filter", "sensitive", "network_error"])(
    "says a reply may be cut off when the model's side stopped it early (%s)",
    async (reason) => {
      queue.push(sse([delta({ content: "Start with what" }), delta({}, reason), "[DONE]"]));
      await askVisitor("How do I run a retro?");
      expect(lastText()).toBe("Start with what");
      expect(useAgentStore.getState().notice?.text).toMatch(/may have been cut off/);
    }
  );

  it("says he didn't manage an answer when the model's side stopped before any reply", async () => {
    queue.push(sse([delta({ reasoning_content: "hmm" }), delta({}, "sensitive"), "[DONE]"]));
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice?.text).toMatch(/didn't manage an answer/);
  });

  // A broken stream is also what the route's 30 s without a chunk looks like
  // from the browser (or, if the platform closes it cleanly, the stream that
  // just ends, above): the browser never sees the route's own error.
  it.each([
    ["the browser's own network error", new TypeError("network error")],
    ["any other failure", new Error("ERR_HTTP2_PROTOCOL_ERROR")],
  ])(
    "keeps what arrived and says so in plain words when the stream breaks half way: %s",
    async (_what, failure) => {
      queue.push(brokenStream(failure, delta({ content: "Start with what" })));
      await askVisitor("How do I run a retro?");
      const s = useAgentStore.getState();
      expect(lastText()).toBe("Start with what");
      // It may be the visitor's connection or the server's side: blame neither.
      expect(s.error).toBe(
        "Amr couldn't finish answering. Try again, and check your connection if it keeps happening."
      );
      expect(s.streaming).toBe(false);
      // The error's own words go to the console only.
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("[visitor-ai] the answer stopped:", failure.message);
    }
  );

  it("says so in plain words when the request never gets through", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(s.error).toMatch(/couldn't finish answering/);
    expect(s.error).not.toMatch(/Failed to fetch/);
    expect(s.visitorFallback).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).toHaveBeenCalledWith("[visitor-ai] the answer stopped:", "Failed to fetch");
  });

  it("never runs a whole tool call the time limit ended before its finish, and keeps the text", async () => {
    queue.push(
      sse([
        delta({ content: "Adding it." }),
        delta({
          tool_calls: [
            {
              index: 0,
              id: "c1",
              type: "function",
              function: { name: "tool_zorblax_add_card", arguments: '{"text":"flaky CI"}' },
            },
          ],
        }),
        delta({}, VISITOR_TIME_LIMIT_FINISH),
        "[DONE]",
      ])
    );
    await askVisitor("add a zorblax card saying flaky CI");
    const s = useAgentStore.getState();
    expect(h.added).toEqual([]);
    expect(s.pendingToolUse).toBeNull();
    expect(calls).toHaveLength(1);
    expect(s.messages.at(-1)?.content).toEqual([{ type: "text", text: "Adding it." }]);
    expect(s.notice?.text).toMatch(/ran out of time, so his answer stops here/);
  });

  it("takes the visitor's next message after the time ran out in the round that follows a tool", async () => {
    queue.push(
      toolTurn("c1", "tool_zorblax_read_state"),
      sse([delta({ reasoning_content: "hmm" }), delta({}, VISITOR_TIME_LIMIT_FINISH), "[DONE]"]),
      textTurn("Your board is empty.")
    );
    await askVisitor("read my zorblax board");
    expect(useAgentStore.getState().notice?.text).toMatch(/ran out of time before he could answer/);

    await askVisitor("go on");
    // A new message after a finished tool round: the route's own parser takes
    // it (afterEach checks that too) and counts it as a new turn.
    const next = posts()[2];
    expect(next.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool", "user"]);
    const parsed = parseVisitorBody(next);
    expect(parsed.ok && parsed.body.newTurn).toBe(true);
    expect(lastText()).toBe("Your board is empty.");
    expect(useAgentStore.getState().notice).toBeNull();
  });

  it("says nothing about a cut when the visitor pressed Stop", async () => {
    const enc = new TextEncoder();
    const line = (e: unknown) => enc.encode(`data: ${JSON.stringify(e)}\n\n`);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let reads = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(c) {
          reads += 1;
          if (reads === 1) {
            c.enqueue(line(delta({ content: "Start with" })));
          } else if (reads === 2) {
            // Already on its way when Stop was pressed.
            await gate;
            c.enqueue(line(delta({ content: " what" })));
          } else {
            // ...and then it stays open: only Stop ends it.
            await new Promise(() => {});
          }
        },
      },
      { highWaterMark: 0 }
    );
    queue.push(
      new Response(body, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    const turn = askVisitor("How do I run a retro?");
    await vi.waitFor(() => expect(lastText()).toBe("Start with"));
    abortInFlight();
    release();
    await turn;

    const s = useAgentStore.getState();
    expect(lastText()).toBe("Start with what");
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
  });

  /** What a real fetch, or a read of its body, rejects with when its signal aborts. */
  const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

  it("says nothing when Stop lands before the route has answered", async () => {
    vi.mocked(fetch).mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(abortError()));
        })
    );
    const turn = askVisitor("How do I run a retro?");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    abortInFlight();
    await turn;

    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  // A browser can end a request on its own account (the page is going away)
  // under the same name. That isn't a failure to report either.
  it("says nothing when the request is aborted without a Stop of the visitor's", async () => {
    vi.mocked(fetch).mockImplementationOnce(() => Promise.reject(abortError()));
    await askVisitor("How do I run a retro?");

    const s = useAgentStore.getState();
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["the abort's own error", abortError()],
    // The connection going down with the request can reach the read first,
    // under the browser's network-error name.
    ["a network error", new TypeError("network error")],
  ])(
    "keeps the reply so far and says nothing when Stop breaks the read in progress with %s",
    async (_what, failure) => {
      const enc = new TextEncoder();
      let fail!: (e: Error) => void;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(`data: ${JSON.stringify(delta({ content: "Start with" }))}\n\n`));
          // ...and the next read waits until Stop fails it, as a browser does.
          fail = (e) => c.error(e);
        },
      });
      queue.push(
        new Response(body, {
          status: 200,
          headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
        })
      );
      const turn = askVisitor("How do I run a retro?");
      await vi.waitFor(() => expect(lastText()).toBe("Start with"));
      abortInFlight();
      fail(failure);
      await turn;

      const s = useAgentStore.getState();
      expect(lastText()).toBe("Start with");
      expect(s.notice).toBeNull();
      expect(s.streaming).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    }
  );

  /** The stream of a body the test feeds and ends by hand. */
  function manualBody() {
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        ctl = c;
      },
    });
    const enc = new TextEncoder();
    return {
      stream,
      send: (text: string) => ctl.enqueue(enc.encode(text)),
      close: () => ctl.close(),
      fail: (e: Error) => ctl.error(e),
    };
  }

  // Stop can land while the route's refusal is still on its way: its status is
  // here, its reason isn't. The visitor knows why there's no answer.
  it.each([
    ["its body breaks with the abort", (b: ReturnType<typeof manualBody>) => b.fail(abortError())],
    [
      "its reason still arrives",
      (b: ReturnType<typeof manualBody>) => {
        b.send(JSON.stringify({ error: "visitor_limit" }));
        b.close();
      },
    ],
  ])("says nothing when Stop lands while a refusal is arriving and %s", async (_what, finish) => {
    const body = manualBody();
    queue.push(
      new Response(body.stream, {
        status: 429,
        headers: { "content-type": "application/json", ...QUOTA_HEADERS },
      })
    );
    const turn = askVisitor("How do I run a retro?");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    abortInFlight();
    finish(body);
    await turn;

    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice).toBeNull();
    expect(s.visitorFallback).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  const readCall = (id: string) =>
    delta({
      tool_calls: [
        {
          index: 0,
          id,
          type: "function",
          function: { name: "tool_zorblax_read_state", arguments: "{}" },
        },
      ],
    });

  // The connection can go down right after the answer's last byte. The browser
  // then reports the body as failed, though nothing of the answer is missing.
  it("takes a reply as complete when the connection breaks after [DONE]", async () => {
    queue.push(
      brokenStream(
        new TypeError("network error"),
        delta({ content: "All good." }),
        delta({}, "stop"),
        "[DONE]"
      )
    );
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(lastText()).toBe("All good.");
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("still runs a finished round's tools when the connection breaks after [DONE]", async () => {
    queue.push(
      brokenStream(
        new TypeError("network error"),
        readCall("c1"),
        delta({}, "tool_calls"),
        "[DONE]"
      ),
      textTurn("Your board is empty.")
    );
    await askVisitor("read my zorblax board");
    expect(calls).toHaveLength(2);
    expect(posts()[1].messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1" });
    expect(lastText()).toBe("Your board is empty.");
    expect(useAgentStore.getState().notice).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  // Only [DONE] says nothing more was coming: after a finish reason alone, a
  // break may still have taken something with it.
  it("still says the answer didn't finish when the connection breaks before [DONE]", async () => {
    queue.push(
      brokenStream(
        new TypeError("network error"),
        delta({ content: "All good." }),
        delta({}, "stop")
      )
    );
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("All good.");
    expect(useAgentStore.getState().error).toMatch(/couldn't finish answering/);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("runs no tool when Stop breaks the read after a finished round's [DONE]", async () => {
    let ran = 0;
    h.onRead = () => {
      ran += 1;
    };
    const body = manualBody();
    queue.push(
      new Response(body.stream, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    const turn = askVisitor("read my zorblax board");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    // The whole round in one piece, and the stream stays open after it.
    body.send(
      [readCall("c1"), delta({}, "tool_calls"), "[DONE]"]
        .map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`)
        .join("")
    );
    await vi.waitFor(() =>
      expect(
        useAgentStore
          .getState()
          .messages.at(-1)
          ?.content.some((c) => c.type === "tool_use")
      ).toBe(true)
    );
    abortInFlight();
    body.fail(abortError());
    await turn;

    const s = useAgentStore.getState();
    // The call goes with the stopped round: not run, and not left in the chat.
    expect(ran).toBe(0);
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(calls).toHaveLength(1);
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  /** Events as the text of one network chunk ("[DONE]" passes through). */
  const sseText = (...events: unknown[]) =>
    events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");

  // The read already waiting gets the rest of the stream, so it returns rather
  // than fails: the round ends cleanly, and still runs nothing.
  it("runs no tool when Stop lands after a round's finish while its stream is still open", async () => {
    let ran = 0;
    h.onRead = () => {
      ran += 1;
    };
    const body = manualBody();
    queue.push(
      new Response(body.stream, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    const turn = askVisitor("read my zorblax board");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    body.send(sseText(readCall("c1"), delta({}, "tool_calls")));
    await vi.waitFor(() =>
      expect(
        useAgentStore
          .getState()
          .messages.at(-1)
          ?.content.some((c) => c.type === "tool_use")
      ).toBe(true)
    );
    abortInFlight();
    body.send(sseText("[DONE]"));
    await turn;

    const s = useAgentStore.getState();
    expect(ran).toBe(0);
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(calls).toHaveLength(1);
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("a reset alone mid-answer (the visitor turned out to be the owner) stops it, and the emptied chat stays empty", async () => {
    const body = manualBody();
    queue.push(
      new Response(body.stream, {
        status: 200,
        headers: { "content-type": "text/event-stream", ...QUOTA_HEADERS },
      })
    );
    const turn = askVisitor("How do I run a retro?");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    body.send(sseText(delta({ content: "Start with" })));
    await vi.waitFor(() => expect(lastText()).toBe("Start with"));
    useAgentStore.getState().reset();
    body.send(sseText(delta({ content: " what went well." }), delta({}, "stop"), "[DONE]"));
    await turn;

    const s = useAgentStore.getState();
    expect(s.messages).toEqual([]);
    expect(s.notice).toBeNull();
    expect(s.streaming).toBe(false);
    expect(s.abortHook).toBeNull();
    expect(calls).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  // A gateway that fails half way can say so inside the stream and still close
  // it properly: an event with an error and no choices, then [DONE].
  it.each([
    ["an object", { error: { message: "upstream connection lost", code: "1234" } }],
    ["a string", { error: "upstream connection lost" }],
  ])(
    "says a reply may be cut off when the stream carries an error event (%s)",
    async (_what, event) => {
      queue.push(sse([delta({ content: "Start with what" }), event, "[DONE]"]));
      await askVisitor("How do I run a retro?");
      expect(lastText()).toBe("Start with what");
      expect(useAgentStore.getState().notice?.text).toMatch(/may have been cut off/);
      // Nothing was thrown, so there is no error of the browser's to log.
      expect(warn).not.toHaveBeenCalled();
    }
  );

  it("says he didn't manage an answer when the stream's error event comes before any reply", async () => {
    queue.push(
      sse([
        delta({ reasoning_content: "hmm" }),
        { error: { message: "upstream connection lost" } },
        "[DONE]",
      ])
    );
    await askVisitor("How do I run a retro?");
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.notice?.text).toMatch(/didn't manage an answer/);
  });

  it("takes a reply as complete when an error event comes after the model's own finish", async () => {
    queue.push(
      sse([
        delta({ content: "All good." }),
        delta({}, "stop"),
        { error: { message: "upstream connection lost" } },
        "[DONE]",
      ])
    );
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("All good.");
    expect(useAgentStore.getState().notice).toBeNull();
  });

  it("reads an event with `error: null` as no error at all", async () => {
    queue.push(sse([{ ...delta({ content: "All good." }), error: null }, "[DONE]"]));
    await askVisitor("How do I run a retro?");
    expect(lastText()).toBe("All good.");
    expect(useAgentStore.getState().notice).toBeNull();
  });
});

describe("the visitor's tool calls", () => {
  it("asks before every change, even one that never asks and with autoApprove on", async () => {
    // Already the visitor's chat: a profile change would turn autoApprove off.
    useAgentStore.setState({ chatProfile: "visitor", autoApprove: true });
    queue.push(
      toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }),
      textTurn("Added it.")
    );
    const turn = askVisitor("add a zorblax card saying flaky CI");

    await vi.waitFor(() => expect(useAgentStore.getState().pendingToolUse).not.toBeNull());
    expect(useAgentStore.getState().autoApprove).toBe(true);
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    useAgentStore.getState().pendingToolUse?.resolve(true);
    await turn;

    expect(h.added).toEqual(["flaky CI"]);
    const second = posts()[1];
    expect(second.messages.at(-1)).toEqual({
      role: "tool",
      tool_call_id: "c1",
      content: JSON.stringify({ added: "flaky CI" }),
    });
  });

  it("tells the model when the visitor says no", async () => {
    queue.push(
      toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }),
      textTurn("Okay, I left it.")
    );
    const turn = askVisitor("add a zorblax card saying flaky CI");
    await vi.waitFor(() => expect(useAgentStore.getState().pendingToolUse).not.toBeNull());
    useAgentStore.getState().pendingToolUse?.resolve(false);
    await turn;

    expect(h.added).toEqual([]);
    expect(posts()[1].messages.at(-1)).toMatchObject({
      role: "tool",
      content: expect.stringContaining("User denied"),
    });
  });

  it("never runs a tool that wasn't offered: the call leaves the chat and the turn stops", async () => {
    queue.push(toolTurn("c1", "tool_canvas_add_sticky", { boardId: "b", text: "hi" }));
    await askVisitor("add a zorblax card saying hi");

    expect(calls).toHaveLength(1);
    const s = useAgentStore.getState();
    // Nothing ran, and nothing of the call is left: no result, no empty bubble.
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.pendingToolUse).toBeNull();
    expect(s.notice?.text).toMatch(/can't do here/);
  });

  it("never offers a refused action later through the history", async () => {
    // The model calls an offered read and, alongside it, a known action it wasn't offered.
    queue.push(
      toolsTurn([
        { id: "c1", name: "tool_zorblax_read_state" },
        { id: "c2", name: "tool_quuxly_wipe_vault" },
      ]),
      textTurn("Your board is empty.")
    );
    await askVisitor("read my zorblax board");
    expect(posts()[0].tools?.map((t) => t.function.name)).not.toContain("tool_quuxly_wipe_vault");

    expect(h.wiped).toBe(0);
    const second = posts()[1];
    // The read ran and goes back with its result; the refused call is gone for good.
    expect(second.tools?.map((t) => t.function.name)).not.toContain("tool_quuxly_wipe_vault");
    expect(JSON.stringify(second.messages)).not.toContain("quuxly");
    expect(second.messages.slice(1)).toEqual([
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "c1",
            type: "function",
            function: { name: "tool_zorblax_read_state", arguments: "{}" },
          },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: JSON.stringify({ cards: [] }) },
    ]);
    // ...and on the visitor's next message too.
    queue.push(textTurn("Sure."));
    await askVisitor("and what does my zorblax board say now?");
    expect(posts()[2].tools?.map((t) => t.function.name)).not.toContain("tool_quuxly_wipe_vault");
  });

  it("never runs a call whose arguments are over VISITOR_LIMITS.argumentsChars, and sends nothing more", async () => {
    const text = "x".repeat(VISITOR_LIMITS.argumentsChars + 10);
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text }));
    await askVisitor("add a zorblax card with my notes");

    // No confirmation asked, nothing added, and no follow-up that would end on
    // the visitor's message (and so count as a new one).
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(useAgentStore.getState().messages.map((m) => m.role)).toEqual(["user"]);
    expect(useAgentStore.getState().notice?.text).toBeTruthy();

    // The visitor's next message goes out cleanly.
    queue.push(textTurn("Shorter, then?"));
    await askVisitor("ok, just add 'hi'");
    expect(posts()[1].messages.map((m) => m.role)).toEqual(["user", "user"]);
  });

  it("keeps the reply's text when its only call can't run, and the next request still ends on the visitor", async () => {
    const text = "x".repeat(VISITOR_LIMITS.argumentsChars + 10);
    queue.push(
      toolsTurn([{ id: "c1", name: "tool_zorblax_add_card", args: { text } }], "Adding it now.")
    );
    await askVisitor("add a zorblax card with my notes");
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    const reply = useAgentStore.getState().messages.at(-1);
    expect(reply?.content).toEqual([{ type: "text", text: "Adding it now." }]);

    queue.push(textTurn("ok"));
    await askVisitor("thanks");
    expect(posts()[1].messages).toEqual([
      { role: "user", content: "add a zorblax card with my notes" },
      { role: "assistant", content: "Adding it now." },
      { role: "user", content: "thanks" },
    ]);
  });

  it(`runs only the first VISITOR_LIMITS.toolCallsPerMessage calls of a round, and sends back exactly those`, async () => {
    const max = VISITOR_LIMITS.toolCallsPerMessage;
    queue.push(
      toolsTurn(
        Array.from({ length: max + 2 }, (_, i) => ({
          id: `c${i}`,
          name: "tool_zorblax_read_state",
        }))
      ),
      textTurn("Read it.")
    );
    await askVisitor("read my zorblax board");

    const round = useAgentStore.getState().messages[1];
    expect(round.content.filter((c) => c.type === "tool_use")).toHaveLength(max);
    const second = posts()[1].messages;
    const assistant = second[1] as { tool_calls?: Array<{ id: string }> };
    expect(assistant.tool_calls?.map((c) => c.id)).toEqual(
      Array.from({ length: max }, (_, i) => `c${i}`)
    );
    expect(second.filter((m) => m.role === "tool")).toHaveLength(max);
  });

  it("matches each result to its own round when the gateway sends no call ids", async () => {
    // Both rounds' calls come back as tc_0.
    queue.push(
      toolsTurn([{ id: "", name: "tool_zorblax_read_state" }]),
      toolsTurn([{ id: "", name: "tool_zorblax_read_state" }]),
      textTurn("Done.")
    );
    await askVisitor("read my zorblax board");
    expect(posts()).toHaveLength(3);
    const ids = posts()[2].messages.flatMap((m) =>
      m.role === "tool"
        ? [m.tool_call_id]
        : m.role === "assistant"
          ? (m.tool_calls ?? []).map((c) => c.id)
          : []
    );
    expect(ids).toEqual(["tc_0", "tc_0", "tc_0", "tc_0"]);
  });

  it("never attaches a left-out call's result to another message with the same id", async () => {
    // An older chat: tc_0 ran, then a later tc_0 went to a tool that is no
    // longer offered. Its result must not follow the first tc_0's message.
    const at = "2026-11-09T08:00:00Z";
    useAgentStore.setState({
      messages: [
        {
          id: "u1",
          role: "user",
          content: [{ type: "text", text: "read my zorblax board" }],
          createdAt: at,
        },
        {
          id: "a1",
          role: "assistant",
          content: [{ type: "tool_use", id: "tc_0", name: "tool_zorblax_read_state", input: {} }],
          createdAt: at,
        },
        {
          id: "r1",
          role: "tool",
          content: [{ type: "tool_result", tool_use_id: "tc_0", content: "{}" }],
          createdAt: at,
        },
        {
          id: "a2",
          role: "assistant",
          content: [{ type: "tool_use", id: "tc_0", name: "tool_canvas_add_sticky", input: {} }],
          createdAt: at,
        },
        {
          id: "r2",
          role: "tool",
          content: [
            {
              type: "tool_result",
              tool_use_id: "tc_0",
              content: "Tool not available",
              is_error: true,
            },
          ],
          createdAt: at,
        },
        {
          id: "a3",
          role: "assistant",
          content: [{ type: "text", text: "Your board is empty." }],
          createdAt: at,
        },
      ],
    });
    queue.push(textTurn("ok"));
    await askVisitor("thanks");
    expect(posts()[0].messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "assistant",
      "user",
    ]);
  });

  it("stops when the same action keeps failing", async () => {
    for (let i = 0; i < VISITOR_LIMITS.maxToolRounds; i++) {
      queue.push(toolTurn(`c${i}`, "tool_flimflam_break_it"));
    }
    await askVisitor("check my flimflam board for breakage");
    expect(calls.length).toBeLessThan(VISITOR_LIMITS.maxToolRounds);
    expect(useAgentStore.getState().notice?.text).toMatch(/kept failing/);
  });

  it("never calls the visitor's own Not now a failure, however many times they say it", async () => {
    // Two cards asked for in one round, the visitor says no to both: no
    // action failed, so the turn goes on to Amr's answer.
    queue.push(
      toolsTurn([
        { id: "c1", name: "tool_zorblax_add_card", args: { text: "flaky CI" } },
        { id: "c2", name: "tool_zorblax_add_card", args: { text: "slow review" } },
      ]),
      textTurn("Okay, I left both off.")
    );
    const turn = askVisitor("add two zorblax cards");
    (await confirmation()).resolve(false);
    (await confirmation()).resolve(false);
    await turn;

    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(2);
    const { notice } = useAgentStore.getState();
    expect(notice?.kind).not.toBe("repeated_failure");
    expect(notice?.text ?? "").not.toMatch(/kept failing/);
    expect(JSON.stringify(useAgentStore.getState().messages.at(-1)?.content)).toContain(
      "Okay, I left both off."
    );
  });

  it("never asks again for a change the visitor said no to in this request", async () => {
    // Round 1 asks for "flaky CI" and gets a Not now; round 2 asks for the
    // same change (its keys in another order): no second card, it is
    // answered as denied. Round 3 asks for a different change: that one
    // still gets its own card.
    queue.push(
      toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI", column: "went_well" }),
      toolTurn("c2", "tool_zorblax_add_card", { column: "went_well", text: "flaky CI" }),
      toolTurn("c3", "tool_zorblax_add_card", { text: "slow review" }),
      textTurn("I left flaky CI off and added slow review.")
    );
    const turn = askVisitor("add zorblax cards");
    const first = await confirmation();
    expect(first.toolUseId).toBe("c1");
    first.resolve(false);
    const next = await confirmation();
    expect(next.toolUseId).toBe("c3");
    expect(next.input).toEqual({ text: "slow review" });
    next.resolve(true);
    await turn;

    expect(h.added).toEqual(["slow review"]);
    expect(calls).toHaveLength(4);
    // The repeat went back to the model as a denial, said in words it can act on.
    const round3 = posts()[2].messages;
    const repeat = JSON.stringify(round3.at(-1));
    expect(repeat).toContain("User denied execution of");
    expect(repeat).toContain("already said no to this change");
    const { notice } = useAgentStore.getState();
    expect(notice?.text ?? "").not.toMatch(/kept failing/);
  });

  it("stops the turn when Amr asks again for a change after being told it was turned down", async () => {
    queue.push(
      toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }),
      toolTurn("c2", "tool_zorblax_add_card", { text: "flaky CI" }),
      toolTurn("c3", "tool_zorblax_add_card", { text: "flaky CI" }),
      textTurn("never sent")
    );
    const turn = askVisitor("add a zorblax card saying flaky CI");
    (await confirmation()).resolve(false);
    await turn;

    expect(h.added).toEqual([]);
    // The card showed once; the third request never went out.
    expect(calls).toHaveLength(3);
    expect(useAgentStore.getState().notice).toEqual({
      tone: "note",
      kind: "asked_again",
      text: "Amr kept asking for a change you said no to, so he stopped.",
    });
    expect(useAgentStore.getState().pendingToolUse).toBeNull();
  });

  it("never counts a repeat sent beside its own Not now as asking again", async () => {
    // Each round sends one change twice in one message: the second is
    // answered from the first's Not now, but the model hadn't been told yet,
    // so two such rounds don't stop the turn.
    queue.push(
      toolsTurn([
        { id: "a1", name: "tool_zorblax_add_card", args: { text: "A" } },
        { id: "a2", name: "tool_zorblax_add_card", args: { text: "A" } },
      ]),
      toolsTurn([
        { id: "b1", name: "tool_zorblax_add_card", args: { text: "B" } },
        { id: "b2", name: "tool_zorblax_add_card", args: { text: "B" } },
      ]),
      textTurn("Okay, I left both off.")
    );
    const turn = askVisitor("add zorblax cards A and B");
    (await confirmation()).resolve(false);
    const second = await confirmation();
    expect(second.input).toEqual({ text: "B" });
    second.resolve(false);
    await turn;

    expect(calls).toHaveLength(3);
    expect(useAgentStore.getState().notice).toBeNull();
    expect(JSON.stringify(useAgentStore.getState().messages.at(-1)?.content)).toContain(
      "Okay, I left both off."
    );
  });

  it("stops before sending a turn grown past the route's limits", async () => {
    const eight = (round: number) =>
      toolsTurn(
        Array.from({ length: VISITOR_LIMITS.toolCallsPerMessage }, (_, i) => ({
          id: `r${round}c${i}`,
          name: "tool_zorblax_read_state",
        }))
      );
    // Each round is 1 + 8 wire messages: after two, the turn is over 16.
    queue.push(eight(0), eight(1), textTurn("never sent"));
    await askVisitor("read my zorblax board");
    expect(calls).toHaveLength(2);
    expect(useAgentStore.getState().notice?.text).toMatch(/too many steps/);
  });

  it("falls back to the guide on a limit in the middle of a tool round", async () => {
    queue.push(
      toolTurn("c1", "tool_zorblax_read_state"),
      refusal(429, "site_busy", {
        [VISITOR_HEADERS.remaining]: "40",
        [VISITOR_HEADERS.limit]: "100",
        [VISITOR_HEADERS.peak]: "0",
      })
    );
    await askVisitor("read my zorblax board");
    const s = useAgentStore.getState();
    expect(calls).toHaveLength(2);
    expect(s.visitorFallback).toBe("site_busy");
    expect(s.streaming).toBe(false);
    // The round that ran is still whole: its call and its result.
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
  });

  it("stopping while a change waits for its confirmation answers the call and sends nothing more", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }));
    const turn = askVisitor("add a zorblax card saying flaky CI");
    await confirmation();
    abortInFlight();
    await turn;

    const s = useAgentStore.getState();
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(s.streaming).toBe(false);
    // The call has its result, so the chat can carry on from here.
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
    queue.push(textTurn("ok"));
    await askVisitor("never mind");
    expect(posts()[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "tool", "user"]);
  });

  it("Clear chat while a change waits for its confirmation leaves the cleared chat empty", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }));
    const turn = askVisitor("add a zorblax card saying flaky CI");
    await confirmation();
    // Stop, then Clear chat: the panel's Clear chat is the store's reset
    // (mascot/visitor-clear-chat, through undoable()), which stops a turn
    // itself; the next case clears with no Stop first.
    abortInFlight();
    useAgentStore.getState().reset();
    await turn;

    const s = useAgentStore.getState();
    expect(h.added).toEqual([]);
    expect(s.messages).toEqual([]);
    expect(s.notice).toBeNull();
    expect(s.pendingToolUse).toBeNull();
  });

  it("a reset alone (Clear chat, or the visitor turned out to be the owner) leaves no stray result either", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }));
    const turn = askVisitor("add a zorblax card saying flaky CI");
    await confirmation();
    useAgentStore.getState().reset();
    abortInFlight();
    await turn;
    expect(useAgentStore.getState().messages).toEqual([]);
  });

  it("leaves a refused call out of the next request", async () => {
    queue.push(toolTurn("c1", "tool_canvas_add_sticky", {}), textTurn("Sure."));
    await askVisitor("add a zorblax card saying hi");
    await askVisitor("What is WSJF?");
    const body = posts()[1];
    expect(body.messages.map((m) => m.role)).toEqual(["user", "user"]);
    expect(body.tools).toBeUndefined();
  });

  it("cuts a long tool result to VISITOR_LIMITS.toolResultChars", async () => {
    h.bigRead = true;
    queue.push(toolTurn("c1", "tool_zorblax_read_state"), textTurn("That's a lot."));
    await askVisitor("read my zorblax board");

    const tool = posts()[1].messages.at(-1);
    expect(tool?.role).toBe("tool");
    const content = (tool as { content: string }).content;
    expect(content.length).toBeLessThanOrEqual(VISITOR_LIMITS.toolResultChars);
    expect(content).toContain("[cut:");
    // The handler's string, JSON-encoded as every result is.
    expect(content.startsWith(`"${"x".repeat(100)}`)).toBe(true);
  });

  it(`stops after ${VISITOR_LIMITS.maxToolRounds} requests and says what it did`, async () => {
    for (let i = 0; i < VISITOR_LIMITS.maxToolRounds + 2; i++) {
      queue.push(toolTurn(`c${i}`, "tool_zorblax_read_state"));
    }
    await askVisitor("read my zorblax board");

    expect(calls).toHaveLength(VISITOR_LIMITS.maxToolRounds);
    const last = useAgentStore.getState().messages.at(-1);
    expect(last?.role).toBe("assistant");
    // In the visitor's words: steps and actions, never tool rounds.
    expect(JSON.stringify(last?.content)).toContain(
      `Amr used all ${VISITOR_LIMITS.maxToolRounds} steps he gets for one request`
    );
    expect(JSON.stringify(last?.content)).toContain("and they all worked.");
    expect(JSON.stringify(last?.content)).not.toMatch(/tool (?:rounds?|calls?)/);
    expect(JSON.stringify(last?.content)).toContain("Send a follow-up and he'll carry on.");
    // Narration, not Amr's words: the chat draws it as a caption.
    expect(last?.content[0]).toMatchObject({ type: "text", note: true });
    // Said once, in the stand-in: no notice repeats it under the reply, and
    // nothing is an error, so Amr doesn't frown.
    const { notice, error } = useAgentStore.getState();
    expect(notice).toBeNull();
    expect(error).toBeNull();
  });

  it("says a Not now in words at the round limit, never as an id, and sends it back so", async () => {
    const WIRE_NAME = /\b(?:tool|workspace|intent)[._]/i;
    queue.push(toolTurn("c0", "tool_zorblax_add_card", { text: "flaky CI" }));
    for (let i = 1; i < VISITOR_LIMITS.maxToolRounds; i++) {
      queue.push(toolTurn(`c${i}`, "tool_zorblax_read_state"));
    }
    const turn = askVisitor("add a zorblax card saying flaky CI");
    (await confirmation()).resolve(false);
    await turn;

    expect(h.added).toEqual([]);
    const last = useAgentStore.getState().messages.at(-1);
    expect(last?.content[0]).toMatchObject({ type: "text", note: true });
    const note = (last?.content[0] as { text: string }).text;
    // The visitor's own Not now is not a failure, and the call is named in words.
    expect(note).toContain(
      `He tried ${VISITOR_LIMITS.maxToolRounds} actions: ${VISITOR_LIMITS.maxToolRounds - 1} worked and you said no to 1 (Zorblax: add card).`
    );
    expect(note).not.toMatch(/failed|didn't work/);
    expect(note).not.toContain("`");
    expect(note).not.toMatch(WIRE_NAME);

    // The note goes back to the model as Amr's own words: no id there either.
    queue.push(textTurn("Okay."));
    await askVisitor("thanks");
    const assistantText = posts()
      .at(-1)!
      .messages.filter((m) => m.role === "assistant")
      .map((m) => (m as { content: string | null }).content ?? "");
    expect(assistantText).toContain(note);
    for (const text of assistantText) {
      expect(text).not.toContain("`");
      expect(text).not.toMatch(WIRE_NAME);
    }
  });
});

describe("in a visitor live room", () => {
  const LIVE_ROOM_NOTE = "Amr uses no tools while you're in a live room.";

  let leaveRoom: (() => void) | null = null;
  /** What use-room.ts does when a visitor room opens in this tab. */
  const goLive = () => {
    if (!leaveRoom) leaveRoom = enterLiveVisitorRoom();
  };
  const leave = () => {
    leaveRoom?.();
    leaveRoom = null;
  };

  afterEach(() => {
    leave();
    expect(inLiveVisitorRoom()).toBe(false);
  });

  /** The room opens while the next request is on its way. */
  function goLiveDuringNextRequest() {
    const answer = vi.mocked(fetch).getMockImplementation();
    if (!answer) throw new Error("fetch is not stubbed");
    vi.mocked(fetch).mockImplementationOnce(async (...args) => {
      const res = await answer(...args);
      goLive();
      return res;
    });
  }

  it("sends no tools while the room is open, and Amr still answers", async () => {
    goLive();
    queue.push(textTurn("Open the board and type your card."));
    await askVisitor("add a zorblax card saying hi");

    const body = posts()[0];
    expect(body.tools).toBeUndefined();
    expect(Object.keys(body).sort()).toEqual(["context", "messages"]);
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(s.notice).toBeNull();

    // The same words bring the tools back once the room has closed.
    leave();
    queue.push(textTurn("ok"));
    await askVisitor("add a zorblax card saying hi");
    expect(posts()[1].tools?.map((t) => t.function.name)).toContain("tool_zorblax_add_card");
  });

  // A second tab of the same browser reads the same saved board. It has no
  // room of its own, only the stamp the room's tab keeps in localStorage.
  it("sends no tools and runs no call while the room is open in another tab", async () => {
    const key = `${LIVE_ROOM_KEY_PREFIX}another-tab`;
    window.localStorage.setItem(key, String(Date.now()));
    try {
      queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "hi" }));
      await askVisitor("add a zorblax card saying hi");

      expect(posts()[0].tools).toBeUndefined();
      expect(h.added).toEqual([]);
      expect(calls).toHaveLength(1);
      const s = useAgentStore.getState();
      expect(s.pendingToolUse).toBeNull();
      expect(s.notice?.text).toBe(LIVE_ROOM_NOTE);
    } finally {
      window.localStorage.removeItem(key);
    }

    // The other tab closed its room: the same words bring the tools back.
    queue.push(textTurn("ok"));
    await askVisitor("add a zorblax card saying hi");
    expect(posts()[1].tools?.map((t) => t.function.name)).toContain("tool_zorblax_add_card");
  });

  it("never runs a call the model makes anyway, and sends nothing more", async () => {
    goLive();
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "hi" }));
    await askVisitor("add a zorblax card saying hi");

    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user"]);
    expect(s.pendingToolUse).toBeNull();
    expect(s.streaming).toBe(false);
    expect(s.notice?.text).toBe(LIVE_ROOM_NOTE);
  });

  it("never runs a call offered before the room opened when the reply arrives after", async () => {
    const read = vi.fn();
    h.onRead = read;
    goLiveDuringNextRequest();
    queue.push(
      toolsTurn(
        [
          { id: "c1", name: "tool_zorblax_read_state" },
          { id: "c2", name: "tool_zorblax_add_card", args: { text: "hi" } },
        ],
        "Let me look."
      )
    );
    await askVisitor("add a zorblax card saying hi");

    // The request went out with its tools: the room was not open yet.
    expect(
      posts()[0]
        .tools?.map((t) => t.function.name)
        .sort()
    ).toEqual(["tool_zorblax_add_card", "tool_zorblax_read_state"]);
    // Neither the read nor the change ran, and no card asks for the change.
    expect(read).not.toHaveBeenCalled();
    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    const s = useAgentStore.getState();
    expect(s.pendingToolUse).toBeNull();
    expect(s.notice?.text).toBe(LIVE_ROOM_NOTE);
    // The reply's text stays; its calls are gone, so none waits for a result.
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(s.messages.at(-1)?.content).toEqual([{ type: "text", text: "Let me look." }]);

    queue.push(textTurn("A retro looks back at the sprint."));
    await askVisitor("What is a retro?");
    expect(posts()[1].tools).toBeUndefined();
    expect(posts()[1].messages).toEqual([
      { role: "user", content: "add a zorblax card saying hi" },
      { role: "assistant", content: "Let me look." },
      { role: "user", content: "What is a retro?" },
    ]);
  });

  it("never runs a change approved after the room opened, nor a later call of that round", async () => {
    queue.push(
      toolsTurn([
        { id: "c1", name: "tool_zorblax_add_card", args: { text: "flaky CI" } },
        { id: "c2", name: "tool_zorblax_add_card", args: { text: "slow builds" } },
      ])
    );
    const turn = askVisitor("add a zorblax card saying flaky CI");
    const card = await confirmation();
    goLive();
    card.resolve(true);
    await turn;

    expect(h.added).toEqual([]);
    expect(calls).toHaveLength(1);
    const s = useAgentStore.getState();
    // The second call never asked.
    expect(s.pendingToolUse).toBeNull();
    expect(s.streaming).toBe(false);
    expect(s.notice?.text).toBe(LIVE_ROOM_NOTE);
    // Each call has its result, so the chat can carry on from here.
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
    expect(s.messages.at(-1)?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "c1",
        content: "Tool not available: tool_zorblax_add_card",
        is_error: true,
      },
      {
        type: "tool_result",
        tool_use_id: "c2",
        content: "Tool not available: tool_zorblax_add_card",
        is_error: true,
      },
    ]);

    // In the room the round is left out of the next request.
    queue.push(textTurn("A retro looks back at the sprint."));
    await askVisitor("What is a retro?");
    expect(posts()[1].tools).toBeUndefined();
    expect(posts()[1].messages.map((m) => m.role)).toEqual(["user", "user"]);

    // After it the round goes back whole: both calls, both results.
    leave();
    queue.push(textTurn("ok"));
    await askVisitor("thanks");
    expect(posts()[2].messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "tool",
      "user",
      "assistant",
      "user",
    ]);
    expect(h.added).toEqual([]);
  });

  it("opens no further round when the room opened while a read ran", async () => {
    h.onRead = goLive;
    queue.push(toolTurn("c1", "tool_zorblax_read_state"));
    await askVisitor("read my zorblax board");

    // The read had started and can't be taken back; nothing follows it.
    expect(calls).toHaveLength(1);
    const s = useAgentStore.getState();
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
    expect(s.streaming).toBe(false);
    expect(s.notice?.text).toBe(LIVE_ROOM_NOTE);
  });

  it("sends a body the route takes when earlier turns used tools", async () => {
    // A call alone, then a call with text beside it, both before the room.
    queue.push(toolTurn("c1", "tool_zorblax_read_state"), textTurn("Your board is empty."));
    await askVisitor("read my zorblax board");
    queue.push(
      toolsTurn(
        [{ id: "c2", name: "tool_zorblax_add_card", args: { text: "flaky CI" } }],
        "Adding it now."
      ),
      textTurn("Added it.")
    );
    const turn = askVisitor("add a zorblax card saying flaky CI");
    (await confirmation()).resolve(true);
    await turn;
    expect(h.added).toEqual(["flaky CI"]);
    expect(calls).toHaveLength(4);

    goLive();
    queue.push(textTurn("A retro looks back at the sprint."));
    await askVisitor("What is a retro?");

    // One request, no tools, no calls and no results: only what was said.
    expect(calls).toHaveLength(5);
    const body = posts()[4];
    expect(body.tools).toBeUndefined();
    expect(body.messages).toEqual([
      { role: "user", content: "read my zorblax board" },
      { role: "assistant", content: "Your board is empty." },
      { role: "user", content: "add a zorblax card saying flaky CI" },
      { role: "assistant", content: "Adding it now." },
      { role: "assistant", content: "Added it." },
      { role: "user", content: "What is a retro?" },
    ]);
    let s = useAgentStore.getState();
    expect(s.notice).toBeNull();
    expect(s.messages.at(-1)?.content).toEqual([
      { type: "text", text: "A retro looks back at the sprint." },
    ]);

    // Words that would act get no tools either.
    queue.push(textTurn("Not while the room is open."));
    await askVisitor("read my zorblax board again");
    expect(calls).toHaveLength(6);
    expect(posts()[5].tools).toBeUndefined();
    expect(posts()[5].messages.every((m) => m.role !== "tool" && !("tool_calls" in m))).toBe(true);
    s = useAgentStore.getState();
    expect(s.notice).toBeNull();

    // The chat kept its calls and results: they go back once the room has closed.
    leave();
    queue.push(textTurn("ok"));
    await askVisitor("thanks");
    const after = posts()[6];
    expect(after.tools?.map((t) => t.function.name)).toEqual(
      expect.arrayContaining(["tool_zorblax_add_card", "tool_zorblax_read_state"])
    );
    expect(after.messages.flatMap((m) => (m.role === "tool" ? [m.tool_call_id] : []))).toEqual([
      "c1",
      "c2",
    ]);
  });
});

describe("the visitor's history", () => {
  const user = (i: number): ChatMessage => ({
    id: `u${i}`,
    role: "user",
    content: [{ type: "text", text: `question ${i}` }],
    createdAt: "2026-11-09T08:00:00Z",
  });
  const reply = (i: number, text = `answer ${i}`): ChatMessage => ({
    id: `a${i}`,
    role: "assistant",
    content: [{ type: "text", text }],
    createdAt: "2026-11-09T08:00:01Z",
  });
  const call = (i: number, n = 1): ChatMessage => ({
    id: `c${i}`,
    role: "assistant",
    content: Array.from({ length: n }, (_, k) => ({
      type: "tool_use" as const,
      id: `call_${i}_${k}`,
      name: "tool_zorblax_read_state",
      input: {},
    })),
    createdAt: "2026-11-09T08:00:01Z",
  });
  const results = (i: number, n = 1, size = 10): ChatMessage => ({
    id: `r${i}`,
    role: "tool",
    content: Array.from({ length: n }, (_, k) => ({
      type: "tool_result" as const,
      tool_use_id: `call_${i}_${k}`,
      content: "y".repeat(size),
    })),
    createdAt: "2026-11-09T08:00:02Z",
  });

  it("sends at most historyMessages, starting at a user message", async () => {
    const earlier = Array.from({ length: 15 }, (_, i) => [user(i), reply(i)]).flat();
    useAgentStore.setState({ messages: earlier });
    queue.push(textTurn("ok"));
    await askVisitor("What is WSJF?");

    const sent = posts()[0].messages;
    expect(sent.length).toBeLessThanOrEqual(VISITOR_LIMITS.historyMessages);
    expect(sent[0].role).toBe("user");
    expect(sent.at(-1)).toEqual({ role: "user", content: "What is WSJF?" });
  });

  it("never separates a tool call from its result", () => {
    // Turn 1 is 6 wire messages (3 results fan out), turn 2 is 11: 17 in all.
    const history = [
      user(1),
      call(1, 3),
      results(1, 3),
      reply(1),
      user(2),
      call(2, 8),
      results(2, 8),
      reply(2),
    ];
    const trimmed = trimVisitorHistory(history, 16);
    expect(trimmed.map((m) => m.id)).toEqual(["u2", "c2", "r2", "a2"]);
    expect(trimVisitorHistory(history, 20)).toEqual(history);
  });

  it("keeps within the character budget too", () => {
    const history = [user(1), call(1), results(1, 1, 5000), reply(1), user(2), reply(2)];
    expect(trimVisitorHistory(history, 16, 4000).map((m) => m.id)).toEqual(["u2", "a2"]);
  });

  it("returns the latest turn whole when even it is over the limit", () => {
    const history = [user(1), reply(1), user(2), call(2, 10), results(2, 10)];
    expect(trimVisitorHistory(history, 5).map((m) => m.id)).toEqual(["u2", "c2", "r2"]);
  });

  it("cuts a long reply before sending it back", async () => {
    useAgentStore.setState({ messages: [user(1), reply(1, "z".repeat(20_000))] });
    queue.push(textTurn("ok"));
    await askVisitor("And then?");
    const back = posts()[0].messages[1] as { content: string };
    expect(back.content.length).toBeLessThanOrEqual(VISITOR_LIMITS.assistantChars);
  });
});

describe("cutToolResult", () => {
  it("leaves short text alone and cuts long text to the limit, marker included", () => {
    expect(cutToolResult("short")).toBe("short");
    const cut = cutToolResult("q".repeat(10_000), 500);
    expect(cut).toHaveLength(500);
    expect(cut).toMatch(/\[cut: the full text was 10000 characters\]$/);
  });

  it("never cuts through an emoji, sending half of it", () => {
    for (const lead of ["", "q"]) {
      const cut = cutToolResult(lead + "\u{1F389}".repeat(5_000), 500);
      expect(cut.length).toBeLessThanOrEqual(500);
      expect(JSON.stringify(cut)).not.toMatch(/\\ud[89a-f][0-9a-f]{2}/i);
    }
  });
});

describe("parseVisitorQuota", () => {
  const headers = (h: Record<string, string>) => new Headers(h);

  it("is null without the daily pair", () => {
    expect(parseVisitorQuota(headers({}))).toBeNull();
    expect(parseVisitorQuota(headers({ [VISITOR_HEADERS.remaining]: "3" }))).toBeNull();
    expect(
      parseVisitorQuota(
        headers({ [VISITOR_HEADERS.remaining]: "x", [VISITOR_HEADERS.limit]: "100" })
      )
    ).toBeNull();
  });

  it("outside busy hours keeps only the window's limit, and stamps when the answer came", () => {
    expect(
      parseVisitorQuota(
        headers({
          [VISITOR_HEADERS.remaining]: "5",
          [VISITOR_HEADERS.limit]: "100",
          [VISITOR_HEADERS.peak]: "0",
          [VISITOR_HEADERS.peakRemaining]: "3",
          [VISITOR_HEADERS.peakLimit]: "15",
          [VISITOR_HEADERS.peakEnds]: "2026-11-09T10:00:00Z",
        }),
        1_700_000_000_000
      )
    ).toEqual({
      remaining: 5,
      limit: 100,
      peak: false,
      peakRemaining: null,
      peakLimit: 15,
      peakEndsAt: null,
      receivedAt: 1_700_000_000_000,
    });
  });
});

describe("the owner's path", () => {
  it("is unchanged: it probes and posts to /api/agent/stream and marks the chat the owner's", async () => {
    queue.push(
      Response.json({ mode: "server", model: "openclaw" }),
      sse([delta({ content: "hi" }), delta({}, "stop"), "[DONE]"], {})
    );
    await sendUserMessage("hello", { userId: "owner-1" });
    expect(calls.map((c) => [c.url, c.init?.method ?? "GET"])).toEqual([
      ["/api/agent/stream", "GET"],
      ["/api/agent/stream", "POST"],
    ]);
    const body = JSON.parse(String(calls[1].init?.body)) as { messages: Array<{ role: string }> };
    expect(body.messages[0].role).toBe("system");
    expect(useAgentStore.getState().chatProfile).toBe("owner");
  });
});

describe("a visitor's Try again and Go on", () => {
  const visitorOpts = { userId: "visitor", profile: "visitor" as const, toolId: null };

  it("asks the same question again as a new message of theirs, once, and saves nothing", async () => {
    queue.push(refusal(502, "upstream_error"), textTurn("Start with what went well."));
    await askVisitor("How do I run a retro?");
    expect(useAgentStore.getState().notice?.kind).toBe("upstream_error");

    expect(await retryLastTurn(visitorOpts)).toBe(true);
    const second = posts()[1];
    expect(second.messages).toEqual([{ role: "user", content: "How do I run a retro?" }]);
    // The route counts it as a new message (it uses one of their allowance).
    const parsed = parseVisitorBody(second);
    expect(parsed.ok && parsed.body.newTurn).toBe(true);
    expect(useAgentStore.getState().messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    for (const [name, fn] of Object.entries(h.persist)) expect(fn, name).not.toHaveBeenCalled();
    expect(h.getAuthBrowserClient).not.toHaveBeenCalled();
  });

  it("is refused once the turn made a change", async () => {
    queue.push(toolTurn("c1", "tool_zorblax_add_card", { text: "flaky CI" }), textTurn("Added."));
    const turn = askVisitor("add a zorblax card saying flaky CI");
    (await confirmation()).resolve(true);
    await turn;
    expect(h.added).toEqual(["flaky CI"]);
    expect(await retryLastTurn(visitorOpts)).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it("goes on with a real message of theirs that the route takes", async () => {
    queue.push(
      sse([delta({ content: "Start with what" }), delta({}, "length"), "[DONE]"]),
      textTurn(" went well.")
    );
    await askVisitor("How do I run a retro?");
    expect(useAgentStore.getState().notice?.kind).toBe("cut_off");

    expect(await goOn(visitorOpts)).toBe(true);
    const next = posts()[1];
    expect(next.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(next.messages.at(-1)).toEqual({ role: "user", content: "Go on" });
    // afterEach checks the route's own parser takes the body, too.
    expect(useAgentStore.getState().notice).toBeNull();
  });
});
