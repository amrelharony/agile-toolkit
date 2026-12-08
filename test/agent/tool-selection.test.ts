/**
 * Tool-selection helpers that keep per-turn trimming correct: ranking against
 * the recent user context (so follow-ups keep their referents) and keeping every
 * tool the transcript already references (so the request body stays valid),
 * and the per-turn tool set that replaced the old "send the whole registry"
 * fallback.
 */

import { describe, it, expect } from "vitest";
import "@/lib/actions/register-all";
import { registry, claudeNameFromId } from "@/lib/actions/registry";
import { tools, getToolById } from "@/lib/constants/tools";
import { rankActionIds } from "@/lib/agent/mascot/kb";
import {
  CORE_WORKSPACE_GROUPS,
  MAX_TOOLS_PER_TURN,
  PAGE_ACTION_GROUPS,
  PAGE_ACTIONS,
  PAGE_READ_GROUPS,
  pageActionGroups,
  pageActions,
  recentUserText,
  selectTurnToolIds,
  toolNamesInHistory,
} from "@/lib/agent/tool-selection";
import type {
  ChatMessage,
  ContentBlock,
  TextBlock,
  ToolUseBlock,
  ToolResultBlock,
} from "@/lib/agent/types";

const text = (t: string): TextBlock => ({ type: "text", text: t });
const toolUse = (name: string): ToolUseBlock => ({
  type: "tool_use",
  id: `t_${name}`,
  name,
  input: {},
});
const toolResult = (): ToolResultBlock => ({
  type: "tool_result",
  tool_use_id: "x",
  content: "{}",
});

let n = 0;
function msg(role: ChatMessage["role"], content: ContentBlock[]): ChatMessage {
  return { id: `m${n++}`, role, content, createdAt: new Date().toISOString() };
}

describe("recentUserText", () => {
  it("concatenates the last 2 user messages oldest-first, skipping non-user roles", () => {
    const msgs = [
      msg("user", [text("create a sprint called Sprint 47")]),
      msg("assistant", [toolUse("workspace_sprint_create")]),
      msg("tool", [toolResult()]),
      msg("user", [text("rename it")]),
    ];
    expect(recentUserText(msgs)).toBe("create a sprint called Sprint 47 rename it");
  });

  it("honours n", () => {
    const msgs = [
      msg("user", [text("one")]),
      msg("user", [text("two")]),
      msg("user", [text("three")]),
    ];
    expect(recentUserText(msgs, 2)).toBe("two three");
    expect(recentUserText(msgs, 1)).toBe("three");
  });

  it("returns '' when there are no user-text messages", () => {
    expect(recentUserText([])).toBe("");
    expect(recentUserText([msg("assistant", [text("hi")])])).toBe("");
  });
});

describe("toolNamesInHistory", () => {
  it("collects assistant tool_use names, deduped across turns", () => {
    const msgs = [
      msg("user", [text("go")]),
      msg("assistant", [text("ok"), toolUse("workspace_sprint_create")]),
      msg("tool", [toolResult()]),
      msg("assistant", [toolUse("workspace_sprint_create"), toolUse("workspace_story_create")]),
    ];
    expect(new Set(toolNamesInHistory(msgs))).toEqual(
      new Set(["workspace_sprint_create", "workspace_story_create"])
    );
  });

  it("returns [] when no tools were called", () => {
    expect(
      toolNamesInHistory([msg("user", [text("hi")]), msg("assistant", [text("hello")])])
    ).toEqual([]);
  });
});

describe("pageActionGroups", () => {
  it("names the page's own groups first, then where else its actions live", () => {
    expect(pageActionGroups("planning-poker")).toEqual([
      "tool.planning_poker",
      "workspace.planning_poker",
      "workspace.poker_estimation_log",
    ]);
    expect(pageActionGroups("retro")).toEqual([
      "tool.retro",
      "workspace.retro",
      "workspace.retro_board",
    ]);
    // Actions under a different name than the page.
    expect(pageActionGroups("ceremony-timer")).toContain("tool.ceremony_cadence");
    // Quick Vote only reads the places its options come from (PAGE_READ_GROUPS).
    expect(pageActionGroups("quick-vote")).toEqual(["tool.quick_vote", "workspace.quick_vote"]);
    // A page with no extras keeps just its two defaults.
    expect(pageActionGroups("model-card")).toEqual(["tool.model_card", "workspace.model_card"]);
  });
});

describe("pageActions", () => {
  const actions = [
    { id: "tool.retro.add_card", category: "write" },
    { id: "tool.retro.list_state", category: "read" },
    { id: "workspace.retro_board.create", category: "write" },
    { id: "workspace.retro_board.list", category: "read" },
    { id: "workspace.story.create", category: "write" },
    { id: "workspace.story.list", category: "read" },
    { id: "workspace.sprint.list", category: "read" },
    { id: "tool.audience_wall.add_wall", category: "write" },
    { id: "tool.audience_wall.room_status", category: "read" },
    { id: "tool.audience_wall.reveal", category: "write" },
    { id: "tool.quick_vote.list_state", category: "read" },
  ];
  const ids = (toolId: string) => pageActions(toolId, actions).map((a) => a.id);

  it("gives the page's own groups' actions, reads first, then writes", () => {
    expect(ids("retro")).toEqual([
      "tool.retro.list_state",
      "workspace.retro_board.list",
      "tool.retro.add_card",
      "workspace.retro_board.create",
    ]);
  });

  it("adds only the reads of the groups a page only reads, after its own", () => {
    // Quick Vote reads backlog items, stories and retro boards.
    expect(ids("quick-vote")).toEqual([
      "tool.quick_vote.list_state",
      "workspace.story.list",
      "workspace.retro_board.list",
    ]);
  });

  it("adds a page's single verbs, and no other action of their group", () => {
    const review = ids("sprint-review");
    expect(review).toContain("tool.audience_wall.room_status");
    expect(review).toContain("tool.audience_wall.reveal");
    expect(review).not.toContain("tool.audience_wall.add_wall");
    expect(review.indexOf("tool.audience_wall.room_status")).toBeLessThan(
      review.indexOf("tool.audience_wall.reveal")
    );
  });

  it("gives a page with no own actions its read groups' reads, then the core reads", () => {
    // Relative Sizing has no actions of its own yet; it reads stories.
    const sizing = ids("relative-sizing");
    expect(sizing[0]).toBe("workspace.story.list");
    expect(sizing).toContain("workspace.sprint.list");
    expect(sizing.filter((id) => id === "workspace.story.list")).toHaveLength(1);
    expect(sizing.every((id) => id.endsWith(".list"))).toBe(true);
  });

  it("leaves the core reads out when asked, and only those", () => {
    const noCore = (toolId: string) =>
      pageActions(toolId, actions, { core: false }).map((a) => a.id);
    expect(noCore("relative-sizing")).toEqual(["workspace.story.list"]);
    expect(noCore("comics")).toEqual([]);
    expect(noCore("retro")).toEqual(ids("retro"));
  });
});

describe("selectTurnToolIds", () => {
  const actions = [
    { id: "tool.retro.add_card", category: "write" },
    { id: "tool.retro.list_state", category: "read" },
    { id: "tool.retro_extra.thing", category: "read" }, // a different tool, same stem
    { id: "workspace.sprint.create", category: "write" },
    { id: "workspace.sprint.list", category: "read" },
    { id: "workspace.story.create", category: "write" },
    { id: "intent.summarize_workspace", category: "intent" },
    { id: "intent.plan_sprint", category: "intent" },
  ];

  it("orders: history, the open tool's reads then writes, ranked, then intents", () => {
    expect(
      selectTurnToolIds({
        actions,
        toolId: "retro",
        rankedIds: ["workspace.sprint.list", "tool.retro.add_card"],
        historyIds: ["workspace.story.create"],
      })
    ).toEqual([
      "workspace.story.create",
      "tool.retro.list_state",
      "tool.retro.add_card",
      "workspace.sprint.list",
      "intent.summarize_workspace",
      "intent.plan_sprint",
    ]);
  });

  it("with no user text (nothing ranked) offers the open tool and the intents, not everything", () => {
    const ids = selectTurnToolIds({ actions, toolId: "retro", rankedIds: [] });
    expect(ids).toEqual([
      "tool.retro.list_state",
      "tool.retro.add_card",
      "intent.summarize_workspace",
      "intent.plan_sprint",
    ]);
    expect(selectTurnToolIds({ actions })).toEqual([
      "intent.summarize_workspace",
      "intent.plan_sprint",
    ]);
  });

  it("matches the page's groups on each action's toolId, so actions kept under another name count", () => {
    const withCadence = [
      ...actions,
      { id: "tool.ceremony_cadence.set", category: "write", toolId: "tool.ceremony_cadence" },
      { id: "tool.ceremony_cadence.get", category: "read", toolId: "tool.ceremony_cadence" },
    ];
    expect(selectTurnToolIds({ actions: withCadence, toolId: "ceremony-timer" })).toEqual([
      "tool.ceremony_cadence.get",
      "tool.ceremony_cadence.set",
      "intent.summarize_workspace",
      "intent.plan_sprint",
    ]);
  });

  it("gives a page with no actions of its own the core workspace reads", () => {
    expect(selectTurnToolIds({ actions, toolId: "tech-radar" })).toEqual([
      "workspace.sprint.list",
      "intent.summarize_workspace",
      "intent.plan_sprint",
    ]);
  });

  it("skips ids the registry doesn't know and never repeats one", () => {
    expect(
      selectTurnToolIds({
        actions,
        rankedIds: ["ghost.action", "workspace.sprint.list", "workspace.sprint.list"],
        historyIds: ["also.ghost", "workspace.sprint.list"],
      })
    ).toEqual(["workspace.sprint.list", "intent.summarize_workspace", "intent.plan_sprint"]);
  });

  it("caps at max, but always keeps every tool the chat already used", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `w.a${i}`, category: "read" }));
    const ranked = many.map((a) => a.id);
    expect(selectTurnToolIds({ actions: many, rankedIds: ranked })).toHaveLength(
      MAX_TOOLS_PER_TURN
    );
    expect(selectTurnToolIds({ actions: many, rankedIds: ranked, max: 5 })).toEqual(
      ranked.slice(0, 5)
    );
    // History past the cap is still sent: dropping one would make the body
    // invalid. It doesn't use up the cap either, so fresh picks still come.
    const history = ranked.slice(90);
    const ids = selectTurnToolIds({
      actions: many,
      rankedIds: ranked,
      historyIds: history,
      max: 5,
    });
    expect(ids).toEqual([...history, ...ranked.slice(0, 5)]);
  });

  it("still offers the open tool after a long conversation used many tools", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `w.a${i}`, category: "read" }));
    const ids = selectTurnToolIds({
      actions: [...actions, ...many],
      toolId: "retro",
      historyIds: many.map((a) => a.id),
    });
    expect(ids).toContain("tool.retro.list_state");
    expect(ids).toContain("intent.plan_sprint");
  });
});

describe("selectTurnToolIds on the real registry", () => {
  const all = registry.list();
  const pick = (opts: { toolId?: string | null; text?: string; history?: string[] }) =>
    selectTurnToolIds({
      actions: all,
      toolId: opts.toolId,
      rankedIds: opts.text ? rankActionIds(opts.text, MAX_TOOLS_PER_TURN) : [],
      historyIds: opts.history,
    });

  it("the registry is far too big to send whole", () => {
    expect(all.length).toBeGreaterThan(MAX_TOOLS_PER_TURN * 4);
  });

  it("never falls back to the whole registry, whatever the ask", () => {
    for (const opts of [
      {},
      { text: "" },
      { text: "hi" },
      { text: "zzqx" },
      { toolId: "planning-poker" },
      { toolId: "planning-poker", text: "do it" },
      { text: "create a sprint called Sprint 47 and add three stories" },
    ]) {
      const ids = pick(opts);
      expect(ids.length).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
      expect(ids.length).toBeLessThan(all.length);
    }
  });

  it("always offers the open tool's own actions, reads first", () => {
    const groups = new Set(pageActionGroups("planning-poker"));
    const own = all.filter((a) => groups.has(a.toolId));
    expect(own.some((a) => a.id.startsWith("tool.planning_poker."))).toBe(true);
    expect(own.some((a) => a.id.startsWith("workspace.poker_estimation_log."))).toBe(true);
    const ids = pick({ toolId: "planning-poker", text: "hi" });
    const reads = own.filter((a) => a.category === "read").length;
    expect(ids.slice(0, own.length).sort()).toEqual(own.map((a) => a.id).sort());
    for (const id of ids.slice(0, reads)) {
      expect(registry.get(id)?.category).toBe("read");
    }
  });

  describe("every page reaches its own actions", () => {
    const groups = new Set(all.map((a) => a.toolId));

    it("PAGE_ACTION_GROUPS names only real pages and real action groups", () => {
      for (const [page, extra] of Object.entries(PAGE_ACTION_GROUPS)) {
        expect(getToolById(page), page).toBeDefined();
        for (const g of extra) expect(groups.has(g), `${page} → ${g}`).toBe(true);
      }
      for (const g of CORE_WORKSPACE_GROUPS) expect(groups.has(g), g).toBe(true);
    });

    it("every tool.* and workspace.* action group belongs to some page", () => {
      const reached = new Set(tools.flatMap((t) => pageActionGroups(t.id)));
      const orphans = Array.from(groups).filter(
        (g) => (g.startsWith("tool.") || g.startsWith("workspace.")) && !reached.has(g)
      );
      // A new group needs a PAGE_ACTION_GROUPS entry (or a page named after
      // it), or the agent only ever finds it through KB ranking.
      expect(orphans).toEqual([]);
    });

    it("a vague ask with nothing ranked still offers each page's actions", () => {
      for (const t of tools) {
        const pageGroups = new Set(pageActionGroups(t.id));
        const own = all.filter((a) => pageGroups.has(a.toolId)).map((a) => a.id);
        const ids = selectTurnToolIds({ actions: all, toolId: t.id, rankedIds: [] });
        expect(ids.length, t.id).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
        if (own.length > 0) {
          // Every own action fits under the cap, so none is cut.
          expect(
            own.filter((id) => !ids.includes(id)),
            t.id
          ).toEqual([]);
        } else {
          // No agent actions for this page's data: the workspace's main reads.
          expect(ids, t.id).toContain("workspace.story.list");
        }
      }
    });

    it("pins the pages whose actions don't live under tool.<id>", () => {
      expect(pick({ toolId: "ceremony-timer", text: "add one" })).toContain(
        "tool.ceremony_cadence.set"
      );
      expect(pick({ toolId: "model-card", text: "add one" })).toContain(
        "workspace.model_card.create"
      );
      expect(pick({ toolId: "retro", text: "what's on this board?" })).toContain(
        "workspace.retro_board.list"
      );
      expect(pick({ toolId: "sprint-planning", text: "add one" })).toContain(
        "workspace.story.create"
      );
      expect(pick({ toolId: "stakeholder-map", text: "add one" })).toContain(
        "workspace.team_member.list"
      );
      // Sprint Review's feedback room is an Audience Wall room.
      const review = pick({ toolId: "sprint-review", text: "reveal the posts" });
      for (const verb of ["room_status", "open_round", "set_open", "reveal", "lower_hands"]) {
        expect(review, verb).toContain(`tool.audience_wall.${verb}`);
      }
      expect(review).toContain("tool.sprint_review.add_feedback");
      // Only the room verbs: not the wall's own writes, scoring or saved sessions.
      const vague = pick({ toolId: "sprint-review" });
      for (const verb of ["room_status", "open_round", "set_open", "reveal", "lower_hands"]) {
        expect(vague, verb).toContain(`tool.audience_wall.${verb}`);
      }
      for (const verb of ["add_wall", "scoring", "list_sessions"]) {
        expect(vague, verb).not.toContain(`tool.audience_wall.${verb}`);
      }
    });

    it("gives the tools plan's phase 3 pages their own CRUDs, the reads they need and their room verbs", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("scrum-guide")).toContain("workspace.scrum_pattern_log.update");
      expect(own("open-space")).toContain("workspace.open_space_event.create");
      expect(own("meddlers")).toEqual(
        expect.arrayContaining([
          "workspace.meddlers_game.create",
          "workspace.reteaming.create",
          "workspace.org_team.create",
          "workspace.team_member.list",
        ])
      );
      expect(own("management-kit")).toEqual(
        expect.arrayContaining([
          "workspace.delegation_board.update",
          "workspace.team_value_set.update",
          "workspace.working_agreement.list",
          "tool.retro.start",
        ])
      );
      expect(own("management-kit")).not.toContain("workspace.working_agreement.update");
      for (const page of ["open-space", "liberating-structures", "buy-a-feature"]) {
        for (const verb of ["room_status", "open_round", "set_open", "reveal", "lower_hands"]) {
          expect(own(page), `${page} ${verb}`).toContain(`tool.audience_wall.${verb}`);
        }
      }
      expect(own("buy-a-feature")).toContain("workspace.product_game.create");
      expect(own("refinement")).toEqual(
        expect.arrayContaining([
          "workspace.multi_team_refinement.create",
          "workspace.org_team.list",
          "tool.refinement.list_sessions",
          "tool.refinement.set_story_team",
        ])
      );
      expect(own("retro")).toContain("workspace.org_team.list");
      expect(own("retro")).toContain("tool.retro.set_card_team");
      expect(own("retro")).not.toContain("workspace.org_team.create");
      expect(own("know-each-other")).toContain("workspace.team_member.list");
      // Coaching Studio lists no one: its reads would hand the team's names to the AI.
      expect(PAGE_READ_GROUPS["coaching-studio"]).toBeUndefined();
    });

    it("gives the assessment pages the rounds' CRUD, and Reteaming its reads only", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      for (const page of ["team-assessments", "feedback-studio", "sm-growth", "team-topologies"]) {
        expect(own(page), page).toEqual(
          expect.arrayContaining([
            "workspace.assessment_round.list",
            "workspace.assessment_round.create",
            "workspace.assessment_round.update",
          ])
        );
      }
      expect(own("reteaming")).toContain("workspace.assessment_round.list");
      expect(own("reteaming")).not.toContain("workspace.assessment_round.create");
      expect(own("reteaming")).not.toContain("workspace.assessment_round.update");
    });

    // P3.1: the six verbs on their own page; the DORA Scorecard shows the
    // culture and AI capabilities line read-only and offers Amr none of them.
    it("gives Team Assessments' page its own verbs, and the DORA Scorecard none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("team-assessments")).toEqual(
        expect.arrayContaining(
          [
            "list_state",
            "get_instrument",
            "log_round",
            "log_conflict_view",
            "set_round",
            "remove_round",
          ].map((verb) => `tool.team_assessments.${verb}`)
        )
      );
      expect(own("dora-scorecard").filter((id) => id.startsWith("tool.team_assessments."))).toEqual(
        []
      );
    });

    // P3.2: the six verbs on their own page; the 1:1 page shows coaching
    // actions under From coaching but offers Amr none of them.
    it("gives Coaching Studio's page its own verbs, and the 1:1 page none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("coaching-studio")).toEqual(
        expect.arrayContaining(
          [
            "list_state",
            "suggest_questions",
            "start_session",
            "add_lines",
            "set_status",
            "log_stances",
          ].map((verb) => `tool.coaching_studio.${verb}`)
        )
      );
      expect(own("one-on-one").filter((id) => id.startsWith("tool.coaching_studio."))).toEqual([]);
    });

    // P3.10a: each tool's verbs on its own page. Team Types plans a change in
    // Reteaming and Reteaming checks load in Team Types, the game plans the
    // move in Reteaming and puts teams on the map, Reteaming records a decision
    // in the Decision Log and suggests a split through Team Mixer, and the game
    // rates on Quick Vote's room, but no page offers Amr another's verbs.
    it("gives Team Types, Reteaming and the Team Structure Game their own verbs, and the pages they reach none of another's", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      const verbs: Record<string, string[]> = {
        "team-topologies": [
          "list_state",
          "add_team",
          "update_team",
          "set_interaction",
          "end_interaction",
          "record_load",
          "remove_team",
        ].map((verb) => `tool.team_topologies.${verb}`),
        reteaming: [
          "list_state",
          "plan",
          "set_people",
          "set_status",
          "check_item",
          "remove_reteaming",
        ].map((verb) => `tool.reteaming.${verb}`),
        meddlers: [
          "list_state",
          "start_game",
          "add_structure",
          "set_placements",
          "add_challenge",
          "rate",
          "choose",
          "remove_game",
        ].map((verb) => `tool.meddlers.${verb}`),
      };
      for (const [page, mine] of Object.entries(verbs)) {
        expect(own(page), page).toEqual(expect.arrayContaining(mine));
        for (const other of [
          ...Object.keys(verbs).filter((p) => p !== page),
          "decision-log",
          "team-mixer",
          "quick-vote",
        ]) {
          expect(
            own(other).filter((id) => mine.includes(id)),
            `${page} on ${other}`
          ).toEqual([]);
        }
      }
    });

    // P3.10c: ADKAR's four lens verbs on its own page, beside its first ones.
    // Its next steps go to the Stakeholder Map, 1:1s, Kudos and the retro, and
    // Ask the group borrows Quick Vote's room, but none of those pages offers
    // Amr the lens verbs.
    it("gives ADKAR's page its lens verbs, and the pages it reaches none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      const verbs = ["set_kotter_step", "add_lean_item", "move_experiment", "set_curve"].map(
        (verb) => `tool.adkar.${verb}`
      );
      expect(own("adkar")).toEqual(expect.arrayContaining(["tool.adkar.list_state", ...verbs]));
      for (const other of ["quick-vote", "kudos", "stakeholder-map", "one-on-one", "retro"]) {
        expect(
          own(other).filter((id) => verbs.includes(id)),
          other
        ).toEqual([]);
      }
    });

    // P3.9a: Flow Games' six verbs on its own page, beside the roster and the
    // flow reads its players and next steps use. Its next steps go to Kanban
    // and Flow Insights, and a debrief line goes to Retro Actions or the
    // Working Agreement, but none of those pages offers Amr its verbs.
    it("gives Flow Games' page its own verbs and reads, and the pages it reaches none of its verbs", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      const verbs = [
        "list_state",
        "compare_batches",
        "start_run",
        "record_round",
        "compute_coin_flip_kanban",
        "compute_debt",
      ].map((verb) => `tool.flow_games.${verb}`);
      expect(own("flow-games")).toEqual(
        expect.arrayContaining([
          ...verbs,
          "workspace.team_member.list",
          "workspace.kanban_board.list",
          "workspace.story.list",
          "workspace.sprint.list",
        ])
      );
      for (const other of ["kanban", "flow-insights", "retro-actions", "working-agreement"]) {
        expect(
          own(other).filter((id) => id.startsWith("tool.flow_games.")),
          other
        ).toEqual([]);
      }
    });

    // P3.9b: Ice Breaker's three verbs on its own page, beside its pair lists'
    // CRUD and the reads its headcount and next step use. The page links to
    // Know Each Other's game and hosts the quiz room, but neither Know Each
    // Other nor Quiz offers Amr Ice Breaker's verbs.
    it("gives Ice Breaker's page its own verbs and reads, and the pages it reaches none of its verbs", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      const verbs = ["list_state", "suggest", "add_lines"].map((verb) => `tool.icebreaker.${verb}`);
      expect(own("icebreaker")).toEqual(
        expect.arrayContaining([
          ...verbs,
          "workspace.quiz_bank.list",
          "workspace.team_member.list",
          "workspace.sprint.list",
          "workspace.ceremony_cadence.list",
        ])
      );
      for (const other of ["know-each-other", "quiz"]) {
        expect(
          own(other).filter((id) => id.startsWith("tool.icebreaker.")),
          other
        ).toEqual([]);
      }
    });

    // P3.8c: the product games' five verbs and the borrowed wall's room verbs
    // on Buy-a-Feature's page; the Hypothesis Tracker, Sprint Planning and the
    // Epic Roadmap take its sends, the box asks the room in Quick Vote, the
    // Audience Wall lends its room and a box links Product Canvas, but none of
    // them offers Amr the product games' verbs.
    it("gives Buy-a-Feature's page the product games' verbs and the wall's room verbs, and the pages it reaches none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      const verbs = [
        "list_product_games",
        "start_product_game",
        "add_product_game_items",
        "move_leaf",
        "set_box",
      ].map((verb) => `tool.buy_a_feature.${verb}`);
      expect(own("buy-a-feature")).toEqual(
        expect.arrayContaining([
          ...verbs,
          "tool.audience_wall.room_status",
          "tool.audience_wall.open_round",
        ])
      );
      for (const page of [
        "hypothesis-tracker",
        "sprint-planning",
        "epic-roadmap",
        "quick-vote",
        "audience-wall",
        "product-canvas",
      ]) {
        expect(
          own(page).filter((id) => verbs.includes(id)),
          page
        ).toEqual([]);
      }
    });

    // P3.8a: the workshop formats' and runs' verbs and the borrowed wall's
    // room verbs on Liberating Structures & Workshops' page; Sprint Planning,
    // Retro Actions, the Retro Board, the Working Agreement and the Hypothesis
    // Tracker take a run's sends, the Audience Wall and Quick Vote lend their
    // rooms, and the Ceremony Timer and Squad Session run a format's steps,
    // but none of them offers Amr the workshop verbs.
    it("gives Liberating Structures & Workshops' page the workshop verbs and the wall's room verbs, and the pages it reaches none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("liberating-structures")).toEqual(
        expect.arrayContaining([
          ...[
            "list_state",
            "find",
            "get_run_aids",
            "toggle_favorite",
            "start_run",
            "add_run_items",
            "mark_items",
            "set_run_status",
          ].map((verb) => `tool.liberating_structures.${verb}`),
          "tool.audience_wall.room_status",
          "tool.audience_wall.open_round",
        ])
      );
      for (const page of [
        "sprint-planning",
        "retro-actions",
        "retro",
        "working-agreement",
        "hypothesis-tracker",
        "audience-wall",
        "quick-vote",
        "ceremony-timer",
        "squad-session",
      ]) {
        expect(
          own(page).filter((id) => id.startsWith("tool.liberating_structures.")),
          page
        ).toEqual([]);
      }
    });

    // P3.8b: the seven verbs and the borrowed wall's room verbs on their own
    // page; Retro Actions and Sprint Planning take its actions, the Audience
    // Wall lends its room and the page links Facilitator Timers, but none of
    // them offers Amr Open Space's verbs.
    it("gives Open Space's page its own verbs and the wall's room verbs, and the pages it reaches none of its own", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("open-space")).toEqual(
        expect.arrayContaining([
          ...[
            "list_state",
            "start_event",
            "add_sessions",
            "place_session",
            "suggest_layout",
            "add_notes",
            "set_status",
          ].map((verb) => `tool.open_space.${verb}`),
          "tool.audience_wall.room_status",
          "tool.audience_wall.open_round",
        ])
      );
      for (const page of [
        "retro-actions",
        "sprint-planning",
        "audience-wall",
        "facilitator-timers",
      ]) {
        expect(
          own(page).filter((id) => id.startsWith("tool.open_space.")),
          page
        ).toEqual([]);
      }
    });

    // P3.5b: the six verbs on their own page; the audit's lines go to the
    // retro, and the page links Coaching Studio's stances and Feedback
    // Studio, but none of them offers Amr Scrum Master Growth's verbs.
    it("gives Scrum Master Growth's page its own verbs, and the retro and the studios none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("sm-growth")).toEqual(
        expect.arrayContaining(
          ["list_state", "get_step", "record_check", "record_audit", "add_step", "set_step"].map(
            (verb) => `tool.sm_growth.${verb}`
          )
        )
      );
      for (const page of ["retro", "retro-actions", "coaching-studio", "feedback-studio"]) {
        expect(
          own(page).filter((id) => id.startsWith("tool.sm_growth.")),
          page
        ).toEqual([]);
      }
    });

    // P3.7: the four verbs on their own page; the Retro Board runs the
    // Celebration Grid, and the Working Agreement takes its rules, but
    // neither offers Amr the kit's verbs.
    it("gives the Management Kit's page its own verbs, and Retro and the Working Agreement none of them", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      expect(own("management-kit")).toEqual(
        expect.arrayContaining(
          ["list_state", "create_board", "add_areas", "set_level"].map(
            (verb) => `tool.management_kit.${verb}`
          )
        )
      );
      for (const page of ["retro", "working-agreement"]) {
        expect(
          own(page).filter((id) => id.startsWith("tool.management_kit.")),
          page
        ).toEqual([]);
      }
    });

    it("gives Quiz and Ice Breaker the quizzes' CRUD, and Know Each Other none", () => {
      const own = (page: string) => pageActions(page, all).map((a) => a.id);
      for (const page of ["quiz", "icebreaker"]) {
        expect(own(page), page).toEqual(
          expect.arrayContaining(["workspace.quiz_bank.list", "workspace.quiz_bank.create"])
        );
      }
      expect(own("quiz")).toContain("workspace.quiz_run.create");
      // Guess the teammate is built in memory from each person's facts.
      expect(own("know-each-other").some((id) => id.startsWith("workspace.quiz_bank."))).toBe(
        false
      );
    });

    it("gives the pages that host a quiz room Amr's room verbs, and nothing else of Quiz's", () => {
      const verbs = ["room_status", "next", "reveal", "open_board", "close_question", "add_time"];
      for (const page of ["quiz", "icebreaker", "know-each-other"]) {
        const own = pageActions(page, all).map((a) => a.id);
        for (const verb of verbs) expect(own, `${page} ${verb}`).toContain(`tool.quiz.${verb}`);
      }
      for (const page of ["icebreaker", "know-each-other"]) {
        expect(PAGE_ACTIONS[page], page).toEqual(verbs.map((v) => `tool.quiz.${v}`));
        // Only the room verbs: every tool.quiz action they get is one of them.
        const quiz = pageActions(page, all).filter((a) => a.id.startsWith("tool.quiz."));
        expect(quiz.map((a) => a.id).sort(), page).toEqual(
          verbs.map((v) => `tool.quiz.${v}`).sort()
        );
      }
      // A vague ask on Ice Breaker still offers them.
      expect(pick({ toolId: "icebreaker" })).toContain("tool.quiz.reveal");
    });

    it("gives Quick Vote the reads of its options' places, and none of their writes", () => {
      const own = pageActions("quick-vote", all).map((a) => a.id);
      const sources = ["workspace.backlog_item", "workspace.story", "workspace.retro_board"];
      // Quick Vote's options come from the backlog, the stories and the retro.
      for (const g of sources) expect(own, g).toContain(`${g}.list`);
      expect(own.indexOf("tool.quick_vote.list_state")).toBeLessThan(
        own.indexOf("workspace.backlog_item.list")
      );
      const ids = pick({ toolId: "quick-vote" });
      for (const g of sources) {
        expect(ids, g).toContain(`${g}.list`);
        for (const verb of ["create", "update", "delete"]) {
          expect(ids, `${g}.${verb}`).not.toContain(`${g}.${verb}`);
        }
      }
    });

    it("keeps every page's actions within one turn's tools", () => {
      for (const t of tools) {
        expect(pageActions(t.id, all).length, t.id).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
      }
    });

    it("PAGE_READ_GROUPS and PAGE_ACTIONS name only real pages, groups with reads and real actions", () => {
      for (const [page, read] of Object.entries(PAGE_READ_GROUPS)) {
        expect(getToolById(page), page).toBeDefined();
        for (const g of read) {
          expect(
            all.some((a) => a.toolId === g && a.category === "read"),
            `${page} reads ${g}`
          ).toBe(true);
        }
      }
      for (const [page, ids] of Object.entries(PAGE_ACTIONS)) {
        expect(getToolById(page), page).toBeDefined();
        for (const id of ids) expect(registry.get(id), `${page} → ${id}`).toBeDefined();
      }
    });

    it("no page both writes and only reads a group, or only reads one of its own", () => {
      for (const [page, read] of Object.entries(PAGE_READ_GROUPS)) {
        const own = pageActionGroups(page);
        for (const g of read) expect(own, `${page} → ${g}`).not.toContain(g);
      }
    });

    it("gives Quick Vote the reads of the places its options come from, after its own", () => {
      const ids = pick({ toolId: "quick-vote", text: "vote on these" });
      const sources = ["workspace.backlog_item", "workspace.story", "workspace.retro_board"];
      for (const g of sources) expect(ids, g).toContain(`${g}.list`);
      expect(ids.indexOf("tool.quick_vote.list_state")).toBeLessThan(
        ids.indexOf("workspace.backlog_item.list")
      );
      // Every read comes before the first write.
      const firstWrite = ids.findIndex((id) => registry.get(id)?.category !== "read");
      for (const g of sources) {
        expect(ids.indexOf(`${g}.list`), g).toBeLessThan(firstWrite);
      }
    });
  });

  it("keeps tools the conversation already used, even off-topic ones", () => {
    const used = "tool.adkar.list_state";
    expect(registry.get(used)).toBeDefined();
    const ids = pick({ toolId: "planning-poker", text: "cast my vote", history: [used] });
    expect(ids[0]).toBe(used);
  });

  it("keeps the request a small fraction of the full tool list", () => {
    const full = JSON.stringify(registry.toOpenAiTools()).length;
    const wanted = new Set(
      pick({ toolId: "retro", text: "add a card about flaky CI" }).map((id) => claudeNameFromId(id))
    );
    const turn = JSON.stringify(
      registry.toOpenAiTools().filter((t) => wanted.has(t.function.name))
    ).length;
    expect(full).toBeGreaterThan(300_000); // ~590 KB measured with 831 actions
    expect(turn).toBeLessThan(full / 5);
  });
});
