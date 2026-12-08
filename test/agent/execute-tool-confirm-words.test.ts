/**
 * The confirm card's detail line says things the way the page does, for the
 * real registered actions (the visitor's path, so every write asks):
 *
 *  - A day reads "8 Dec 2026" wherever the reader is (never through UTC), a
 *    time with its day and hour.
 *  - A generated workspace update reads its patch by the entity's own fields
 *    (wordsSchema), so a status reads "In progress"; validation is as before.
 *  - Awkward argument names read in the page's words ("To", "Class of
 *    service"), a switch as a phrase, a 0-based position from 1.
 *  - A UUID is never shown: bare or prefixed ("list_…", "role-…"), alone or
 *    in a short list. A name that only looks generated is shown.
 *  - Actions with their own line (confirmDetail) name things by the page's
 *    labels: the kudos card, the poker scale, the Picker's list, the Kanban
 *    card and column, the value stream stage and its position, the DORA
 *    change failure rate and the SLO target as percents.
 *
 * Each test runs executeToolUse with a confirm that says no, so no handler
 * runs and nothing is written.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/register-all";
import { executeToolUse } from "@/lib/agent/execute-tool";
import type { ConfirmPrompt, ToolUseBlock } from "@/lib/agent/types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID, type KanbanBoard } from "@/lib/stores/workspace-types";
import { PICKER_INITIAL } from "@/lib/picker/model";
import { usePickerStore } from "@/lib/picker/store";
import { cardName, episodeDesign } from "@/lib/kudos/card-designs";
import { FLOW_COLUMNS } from "@/app/(tools)/kanban/flow-view";

const UUID = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";

/** What the card asks before `name` runs with `input`; the confirm says no. */
async function promptFor(name: string, input: Record<string, unknown>): Promise<ConfirmPrompt> {
  const confirm = vi.fn().mockResolvedValue(false);
  const block: ToolUseBlock = { type: "tool_use", id: "tu_words", name, input };
  const result = await executeToolUse(block, {
    userId: "visitor",
    confirm,
    autoApprove: false,
    forceConfirmWrites: true,
  });
  // Checked and asked: an input the schema refused never reaches the card.
  expect(result.content, String(result.content)).toMatch(/^User denied/);
  expect(confirm).toHaveBeenCalledTimes(1);
  return confirm.mock.calls[0][0] as ConfirmPrompt;
}

const detailOf = async (name: string, input: Record<string, unknown>) =>
  (await promptFor(name, input)).detail;

/** Run `body` with the machine's time zone set to `zone`, as the user's browser would be. */
async function inZone<T>(zone: string, body: () => Promise<T>): Promise<T> {
  const before = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  process.env.TZ = zone;
  try {
    return await body();
  } finally {
    process.env.TZ = before;
  }
}

const SPRINT = { name: "Sprint 48", pointsPlanned: 20, status: "planned" };

describe("the card's own reading of the arguments", () => {
  it("reads a day as that day wherever the reader is, never through UTC", async () => {
    const entity = { ...SPRINT, startDate: "2026-12-08", endDate: "2026-12-22" };
    // West of Greenwich a UTC read would say the 7th; far east, the same day
    // still. (The checked entity keeps the schema's order: name first.)
    for (const zone of ["America/Los_Angeles", "Pacific/Kiritimati", "Europe/London"]) {
      const detail = await inZone(zone, () => detailOf("workspace_sprint_create", { entity }));
      expect(detail, zone).toBe(
        "Name: “Sprint 48” · Start date: 8 Dec 2026 · End date: 22 Dec 2026 · 2 more"
      );
    }
  });

  it("reads a time with its day, month, year and hour, in the reader's own zone", async () => {
    // A time with no zone is the reader's own clock.
    const local = await inZone("Asia/Tokyo", () =>
      detailOf("workspace_sprint_update", {
        id: "sprint_1",
        patch: { endDate: "2026-12-22T10:00" },
      })
    );
    expect(local).toBe("End date: 22 Dec 2026, 10:00");
    // A UTC time reads in the zone the reader is in.
    const utc = { id: "sprint_1", patch: { endDate: "2026-12-22T10:00:00.000Z" } };
    expect(await inZone("Europe/London", () => detailOf("workspace_sprint_update", utc))).toBe(
      "End date: 22 Dec 2026, 10:00"
    );
    expect(await inZone("Asia/Tokyo", () => detailOf("workspace_sprint_update", utc))).toBe(
      "End date: 22 Dec 2026, 19:00"
    );
  });

  it("leaves a day that doesn't exist as it was written", async () => {
    const detail = await detailOf("workspace_sprint_update", {
      id: "sprint_1",
      patch: { endDate: "2026-02-30" },
    });
    expect(detail).toBe("End date: “2026-02-30”");
  });

  it("leaves out a bug's or an idea's id kept under a key that doesn't say id", async () => {
    // Prefixed nanoids, no UUID, under duplicateOf and mergeInto (ID_VALUE_KEYS).
    expect(
      await detailOf("workspace_bug_report_update", {
        id: "bug_A1b2C3d4",
        patch: { status: "closed", closeReason: "duplicate", duplicateOf: "bug_P8sL2vN4" },
      })
    ).toBe("Status: Closed · Close reason: Duplicate");
    // No such idea, so triage_idea's own line falls back to the card's reading.
    useWorkspaceStore.setState({ productCanvases: [] });
    expect(
      await detailOf("tool_product_canvas_triage_idea", {
        canvasId: "pcanvas_Id000001",
        status: "merged",
        mergeInto: "pcanvas_Zx98Yw76",
      })
    ).toBe("Status: Merged");
    // No such round, so set_round's own line falls back: its partner's id stays off it.
    useWorkspaceStore.setState({ assessmentRounds: [] });
    expect(
      await detailOf("tool_team_assessments_set_round", {
        roundId: "asmt_Ab12Cd34",
        name: "Q3 check",
        pairWith: "asmt_Qr56St78",
      })
    ).toBe("Name: “Q3 check”");
  });

  it("reads a generated update's patch by the entity's own fields", async () => {
    const sprint = await inZone("Europe/London", () =>
      detailOf("workspace_sprint_update", {
        id: "sprint_1",
        patch: { status: "active", endDate: "2026-12-22" },
      })
    );
    expect(sprint).toBe("Status: Active · End date: 22 Dec 2026");
    const story = await detailOf("workspace_story_update", {
      id: "story_1",
      patch: { status: "in_progress" },
    });
    expect(story).toBe("Status: In progress");
    expect(story).not.toContain("in_progress");
  });

  it("reads an object inside a patch or an entity by its fields, where the card showed nothing", async () => {
    // A test session's charter: the card left it out, and showed only minutes and status.
    const session = await detailOf("workspace_test_session_create", {
      entity: {
        charter: { target: "Checkout", toLearn: "where coupons fail" },
        minutes: 60,
        status: "planned",
        notes: [],
      },
    });
    expect(session).toBe(
      "Target: “Checkout” · To learn: “where coupons fail” · Minutes: 60 · 1 more"
    );
    // A product canvas's intake: the card was empty.
    const intake = await detailOf("workspace_product_canvas_update", {
      id: "pcanvas_1",
      patch: { intake: { requesters: ["Sales"], source: "customer", demand: 3 } },
    });
    expect(intake).toBe("Requesters: “Sales” · Source: Customer · Demand: 3");
  });

  it("leaves out the plan a hiring plan was copied from: an id", async () => {
    const detail = await detailOf("workspace_hiring_plan_update", {
      id: "hire_1",
      patch: { role: "Scrum Master", copiedFrom: "hire_Ab12Cd34" },
    });
    expect(detail).toBe("Role: “Scrum Master”");
  });

  it("checks an update exactly as before: a value the entity doesn't have is quoted, not dressed up", async () => {
    const update = registry.get("workspace.story.update")!;
    expect(update.paramsSchema.safeParse({ id: "s", patch: { status: "bogus" } }).success).toBe(
      true
    );
    expect(await detailOf("workspace_story_update", { id: "s", patch: { status: "bogus" } })).toBe(
      "Status: “bogus”"
    );
  });

  it("gives every generated update a words schema with the entity's fields, refinements and all", () => {
    const updates = registry
      .list()
      .filter((a) => a.id.startsWith("workspace.") && a.name === "update");
    expect(updates.length).toBeGreaterThan(20);
    for (const action of updates) {
      expect(action.wordsSchema, action.id).toBeInstanceOf(z.ZodObject);
      const shape = (action.wordsSchema as z.ZodObject).shape;
      expect(Object.keys(shape).sort(), action.id).toEqual(["id", "patch"]);
      // The arguments are still checked as a plain record.
      expect(
        action.paramsSchema.safeParse({ id: "x", patch: { anything: 1 } }).success,
        action.id
      ).toBe(true);
    }
  });

  it("says awkward argument names in the page's words, and a switch as a phrase", async () => {
    const mix = await detailOf("tool_team_mixer_make_groups", {
      fromRoster: true,
      mode: "pairs",
      odd: "trio",
    });
    expect(mix).toBe(
      "Everyone on the Team page · Mode: Pairs · With an odd number of people: Trio"
    );
    expect(mix).not.toMatch(/From roster|Odd:|yes/);
    // Off, a switch changes nothing, so it isn't on the card.
    expect(
      await detailOf("tool_team_mixer_make_groups", { fromRoster: false, mode: "groups" })
    ).toBe("Mode: Groups");
    const card = await detailOf("tool_kanban_add_card", {
      title: "Fix login",
      column: "in_progress",
      class: "fixed_date",
    });
    expect(card).toBe("Title: “Fix login” · Column: In progress · Class of service: Fixed date");
  });

  it("never shows an id, bare or prefixed, alone or in a short list", async () => {
    // A saved list or a role the Picker doesn't have, asked for by id.
    const add = await detailOf("tool_picker_add_names", { names: ["Ana"], list: `list_${UUID}` });
    expect(add).toBe("Names: “Ana” · List: a saved list");
    expect(await detailOf("tool_picker_rotate_role", { role: `role-${UUID}` })).toBe(
      "Role: a role it doesn't have"
    );
    // The Picker's own fixed ids: a built-in role it no longer has, the example's list.
    usePickerStore.setState({ ...PICKER_INITIAL, roles: [] });
    expect(await detailOf("tool_picker_rotate_role", { role: "role-facilitator" })).toBe(
      "Role: a role it doesn't have"
    );
    expect(await detailOf("tool_picker_spin", { source: "example-list-aurora" })).toBe(
      "Names from: a saved list"
    );
    expect(
      await detailOf("tool_picker_add_names", { names: ["Ana"], list: "example-list-aurora" })
    ).toBe("Names: “Ana” · List: a saved list");
    usePickerStore.setState({ ...PICKER_INITIAL });
    const ids = await detailOf("__confirmwords_probe", {
      picks: [`list_${UUID}`, `role-${UUID}`],
    });
    expect(ids).toBe("Picks: 2 items");
    const mixed = await detailOf("__confirmwords_probe", { picks: [`role-${UUID}`, "Ana"] });
    expect(mixed).toBe("Picks: “Ana”");
    // A stored key is no id: it is shown as written.
    expect(await detailOf("__confirmwords_probe", { picks: ["went-well"] })).toBe(
      "Picks: “went-well”"
    );
  });

  it("shows a name that only looks generated, whatever key holds it", async () => {
    // Only a UUID is surely an id. A service, a component or a short code
    // with a digit in it is the thing the reader approves.
    const threat = await detailOf("tool_threat_model_add_threat", {
      service: "order-service2",
      category: "spoofing",
      severity: 3,
    });
    expect(threat).toContain("Service: “order-service2”");
    const probe = await detailOf("__confirmwords_probe", { picks: ["custom-AbC12xyZ"] });
    expect(probe).toBe("Picks: “custom-AbC12xyZ”");
  });

  it("keeps names people write on the card, however much they look like an id", async () => {
    // A model's name, a flag's name and a card's title with numbers in them
    // are what the reader approves: dropping them would leave the card blank.
    expect(
      await detailOf("tool_llm_eval_tracker_record_eval", {
        model: "claude-opus-4-7",
        dataset: "faithfulness-v2",
        score: 0.8,
      })
    ).toBe("Model: “claude-opus-4-7” · Dataset: “faithfulness-v2” · Score: 0.8");
    expect(
      await detailOf("tool_feature_flag_tracker_add_flag", {
        name: "checkout_v2_rollout",
        purpose: "rollout",
      })
    ).toBe("Name: “checkout_v2_rollout” · Purpose: Rollout");
    expect(
      await detailOf("tool_kanban_add_card", { title: "fix-login-500", column: "in_progress" })
    ).toBe("Title: “fix-login-500” · Column: In progress");
    // Only a UUID is taken for an id, under any key, so even a value shaped
    // like a generated id stays on the card.
    expect(
      await detailOf("tool_kanban_add_card", { title: "team_alpha2x9", column: "in_progress" })
    ).toBe("Title: “team_alpha2x9” · Column: In progress");
    expect(await detailOf("__confirmwords_probe", { picks: ["team_alpha2x9", "Ana"] })).toBe(
      "Picks: “team_alpha2x9”, “Ana”"
    );
    expect(
      await detailOf("tool_kanban_add_card", { title: `card_${UUID}`, column: "in_progress" })
    ).toBe("Column: In progress");
  });

  it("leaves a switch off the card when the action ignores it", async () => {
    // The Team Mixer ignores fromRoster when it is given its own people.
    const mix = await detailOf("tool_team_mixer_make_groups", {
      people: ["Ana", "Ben"],
      fromRoster: true,
    });
    expect(mix).toBe("People: “Ana”, “Ben”");
    expect(mix).not.toMatch(/Team page/);
  });

  it("falls back to the arguments when an action's own line throws or says nothing", async () => {
    expect(await detailOf("__confirmwords_throws", { picks: ["Ana"] })).toBe("Picks: “Ana”");
    expect(await detailOf("__confirmwords_blank", { picks: ["Ana"] })).toBe("Picks: “Ana”");
  });
});

describe("actions that write their own line, in the page's words", () => {
  beforeEach(() => {
    usePickerStore.setState({ ...PICKER_INITIAL });
    useWorkspaceStore.setState({
      kanbanBoards: [],
      valueStreamStages: [],
      pokerRounds: [],
      decisions: [],
      dependencyMaps: [],
    });
  });

  it("names a decision and the option picked by their words, never the option's id", async () => {
    useWorkspaceStore.setState({
      decisions: [
        {
          id: "dec-1",
          title: "Pick a CI host",
          decision: "",
          status: "proposed",
          date: "2026-12-01",
          options: [
            { id: "Vb3kQ9xZ2m", text: "GitHub Actions" },
            { id: "Lp7wT4rN8c", text: "Buildkite" },
          ],
        },
      ],
    });
    const byId = await detailOf("tool_decision_log_decide", {
      id: "dec-1",
      outcome: "We move to Buildkite",
      chosenOption: "Lp7wT4rN8c",
    });
    expect(byId).toBe(
      "Decision: “Pick a CI host” · Outcome: “We move to Buildkite” · Option: “Buildkite”"
    );
    const byText = await detailOf("tool_decision_log_decide", {
      id: "dec-1",
      outcome: "We stay",
      chosenOption: "github actions",
    });
    expect(byText).toContain("Option: “GitHub Actions”");
    // An option the record doesn't have is left off: decide refuses it, and it may be an id.
    const unknown = await detailOf("tool_decision_log_decide", {
      id: "dec-1",
      outcome: "We stay",
      chosenOption: "Zz9yX8wV7u",
    });
    expect(unknown).toBe("Decision: “Pick a CI host” · Outcome: “We stay”");
    expect([byId, byText, unknown].join(" ")).not.toMatch(/Vb3kQ9xZ2m|Lp7wT4rN8c|Zz9yX8wV7u/);
  });

  it("names a dependency's two nodes by their labels, never their ids", async () => {
    useWorkspaceStore.setState({
      dependencyMaps: [
        {
          id: "dependency-map:current",
          nodes: [
            { id: "n_Q4ab9z", label: "Payments API" },
            { id: "n_R7cd2y", label: "Checkout" },
          ],
          edges: [],
        },
      ],
    });
    const edge = await detailOf("tool_dependency_map_add_edge", {
      from: "n_Q4ab9z",
      to: "n_R7cd2y",
      kind: "blocks",
      owner: "Sam",
      due: "2026-12-08",
    });
    expect(edge).toBe("“Payments API” blocks “Checkout” · Owner: “Sam” · Due: 8 Dec 2026");
    const gone = await detailOf("tool_dependency_map_add_edge", {
      from: "n_Q4ab9z",
      to: "n_gone11",
      kind: "needs",
    });
    expect(gone).toBe("“Payments API” needs a node it doesn't have");
    expect(`${edge} ${gone}`).not.toMatch(/n_Q4ab9z|n_R7cd2y|n_gone11/);
  });

  it("names the kudos card, never its theme id", async () => {
    const plain = await detailOf("tool_kudos_post_kudos", {
      toName: "Sam",
      message: "Great demo",
      theme: "open-thank-you",
    });
    // No sender given: the wall will show it from the default sender, so the card says so.
    expect(plain).toBe(
      "To: “Sam” · From: “AI Assistant” · Card: Thank you! · Message: “Great demo”"
    );
    const episode = await detailOf("tool_kudos_post_kudos", {
      toName: "Sam",
      fromName: "Lee",
      message: "Thanks for the save",
      episode: 7,
    });
    expect(episode).toBe(
      `To: “Sam” · From: “Lee” · Card: ${cardName(episodeDesign(7)!)} · Message: “Thanks for the save”`
    );
    // A card the action would refuse is left out, not named by its code.
    const refused = await detailOf("tool_kudos_post_kudos", {
      toName: "Sam",
      message: "Great demo",
      theme: "awesome",
    });
    expect(refused).toBe("To: “Sam” · From: “AI Assistant” · Message: “Great demo”");
    for (const text of [plain, episode, refused]) {
      expect(text).not.toMatch(/open-thank-you|awesome|To name|Theme|Episode/);
    }
  });

  it("names the poker scale as the page does, and a replaced round only when one is open", async () => {
    const start = { storyTitle: "Login page", scaleType: "tshirt", force: true };
    expect(await detailOf("tool_planning_poker_start_round", start)).toBe(
      "Story: “Login page” · Scale: T-Shirt"
    );
    useWorkspaceStore.setState({
      pokerRounds: [
        {
          id: "pokerRound:current",
          storyTitle: "Search",
          scaleType: "fibonacci",
          votes: [],
          revealed: false,
          startedAt: "2026-12-07T09:00:00.000Z",
        },
      ],
    });
    const replacing = await detailOf("tool_planning_poker_start_round", start);
    expect(replacing).toBe("Story: “Login page” · Scale: T-Shirt · Replaces the open round");
    expect(replacing).not.toMatch(/tshirt|Scale type|Force/);
    const logged = await detailOf("tool_planning_poker_record_estimate", {
      storyTitle: "Login page",
      finalEstimate: "8",
      scaleType: "fibonacci",
    });
    expect(logged).toBe("Story: “Login page” · Estimate: “8” · Scale: Fibonacci");
  });

  it("says which names the Picker spins: the Team page, or a saved list by its name", async () => {
    expect(await detailOf("tool_picker_spin", { source: "team" })).toBe("Names from: Team page");
    const id = `list_${UUID}`;
    usePickerStore.setState({
      lists: [{ id, name: "Retro topics", entries: [{ name: "Wins", weight: 1 }], updatedAt: "" }],
    });
    expect(await detailOf("tool_picker_spin", { source: id })).toBe("Names from: “Retro topics”");
    expect(await detailOf("tool_picker_spin", { source: "retro topics" })).toBe(
      "Names from: “Retro topics”"
    );
    // An id the store doesn't have never shows; a name is shown as asked.
    const unknown = await detailOf("tool_picker_spin", {
      source: `list_${UUID.replace("3f", "4e")}`,
    });
    expect(unknown).toBe("Names from: a saved list");
    expect(await detailOf("tool_picker_spin", { source: "Lunch spots" })).toBe(
      "Names from: “Lunch spots”"
    );
    // A typed name that only looks generated is still a name.
    expect(await detailOf("tool_picker_spin", { source: "team_alpha2x9" })).toBe(
      "Names from: “team_alpha2x9”"
    );
  });

  it("names the saved list the Picker adds names to by its name, or says it is new", async () => {
    const id = `list_${UUID}`;
    usePickerStore.setState({
      lists: [{ id, name: "Retro topics", entries: [{ name: "Wins", weight: 1 }], updatedAt: "" }],
    });
    expect(await detailOf("tool_picker_add_names", { names: ["Ana", "Ben"], list: id })).toBe(
      "Names: “Ana”, “Ben” · List: “Retro topics”"
    );
    expect(await detailOf("tool_picker_add_names", { names: ["Ana"], list: "Lunch spots" })).toBe(
      "Names: “Ana” · New list: “Lunch spots”"
    );
    // Many names are counted.
    const many = await detailOf("tool_picker_add_names", {
      names: ["A", "B", "C", "D"],
      list: "retro topics",
    });
    expect(many).toBe("Names: 4 names · List: “Retro topics”");
    // A new list whose typed name only looks generated is named, and called new.
    expect(await detailOf("tool_picker_add_names", { names: ["Ana"], list: "team_alpha2x9" })).toBe(
      "Names: “Ana” · New list: “team_alpha2x9”"
    );
  });

  it("names the role the Picker rotates as the page does, never by its id", async () => {
    const id = `role-${UUID}`;
    usePickerStore.setState({ roles: [{ id, name: "Demo host" }] });
    expect(await detailOf("tool_picker_rotate_role", { role: id, skip: ["Ana"] })).toBe(
      "Role: Demo host · Away today: “Ana”"
    );
    expect(await detailOf("tool_picker_rotate_role", { role: "demo host" })).toBe(
      "Role: Demo host"
    );
    // A role it doesn't have is shown as asked (the rotation then says so).
    expect(await detailOf("tool_picker_rotate_role", { role: "Scribe" })).toBe("Role: “Scribe”");
    // A typed role that only looks generated shows the same with or without skip.
    expect(await detailOf("tool_picker_rotate_role", { role: "scribe-2xq9abcd" })).toBe(
      "Role: “scribe-2xq9abcd”"
    );
    expect(
      await detailOf("tool_picker_rotate_role", { role: "scribe-2xq9abcd", skip: ["Ana"] })
    ).toBe("Role: “scribe-2xq9abcd” · Away today: “Ana”");
  });

  it("names the Kanban card by its title and the column as the board heads it", async () => {
    const board: KanbanBoard = {
      id: KANBAN_BOARD_ID,
      cards: [
        {
          id: UUID,
          title: "Fix login",
          column: "ready",
          class: "standard",
          createdAt: "2026-12-01",
        },
      ],
      wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 },
    };
    useWorkspaceStore.setState({ kanbanBoards: [board] });
    for (const { id, label } of FLOW_COLUMNS) {
      const detail = await detailOf("tool_kanban_move_card", { cardId: UUID, column: id });
      expect(detail, id).toBe(`Card: “Fix login” · Column: ${label}`);
    }
    // A card the board doesn't have: the column alone, still no id.
    expect(await detailOf("tool_kanban_move_card", { cardId: "gone", column: "in_progress" })).toBe(
      "Column: In progress"
    );
  });

  it("names the value stream stage and counts its new position from 1", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: ["Build", "Test", "Deploy"].map((name, order) => ({
        id: `stage${order}`,
        name,
        order,
        processTime: 1,
        leadTime: 2,
        completeAccurate: 100,
      })),
    });
    expect(await detailOf("tool_value_stream_move_stage", { id: "stage2", toIndex: 0 })).toBe(
      "Stage: “Deploy” · Position: 1"
    );
    // Past the end means last, as the move clamps it.
    expect(await detailOf("tool_value_stream_move_stage", { id: "stage0", toIndex: 99 })).toBe(
      "Stage: “Build” · Position: 3"
    );
    // A stage the map doesn't have: the position alone, counted from 1.
    expect(await detailOf("tool_value_stream_move_stage", { id: "gone", toIndex: 0 })).toBe(
      "Position: 1"
    );
  });

  it("says the DORA change failure rate as the percent the page takes", async () => {
    const add = await detailOf("tool_dora_scorecard_add_sample", {
      quarter: "2026-Q3",
      deployFreqPerWeek: 4,
      leadTimeHours: 24,
      changeFailRate: 0.15,
      mttrHours: 1,
    });
    expect(add).toBe(
      "Quarter: 2026-Q3 · Deploys a week: 4 · Lead time: 24 hours · Change failure rate: 15% · Time to restore: 1 hour"
    );
    const update = await detailOf("tool_dora_scorecard_update_sample", {
      id: UUID,
      patch: { changeFailRate: 0.15 },
    });
    expect(update).toBe("Change failure rate: 15%");
    for (const text of [add, update]) expect(text).not.toMatch(/0\.15|Change fail rate/);
  });

  it("says the SLO target as the percent the page takes", async () => {
    const detail = await detailOf("tool_slo_builder_add_slo", {
      name: "Checkout",
      sliDescription: "2xx on /checkout",
      target: 0.999,
      windowDays: 30,
    });
    expect(detail).toBe("Name: “Checkout” · Target: 99.9% · Window: 30 days · 1 more");
    expect(detail).not.toContain("0.999");
    // Five nines are not 100%: the card keeps the digits the form takes.
    const nines = await detailOf("tool_slo_builder_add_slo", {
      name: "Checkout",
      sliDescription: "2xx on /checkout",
      target: 0.99999,
      windowDays: 30,
    });
    expect(nines).toBe("Name: “Checkout” · Target: 99.999% · Window: 30 days · 1 more");
  });
});

/** Probes for the reader itself, under ids no real action has. */
const PROBES: Array<Parameters<typeof registry.register>[0]> = [
  {
    id: "__confirmwords.probe",
    toolId: "__confirmwords",
    name: "probe",
    category: "write",
    description: "probe",
    paramsSchema: z.object({ picks: z.array(z.string()) }),
    handler: async () => ({ ok: true }),
  },
  {
    id: "__confirmwords.throws",
    toolId: "__confirmwords",
    name: "throws",
    category: "write",
    description: "probe",
    paramsSchema: z.object({ picks: z.array(z.string()) }),
    confirmDetail: () => {
      throw new Error("the store is gone");
    },
    handler: async () => ({ ok: true }),
  },
  {
    id: "__confirmwords.blank",
    toolId: "__confirmwords",
    name: "blank",
    category: "write",
    description: "probe",
    paramsSchema: z.object({ picks: z.array(z.string()) }),
    confirmDetail: async () => "  ",
    handler: async () => ({ ok: true }),
  },
];

beforeEach(() => {
  for (const probe of PROBES) registry.register(probe);
});
afterEach(() => {
  for (const probe of PROBES) registry.unregister(probe.id);
});
