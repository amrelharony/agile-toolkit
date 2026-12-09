/**
 * tool.open_space.* action coverage, in the browser and over MCP.
 *
 *   1. registration: list_state and suggest_layout read; start_event,
 *      add_sessions, place_session, add_notes and set_status write without
 *      a confirmation; each has an MCP handler; none is kept from visitors
 *   2. list_state: the agenda, the unplaced, the problems, and only the
 *      sends whose target is still there; examples marked and not counted
 *   3. start_event, add_sessions (repeats skipped, the cap), place_session
 *      (by id or by name, a full cell, both or neither; its confirm card
 *      says place or take off, with the agenda's labels), suggest_layout
 *      (writes nothing), add_notes, set_status; every refusal named, and
 *      example events never changed
 *   4. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { readOpenSpaceEvent } from "@/lib/open-space/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  OPEN_SPACE_KIND,
  type OpenSpaceEvent,
  type OpenSpaceSession,
  type RetroBoard,
} from "@/lib/stores/workspace-types";
import { classifyResult } from "@/lib/agent/tool-result-text";
import { readsOnly, toolLabel } from "@/lib/agent/tool-label";

import "@/lib/actions/tools/open-space";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.open_space.${id}`)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.open_space.${id}`)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T09:00:00.000Z";

const session = (
  id: string,
  text: string,
  over: Partial<OpenSpaceSession> = {}
): OpenSpaceSession => ({
  id,
  text,
  col: null,
  row: null,
  order: 0,
  ...over,
});

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  spaces: [
    { id: "big", name: "Big room", seats: 30 },
    { id: "small", name: "Small room", seats: 4 },
  ],
  slots: [
    { id: "s1", label: "10:00", start: "10:00" },
    { id: "s2", label: "11:00", start: "11:00" },
  ],
  sessions: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const stored = (id = "ospace_1") =>
  readOpenSpaceEvent((ws().openSpaceEvents ?? []).find((e) => e.id === id))!;
const seed = (...events: OpenSpaceEvent[]) =>
  useWorkspaceStore.setState({ openSpaceEvents: events });

beforeEach(() => {
  useWorkspaceStore.setState({ openSpaceEvents: [], stories: [], retroBoards: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.open_space: registration", () => {
  it("reads with list_state and suggest_layout, and writes with the rest, for visitors too", () => {
    for (const name of ["list_state", "suggest_layout"]) {
      expect(registry.get(`tool.open_space.${name}`)?.category, name).toBe("read");
    }
    for (const name of [
      "start_event",
      "add_sessions",
      "place_session",
      "add_notes",
      "set_status",
    ]) {
      const action = registry.get(`tool.open_space.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).toBeUndefined();
    }
  });

  it("says agenda, not board, so a canvas board's verbs still rank first for a sticky", () => {
    for (const name of ["list_state", "add_sessions", "place_session", "suggest_layout"]) {
      const text = registry.get(`tool.open_space.${name}`)!.description;
      expect(text, name).toMatch(/agenda/);
      expect(text, name).not.toMatch(/\bboard\b/i);
    }
  });

  it("answers every refusal with a flag the chat reads as one, and reads as reads", () => {
    const status = (x: unknown) => classifyResult({ content: JSON.stringify(x) });
    expect(status({ added: false, skipped: 1, reason: "example" })).toBe("failed");
    expect(status({ placed: false, reason: "taken" })).toBe("failed");
    expect(status({ set: false, reason: "not_found" })).toBe("failed");
    expect(status({ ok: false, reason: "not_found" })).toBe("failed");
    expect(status({ created: true, eventId: "ospace_1" })).toBe("done");
    for (const name of ["list_state", "suggest_layout"]) {
      expect(readsOnly(toolLabel(`tool.open_space.${name}`)), name).toBe(true);
    }
    for (const name of [
      "start_event",
      "add_sessions",
      "place_session",
      "add_notes",
      "set_status",
    ]) {
      expect(readsOnly(toolLabel(`tool.open_space.${name}`)), name).toBe(false);
    }
  });

  it("names the too-big refusal in every write that grows or changes an event", () => {
    const status = (x: unknown) => classifyResult({ content: JSON.stringify(x) });
    expect(status({ placed: false, reason: "too_big" })).toBe("failed");
    expect(status({ set: false, reason: "too_big" })).toBe("failed");
    for (const name of ["add_sessions", "place_session", "add_notes", "set_status"]) {
      expect(registry.get(`tool.open_space.${name}`)!.description, name).toMatch(/'too_big'/);
    }
    for (const name of ["place_session", "set_status"]) {
      expect(registry.get(`tool.open_space.${name}`)!.description, name).toContain(
        "'too_big' (the event is too big to save)"
      );
    }
  });
});

describe("tool.open_space.list_state", () => {
  it("lists the agenda with live sends only, examples marked and left out of the total", async () => {
    const board: RetroBoard = {
      id: "retro:current",
      title: "Retro",
      format: "start-stop-continue",
      cards: [{ id: "card_live", text: "x", column: "start", votes: 0, done: false }],
      createdAt: AT,
      updatedAt: AT,
    } as unknown as RetroBoard;
    useWorkspaceStore.setState({ retroBoards: [board] });
    seed(
      event({
        sessions: [
          session("a", "Tests", {
            col: "small",
            row: "s1",
            owner: "Ana",
            interest: 9,
            notes: ["n"],
            actions: [
              {
                id: "a1",
                text: "Quarantine",
                sentTo: [
                  { route: "retro-action", targetId: "card_live", at: LATER },
                  { route: "backlog-story", targetId: "story_gone", at: LATER },
                ],
              },
            ],
          }),
          session("b", "Docs"),
        ],
      }),
      event({ id: "example-os-event", createdAt: LATER })
    );
    const out = await run<{
      total: number;
      events: {
        id: string;
        example: boolean;
        unplaced: number;
        problems: string[];
        sessions: {
          slot: string | null;
          space: string | null;
          going: number;
          actions: { sentTo: string[] }[];
        }[];
      }[];
    }>("list_state");
    expect(out.total).toBe(1);
    expect(out.events.map((e) => [e.id, e.example])).toEqual([
      ["example-os-event", true],
      ["ospace_1", false],
    ]);
    const e = out.events[1];
    expect(e.sessions[0]).toMatchObject({ slot: "10:00", space: "Small room", going: 9 });
    expect(e.sessions[0].actions[0].sentTo).toEqual(["retro-action"]);
    expect(e.sessions[1]).toMatchObject({ slot: null, space: null });
    expect(e.unplaced).toBe(1);
    expect(e.problems).toEqual([
      "“Tests” has 9 going, and Small room seats 4.",
      "1 session isn't placed yet.",
    ]);
  });
});

describe("tool.open_space writes", () => {
  it("starts an event with the default spaces and slots, or its own", async () => {
    const out = await run<{ created: true; eventId: string }>("start_event", {
      title: "Guild day",
      theme: "Why?",
      date: "2026-12-04",
    });
    expect(out.created).toBe(true);
    const e = stored(out.eventId);
    expect(e.spaces.map((s) => s.name)).toEqual(["Space A", "Space B", "Space C", "Space D"]);
    expect(e.slots.map((s) => [s.label, s.start])).toEqual([
      ["10:00", "10:00"],
      ["11:00", "11:00"],
      ["13:30", "13:30"],
    ]);
    expect(e).toMatchObject({ status: "open", date: "2026-12-04", sessions: [] });
    const own = await run<{ eventId: string }>("start_event", {
      title: "Day two",
      theme: "Why?",
      spaces: ["Hall", "hall", "Kitchen"],
      slots: ["Morning", "14:00"],
    });
    expect(stored(own.eventId).spaces.map((s) => s.name)).toEqual(["Hall", "Kitchen"]);
    expect(stored(own.eventId).slots).toEqual([
      { id: "slot-1", label: "Morning" },
      { id: "slot-2", label: "14:00", start: "14:00" },
    ]);
  });

  it("adds sessions, skipping repeats, and refuses the example", async () => {
    seed(event({ sessions: [session("a", "Flaky tests")] }));
    const out = await run("add_sessions", {
      eventId: "ospace_1",
      sessions: [
        { title: "flaky TESTS" },
        { title: "Docs", convener: "Ana", detail: "Where are they?", going: 6 },
        { title: "docs" },
      ],
    });
    expect(out).toEqual({ added: 1, skipped: 2 });
    expect(stored().sessions.at(-1)).toMatchObject({
      text: "Docs",
      owner: "Ana",
      note: "Where are they?",
      interest: 6,
      col: null,
    });
    expect(stored().updatedAt).not.toBe(AT);
    expect(
      await run("add_sessions", { eventId: "ospace_1", sessions: [{ title: "Docs" }] })
    ).toEqual({ added: false, skipped: 1, reason: "already_there" });
    expect(await run("add_sessions", { eventId: "nope", sessions: [{ title: "X" }] })).toEqual({
      added: false,
      skipped: 1,
      reason: "not_found",
    });
    seed(event({ id: "example-os-event" }));
    expect(
      await run("add_sessions", { eventId: "example-os-event", sessions: [{ title: "X" }] })
    ).toEqual({ added: false, skipped: 1, reason: "example" });
  });

  it("stops at the event's cap of 48 sessions", async () => {
    seed(event({ sessions: Array.from({ length: 47 }, (_, i) => session(`s${i}`, `S${i}`)) }));
    expect(
      await run("add_sessions", {
        eventId: "ospace_1",
        sessions: [{ title: "One" }, { title: "Two" }],
      })
    ).toEqual({ added: 1, skipped: 1, reason: "full" });
    expect(stored().sessions).toHaveLength(48);
  });

  it("places a session by id or by name, refuses a full cell, and takes it off the agenda", async () => {
    seed(
      event({
        sessions: [
          session("a", "Tests", { owner: "Ana", interest: 9 }),
          session("b", "Docs", { owner: "ana", col: "big", row: "s1" }),
        ],
      })
    );
    const placed = await run("place_session", {
      eventId: "ospace_1",
      sessionId: "a",
      slot: "10:00",
      space: "small room",
    });
    expect(placed).toEqual({
      placed: true,
      slot: "10:00",
      space: "Small room",
      clashes: [
        "Ana convenes 2 sessions at 10:00: “Tests” and “Docs”.",
        "“Tests” has 9 going, and Small room seats 4.",
      ],
    });
    expect(stored().sessions.find((s) => s.id === "a")).toMatchObject({ col: "small", row: "s1" });
    expect(
      await run("place_session", { eventId: "ospace_1", sessionId: "a", slot: "s1", space: "big" })
    ).toEqual({ placed: false, reason: "taken" });
    expect(
      await run("place_session", { eventId: "ospace_1", sessionId: "a", slot: "s1", space: null })
    ).toEqual({ placed: false, reason: "needs_both" });
    expect(
      await run("place_session", {
        eventId: "ospace_1",
        sessionId: "a",
        slot: "noon",
        space: "big",
      })
    ).toEqual({ placed: false, reason: "unknown_slot" });
    expect(
      await run("place_session", { eventId: "ospace_1", sessionId: "a", slot: "s2", space: "Roof" })
    ).toEqual({ placed: false, reason: "unknown_space" });
    expect(
      await run("place_session", { eventId: "ospace_1", sessionId: "zz", slot: "s2", space: "big" })
    ).toEqual({ placed: false, reason: "not_found" });
    expect(
      await run("place_session", { eventId: "ospace_1", sessionId: "a", slot: null, space: null })
    ).toMatchObject({ placed: true, slot: null, space: null });
    expect(stored().sessions.find((s) => s.id === "a")).toMatchObject({ col: null, row: null });
  });

  it("says on the confirm card whether it places or takes off, with the agenda's labels", async () => {
    const action = registry.get("tool.open_space.place_session")!;
    const label = (p: Record<string, unknown>) =>
      (action.confirmLabel as (params: unknown) => string)(p);
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse({ eventId: "ospace_1", ...p }) as never);
    seed(
      event({
        spaces: [
          { id: "space-1", name: "Big room", seats: 30 },
          { id: "space-3", name: "Garden", seats: 8 },
        ],
        slots: [
          { id: "slot-1", label: "10:00", start: "10:00" },
          { id: "slot-2", label: "11:00", start: "11:00" },
        ],
        sessions: [session("a", "Tests"), session("b", "Docs", { col: "space-3", row: "slot-1" })],
      })
    );
    // By lane id, as list_state hands them out: the space's name and the slot's label.
    const place = { sessionId: "a", slot: "slot-2", space: "space-3" };
    expect(label(place)).toBe("Place this session");
    expect(await detail(place)).toBe("Session: “Tests” · Space: Garden · Time slot: 11:00");
    expect(await detail({ sessionId: "a", slot: "11:00", space: "big room" })).toBe(
      "Session: “Tests” · Space: Big room · Time slot: 11:00"
    );
    // Both null: off the agenda, saying where it was, where the card said "Place" and nothing.
    const off = { sessionId: "b", slot: null, space: null };
    expect(label(off)).toBe("Take this session off the agenda");
    expect(await detail(off)).toBe("Session: “Docs” · From: Garden, 10:00");
    // place_session would refuse: the card falls back to its own reading.
    expect(await detail({ sessionId: "a", slot: "slot-1", space: "space-3" })).toBeNull();
    expect(await detail({ sessionId: "a", slot: "slot-1", space: null })).toBeNull();
    expect(await detail({ sessionId: "a", slot: "noon", space: "space-3" })).toBeNull();
    expect(await detail({ sessionId: "zz", slot: null, space: null })).toBeNull();
  });

  it("suggests a layout and writes nothing", async () => {
    seed(
      event({
        sessions: [session("a", "Tests", { interest: 9 }), session("b", "Docs", { interest: 2 })],
      })
    );
    const out = await run("suggest_layout", { eventId: "ospace_1" });
    expect(out).toEqual({
      placements: [
        {
          sessionId: "a",
          title: "Tests",
          slotId: "s1",
          slot: "10:00",
          spaceId: "big",
          space: "Big room",
        },
        {
          sessionId: "b",
          title: "Docs",
          slotId: "s2",
          slot: "11:00",
          spaceId: "small",
          space: "Small room",
        },
      ],
      unplaced: [],
      notes: [],
    });
    expect(stored().sessions.every((s) => s.col === null)).toBe(true);
    expect(await run("suggest_layout", { eventId: "nope" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("adds notes and actions within a session's room", async () => {
    seed(event({ sessions: [session("a", "Tests", { notes: ["One"] })] }));
    const out = await run("add_notes", {
      eventId: "ospace_1",
      sessionId: "a",
      notes: ["one", "Two"],
      actions: [{ text: "Quarantine the flakiest", owner: "Bo" }],
    });
    expect(out).toEqual({ added: 2, skipped: 1 });
    const s = stored().sessions[0];
    expect(s.notes).toEqual(["One", "Two"]);
    expect(s.actions).toEqual([
      { id: expect.stringMatching(/^osa_/), text: "Quarantine the flakiest", owner: "Bo" },
    ]);
    seed(
      event({
        sessions: [session("a", "Tests", { notes: Array.from({ length: 6 }, (_, i) => `n${i}`) })],
      })
    );
    expect(
      await run("add_notes", { eventId: "ospace_1", sessionId: "a", notes: ["More"] })
    ).toEqual({
      added: false,
      skipped: 1,
      reason: "full",
    });
  });

  it("names the event and quotes the sessions add_sessions adds on the confirm card", async () => {
    const action = registry.get("tool.open_space.add_sessions")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    seed(event({ sessions: [session("a", "Flaky tests")] }), event({ id: "example-os-event" }));
    expect(
      await detail({
        eventId: "ospace_1",
        sessions: [
          { title: "flaky TESTS" },
          { title: "Docs", convener: "Ana" },
          { title: "Pairing" },
          { title: "docs" },
          { title: "On-call" },
        ],
      })
    ).toBe("Event: “Guild day” · Sessions: “Docs”, “Pairing” and 1 more");
    // The card reads the plan only: nothing is written.
    expect(stored().sessions).toHaveLength(1);
    // add_sessions would refuse: the card falls back to its own reading.
    const one = [{ title: "X" }];
    expect(await detail({ eventId: "ospace_1", sessions: [{ title: "Flaky tests" }] })).toBeNull();
    expect(await detail({ eventId: "nope", sessions: one })).toBeNull();
    expect(await detail({ eventId: "example-os-event", sessions: one })).toBeNull();
    seed(event({ sessions: Array.from({ length: 48 }, (_, i) => session(`s${i}`, `S${i}`)) }));
    expect(await detail({ eventId: "ospace_1", sessions: one })).toBeNull();
  });

  it("names the session and quotes the notes and actions add_notes adds on the confirm card", async () => {
    const action = registry.get("tool.open_space.add_notes")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    seed(event({ sessions: [session("a", "Tests", { notes: ["One"] })] }));
    expect(
      await detail({
        eventId: "ospace_1",
        sessionId: "a",
        notes: ["one", "Two"],
        actions: [{ text: "Quarantine the flakiest", owner: "Bo" }, { text: "Ask QA" }],
      })
    ).toBe("Session: “Tests” · Notes: “Two” · Actions: “Quarantine the flakiest” (Bo), “Ask QA”");
    expect(
      await detail({ eventId: "ospace_1", sessionId: "a", actions: [{ text: "Ask QA" }] })
    ).toBe("Session: “Tests” · Actions: “Ask QA”");
    // The card reads the plan only: nothing is written.
    expect(stored().sessions[0].notes).toEqual(["One"]);
    // add_notes would refuse: the card falls back to its own reading.
    expect(await detail({ eventId: "ospace_1", sessionId: "a", notes: ["ONE"] })).toBeNull();
    expect(await detail({ eventId: "ospace_1", sessionId: "zz", notes: ["Two"] })).toBeNull();
    expect(await detail({ eventId: "nope", sessionId: "a", notes: ["Two"] })).toBeNull();
    seed(
      event({
        sessions: [session("a", "Tests", { notes: Array.from({ length: 6 }, (_, i) => `n${i}`) })],
      })
    );
    expect(await detail({ eventId: "ospace_1", sessionId: "a", notes: ["More"] })).toBeNull();
  });

  it("closes and reopens an event", async () => {
    seed(event());
    expect(await run("set_status", { eventId: "ospace_1", status: "closed" })).toEqual({
      set: true,
      status: "closed",
    });
    expect(stored().closedAt).toBeDefined();
    expect(await run("set_status", { eventId: "ospace_1", status: "open" })).toEqual({
      set: true,
      status: "open",
    });
    expect(stored().closedAt).toBeUndefined();
    seed(event({ id: "example-os-event" }));
    expect(await run("set_status", { eventId: "example-os-event", status: "closed" })).toEqual({
      set: false,
      reason: "example",
    });
  });

  it("names the event on the confirm card, and says whether it closes or reopens", async () => {
    const action = registry.get("tool.open_space.set_status")!;
    const label = (p: Record<string, unknown>) =>
      (action.confirmLabel as (params: unknown) => string)(p);
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    seed(event(), event({ id: "example-os-event" }));
    expect(label({ eventId: "ospace_1", status: "closed" })).toBe("Close this event");
    expect(label({ eventId: "ospace_1", status: "open" })).toBe("Reopen this event");
    expect(await detail({ eventId: "ospace_1", status: "closed" })).toBe("Event: “Guild day”");
    // set_status would refuse: the card falls back to its own reading.
    expect(await detail({ eventId: "example-os-event", status: "closed" })).toBeNull();
    expect(await detail({ eventId: "ospace_9", status: "closed" })).toBeNull();
  });
});

describe("tool.open_space over MCP", () => {
  it("reads and writes the user's rows, never the browser's", async () => {
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(
      event({ sessions: [session("a", "Tests")] }) as never
    );
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === OPEN_SPACE_KIND ? ([event()] as never) : ([] as never)
    );
    const listed = await runMcp<{ total: number }>("list_state");
    expect(listed.total).toBe(1);
    const placed = await runMcp("place_session", {
      eventId: "ospace_1",
      sessionId: "a",
      slot: "s2",
      space: "big",
    });
    expect(placed).toMatchObject({ placed: true, slot: "11:00", space: "Big room" });
    const [, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls.at(-1)!;
    expect(kind).toBe(OPEN_SPACE_KIND);
    expect((row as OpenSpaceEvent).sessions[0]).toMatchObject({ col: "big", row: "s2" });
    const started = await runMcp<{ eventId: string }>("start_event", { title: "T", theme: "Why?" });
    expect(started.eventId).toMatch(/^ospace_/);
    expect(ws().openSpaceEvents).toEqual([]);
  });

  it("reports a send as live only while its target row is there", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) => {
      if (kind === OPEN_SPACE_KIND) {
        return [
          event({
            sessions: [
              session("a", "Tests", {
                actions: [
                  {
                    id: "a1",
                    text: "Go",
                    sentTo: [
                      { route: "backlog-story", targetId: "story_1", at: LATER },
                      { route: "retro-action", targetId: "gone", at: LATER },
                    ],
                  },
                ],
              }),
            ],
          }),
        ] as never;
      }
      if (kind === "workspace:story") return [{ id: "story_1" }] as never;
      return [] as never;
    });
    const out = await runMcp<{ events: { sessions: { actions: { sentTo: string[] }[] }[] }[] }>(
      "list_state"
    );
    expect(out.events[0].sessions[0].actions[0].sentTo).toEqual(["backlog-story"]);
  });
});
