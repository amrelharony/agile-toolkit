/**
 * The tools a visitor's chat offers the model (visitor AI), on the real
 * registry (~830 actions, via register-all):
 *
 *  - never the whole registry, and never more than VISITOR_LIMITS.maxTools;
 *  - never a canvas action (they broadcast to live room peers), not even one
 *    the visitor's words rank first;
 *  - the open page's actions, even when the words rank something else (or
 *    nothing at all);
 *  - every tool the history already called, even when ranking and the page
 *    fill the list (the request replays those calls);
 *  - for a plain question, only the open page's reads (nothing off a tool
 *    page), so Amr can still read the board a question turns out to be about;
 *  - nothing at all while the browser has a visitor live room open, in this
 *    tab or another, the history's tools included;
 *  - each description already cut as the visitor route cuts it.
 */

import { afterEach, describe, expect, it } from "vitest";
import "@/lib/actions/register-all";
import { registry, claudeNameFromId } from "@/lib/actions/registry";
import { rankActionIds } from "@/lib/agent/mascot/kb";
import {
  RANKED_FIRST,
  buildVisitorTurnTools,
  isPlainQuestion,
  isVisitorAction,
  selectVisitorToolIds,
} from "@/lib/agent/visitor-tools";
import {
  LIVE_ROOM_KEY_PREFIX,
  enterLiveVisitorRoom,
  inLiveVisitorRoom,
} from "@/lib/realtime/live-visitor-room";
import { pageActions } from "@/lib/agent/tool-selection";
import { VISITOR_LIMITS } from "@/lib/visitor-ai/contract";
import type { ChatMessage } from "@/lib/agent/types";

const user = (text: string, id = "u1"): ChatMessage => ({
  id,
  role: "user",
  content: [{ type: "text", text }],
  createdAt: "2026-11-09T08:00:00Z",
});

const assistantCall = (name: string, id = "a1"): ChatMessage => ({
  id,
  role: "assistant",
  content: [{ type: "tool_use", id: `call_${id}`, name, input: {} }],
  createdAt: "2026-11-09T08:00:01Z",
});

const toolResult = (callId: string, id = "t1"): ChatMessage => ({
  id,
  role: "tool",
  content: [{ type: "tool_result", tool_use_id: callId, content: "{}" }],
  createdAt: "2026-11-09T08:00:02Z",
});

const names = (text: string, toolId: string | null, history: ChatMessage[] = []) =>
  buildVisitorTurnTools(text, [...history, user(text, "latest")], toolId).map(
    (t) => t.function.name
  );

describe("isVisitorAction", () => {
  it("is false for every canvas action and true by default", () => {
    const canvas = registry.list().filter((a) => a.toolId === "tool.canvas");
    expect(canvas.length).toBeGreaterThan(0);
    for (const a of canvas) expect(isVisitorAction(a), a.id).toBe(false);
    expect(isVisitorAction(registry.get("tool.retro.add_card")!)).toBe(true);
    expect(isVisitorAction({})).toBe(true);
  });

  /**
   * Besides the canvas, the verbs that run a live room on the page (they
   * reach the people in it), each named here so a new one is a decision:
   * Audience Wall's room controls, the round an open Quick Vote room
   * asks next, and the live quiz room's controls.
   */
  const LIVE_ROOM_VERBS = [
    "tool.audience_wall.room_status",
    "tool.audience_wall.open_round",
    "tool.audience_wall.set_open",
    "tool.audience_wall.reveal",
    "tool.audience_wall.lower_hands",
    "tool.audience_wall.scoring",
    "tool.quick_vote.start_round",
    "tool.quiz.room_status",
    "tool.quiz.next",
    "tool.quiz.reveal",
    "tool.quiz.open_board",
    "tool.quiz.close_question",
    "tool.quiz.add_time",
  ];

  it("leaves only the canvas actions and the live-room verbs closed to visitors", () => {
    const closed = registry
      .list()
      .filter((a) => !isVisitorAction(a))
      .map((a) => a.id);
    expect(
      closed.filter((id) => !id.startsWith("tool.canvas.")).sort(),
      "closed to visitors"
    ).toEqual([...LIVE_ROOM_VERBS].sort());
  });
});

describe("isPlainQuestion", () => {
  it.each([
    "How do I run a retro?",
    "What is WSJF?",
    "why do teams estimate in points",
    "Explain the Cynefin framework",
    "Is RICE better than ICE?",
    // Naming a board, a step or a phase is still a question about the method.
    "What is a Kanban board?",
    "What's the first step of a retro?",
    "Which phase comes after voting?",
    "What columns does a Kanban board have?",
    "Why do teams use dot votes?",
  ])("treats %j as a plain question", (text) => {
    expect(isPlainQuestion(text)).toBe(true);
  });

  it.each([
    "add a card 'flaky CI'",
    "What's in my backlog?",
    "How do I add a card here?",
    "Rename the sprint to Sprint 48",
    "yes please",
    "",
  ])("does not treat %j as a plain question", (text) => {
    expect(isPlainQuestion(text)).toBe(false);
  });
});

describe("buildVisitorTurnTools on the real registry", () => {
  const total = registry.list().length;

  it.each([
    ["add a card 'flaky CI'", "retro"],
    ["add a sticky to my canvas board", "canvas"],
    ["create a sprint and add stories to my backlog", null],
    ["list everything in my workspace: risks, okrs, impediments, decisions", "sprint"],
  ] as const)("offers at most maxTools for %j on %s, never the full set", (text, toolId) => {
    const offered = names(text, toolId);
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.length).toBeLessThanOrEqual(VISITOR_LIMITS.maxTools);
    expect(offered.length).toBeLessThan(total);
    expect(new Set(offered).size).toBe(offered.length);
  });

  it("never offers a canvas action, even the one the words rank first", () => {
    const text = "add a sticky to my canvas board";
    expect(rankActionIds(text, 1)[0]).toMatch(/^tool\.canvas\./);
    const offered = names(text, "canvas");
    expect(offered.some((n) => n.startsWith("tool_canvas_"))).toBe(false);
    // The page's own (non-canvas) data still gets its actions.
    expect(offered).toContain("workspace_whiteboard_list");
  });

  it("offers the open page's actions", () => {
    const offered = names("add a card 'flaky CI'", "retro");
    expect(offered).toContain("tool_retro_add_card");
    expect(offered).toContain("tool_retro_list_state");
    expect(offered).toContain("workspace_retro_board_list");
  });

  it("sends each description already cut as the visitor route cuts it, so a long one adds no more than the cut to the body", () => {
    const text = "how many cards are on the board?";
    const tools = buildVisitorTurnTools(text, [user(text, "latest")], "retro");
    const { toolDescriptionChars } = VISITOR_LIMITS;
    const whole = registry.get("tool.retro.list_state")?.description ?? "";
    expect(whole.length).toBeGreaterThan(toolDescriptionChars);
    const listState = tools.find((t) => t.function.name === "tool_retro_list_state");
    expect(listState?.function.description).toBe(whole.slice(0, toolDescriptionChars));
    for (const t of tools) {
      const action = registry.resolve(t.function.name);
      expect(t.function.description).toBe(action?.description.slice(0, toolDescriptionChars));
    }
  });

  it("falls back to the page's actions when the words rank nothing", () => {
    const offered = names("zzqx", "retro");
    expect(offered).toContain("tool_retro_add_card");
    // Only the page's own actions and the reads it needs (an overall retro reads the team map).
    const own = new Set(pageActions("retro", registry.list()).map((a) => claudeNameFromId(a.id)));
    expect(offered.filter((n) => !own.has(n))).toEqual([]);
    expect(offered.filter((n) => !/retro/.test(n))).toEqual(["workspace_org_team_list"]);
    // Off a tool page, nothing to fall back on: no tools.
    expect(names("zzqx", null)).toEqual([]);
  });

  it("on Quick Vote, offers where the options come from but never the room's next round", () => {
    for (const text of ["zzqx", "start a vote on our backlog"]) {
      const offered = names(text, "quick-vote");
      expect(offered, text).toContain("tool_quick_vote_list_state");
      expect(offered, text).toContain("workspace_backlog_item_list");
      expect(offered, text).toContain("workspace_story_list");
      expect(offered, text).toContain("workspace_retro_board_list");
      expect(offered, text).not.toContain("tool_quick_vote_start_round");
    }
  });

  it("on Sprint Review, never offers the live wall's room verbs", () => {
    const room = ["room_status", "open_round", "set_open", "reveal", "lower_hands", "scoring"].map(
      (verb) => `tool_audience_wall_${verb}`
    );
    for (const text of ["zzqx", "reveal the posts on the feedback wall"]) {
      const offered = names(text, "sprint-review");
      expect(offered, text).toContain("tool_sprint_review_list_state");
      expect(
        offered.filter((n) => room.includes(n)),
        text
      ).toEqual([]);
    }
    // The page gets the room verbs alone, not the wall's group: a vague ask
    // offers no wall of its own to a visitor either.
    expect(names("zzqx", "sprint-review")).not.toContain("tool_audience_wall_add_wall");
  });

  it("accepts the page as a path", () => {
    expect(names("zzqx", "/retro")).toContain("tool_retro_add_card");
  });

  const isRead = (name: string) => registry.resolve(name)?.category === "read";

  it("offers a plain question only the open page's reads, and nothing off a tool page", () => {
    const offered = names("How do I run a retro?", "retro");
    expect(offered).toContain("tool_retro_list_state");
    expect(offered.every(isRead)).toBe(true);
    // The page's own reads: the retro's, and the team map it reads an
    // overall retro's teams from.
    expect(offered.every((n) => /retro|org_team/.test(n))).toBe(true);
    expect(offered).not.toContain("tool_retro_add_card");
    expect(names("What is WSJF?", null)).toEqual([]);
  });

  it("offers the Scrum Guide's two reads to a plain question that names the Guide, first", () => {
    const reads = ["tool_scrum_guide_search_guide", "tool_scrum_guide_read_section"];
    expect(names("What does the Scrum Guide say about the Sprint Goal?", null)).toEqual(reads);
    // On a tool page the page's own reads follow them, and nothing that changes.
    const onRetro = names("what does the scrum guide say about done?", "retro");
    expect(onRetro.slice(0, 2)).toEqual(reads);
    expect(onRetro).toContain("tool_retro_list_state");
    expect(onRetro.every(isRead)).toBe(true);
  });

  // The core workspace reads stand in for a page's own actions on an action
  // request only: a plain question there is about the page, not the workspace.
  it("offers a plain question on a page with no actions of its own nothing", () => {
    expect(names("What is WSJF?", "comics")).toEqual([]);
    expect(names("Who is on the team?", "comics")).toEqual([]);
    expect(names("What is a tech radar?", "tech-radar")).toEqual([]);
  });

  it("keeps only the history's tools for a plain question on such a page", () => {
    const obscure = "tool.token_cost_tracker.list_state";
    const history = [
      user("how much did we spend on tokens", "u0"),
      assistantCall(claudeNameFromId(obscure)),
      toolResult("call_a1"),
    ];
    expect(names("What is WSJF?", "comics", history)).toEqual([claudeNameFromId(obscure)]);
  });

  it("still offers a plain question the reads a page borrows from another tool", () => {
    const offered = names("How does a three-point estimate work?", "estimation-guide");
    expect(offered).toContain("tool_planning_poker_list_state");
    expect(offered.every(isRead)).toBe(true);
    expect(offered.some((n) => n.startsWith("workspace_"))).toBe(false);
  });

  it("still offers an action request on a page with no actions of its own the core reads", () => {
    const offered = names("zzqx", "comics");
    expect(offered).toContain("workspace_team_member_list");
    expect(offered).toContain("workspace_sprint_list");
    expect(offered.every(isRead)).toBe(true);
  });

  it.each([
    "How many cards and which phase?",
    "Which phase is the board in?",
    "What's left?",
    "What’s still left?",
    "What phase are we in?",
    "What step am I on?",
    "Which card has the most votes?",
    "Has everyone voted?",
  ])("lets Amr read the board for %j, which asks how the open page stands", (text) => {
    const offered = names(text, "retro");
    expect(offered).toContain("tool_retro_list_state");
    expect(offered.every(isRead)).toBe(true);
  });

  it("keeps every tool the history called, even past a full list", () => {
    // An action nothing else this turn would pick.
    const obscure = "tool.token_cost_tracker.list_state";
    expect(registry.get(obscure)).toBeDefined();
    const history = [
      user("how much did we spend on tokens", "u0"),
      assistantCall(claudeNameFromId(obscure)),
      toolResult("call_a1"),
    ];
    const text = "add a card 'flaky CI'";
    const offered = names(text, "retro", history);
    expect(offered).toContain(claudeNameFromId(obscure));
    expect(offered.length).toBeLessThanOrEqual(VISITOR_LIMITS.maxTools);
    // A plain question keeps the history's tools and adds only the page's reads.
    const plain = names("What is WSJF?", "retro", history);
    expect(plain.at(-1)).toBe(claudeNameFromId(obscure));
    expect(plain.every(isRead)).toBe(true);
    expect(names("What is WSJF?", null, history)).toEqual([claudeNameFromId(obscure)]);
  });

  it("drops a canvas call from history instead of offering it", () => {
    const history = [
      user("add a sticky", "u0"),
      assistantCall("tool_canvas_add_sticky"),
      toolResult("call_a1"),
    ];
    expect(names("What is WSJF?", null, history)).toEqual([]);
  });
});

describe("buildVisitorTurnTools in a visitor live room", () => {
  let leaveRoom: (() => void) | null = null;
  const goLive = () => {
    leaveRoom = enterLiveVisitorRoom();
  };
  const leave = () => {
    leaveRoom?.();
    leaveRoom = null;
  };
  afterEach(() => {
    leave();
    expect(inLiveVisitorRoom()).toBe(false);
  });

  const obscure = "tool.token_cost_tracker.list_state";
  const history = [
    user("how much did we spend on tokens", "u0"),
    assistantCall(claudeNameFromId(obscure)),
    toolResult("call_a1"),
  ];

  it("offers nothing while the room is open, whatever the words or the page", () => {
    expect(names("add a card 'flaky CI'", "retro")).toContain("tool_retro_add_card");
    goLive();
    expect(names("add a card 'flaky CI'", "retro")).toEqual([]);
    expect(names("add a card 'flaky CI'", null)).toEqual([]);
    expect(names("read my retro board", "retro")).toEqual([]);
    expect(names("What is WSJF?", "retro")).toEqual([]);
  });

  it("offers nothing from the history either", () => {
    expect(names("What is WSJF?", null, history)).toEqual([claudeNameFromId(obscure)]);
    expect(names("What is WSJF?", "retro", history)).toContain(claudeNameFromId(obscure));
    goLive();
    expect(names("What is WSJF?", null, history)).toEqual([]);
    expect(names("What is WSJF?", "retro", history)).toEqual([]);
    expect(names("add a card 'flaky CI'", "retro", history)).toEqual([]);
  });

  it("offers the tools again once the room has closed", () => {
    goLive();
    expect(names("add a card 'flaky CI'", "retro", history)).toEqual([]);
    leave();
    const offered = names("add a card 'flaky CI'", "retro", history);
    expect(offered).toContain("tool_retro_add_card");
    expect(offered).toContain(claudeNameFromId(obscure));
  });

  it("stays empty until the last of two rooms has closed", () => {
    const first = enterLiveVisitorRoom();
    goLive();
    first();
    expect(names("add a card 'flaky CI'", "retro")).toEqual([]);
    leave();
    expect(names("add a card 'flaky CI'", "retro")).toContain("tool_retro_add_card");
  });

  // The board is in localStorage, which a second tab reads too. That tab has
  // no room of its own, only the stamp the room's tab keeps.
  it("offers nothing while the room is open in another tab of this browser", () => {
    const key = `${LIVE_ROOM_KEY_PREFIX}another-tab`;
    expect(names("add a card 'flaky CI'", "retro")).toContain("tool_retro_add_card");
    window.localStorage.setItem(key, String(Date.now()));
    try {
      expect(names("add a card 'flaky CI'", "retro")).toEqual([]);
      expect(names("read my retro board", "retro")).toEqual([]);
      expect(names("What is WSJF?", "retro", history)).toEqual([]);
    } finally {
      window.localStorage.removeItem(key);
    }
    // The other tab closed its room: the tools are back.
    expect(names("add a card 'flaky CI'", "retro")).toContain("tool_retro_add_card");
  });

  it("leaves selectVisitorToolIds alone: it reads its arguments only", () => {
    const pick = () =>
      selectVisitorToolIds({
        actions: registry.list(),
        rankedIds: rankActionIds("add a card 'flaky CI'"),
        toolId: "retro",
        historyIds: [obscure],
      });
    const before = pick();
    expect(before).toContain("tool.retro.add_card");
    goLive();
    expect(pick()).toEqual(before);
  });
});

describe("selectVisitorToolIds", () => {
  const actions = Array.from({ length: 60 }, (_, i) => ({
    id: `tool.fake.a${i}`,
    toolId: "tool.fake",
    category: i % 2 ? "write" : "read",
  }));
  const ids = actions.map((a) => a.id);

  it("keeps history slots back, then ranked, then the page, then the rest of the ranked", () => {
    const picked = selectVisitorToolIds({
      actions: [...actions, { id: "tool.page.read", toolId: "tool.page", category: "read" }],
      rankedIds: ids.slice(0, 40),
      toolId: "page",
      historyIds: ["tool.fake.a59", "tool.fake.a58"],
      max: 24,
    });
    expect(picked).toHaveLength(24);
    expect(picked.slice(-2)).toEqual(["tool.fake.a59", "tool.fake.a58"]);
    expect(picked.slice(0, RANKED_FIRST)).toEqual(ids.slice(0, RANKED_FIRST));
    expect(picked[RANKED_FIRST]).toBe("tool.page.read");
  });

  it("never exceeds VISITOR_LIMITS.maxTools, whatever max asks for", () => {
    const picked = selectVisitorToolIds({ actions, rankedIds: ids, max: 500 });
    expect(picked).toHaveLength(VISITOR_LIMITS.maxTools);
  });

  it("skips unknown ids and actions closed to visitors", () => {
    const picked = selectVisitorToolIds({
      actions: [...actions.slice(0, 2), { id: "tool.x.closed", category: "write", visitor: false }],
      rankedIds: ["tool.nope", "tool.x.closed", "tool.fake.a0"],
      historyIds: ["tool.x.closed", "tool.gone"],
    });
    expect(picked).toEqual(["tool.fake.a0"]);
  });

  it("still offers the Scrum Guide's two reads to a plain question that names the Guide", () => {
    const actions = [
      { id: "tool.scrum_guide.search_guide", category: "read", toolId: "tool.scrum_guide" },
      { id: "tool.scrum_guide.read_section", category: "read", toolId: "tool.scrum_guide" },
      { id: "tool.retro.list_state", category: "read", toolId: "tool.retro" },
    ];
    expect(selectVisitorToolIds({ actions, plainQuestion: true, guideReads: true })).toEqual([
      "tool.scrum_guide.search_guide",
      "tool.scrum_guide.read_section",
    ]);
    expect(selectVisitorToolIds({ actions, plainQuestion: true })).toEqual([]);
    expect(isPlainQuestion("What does the Scrum Guide say about the Sprint Goal?")).toBe(true);
  });
});
