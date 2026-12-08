import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADKAR_ACTIONS,
  BUY_FEATURE_ACTIONS,
  COACHING_STUDIO_ACTIONS,
  COMMUNITY_OF_PRACTICE_ACTIONS,
  FEEDBACK_STUDIO_ACTIONS,
  FLOW_GAMES_ACTIONS,
  HIRING_KIT_ACTIONS,
  ICEBREAKER_ACTIONS,
  KNOW_EACH_OTHER_ACTIONS,
  KUDOS_ACTIONS,
  LIBERATING_STRUCTURES_ACTIONS,
  MANAGEMENT_KIT_ACTIONS,
  MEDDLERS_ACTIONS,
  OPEN_SPACE_ACTIONS,
  QUIZ_ACTIONS,
  REFINEMENT_ACTIONS,
  RETEAMING_ACTIONS,
  RETRO_ACTIONS,
  SCRUM_GUIDE_ACTIONS,
  SM_GROWTH_ACTIONS,
  TEAM_ASSESSMENTS_ACTIONS,
  TEAM_TOPOLOGIES_ACTIONS,
  TRAINING_PLANNER_ACTIONS,
  isMilestoneAction,
} from "@/lib/history/event-actions";
import * as CATALOGS from "@/lib/history/event-actions";

/**
 * The history actions of the tools plan's phase 3, in the shared catalog
 * before the pages that log them are built: each new tool's names, the names
 * its additions bring to existing tools, and which of them are milestones.
 * A stored history row keeps its string, so these are pinned as written.
 */

/** Each new tool's catalog, with every name it holds and its milestones (if any). */
const NEW_TOOLS: [
  tool: string,
  actions: Record<string, string>,
  names: string[],
  milestones: string[],
][] = [
  [
    "team-assessments",
    TEAM_ASSESSMENTS_ACTIONS,
    [
      "ROUND_STARTED",
      "ROUND_SAVED",
      "ROUND_UPDATED",
      "ROUND_REMOVED",
      "SUMMARY_SET",
      "ROUND_SENT",
      "ROUND_PAIRED",
      "CONFLICT_VIEW_SAVED",
    ],
    ["round_saved"],
  ],
  [
    "coaching-studio",
    COACHING_STUDIO_ACTIONS,
    [
      "SESSION_STARTED",
      "LINES_ADDED",
      "LINE_SENT",
      "SESSION_DONE",
      "SESSION_REOPENED",
      "SESSION_REMOVED",
      "AGREEMENT_CREATED",
      "AGREEMENT_AGREED",
      "AGREEMENT_REVIEWED",
      "AGREEMENT_ENDED",
      "AGREEMENT_REOPENED",
      "AGREEMENT_REMOVED",
      "TALK_SUMMED_UP",
      "PRACTICE_SAVED",
      "PRACTICE_RUN",
      "DEBRIEF_KEPT",
      "PRACTICE_REMOVED",
      "STANCES_LOGGED",
      "READING_REMOVED",
    ],
    ["session_done"],
  ],
  [
    "feedback-studio",
    FEEDBACK_STUDIO_ACTIONS,
    [
      "NOTE_SAVED",
      "NOTE_REMOVED",
      "NOTE_REWORDED",
      "NOTE_GIVEN",
      "ASK_CREATED",
      "ASK_REMOVED",
      "ROUND_SAVED",
      "SUMMARY_KEPT",
      "ROUND_SHARED",
    ],
    ["round_shared"],
  ],
  [
    "know-each-other",
    KNOW_EACH_OTHER_ACTIONS,
    [
      "PERSON_ADDED",
      "PERSON_REMOVED",
      "ENTRIES_CLEARED",
      "ENTRIES_SAVED",
      "LINK_MADE",
      "REPLY_IMPORTED",
      "PROMPTS_CHANGED",
      "WINDOW_SAVED",
      "GAME_PLAYED",
      "GAME_ROOM_CLOSED",
      "FACTS_DELETED",
    ],
    [],
  ],
  [
    "scrum-guide",
    SCRUM_GUIDE_ACTIONS,
    [
      "PATTERN_MARKED",
      "PATTERN_ADOPTED",
      "PATTERN_REVIEWED",
      "PATTERN_NOTE_SAVED",
      "PATTERN_REMOVED",
      "PATTERN_SENT",
      "PATTERNS_MATCHED",
    ],
    ["pattern_adopted"],
  ],
  [
    "quiz",
    QUIZ_ACTIONS,
    [
      "QUIZ_CREATED",
      "QUIZ_UPDATED",
      "QUIZ_REMOVED",
      "QUESTION_ADDED",
      "QUESTIONS_COPIED",
      "QUESTIONS_DRAFTED",
      "QUESTION_CHECKED",
      "QUESTION_REMOVED",
      "PRACTICE_FINISHED",
      "LIVE_STARTED",
      "RESULTS_SAVED",
      "SCREEN_FINISHED",
      "RUN_REMOVED",
    ],
    [],
  ],
  [
    "sm-growth",
    SM_GROWTH_ACTIONS,
    [
      "CHECK_SAVED",
      "CHECK_REMOVED",
      "AUDIT_SAVED",
      "AUDIT_REMOVED",
      "AUDIT_LINE_SENT",
      "STEP_ADDED",
      "STEP_UPDATED",
      "STEP_DONE",
      "STEP_REMOVED",
      "EVIDENCE_ADDED",
    ],
    ["step_done"],
  ],
  [
    "training-planner",
    TRAINING_PLANNER_ACTIONS,
    [
      "PLAN_CREATED",
      "PLAN_UPDATED",
      "PLAN_REMOVED",
      "MODULE_ADDED",
      "MODULE_REMOVED",
      "OUTLINE_DRAFTED",
      "PARTS_DRAFTED",
      "MODULE_RUN",
      "DELIVERY_LOGGED",
      "QUESTION_SENT",
    ],
    ["delivery_logged"],
  ],
  [
    "community-of-practice",
    COMMUNITY_OF_PRACTICE_ACTIONS,
    [
      "COMMUNITY_CREATED",
      "COMMUNITY_UPDATED",
      "COMMUNITY_REMOVED",
      "CHARTER_DRAFTED",
      "MEMBER_ADDED",
      "TOPIC_ADDED",
      "VOTES_SET",
      "SESSION_LOGGED",
      "PULSE_SAVED",
      "TAKEAWAY_SENT",
    ],
    ["session_logged"],
  ],
  [
    "hiring-kit",
    HIRING_KIT_ACTIONS,
    [
      "PLAN_CREATED",
      "PLAN_UPDATED",
      "PLAN_REMOVED",
      "PLAN_COPIED",
      "QUESTIONS_ADDED",
      "QUESTIONS_REVIEWED",
      "PLAN_LOCKED",
      "CANDIDATE_ADDED",
      "SCORECARD_SUBMITTED",
      "DECISION_RECORDED",
      "ROLE_CLOSED",
      "CANDIDATES_REMOVED",
    ],
    ["role_closed"],
  ],
  [
    "management-kit",
    MANAGEMENT_KIT_ACTIONS,
    [
      "BOARD_CREATED",
      "BOARD_REMOVED",
      "AREA_ADDED",
      "AREAS_DRAFTED",
      "ROUND_STARTED",
      "ROUND_SAVED",
      "LEVEL_AGREED",
      "BOARD_AGREED",
      "AREA_SENT",
      "SORT_SAVED",
      "SORT_REMOVED",
      "TEAM_VALUES_SAVED",
      "VALUES_AGREED",
      "TEAM_VALUES_REMOVED",
      "BEHAVIOURS_DRAFTED",
      "BEHAVIOUR_SENT",
      "MERIT_COUNTED",
    ],
    ["board_agreed", "values_agreed"],
  ],
  [
    "open-space",
    OPEN_SPACE_ACTIONS,
    [
      "EVENT_CREATED",
      "EVENT_UPDATED",
      "EVENT_REMOVED",
      "SESSION_ADDED",
      "SESSIONS_COLLECTED",
      "SESSION_MOVED",
      "LAYOUT_APPLIED",
      "NOTES_ADDED",
      "PROCEEDINGS_ACCEPTED",
      "ACTION_SENT",
      "EVENT_CLOSED",
    ],
    ["event_closed"],
  ],
  [
    "flow-games",
    FLOW_GAMES_ACTIONS,
    [
      "RUN_CREATED",
      "RUN_REMOVED",
      "ROUND_STARTED",
      "ROUND_RECORDED",
      "SIMULATION_RUN",
      "RUN_FINISHED",
      "DEBRIEF_ADDED",
      "TAKEAWAY_SENT",
    ],
    ["run_finished"],
  ],
  [
    "team-topologies",
    TEAM_TOPOLOGIES_ACTIONS,
    [
      "TEAM_ADDED",
      "TEAM_UPDATED",
      "TEAM_REMOVED",
      "TEAMS_IMPORTED",
      "TYPE_SET",
      "INTERACTION_SET",
      "INTERACTION_ENDED",
      "INTERACTION_REMOVED",
      "LOAD_RECORDED",
      "LOAD_REMOVED",
      "SUMMARY_ACCEPTED",
      "NOTES_ACCEPTED",
    ],
    ["load_recorded"],
  ],
  [
    "reteaming",
    RETEAMING_ACTIONS,
    [
      "RETEAMING_CREATED",
      "RETEAMING_UPDATED",
      "RETEAMING_REMOVED",
      "PEOPLE_SET",
      "SPLIT_SUGGESTED",
      "CHECKLIST_DRAFTED",
      "CHECK_TOGGLED",
      "STATUS_SET",
      "RETEAMING_DONE",
      "MAP_APPLIED",
      "DECISION_SENT",
    ],
    ["reteaming_done"],
  ],
  [
    "meddlers",
    MEDDLERS_ACTIONS,
    [
      "GAME_CREATED",
      "GAME_REMOVED",
      "STRUCTURE_ADDED",
      "STRUCTURE_REMOVED",
      "PEOPLE_PLACED",
      "CHALLENGE_ADDED",
      "CHALLENGE_REMOVED",
      "CHALLENGES_DRAFTED",
      "STRUCTURE_RATED",
      "RATINGS_COLLECTED",
      "STRUCTURE_CHOSEN",
      "PLAN_CREATED",
      "MAP_CREATED",
    ],
    ["structure_chosen"],
  ],
];

/** Names phase 3 adds to existing tools' catalogs, with the ones that are milestones. */
const ADDED: [
  tool: string,
  actions: Record<string, string>,
  names: string[],
  milestones: string[],
][] = [
  [
    "icebreaker",
    ICEBREAKER_ACTIONS,
    [
      "GAME_STARTED",
      "ROUND_SAVED",
      "GAME_ENDED",
      "DECK_LINES_ADDED",
      "DECK_LINES_REMOVED",
      "PLAY_LINK_SHARED",
      "ESCAPE_FINISHED",
    ],
    ["escape_finished"],
  ],
  [
    "liberating-structures",
    LIBERATING_STRUCTURES_ACTIONS,
    [
      "INVITE_ACCEPTED",
      "RUN_STARTED",
      "RUN_REMOVED",
      "ITEMS_COLLECTED",
      "VOTES_SAVED",
      "ITEM_SENT",
      "RUN_DONE",
    ],
    ["run_done"],
  ],
  [
    "buy-a-feature",
    BUY_FEATURE_ACTIONS,
    [
      "PRODUCT_GAME_STARTED",
      "PRODUCT_GAME_REMOVED",
      "PRODUCT_ITEMS_COLLECTED",
      "LEAF_MOVED",
      "THEMES_ACCEPTED",
      "PRODUCT_ITEM_SENT",
      "PRODUCT_GAME_FINISHED",
    ],
    ["product_game_finished"],
  ],
  ["retro", RETRO_ACTIONS, ["TEAMS_SET", "TEAM_ITEMS_ADDED", "CARD_TEAM_SET", "THEMES_ADDED"], []],
  [
    "refinement",
    REFINEMENT_ACTIONS,
    [
      "SESSION_STARTED",
      "TEAM_PICKED",
      "TEAMS_SUGGESTED",
      "DEPENDENCY_SENT",
      "SESSION_ENDED",
      "SESSION_REMOVED",
    ],
    [],
  ],
  [
    "adkar",
    ADKAR_ACTIONS,
    [
      "KOTTER_STEP_SET",
      "LEAN_ITEM_ADDED",
      "LEAN_ITEM_REMOVED",
      "LEAN_ITEMS_DRAFTED",
      "EXPERIMENT_MOVED",
      "CURVE_SET",
      "CURVE_COLLECTED",
    ],
    [],
  ],
  ["kudos", KUDOS_ACTIONS, ["SCREEN_SHOWN"], []],
];

const snake = (name: string) => name.toLowerCase();

describe("the tools plan's phase 3 history actions", () => {
  it.each(NEW_TOOLS)(
    "%s: holds exactly its names, each the snake case of its key",
    (_t, actions, names) => {
      expect(actions).toEqual(Object.fromEntries(names.map((n) => [n, snake(n)])));
    }
  );

  it.each(ADDED)("%s: gains its names, each the snake case of its key", (_t, actions, names) => {
    for (const n of names) expect(actions[n], n).toBe(snake(n));
  });

  it.each([...NEW_TOOLS, ...ADDED])("%s: each action is its own string", (_t, actions) => {
    const values = Object.values(actions);
    expect(new Set(values).size).toBe(values.length);
  });

  it.each([...NEW_TOOLS, ...ADDED])(
    "%s: only its named milestones are milestones",
    (tool, actions, names, milestones) => {
      for (const n of names) {
        const action = actions[n];
        expect(isMilestoneAction(tool, action), `${tool}:${action}`).toBe(
          milestones.includes(action)
        );
      }
    }
  );

  it("keeps the existing milestones of the tools it extends", () => {
    expect(isMilestoneAction("retro", RETRO_ACTIONS.PHASE_ADVANCED)).toBe(true);
    expect(isMilestoneAction("refinement", REFINEMENT_ACTIONS.REFINEMENT_RESET)).toBe(true);
    expect(isMilestoneAction("adkar", ADKAR_ACTIONS.STAGE_ADVANCED)).toBe(true);
    expect(isMilestoneAction("kudos", KUDOS_ACTIONS.KUDOS_SENT)).toBe(true);
    expect(isMilestoneAction("buy-a-feature", BUY_FEATURE_ACTIONS.GAME_RESET)).toBe(true);
    // A Buy a feature round stays a plain event (test/history/prioritize-actions).
    expect(isMilestoneAction("buy-a-feature", BUY_FEATURE_ACTIONS.ROUND_SAVED)).toBe(false);
  });

  it("names Ice Breaker's played use in USE_RECORDED's payload", () => {
    const lines = readFileSync(
      join(process.cwd(), "src/lib/history/event-actions.ts"),
      "utf8"
    ).split("\n");
    const at = lines.findIndex((l) => l.startsWith('  USE_RECORDED: "use_recorded",'));
    expect(at).toBeGreaterThan(0);
    expect(lines[at - 1]).toMatch(/^ {2}\/\*\* .*played.* \*\/$/);
  });

  it("documents each new name with a line saying its payload", () => {
    const catalog = readFileSync(join(process.cwd(), "src/lib/history/event-actions.ts"), "utf8");
    const exported = (actions: Record<string, string>) =>
      Object.entries(CATALOGS).find(([, c]) => c === actions)?.[0] ?? "";
    for (const [tool, actions, names] of [...NEW_TOOLS, ...ADDED]) {
      const name = exported(actions);
      const start = catalog.indexOf(`export const ${name} = {\n`);
      expect(start, `${tool}: ${name}`).toBeGreaterThan(-1);
      const lines = catalog.slice(start, catalog.indexOf("\n} as const;", start)).split("\n");
      for (const n of names) {
        const at = lines.findIndex((l) => l.startsWith(`  ${n}: "${snake(n)}",`));
        expect(at, `${tool}: ${n}`).toBeGreaterThan(0);
        expect(lines[at - 1], `${tool}: ${n}`).toMatch(/^ {2}\/\*\* \S.* \*\/$/);
        expect(lines[at - 1], `${tool}: ${n}`).toMatch(/Payload/);
      }
    }
  });
});
