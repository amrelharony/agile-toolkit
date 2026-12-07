/**
 * The workspace.* CRUD for the Phase 44 collections (the tools plan's phase
 * 3). `update` validates the merged record and writes what the schema
 * parsed, and z.object drops keys it doesn't know, so every field must be in
 * the schema or an agent's update would erase it. Also: times stamped on
 * create and update, the caps the pages share, each refine and refusal on
 * both transports, the kind each syncs under, the fields Phase 44 adds to
 * existing records (ADKAR's lenses, an overall retro's teams), and that each
 * create schema converts to JSON Schema. The engines' records are checked
 * against their engines: a round against its check's catalog meta, a quiz's
 * questions through lib/quiz/bank.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async () => {}),
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverDeleteEntity: vi.fn(async () => {}),
    serverBulkUpsertEntities: vi.fn(async () => {}),
  };
});

/* Three checks beside the catalog's sample, for the rules the sample can't show:
 * one answered alone (a self check), a sensitive one with a floor of 5, and
 * the sample's twin under Team Types, the fixtures' `teamTypesCheck` (a round
 * uses only its own tool's checks, and the catalog holds no Team Types check
 * at the pin). */
vi.mock("@/lib/assessments/catalog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/catalog")>();
  const { teamTypesCheck } = await import("../stores/phase44-fixtures");
  const extra = [
    teamTypesCheck(actual.instrumentMeta("_sample")!),
    {
      id: "_self-check",
      version: 1,
      toolId: "sm-growth",
      name: "Self check",
      respondent: "self",
      points: 4,
      itemIds: ["own-goal", "own-pace"],
      retiredItemIds: [],
      minResponses: 1,
      listed: false,
      sensitive: false,
    },
    {
      id: "_sensitive",
      version: 1,
      toolId: "feedback-studio",
      name: "Sensitive check",
      respondent: "rater",
      points: 5,
      itemIds: ["listens", "follows-up"],
      retiredItemIds: [],
      minResponses: 5,
      listed: false,
      sensitive: true,
    },
  ] as const;
  return {
    ...actual,
    instrumentMeta: (id: string | null | undefined) =>
      extra.find((m) => m.id === id) ?? actual.instrumentMeta(id),
  };
});

import { registry, zodToJsonSchema } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ADKAR_ADD_MAX,
  ASSESSMENT_ROUND_KIND,
  COMMUNITY_SESSION_KIND,
  COMMUNITY_KIND,
  DELEGATION_BOARD_KIND,
  ENTITY_ROW_MAX_BYTES,
  HIRING_PLAN_KIND,
  MANAGEMENT_KIT_MAX,
  MEDDLERS_GAME_KIND,
  MEDDLERS_MAX,
  MULTI_TEAM_REFINEMENT_KIND,
  MULTI_TEAM_REFINEMENT_MAX,
  OPEN_SPACE_KIND,
  OPEN_SPACE_NOTE_MAX,
  ORG_TEAM_KIND,
  PRODUCT_GAME_KIND,
  QUIZ_BANK_KIND,
  QUIZ_RUN_KIND,
  RETEAMING_KIND,
  RETEAMING_MAX,
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_LOG_KIND,
  SM_AUDIT_KIND,
  SM_GROWTH_STEP_KIND,
  TEAM_INTERACTION_KIND,
  TEAM_TOPOLOGY_MAX,
  TEAM_VALUE_SET_KIND,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  TRAINING_PLAN_KIND,
  WORKSHOP_ITEM_MAX,
  WORKSHOP_RUN_KIND,
  type OrgTeam,
  type QuizBank,
  type QuizItem,
  type SmGrowthStep,
  type TrainingPlan,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { ASSESSMENT_ROUND_MAX } from "@/lib/assessments/counts";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { SCRUM_PATTERN_IDS } from "@/lib/scrum-patterns/ids";
import { HIRING_LOCKED_TEXT } from "@/lib/hiring/lock";
import { WALL_LIMITS } from "@/lib/realtime/wall-room/protocol";
import "@/lib/actions/workspace";
import {
  ASSESSMENT_ROUND,
  COMMUNITY_SESSION,
  DELEGATION_BOARD,
  HIRING_PLAN,
  LATER,
  MEDDLERS_GAME,
  MULTI_TEAM_REFINEMENT,
  OPEN_SPACE_EVENT,
  ORG_TEAM,
  OTHER_ORG_TEAM,
  PRACTICE_COMMUNITY,
  PRODUCT_GAME,
  QUIZ_BANK,
  QUIZ_RUN,
  RETEAMING,
  RETRO_OVERALL,
  SCRUM_PATTERN_LOG,
  SM_AUDIT,
  SM_GROWTH_STEP,
  TEAM_INTERACTION,
  TEAM_TYPES_ROUND,
  TEAM_VALUE_SET,
  TRAINING_PLAN,
  WORKSHOP_RUN,
} from "../stores/phase44-fixtures";
import { ADKAR } from "../team/phase6-fixtures";

const upsertEntity = vi.mocked(serverStore.serverUpsertEntity);
const listEntities = vi.mocked(serverStore.serverListEntities);
const getEntity = vi.mocked(serverStore.serverGetEntity);
const deleteEntity = vi.mocked(serverStore.serverDeleteEntity);

type Doc = { id: string };

const NOW = "2026-12-01T08:00:00.000Z";

const action = (id: string) => {
  const a = registry.get(id);
  if (!a) throw new Error(`missing action ${id}`);
  return a;
};

const parseCreate = (toolId: string, entity: unknown) =>
  action(`${toolId}.create`).paramsSchema.safeParse({ entity });

const rejects = (toolId: string, entity: unknown) =>
  expect(parseCreate(toolId, entity).success, JSON.stringify(entity).slice(0, 160)).toBe(false);

const accepts = (toolId: string, entity: unknown) => {
  const parsed = parseCreate(toolId, entity);
  expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
};

/** Run `create` the way both transports do: params validated first. */
async function create(toolId: string, entity: unknown, mcp = false) {
  const a = action(`${toolId}.create`);
  const parsed = a.paramsSchema.safeParse({ entity });
  if (!parsed.success) throw new Error(`rejected: ${parsed.error.message}`);
  return mcp
    ? a.mcpHandler!(parsed.data, makeContext("u", "mcp"))
    : a.handler(parsed.data, makeContext("u", "agent"));
}

/** Seed the slice, run the in-tab `update` with `patch`, and read the record back. */
async function update(toolId: string, slice: keyof Workspace, doc: Doc, patch = {}) {
  useWorkspaceStore.setState({ [slice]: [doc] } as Partial<Workspace>);
  await action(`${toolId}.update`).handler({ id: doc.id, patch }, makeContext("u", "agent"));
  return (useWorkspaceStore.getState()[slice] as Doc[]).find((d) => d.id === doc.id);
}

/** Run the MCP `update` of a stored `doc` with `patch`; resolves to the row it wrote. */
async function updateOverMcp(toolId: string, doc: Doc, patch = {}) {
  getEntity.mockResolvedValue(doc);
  await action(`${toolId}.update`).mcpHandler!({ id: doc.id, patch }, makeContext("u", "mcp"));
  return upsertEntity.mock.calls.at(-1)?.[2] as Doc | undefined;
}

/** Text of `n` characters that costs 3 bytes each in UTF-8 (the most a capped character of real text costs). */
const wide = (n: number) => "界".repeat(n);

/** `n` hand-off links on one route: a sentTo list has no cap of its own, so it can grow a row. */
const links = (n: number, route: string) =>
  Array.from({ length: n }, (_, i) => ({
    route,
    targetId: `${route}_${String(i).padStart(8, "0")}`,
    at: NOW,
  }));

/** How many bytes a record takes in one synced row. */
const bytes = (row: unknown) => new TextEncoder().encode(JSON.stringify(row)).length;

/** `n` copies of `make(i)`. */
const many = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));

/** The team map Team Types' links are checked against, in the tab and over MCP. */
function seedTeamMap(teams: readonly OrgTeam[] = [ORG_TEAM, OTHER_ORG_TEAM]) {
  useWorkspaceStore.setState({ orgTeams: [...teams] });
  listEntities.mockImplementation(async (_user: string, kind: string) =>
    kind === ORG_TEAM_KIND ? ([...teams] as never[]) : []
  );
}

/** What each collection's tests need in the store and on the server first (a link's teams). */
const SEEDS: Partial<Record<string, () => void>> = {
  "workspace.team_interaction": () => seedTeamMap(),
};

const COLLECTIONS: [toolId: string, slice: keyof Workspace, doc: Doc, kind: string][] = [
  ["workspace.assessment_round", "assessmentRounds", TEAM_TYPES_ROUND, ASSESSMENT_ROUND_KIND],
  ["workspace.quiz_bank", "quizBanks", QUIZ_BANK, QUIZ_BANK_KIND],
  ["workspace.scrum_pattern_log", "scrumPatternLogs", SCRUM_PATTERN_LOG, SCRUM_PATTERN_LOG_KIND],
  ["workspace.quiz_run", "quizRuns", QUIZ_RUN, QUIZ_RUN_KIND],
  ["workspace.sm_audit", "smAudits", SM_AUDIT, SM_AUDIT_KIND],
  ["workspace.sm_growth_step", "smGrowthSteps", SM_GROWTH_STEP, SM_GROWTH_STEP_KIND],
  ["workspace.training_plan", "trainingPlans", TRAINING_PLAN, TRAINING_PLAN_KIND],
  ["workspace.practice_community", "practiceCommunities", PRACTICE_COMMUNITY, COMMUNITY_KIND],
  ["workspace.community_session", "communitySessions", COMMUNITY_SESSION, COMMUNITY_SESSION_KIND],
  ["workspace.hiring_plan", "hiringPlans", HIRING_PLAN, HIRING_PLAN_KIND],
  ["workspace.delegation_board", "delegationBoards", DELEGATION_BOARD, DELEGATION_BOARD_KIND],
  ["workspace.team_value_set", "teamValueSets", TEAM_VALUE_SET, TEAM_VALUE_SET_KIND],
  ["workspace.workshop_run", "workshopRuns", WORKSHOP_RUN, WORKSHOP_RUN_KIND],
  ["workspace.open_space_event", "openSpaceEvents", OPEN_SPACE_EVENT, OPEN_SPACE_KIND],
  ["workspace.product_game", "productGames", PRODUCT_GAME, PRODUCT_GAME_KIND],
  ["workspace.org_team", "orgTeams", ORG_TEAM, ORG_TEAM_KIND],
  ["workspace.team_interaction", "teamInteractions", TEAM_INTERACTION, TEAM_INTERACTION_KIND],
  ["workspace.reteaming", "reteamings", RETEAMING, RETEAMING_KIND],
  ["workspace.meddlers_game", "meddlersGames", MEDDLERS_GAME, MEDDLERS_GAME_KIND],
  [
    "workspace.multi_team_refinement",
    "multiTeamRefinements",
    MULTI_TEAM_REFINEMENT,
    MULTI_TEAM_REFINEMENT_KIND,
  ],
];

/** The one-document collections: create keeps their fixed id. */
const SINGLETONS: readonly string[] = ["workspace.scrum_pattern_log"];

/** A record to create: without its id, so the CRUD mints one, unless it is a singleton. */
const fresh = (toolId: string, doc: Doc) =>
  SINGLETONS.includes(toolId) ? doc : { ...doc, id: undefined };

/** Everything but the times the CRUD stamps. */
const unstamped = (d: Doc) => {
  const {
    createdAt: _c,
    updatedAt: _u,
    ...rest
  } = d as Doc & {
    createdAt?: string;
    updatedAt?: string;
  };
  void _c;
  void _u;
  return rest;
};

/**
 * A write refused on create and update, in the tab and over MCP, with
 * nothing saved: `entity` is the whole record to create, `patch` the update
 * that makes the stored `doc` the same.
 */
async function refusedEverywhere(
  toolId: string,
  slice: keyof Workspace,
  doc: Doc,
  patch: Record<string, unknown>,
  message: RegExp
) {
  const entity = { ...fresh(toolId, doc), ...patch };
  await expect(create(toolId, entity)).rejects.toThrow(message);
  await expect(create(toolId, entity, true)).rejects.toThrow(message);
  await expect(update(toolId, slice, doc, patch)).rejects.toThrow(message);
  expect(useWorkspaceStore.getState()[slice]).toEqual([doc]);
  await expect(updateOverMcp(toolId, doc, patch)).rejects.toThrow(message);
  expect(upsertEntity).not.toHaveBeenCalled();
}

const TOO_BIG = /is too big to save\. Shorten or remove some lines\. Nothing was saved\./;

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  upsertEntity.mockClear();
  deleteEntity.mockClear();
  listEntities.mockReset();
  listEntities.mockResolvedValue([]);
  getEntity.mockReset();
  getEntity.mockResolvedValue(null);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Phase 44 CRUD schemas keep every field", () => {
  it.each(COLLECTIONS)("%s parses a full record unchanged", (toolId, _slice, doc) => {
    const parsed = parseCreate(toolId, doc);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect((parsed.data as { entity: Doc }).entity).toEqual(doc);
  });

  it.each(COLLECTIONS)("%s update keeps every field", async (toolId, slice, doc) => {
    SEEDS[toolId]?.();
    const stored = await update(toolId, slice, doc);
    expect(unstamped(stored!)).toEqual(unstamped(doc));
  });

  it.each(COLLECTIONS)("%s update over MCP keeps every field", async (toolId, _slice, doc) => {
    SEEDS[toolId]?.();
    const written = await updateOverMcp(toolId, doc);
    expect(unstamped(written!)).toEqual(unstamped(doc));
  });

  it.each(COLLECTIONS)(
    "%s syncs under its exported kind over MCP",
    async (toolId, _s, doc, kind) => {
      SEEDS[toolId]?.();
      await create(toolId, fresh(toolId, doc), true);
      expect(upsertEntity).toHaveBeenCalledTimes(1);
      expect(upsertEntity.mock.calls[0][1]).toBe(kind);
    }
  );

  it.each(COLLECTIONS)(
    "%s stamps createdAt and updatedAt, never the caller's",
    async (toolId, slice, doc) => {
      SEEDS[toolId]?.();
      await create(toolId, {
        ...fresh(toolId, doc),
        createdAt: "1999-01-01T00:00:00.000Z",
        updatedAt: "1999-01-01T00:00:00.000Z",
      });
      const made = (useWorkspaceStore.getState()[slice] as Doc[])[0] as Doc & {
        createdAt: string;
        updatedAt: string;
      };
      expect(made.createdAt).toBe(NOW);
      expect(made.updatedAt).toBe(NOW);
      const stored = (await update(toolId, slice, doc, {
        createdAt: "1999-01-01T00:00:00.000Z",
      })) as Doc & { createdAt: string; updatedAt: string };
      expect(stored.createdAt).toBe((doc as Doc & { createdAt: string }).createdAt);
      expect(stored.updatedAt).toBe(NOW);
    }
  );

  it("every CRUD verb is registered and its create schema converts to JSON Schema", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [toolId] of COLLECTIONS) {
      for (const verb of ["create", "list", "update", "delete"]) {
        expect(registry.get(`${toolId}.${verb}`), `${toolId}.${verb}`).toBeDefined();
      }
      const json = zodToJsonSchema(action(`${toolId}.create`).paramsSchema);
      expect(json, toolId).toHaveProperty("properties.entity");
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("mint each collection's own id prefix", async () => {
    const prefixes: [toolId: string, doc: Doc, prefix: RegExp][] = [
      ["workspace.assessment_round", TEAM_TYPES_ROUND, /^asmt_/],
      ["workspace.quiz_bank", QUIZ_BANK, /^quiz_/],
      ["workspace.quiz_run", QUIZ_RUN, /^qrun_/],
      ["workspace.sm_audit", SM_AUDIT, /^saud_/],
      ["workspace.sm_growth_step", SM_GROWTH_STEP, /^gstep_/],
      ["workspace.training_plan", TRAINING_PLAN, /^tplan_/],
      ["workspace.practice_community", PRACTICE_COMMUNITY, /^cop_/],
      ["workspace.community_session", COMMUNITY_SESSION, /^cops_/],
      ["workspace.hiring_plan", HIRING_PLAN, /^hire_/],
      ["workspace.delegation_board", DELEGATION_BOARD, /^dlg_/],
      ["workspace.team_value_set", TEAM_VALUE_SET, /^tvs_/],
      ["workspace.workshop_run", WORKSHOP_RUN, /^wsrun_/],
      ["workspace.open_space_event", OPEN_SPACE_EVENT, /^ospace_/],
      ["workspace.product_game", PRODUCT_GAME, /^pgame_/],
      ["workspace.org_team", ORG_TEAM, /^orgteam_/],
      ["workspace.team_interaction", TEAM_INTERACTION, /^tint_/],
      ["workspace.reteaming", RETEAMING, /^reteam_/],
      ["workspace.meddlers_game", MEDDLERS_GAME, /^meddlers_/],
      ["workspace.multi_team_refinement", MULTI_TEAM_REFINEMENT, /^mtref_/],
    ];
    expect(prefixes).toHaveLength(COLLECTIONS.length - SINGLETONS.length);
    // Team Types' links need their teams on the map; a new team needs a name of its own.
    seedTeamMap();
    for (const [toolId, doc, prefix] of prefixes) {
      const entity =
        toolId === "workspace.org_team" ? { ...doc, name: "Data", ours: undefined } : doc;
      const { id } = (await create(toolId, { ...entity, id: undefined }, true)) as { id: string };
      expect(id, toolId).toMatch(prefix);
    }
  });

  it("refuse a link on a route that doesn't exist", () => {
    const bad = [{ route: "nowhere", targetId: "x", at: NOW }];
    rejects("workspace.community_session", {
      ...COMMUNITY_SESSION,
      takeaways: [{ id: "t", text: "T", sentTo: bad }],
    });
    rejects("workspace.reteaming", { ...RETEAMING, sentTo: bad });
  });
});

describe("P3.0 assessment rounds", () => {
  const T = "workspace.assessment_round";
  const R = TEAM_TYPES_ROUND;
  /** A round about oneself: one person, answering alone. */
  const SELF = {
    ...R,
    audience: "self",
    responses: 1,
    minN: 1,
    source: "self",
    counts: { "help-ask": [0, 0, 1, 0, 0] },
  } as const;
  const focus = { dimensionId: "help", text: "Ask for a hand sooner." };

  it("hold every cap", () => {
    for (const [key, max] of [
      ["name", ASSESSMENT_ROUND_MAX.name],
      ["subject", ASSESSMENT_ROUND_MAX.subject],
      ["pairId", ASSESSMENT_ROUND_MAX.pairId],
      ["sprintId", ASSESSMENT_ROUND_MAX.sprintId],
      ["note", ASSESSMENT_ROUND_MAX.note],
    ] as const) {
      accepts(T, { ...R, [key]: "x".repeat(max) });
      rejects(T, { ...R, [key]: "x".repeat(max + 1) });
    }
    expect(ASSESSMENT_ROUND_MAX.note).toBe(TOOL_TEXT_MAX.text);
    rejects(T, { ...R, name: " " });
    rejects(T, { ...R, instrumentId: "x".repeat(ASSESSMENT_ROUND_MAX.instrumentId + 1) });
    const summary = R.summary!;
    const withSummary = (s: object) => ({ ...R, summary: { ...summary, ...s } });
    accepts(T, withSummary({ text: "x".repeat(ASSESSMENT_ROUND_MAX.summaryText) }));
    rejects(T, withSummary({ text: "x".repeat(ASSESSMENT_ROUND_MAX.summaryText + 1) }));
    rejects(T, withSummary({ text: " " }));
    accepts(T, withSummary({ focus: many(ASSESSMENT_ROUND_MAX.focus, () => focus) }));
    rejects(T, withSummary({ focus: many(ASSESSMENT_ROUND_MAX.focus + 1, () => focus) }));
    rejects(
      T,
      withSummary({ focus: [{ ...focus, text: "x".repeat(ASSESSMENT_ROUND_MAX.focusText + 1) }] })
    );
    rejects(
      T,
      withSummary({
        focus: [{ ...focus, dimensionId: "x".repeat(ASSESSMENT_ROUND_MAX.focusDimensionId + 1) }],
      })
    );
    accepts(T, withSummary({ questions: many(ASSESSMENT_ROUND_MAX.questions, () => "Why?") }));
    rejects(T, withSummary({ questions: many(ASSESSMENT_ROUND_MAX.questions + 1, () => "Why?") }));
    rejects(T, withSummary({ questions: ["x".repeat(ASSESSMENT_ROUND_MAX.questionText + 1)] }));
    expect(ASSESSMENT_ROUND_MAX.focus).toBe(TOOL_LIST_MAX.assessmentFocus);
  });

  it("use a check the catalog has, at a version it has had", () => {
    // Team Types' team-load is in the catalog since P3.10a: an id it has never held.
    rejects(T, { ...R, instrumentId: "no-such-check" });
    rejects(T, { ...R, version: 3 });
    accepts(T, { ...R, version: 1 });
    rejects(T, { ...R, version: 0 });
    rejects(T, { ...R, version: 1.5 });
  });

  it("count only the check's statements, current or retired, one whole count per scale point", () => {
    accepts(T, { ...R, counts: { "focus-goal": [1, 1, 1, 1, 2], "pace-late": [0, 0, 0, 0, 6] } });
    accepts(T, { ...R, counts: {} });
    rejects(T, { ...R, counts: { "team-load": [1, 1, 1, 1, 2] } });
    rejects(T, { ...R, counts: { "focus-goal": [1, 1, 1, 3] } });
    rejects(T, { ...R, counts: { "focus-goal": [1, 1, 1, 1, 1, 1] } });
    rejects(T, { ...R, counts: { "focus-goal": [1, 1, 1, 1, 1.5] } });
    rejects(T, { ...R, counts: { "focus-goal": [1, 1, 1, 1, -1] } });
  });

  it("never count more answers to a statement than people answered", () => {
    accepts(T, { ...R, responses: 6, counts: { "focus-goal": [2, 1, 1, 1, 1] } });
    rejects(T, { ...R, responses: 6, counts: { "focus-goal": [2, 2, 1, 1, 1] } });
  });

  it('are "self" exactly when one person answered alone', () => {
    accepts(T, SELF);
    rejects(T, { ...SELF, responses: 2 });
    rejects(T, { ...SELF, source: "count" });
    rejects(T, { ...R, responses: 1, minN: 1, source: "self" });
  });

  it("hold back what fewer than the check's floor answered: responses ≥ minN ≥ its floor", () => {
    // The sample's own floor is 3, as MIN_SAMPLE.anonymous is.
    expect(MIN_SAMPLE.anonymous).toBe(3);
    accepts(T, { ...R, responses: 3, minN: 3, counts: {} });
    rejects(T, { ...R, minN: 2 });
    rejects(T, { ...R, responses: 4, minN: 5, counts: {} });
    accepts(T, { ...R, responses: 5, minN: 5, counts: {} });
    // A sensitive check's floor of 5 holds whatever minN the round names.
    const sensitive = { ...R, toolId: "feedback-studio", subject: undefined, counts: {} };
    rejects(T, { ...sensitive, instrumentId: "_sensitive", version: 1, responses: 6, minN: 3 });
    rejects(T, { ...sensitive, instrumentId: "_sensitive", version: 1, responses: 4, minN: 5 });
    accepts(T, { ...sensitive, instrumentId: "_sensitive", version: 1, responses: 5, minN: 5 });
  });

  it("take only self rounds of a check answered alone", () => {
    const own = {
      ...SELF,
      toolId: "sm-growth",
      subject: undefined,
      instrumentId: "_self-check",
      version: 1,
      counts: { "own-goal": [0, 0, 1, 0] },
    };
    accepts(T, own);
    rejects(T, { ...own, audience: "team", responses: 6, minN: 3, source: "count" });
  });

  it("name a subject on Team Types' rounds only", () => {
    // The sample is Team Assessments' own check.
    const teamAssessments = { ...R, toolId: "team-assessments", instrumentId: "_sample" };
    rejects(T, teamAssessments);
    accepts(T, { ...teamAssessments, subject: undefined });
    rejects(T, { ...R, subject: " " });
  });

  it("use only a check of their own tool, on both transports", async () => {
    // The sample is Team Assessments'; this round is Team Types'. The shared
    // fixture sits on the sample, so it is the reader's, not the CRUD's.
    rejects(T, { ...R, instrumentId: "_sample" });
    rejects(T, ASSESSMENT_ROUND);
    rejects(T, { ...R, toolId: "sm-growth", subject: undefined });
    accepts(T, { ...R, toolId: "team-assessments", instrumentId: "_sample", subject: undefined });
    await refusedEverywhere(
      T,
      "assessmentRounds",
      R,
      { instrumentId: "_sample" },
      /Sample check belongs to another tool, so this tool can't save a round of it\./
    );
  });

  it("refuse values outside their range or set", () => {
    rejects(T, { ...R, toolId: "psych-safety" });
    rejects(T, { ...R, audience: "everyone" });
    rejects(T, { ...R, source: "paper" });
    rejects(T, { ...R, date: "2026-02-30" });
    rejects(T, { ...R, date: "2026-12-05" });
    rejects(T, { ...R, responses: 0 });
    rejects(T, { ...R, responses: 1000 });
    rejects(T, { ...R, responses: 6.5 });
    rejects(T, { ...R, minN: 0 });
    rejects(T, { ...R, summary: { ...R.summary, source: "model" } });
    rejects(T, { ...R, summary: { ...R.summary, at: "today" } });
    rejects(T, { ...R, summary: { ...R.summary, focus: [{ ...focus, toolId: "nowhere" }] } });
    // A focus line points only to the tools the engine names.
    rejects(T, { ...R, summary: { ...R.summary, focus: [{ ...focus, toolId: "canvas" }] } });
    accepts(T, { ...R, summary: { ...R.summary, focus: [{ ...focus, toolId: "retro" }] } });
  });

  it("refuse a round that breaks its check's rules on both transports, with nothing saved", async () => {
    await refusedEverywhere(T, "assessmentRounds", R, { minN: 2 }, /minN of 3 or more/);
    upsertEntity.mockClear();
    await refusedEverywhere(
      T,
      "assessmentRounds",
      R,
      { instrumentId: "no-such-check" },
      /isn't a check the catalog has/
    );
  });

  it("refuse a round too big for one row, on both transports", async () => {
    const sentTo = links(8000, "retro-topic");
    expect(bytes({ ...R, sentTo })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "assessmentRounds", R, { sentTo }, TOO_BIG);
    accepts(T, { ...R, sentTo: sentTo.slice(0, 10) });
  });
});

describe("P3.0 quizzes", () => {
  const T = "workspace.quiz_bank";
  const B = QUIZ_BANK;
  const [Q1, Q2] = B.questions;
  /** A question typed by hand on the page: its checked flag is absent. */
  const TYPED: QuizItem = {
    id: "qq_3",
    kind: "poll",
    prompt: "Which event do you enjoy most?",
    options: ["Planning", "Review"],
    answer: [],
  };
  const withQ = (...qs: object[]) => ({ ...B, questions: qs });
  const stored = () => useWorkspaceStore.getState().quizBanks![0];
  const flags = (bank: QuizBank) => bank.questions.map((q) => q.checked);

  it("hold every cap", () => {
    rejects(T, { ...B, title: "x".repeat(QUIZ_CAPS.title + 1) });
    rejects(T, { ...B, title: " " });
    rejects(T, { ...B, about: "x".repeat(QUIZ_CAPS.about + 1) });
    const q = (i: number) => ({ ...Q2, id: `qq_${i}` });
    accepts(T, withQ(...many(QUIZ_CAPS.bankItems, q)));
    rejects(T, withQ(...many(QUIZ_CAPS.bankItems + 1, q)));
    rejects(T, withQ({ ...Q1, prompt: "x".repeat(QUIZ_CAPS.prompt + 1) }));
    rejects(T, withQ({ ...Q1, options: ["A", "x".repeat(QUIZ_CAPS.option + 1)] }));
    rejects(T, withQ({ ...Q1, options: ["A"] }));
    rejects(T, withQ({ ...Q1, options: many(QUIZ_CAPS.maxOptions + 1, (i) => `Option ${i}`) }));
    accepts(T, withQ({ ...Q1, options: many(QUIZ_CAPS.maxOptions, (i) => `Option ${i}`) }));
    rejects(T, withQ({ ...Q1, explain: "x".repeat(QUIZ_CAPS.explain + 1) }));
    rejects(T, withQ({ ...Q1, tags: many(QUIZ_CAPS.tags + 1, (i) => `t${i}`) }));
    rejects(T, withQ({ ...Q1, tags: ["x".repeat(QUIZ_CAPS.tag + 1)] }));
    rejects(T, withQ({ ...Q1, ref: "x".repeat(81) }));
    rejects(T, withQ({ ...Q1, ref: "" }));
  });

  it("take only well-formed questions, worded as the page words them", () => {
    const refusal = (q: object) => JSON.stringify(parseCreate(T, withQ(q)).error?.issues);
    expect(refusal({ ...Q1, prompt: " " })).toContain("Write the question.");
    expect(refusal({ ...Q1, options: ["Yes", "yes "] })).toContain("Two options are the same.");
    expect(refusal({ ...Q2, options: ["Yes", "No"] })).toContain('\\"True\\" and \\"False\\"');
    expect(refusal({ ...Q1, answer: [0, 1] })).toContain("Pick only one right answer.");
    expect(refusal({ ...Q1, answer: [] })).toContain("Pick the right answer.");
    expect(refusal({ ...Q1, answer: [3] })).toContain("The right answer isn't one of the options.");
    expect(refusal({ ...Q1, kind: "multi", answer: [0, 1, 2] })).toContain(
      "Leave at least one option wrong."
    );
    expect(refusal({ ...Q1, kind: "order", answer: [0, 1] })).toContain(
      "Put every option in its right place once."
    );
    expect(refusal({ ...TYPED, answer: [0] })).toContain("A poll has no right answer.");
    accepts(T, withQ({ ...Q1, kind: "multi", answer: [0, 2] }));
    accepts(T, withQ({ ...Q1, kind: "order", answer: [2, 0, 1] }));
    accepts(T, withQ(TYPED));
  });

  it("give each question an id of its own, of the shape the reader keeps", () => {
    rejects(T, withQ(Q1, { ...Q2, id: Q1.id }));
    rejects(T, withQ({ ...Q1, id: "qq 1" }));
    rejects(T, withQ({ ...Q1, id: "x".repeat(65) }));
    rejects(T, withQ({ ...Q1, id: undefined }));
  });

  it("refuse values outside their range or set", () => {
    // Know Each Other's game keeps no quiz (Guess the teammate is built in memory).
    rejects(T, { ...B, toolId: "know-each-other" });
    rejects(T, { ...B, toolId: "kudos" });
    accepts(T, { ...B, toolId: "icebreaker" });
    rejects(T, withQ({ ...Q1, seconds: 15 }));
    accepts(T, withQ({ ...Q1, seconds: 0 }));
    rejects(T, { ...B, defaultSeconds: 45 });
    rejects(T, { ...B, board: "always" });
    rejects(T, withQ({ ...Q1, kind: "essay" }));
    rejects(T, withQ({ ...Q1, source: "agent" }));
  });

  it("refuse a quiz under an id no reader keeps", async () => {
    await expect(create(T, { ...B, id: "my quiz!" })).rejects.toThrow(/rejected/);
    await expect(create(T, { ...B, id: "x".repeat(65) }, true)).rejects.toThrow(/rejected/);
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("store every question a create writes unchecked, whatever it sent", async () => {
    await create(T, withQ({ ...Q1, checked: true }, TYPED, { ...Q2, id: "qq_9" }));
    expect(flags(stored())).toEqual([false, false, false]);
    await create(T, { ...withQ({ ...Q1, checked: true }, TYPED), id: undefined }, true);
    expect(flags(upsertEntity.mock.calls.at(-1)?.[2] as QuizBank)).toEqual([false, false]);
  });

  it("keep a question's checked flag while its words and answer stay, absent staying absent", async () => {
    const bank = withQ(Q1, Q2, TYPED) as QuizBank;
    // The write sends the opposite of each stored flag.
    const flipped = [
      { ...Q1, checked: false, explain: "Reworded." },
      { ...Q2, checked: true, tags: ["events"] },
      { ...TYPED, checked: true },
    ];
    expect(flags((await update(T, "quizBanks", bank, { questions: flipped })) as QuizBank)).toEqual(
      [true, false, undefined]
    );
    const overMcp = await updateOverMcp(T, bank, { questions: flipped });
    expect(flags(overMcp as QuizBank)).toEqual([true, false, undefined]);
    expect("checked" in (overMcp as QuizBank).questions[2]).toBe(false);
  });

  it("uncheck a question that is new or whose prompt, options or answer changed", async () => {
    const bank = withQ(Q1, TYPED) as QuizBank;
    const changed: [string, object][] = [
      ["prompt", { ...Q1, prompt: "Who attends the Sprint Review?" }],
      ["options", { ...Q1, options: ["The Scrum Team", "Only the Developers", "Customers"] }],
      ["answer", { ...Q1, answer: [1] }],
    ];
    for (const [what, q] of changed) {
      const written = (await update(T, "quizBanks", bank, {
        questions: [{ ...q, checked: true }, TYPED, { ...Q2, id: "qq_9", checked: true }],
      })) as QuizBank;
      expect(flags(written), what).toEqual([false, undefined, false]);
    }
    const overMcp = (await updateOverMcp(T, bank, {
      questions: [
        { ...Q1, answer: [2], checked: true },
        { ...TYPED, prompt: "Which event?" },
      ],
    })) as QuizBank;
    expect(flags(overMcp)).toEqual([false, false]);
  });

  it("refuse moving a quiz to another tool, on both transports, with nothing saved", async () => {
    const message = /A quiz keeps the tool it was made in\. Nothing was saved\./;
    await expect(update(T, "quizBanks", B, { toolId: "icebreaker" })).rejects.toThrow(message);
    expect(useWorkspaceStore.getState().quizBanks).toEqual([B]);
    await expect(updateOverMcp(T, B, { toolId: "icebreaker" })).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("refuse a quiz too big for one row, on both transports", async () => {
    // Its caps keep it near 380 KB; only a long hand-off reference could pass the limit.
    const questions = [{ ...Q1, sourceRef: { tool: "scrum-guide", id: wide(170_000) } }];
    expect(bytes({ ...B, questions })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "quizBanks", B, { questions }, TOO_BIG);
  });
});

describe("P3.5 the Scrum pattern log", () => {
  const T = "workspace.scrum_pattern_log";
  const mark = (i: number) => ({
    id: `m${i}`,
    patternId: SCRUM_PATTERN_IDS[i % SCRUM_PATTERN_IDS.length],
    status: "using",
    since: "2026-11-01",
    updatedAt: NOW,
  });

  it("is one document under its fixed id", async () => {
    rejects(T, { ...SCRUM_PATTERN_LOG, id: "scrumPatternLog:other" });
    await expect(create(T, { ...SCRUM_PATTERN_LOG, id: undefined })).rejects.toThrow(/rejected/);
    expect(SCRUM_PATTERN_LOG.id).toBe(SCRUM_PATTERN_LOG_ID);
  });

  it("holds one mark per pattern, each with its own id, and every cap", () => {
    rejects(T, {
      ...SCRUM_PATTERN_LOG,
      marks: [mark(1), { ...mark(2), patternId: SCRUM_PATTERN_IDS[1] }],
    });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [mark(1), { ...mark(2), id: "m1" }] });
    // One mark per pattern: all 31 patterns fit under the cap of 40.
    expect(SCRUM_PATTERN_IDS.length).toBeLessThanOrEqual(TOOL_LIST_MAX.patternMarks);
    accepts(T, { ...SCRUM_PATTERN_LOG, marks: many(SCRUM_PATTERN_IDS.length, mark) });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: many(TOOL_LIST_MAX.patternMarks + 1, mark) });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), patternId: "x".repeat(61) }] });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), patternId: "" }] });
  });

  it("names only the patterns the index has (lib/scrum-patterns/ids)", () => {
    for (const patternId of ["pattern-1", "Yesterday's Weather", "yesterdays_weather"]) {
      rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), patternId }] });
    }
    accepts(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), patternId: "scrumming-the-scrum" }] });
    rejects(T, {
      ...SCRUM_PATTERN_LOG,
      marks: [{ ...mark(1), note: "x".repeat(TOOL_TEXT_MAX.capture + 1) }],
    });
  });

  it("refuse values outside their range or set", () => {
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), status: "dropped" }] });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), since: "2026-02-30" }] });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), reviewedAt: "last week" }] });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), updatedAt: "today" }] });
  });

  it("sends a mark to Retro Actions only", () => {
    accepts(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), sentTo: links(1, "retro-action") }] });
    rejects(T, { ...SCRUM_PATTERN_LOG, marks: [{ ...mark(1), sentTo: links(1, "impediment") }] });
  });

  it("refuse a log too big for one row, on both transports", async () => {
    const marks = many(SCRUM_PATTERN_IDS.length, (i) => ({
      ...mark(i),
      note: wide(TOOL_TEXT_MAX.capture),
      sentTo: links(200, "retro-action"),
    }));
    expect(bytes({ ...SCRUM_PATTERN_LOG, marks })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "scrumPatternLogs", SCRUM_PATTERN_LOG, { marks }, TOO_BIG);
    accepts(T, { ...SCRUM_PATTERN_LOG, marks: marks.slice(0, 10) });
  });
});

describe("P3.5 quiz results", () => {
  const T = "workspace.quiz_run";
  const q = (i: number) => ({ prompt: `Question ${i}`, answered: 5, right: 3 });

  it("count no more right than answered", () => {
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), right: 6 }] });
    accepts(T, { ...QUIZ_RUN, questions: [{ ...q(1), right: 5 }] });
    accepts(T, { ...QUIZ_RUN, questions: [{ ...q(1), answered: 0, right: 0, skipped: true }] });
  });

  it("hold 1 to QUIZ_CAPS.gameItems questions and every cap", () => {
    rejects(T, { ...QUIZ_RUN, questions: [] });
    accepts(T, { ...QUIZ_RUN, questions: many(QUIZ_CAPS.gameItems, q) });
    rejects(T, { ...QUIZ_RUN, questions: many(QUIZ_CAPS.gameItems + 1, q) });
    rejects(T, { ...QUIZ_RUN, title: "x".repeat(QUIZ_CAPS.title + 1) });
    rejects(T, { ...QUIZ_RUN, title: " " });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), prompt: "x".repeat(QUIZ_CAPS.prompt + 1) }] });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), topic: "x".repeat(QUIZ_CAPS.tag + 1) }] });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), guideRef: "x".repeat(41) }] });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), answered: 1000, right: 0 }] });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), answered: 2.5 }] });
    rejects(T, { ...QUIZ_RUN, players: 0 });
    rejects(T, { ...QUIZ_RUN, players: 100 });
  });

  it("name the quiz it played one way only", () => {
    accepts(T, { ...QUIZ_RUN, source: { builtInId: "scrum-guide" } });
    rejects(T, { ...QUIZ_RUN, source: { quizId: "quiz_1", builtInId: "scrum-guide" } });
    rejects(T, { ...QUIZ_RUN, source: {} });
  });

  it("refuse values outside their range or set", () => {
    rejects(T, { ...QUIZ_RUN, mode: "team" });
    rejects(T, { ...QUIZ_RUN, day: "2026-13-01" });
    rejects(T, { ...QUIZ_RUN, finishedAt: "just now" });
    rejects(T, { ...QUIZ_RUN, questions: [{ ...q(1), skipped: false }] });
  });
});

describe("P3.5 the Scrum audit", () => {
  const T = "workspace.sm_audit";
  const line = (i: number) => ({ itemId: `line-${i}`, answer: "yes" });

  it("hold one line per item, each id an audit line's, and every cap", () => {
    rejects(T, { ...SM_AUDIT, lines: [line(1), { ...line(1), answer: "no" }] });
    rejects(T, { ...SM_AUDIT, lines: [{ ...line(1), itemId: "Goal" }] });
    rejects(T, { ...SM_AUDIT, lines: [{ ...line(1), itemId: `a${"b".repeat(24)}` }] });
    accepts(T, { ...SM_AUDIT, lines: [{ ...line(1), itemId: `a${"b".repeat(23)}` }] });
    accepts(T, { ...SM_AUDIT, lines: many(TOOL_LIST_MAX.smAuditLines, line) });
    rejects(T, { ...SM_AUDIT, lines: many(TOOL_LIST_MAX.smAuditLines + 1, line) });
    rejects(T, { ...SM_AUDIT, note: "x".repeat(TOOL_TEXT_MAX.capture + 1) });
    rejects(T, { ...SM_AUDIT, lines: [{ ...line(1), answer: "maybe" }] });
    rejects(T, { ...SM_AUDIT, version: 0 });
  });

  it("send a line to Retro Actions or the retro only", () => {
    accepts(T, { ...SM_AUDIT, lines: [{ ...line(1), sentTo: links(1, "retro-topic") }] });
    rejects(T, { ...SM_AUDIT, lines: [{ ...line(1), sentTo: links(1, "impediment") }] });
  });

  it("refuse a day in the future, on both transports", async () => {
    // At 08:00 UTC it is 1 December everywhere (UTC+14 is at 22:00).
    accepts(T, { ...SM_AUDIT, day: "2026-12-01" });
    await refusedEverywhere(T, "smAudits", SM_AUDIT, { day: "2026-12-02" }, /in the future/);
    // At 11:00 UTC it is already 2 December in UTC+14: a day typed there is today.
    vi.setSystemTime(new Date("2026-12-01T11:00:00.000Z"));
    accepts(T, { ...SM_AUDIT, day: "2026-12-02" });
    rejects(T, { ...SM_AUDIT, day: "2026-12-03" });
  });
});

describe("P3.5 Scrum Master Growth steps", () => {
  const T = "workspace.sm_growth_step";
  const step = (i: number, status: SmGrowthStep["status"] = "todo"): SmGrowthStep => ({
    ...SM_GROWTH_STEP,
    id: `gstep_${i}`,
    status,
    doneAt: undefined,
  });
  const openSteps = many(TOOL_LIST_MAX.growthOpenSteps, (i) => step(i, i % 2 ? "doing" : "todo"));

  it("hold every cap", () => {
    rejects(T, { ...SM_GROWTH_STEP, text: "x".repeat(TOOL_TEXT_MAX.short + 1) });
    rejects(T, { ...SM_GROWTH_STEP, why: "x".repeat(TOOL_TEXT_MAX.short + 1) });
    rejects(T, { ...SM_GROWTH_STEP, area: "Facilitation" });
    rejects(T, { ...SM_GROWTH_STEP, source: "manager" });
    rejects(T, { ...SM_GROWTH_STEP, status: "blocked" });
    rejects(T, { ...SM_GROWTH_STEP, due: "soon" });
    const ev = (i: number) => ({ id: `e${i}`, day: "2026-11-01", text: "Tried it" });
    accepts(T, { ...SM_GROWTH_STEP, evidence: many(TOOL_LIST_MAX.growthEvidence, ev) });
    rejects(T, { ...SM_GROWTH_STEP, evidence: many(TOOL_LIST_MAX.growthEvidence + 1, ev) });
    rejects(T, {
      ...SM_GROWTH_STEP,
      evidence: [{ ...ev(1), text: "x".repeat(TOOL_TEXT_MAX.capture + 1) }],
    });
  });

  it("refuse one more open step past the cap, on both transports", async () => {
    const message = /Finish or drop a step first\. Nothing was saved\./;
    useWorkspaceStore.setState({ smGrowthSteps: openSteps });
    await expect(create(T, { ...step(99), id: undefined })).rejects.toThrow(message);
    listEntities.mockResolvedValue(openSteps as never[]);
    await expect(create(T, { ...step(99), id: undefined }, true)).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
    // Reopening a done step is the same as a new open one.
    const done = step(98, "done");
    useWorkspaceStore.setState({ smGrowthSteps: [...openSteps, done] });
    await expect(
      action(`${T}.update`).handler(
        { id: done.id, patch: { status: "todo" } },
        makeContext("u", "agent")
      )
    ).rejects.toThrow(message);
    getEntity.mockResolvedValue(done);
    listEntities.mockResolvedValue([...openSteps, done] as never[]);
    await expect(
      action(`${T}.update`).mcpHandler!(
        { id: done.id, patch: { status: "doing" } },
        makeContext("u", "mcp")
      )
    ).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("still take a done step, and edits of an open one, at the cap", async () => {
    useWorkspaceStore.setState({ smGrowthSteps: openSteps });
    await create(T, { ...step(99, "done"), id: undefined });
    await action(`${T}.update`).handler(
      { id: openSteps[0].id, patch: { status: "doing", text: "Reworded" } },
      makeContext("u", "agent")
    );
    const steps = useWorkspaceStore.getState().smGrowthSteps ?? [];
    expect(steps).toHaveLength(TOOL_LIST_MAX.growthOpenSteps + 1);
    expect(steps.find((s) => s.id === openSteps[0].id)?.text).toBe("Reworded");
    // One fewer open: one more fits.
    useWorkspaceStore.setState({ smGrowthSteps: openSteps.slice(1) });
    await create(T, { ...step(99), id: undefined });
    expect(useWorkspaceStore.getState().smGrowthSteps).toHaveLength(TOOL_LIST_MAX.growthOpenSteps);
  });
});

describe("P3.6 training plans", () => {
  const T = "workspace.training_plan";
  const plan = TRAINING_PLAN;
  const module0 = plan.modules[0];
  const withModule = (over: Partial<TrainingPlan["modules"][number]>): TrainingPlan => ({
    ...plan,
    modules: [{ ...module0, ...over }],
  });

  it("give each module its four parts once, in the 4Cs order", () => {
    rejects(T, withModule({ parts: module0.parts.slice(0, 3) }));
    rejects(
      T,
      withModule({ parts: [module0.parts[1], module0.parts[0], ...module0.parts.slice(2)] })
    );
    rejects(T, withModule({ parts: [...module0.parts, module0.parts[3]] }));
    rejects(
      T,
      withModule({
        parts: [{ ...module0.parts[0], c: "warm-up" as never }, ...module0.parts.slice(1)],
      })
    );
  });

  it("refuse a module over the most minutes, on both transports", async () => {
    const parts = module0.parts.map((p, i) => ({ ...p, minutes: i === 2 ? 200 : 15 }));
    expect(parts.reduce((n, p) => n + p.minutes, 0)).toBeGreaterThan(TRAINING_MODULE_MAX_MINUTES);
    await refusedEverywhere(
      T,
      "trainingPlans",
      plan,
      { modules: [{ ...module0, parts }] },
      /A module runs 240 minutes at most\. Split it in two\./
    );
    const fits = module0.parts.map((p) => ({ ...p, minutes: 60 }));
    accepts(T, withModule({ parts: fits }));
  });

  it("name only the plan's own objectives and modules", () => {
    rejects(T, withModule({ serves: ["o9"] }));
    rejects(T, { ...plan, deliveries: [{ ...plan.deliveries![0], moduleIds: ["m9"] }] });
    accepts(T, withModule({ serves: [] }));
  });

  it("hold every cap", () => {
    const objective = (i: number) => ({ id: `o${i}`, text: "Objective" });
    rejects(T, { ...plan, title: "x".repeat(201) });
    rejects(T, { ...plan, audience: "x".repeat(201) });
    rejects(T, { ...plan, minutes: 14 });
    rejects(T, { ...plan, minutes: 961 });
    rejects(T, { ...plan, startTime: "25:00" });
    rejects(T, { ...plan, objectives: many(TOOL_LIST_MAX.trainingObjectives + 1, objective) });
    rejects(T, { ...plan, objectives: [{ id: "o1", text: "x".repeat(201) }] });
    rejects(T, {
      ...plan,
      modules: many(TOOL_LIST_MAX.trainingModules + 1, (i) => ({ ...module0, id: `m${i}` })),
    });
    rejects(T, withModule({ title: "x".repeat(201) }));
    rejects(T, withModule({ breakAfter: 61 }));
    rejects(
      T,
      withModule({
        parts: [
          { ...module0.parts[0], materials: ["a", "b", "c", "d", "e"] },
          ...module0.parts.slice(1),
        ],
      })
    );
    rejects(
      T,
      withModule({
        parts: [{ ...module0.parts[0], materials: ["x".repeat(121)] }, ...module0.parts.slice(1)],
      })
    );
    rejects(
      T,
      withModule({
        parts: [{ ...module0.parts[0], tool: "Ice Breaker" }, ...module0.parts.slice(1)],
      })
    );
    rejects(
      T,
      withModule({
        parts: [
          { ...module0.parts[0], activity: "x".repeat(TOOL_TEXT_MAX.text + 1) },
          ...module0.parts.slice(1),
        ],
      })
    );
    const delivery = plan.deliveries![0];
    rejects(T, {
      ...plan,
      deliveries: many(TOOL_LIST_MAX.trainingDeliveries + 1, (i) => ({ ...delivery, id: `d${i}` })),
    });
    rejects(T, { ...plan, deliveries: [{ ...delivery, roti: [1, 2, 3, 4] }] });
    rejects(T, { ...plan, deliveries: [{ ...delivery, roti: [0, 0, 0, 0, 1000] }] });
    rejects(T, { ...plan, deliveries: [{ ...delivery, people: 0 }] });
    rejects(T, { ...plan, deliveries: [{ ...delivery, source: "guess" }] });
    rejects(T, {
      ...plan,
      questions: many(TOOL_LIST_MAX.trainingQuestions + 1, (i) => ({ id: `q${i}`, text: "Q" })),
    });
    rejects(T, { ...plan, questions: [{ id: "q1", text: "x".repeat(501) }] });
  });

  it("refuse a plan too big for one row, on both transports", async () => {
    const questions = many(TOOL_LIST_MAX.trainingQuestions, (i) => ({
      id: `q${i}`,
      text: wide(500),
      sentTo: links(300, "retro-topic"),
    }));
    expect(bytes({ ...plan, questions })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "trainingPlans", plan, { questions }, TOO_BIG);
  });
});

describe("P3.6 communities of practice and their sessions", () => {
  const T = "workspace.practice_community";
  const c = PRACTICE_COMMUNITY;
  const pulse = c.pulses![0];
  const topic = c.topics![0];

  it("take exactly five whole counts from 0 to 999 for each pulse question", () => {
    rejects(T, { ...c, pulses: [{ ...pulse, counts: { ...pulse.counts, value: [0, 1, 2, 3] } }] });
    rejects(T, {
      ...c,
      pulses: [{ ...pulse, counts: { ...pulse.counts, voice: [0, 0, 0, 0, 1000] } }],
    });
    rejects(T, {
      ...c,
      pulses: [{ ...pulse, counts: { ...pulse.counts, use: [0, 0, 1.5, 0, 0] } }],
    });
    const { invite: _i, ...four } = pulse.counts;
    void _i;
    rejects(T, { ...c, pulses: [{ ...pulse, counts: four }] });
    rejects(T, { ...c, pulses: [{ ...pulse, source: "survey" }] });
  });

  it("meet on one of the cadences", () => {
    rejects(T, { ...c, cadence: { ...c.cadence!, every: "daily" } });
    rejects(T, { ...c, cadence: { ...c.cadence!, minutes: 14 } });
    rejects(T, { ...c, cadence: { ...c.cadence!, minutes: 481 } });
    rejects(T, { ...c, cadence: { ...c.cadence!, time: "noon" } });
  });

  it("hold every cap", () => {
    rejects(T, { ...c, name: " " });
    rejects(T, { ...c, brief: "x".repeat(2001) });
    rejects(T, { ...c, kind: "club" });
    rejects(T, { ...c, status: "paused" });
    rejects(T, { ...c, sections: { purpose: [{ id: "p1", text: "x".repeat(301) }] } });
    rejects(T, { ...c, coordinators: ["a", "b", "c", "d"] });
    rejects(T, {
      ...c,
      members: many(TOOL_LIST_MAX.communityMembers + 1, (i) => ({
        id: `m${i}`,
        name: "N",
        role: "core",
      })),
    });
    rejects(T, { ...c, members: [{ id: "m1", name: "N", role: "lurker" }] });
    rejects(T, {
      ...c,
      topics: many(TOOL_LIST_MAX.communityTopics + 1, (i) => ({ ...topic, id: `t${i}` })),
    });
    rejects(T, { ...c, topics: [{ ...topic, votes: 1000 }] });
    rejects(T, { ...c, topics: [{ ...topic, detail: "x".repeat(TOOL_TEXT_MAX.capture + 1) }] });
    rejects(T, { ...c, topics: [topic, { ...topic, title: "Another" }] });
    rejects(T, {
      ...c,
      pulses: many(TOOL_LIST_MAX.communityPulses + 1, (i) => ({ ...pulse, id: `p${i}` })),
    });
  });

  it("refuse a community too big for one row, on both transports", async () => {
    const sections = {
      purpose: many(TOOL_LIST_MAX.sectionItems, (i) => ({
        id: `p${i}`,
        text: wide(300),
        sentTo: links(200, "decision"),
      })),
    };
    expect(bytes({ ...c, sections })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "practiceCommunities", c, { sections }, TOO_BIG);
  });

  it("refuse a charter section the kit doesn't have, or a list past its size, on both transports", async () => {
    await refusedEverywhere(
      T,
      "practiceCommunities",
      c,
      { sections: { purpose: [{ id: "p1", text: "Share" }] } },
      /The charter has no section "purpose"\. Nothing was saved\./
    );
    await refusedEverywhere(
      T,
      "practiceCommunities",
      c,
      {
        sections: {
          domain: [
            { id: "d1", text: "One" },
            { id: "d2", text: "Two" },
          ],
        },
      },
      /"What we care about" holds one answer\. Nothing was saved\./
    );
  });

  it("a session holds its caps, and its delete says the topics it covered stay done", async () => {
    const S = "workspace.community_session";
    const s = COMMUNITY_SESSION;
    rejects(S, { ...s, communityId: "" });
    rejects(S, { ...s, format: "party" });
    rejects(S, { ...s, attendees: 1000 });
    rejects(S, { ...s, topicIds: many(TOOL_LIST_MAX.communitySessionTopics + 1, (i) => `t${i}`) });
    rejects(S, { ...s, notes: "x".repeat(TOOL_TEXT_MAX.text + 1) });
    rejects(S, {
      ...s,
      takeaways: many(TOOL_LIST_MAX.communitySessionTakeaways + 1, (i) => ({
        id: `k${i}`,
        text: "T",
      })),
    });
    rejects(S, { ...s, takeaways: [{ id: "k1", text: "x".repeat(TOOL_TEXT_MAX.capture + 1) }] });
    expect(action(`${S}.delete`).description).toMatch(/topics it covered stay done/);
    await action(`${S}.delete`).mcpHandler!({ id: s.id }, makeContext("u", "mcp"));
    expect(deleteEntity).toHaveBeenCalledWith("u", COMMUNITY_SESSION_KIND, s.id);
  });
});

describe("P3.6 hiring plans", () => {
  const T = "workspace.hiring_plan";
  const p = HIRING_PLAN;
  const q = p.questions[0];
  const stage = p.stages[0];

  it("ask each question for one of the plan's competencies", () => {
    rejects(T, { ...p, questions: [{ ...q, competencyId: "c9" }] });
    rejects(T, { ...p, competencies: [] });
  });

  it("ask in each stage only the plan's own questions", () => {
    rejects(T, { ...p, stages: [{ ...stage, questionIds: ["hq9"] }] });
    accepts(T, { ...p, stages: [{ ...stage, questionIds: [] }] });
  });

  it("hold every cap", () => {
    const comp = p.competencies[0];
    rejects(T, { ...p, role: "x".repeat(121) });
    rejects(T, { ...p, template: "designer" });
    rejects(T, { ...p, status: "paused" });
    rejects(T, {
      ...p,
      competencies: many(TOOL_LIST_MAX.hiringCompetencies + 1, (i) => ({ ...comp, id: `c${i}` })),
    });
    rejects(T, { ...p, competencies: [{ ...comp, name: "x".repeat(121) }] });
    rejects(T, { ...p, competencies: [{ ...comp, why: "x".repeat(201) }] });
    rejects(T, { ...p, competencies: [{ ...comp, weight: 4 }] });
    rejects(T, { ...p, competencies: [{ ...comp, low: "x".repeat(201) }] });
    rejects(T, {
      ...p,
      questions: many(TOOL_LIST_MAX.hiringQuestions + 1, (i) => ({ ...q, id: `q${i}` })),
    });
    rejects(T, { ...p, questions: [{ ...q, text: "x".repeat(301) }] });
    rejects(T, { ...p, questions: [{ ...q, kind: "trick" }] });
    rejects(T, { ...p, questions: [{ ...q, lookFor: [] }] });
    rejects(T, { ...p, questions: [{ ...q, lookFor: ["a", "b", "c", "d", "e"] }] });
    rejects(T, { ...p, questions: [{ ...q, lookFor: ["x".repeat(201)] }] });
    rejects(T, { ...p, questions: [{ ...q, followUps: ["a", "b", "c", "d"] }] });
    rejects(T, {
      ...p,
      stages: many(TOOL_LIST_MAX.hiringStages + 1, (i) => ({ ...stage, id: `s${i}` })),
    });
    rejects(T, { ...p, stages: [{ ...stage, minutes: 9 }] });
    rejects(T, { ...p, stages: [{ ...stage, minutes: 481 }] });
    rejects(T, { ...p, stages: [{ ...stage, interviewers: ["a", "b", "c", "d", "e", "f", "g"] }] });
    rejects(T, {
      ...p,
      stages: [
        { ...stage, questionIds: many(TOOL_LIST_MAX.hiringStageQuestions + 1, () => "hq1") },
      ],
    });
    rejects(T, { ...p, lockedAt: "now" });
  });

  it("keep a locked plan's competencies, questions, stages' questions and lock, on both transports", async () => {
    const refusal = `${HIRING_LOCKED_TEXT} Nothing was saved.`;
    expect(p.lockedAt).toBeDefined();
    for (const patch of [
      { competencies: [{ ...p.competencies[0], weight: 1 }] },
      { questions: [{ ...q, text: "Another question?" }] },
      { stages: [{ ...stage, questionIds: [] }] },
      { lockedAt: NOW },
    ]) {
      await expect(update(T, "hiringPlans", p, patch)).rejects.toThrow(refusal);
      expect(useWorkspaceStore.getState().hiringPlans).toEqual([p]);
      await expect(updateOverMcp(T, p, patch)).rejects.toThrow(refusal);
    }
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("let a locked plan's role, stages' interviewers and status change, and an open plan lock", async () => {
    const stored = await update(T, "hiringPlans", p, {
      role: "Senior Scrum Master",
      stages: [{ ...stage, interviewers: ["Ana"] }],
      status: "open",
    });
    expect(stored).toMatchObject({
      role: "Senior Scrum Master",
      status: "open",
      lockedAt: p.lockedAt,
    });
    const { lockedAt: _l, ...open } = p;
    void _l;
    const locked = await update(T, "hiringPlans", open, { lockedAt: NOW });
    expect(locked).toMatchObject({ lockedAt: NOW });
  });

  it("says on delete that its candidates stay in the Hiring Kit", async () => {
    expect(action(`${T}.delete`).description).toMatch(
      /leaves its candidates in the Hiring Kit, under Candidates of a removed role/
    );
    await action(`${T}.delete`).mcpHandler!({ id: p.id }, makeContext("u", "mcp"));
    expect(deleteEntity).toHaveBeenCalledWith("u", HIRING_PLAN_KIND, p.id);
  });
});

describe("P3.7 delegation levels", () => {
  const T = "workspace.delegation_board";
  const b = DELEGATION_BOARD;
  const area = b.areas[0];
  const withArea = (over: Record<string, unknown>) => ({ ...b, areas: [{ ...area, ...over }] });

  it("agree a whole level from 1 to 7", () => {
    rejects(T, withArea({ level: 0 }));
    rejects(T, withArea({ level: 8 }));
    rejects(T, withArea({ level: 2.5 }));
    rejects(T, withArea({ history: [{ at: NOW, level: 9 }] }));
    accepts(T, withArea({ level: 7 }));
  });

  it("count a round in exactly seven whole numbers, 0 or more", () => {
    rejects(T, withArea({ lastRound: { ...area.lastRound!, counts: [0, 0, 1, 1, 3, 1] } }));
    rejects(T, withArea({ lastRound: { ...area.lastRound!, counts: [0, 0, 1, 1, 3, 1, -1] } }));
    rejects(T, withArea({ lastRound: { ...area.lastRound!, source: "poll" } }));
  });

  it("hold every cap", () => {
    rejects(
      T,
      withArea({ history: many(MANAGEMENT_KIT_MAX.areaHistory + 1, () => ({ at: NOW, level: 3 })) })
    );
    rejects(T, withArea({ reviewBy: "2027-02-30" }));
    rejects(T, withArea({ situation: "x".repeat(MANAGEMENT_KIT_MAX.situation + 1) }));
    rejects(T, withArea({ text: "x".repeat(TOOL_TEXT_MAX.short + 1) }));
    rejects(T, {
      ...b,
      areas: many(MANAGEMENT_KIT_MAX.areas + 1, (i) => ({ ...area, id: `a${i}` })),
    });
    rejects(T, { ...b, leader: "x".repeat(MANAGEMENT_KIT_MAX.party + 1) });
    rejects(T, { ...b, team: "x".repeat(MANAGEMENT_KIT_MAX.party + 1) });
    rejects(T, { ...b, note: "x".repeat(MANAGEMENT_KIT_MAX.boardNote + 1) });
  });

  it("refuse a decision area on the board twice, on both transports", async () => {
    const areas = [area, { ...area, id: "area_2", text: " which TOOLS we use" }];
    await refusedEverywhere(
      T,
      "delegationBoards",
      b,
      { areas },
      /“Which tools we use” is on the board twice\. Keep one, or say how they differ\. Nothing was saved\./
    );
  });

  it("refuse a board too big for one row, on both transports", async () => {
    const areas = many(MANAGEMENT_KIT_MAX.areas, (i) => ({
      ...area,
      id: `a${i}`,
      sentTo: links(130, "agreement-rule"),
    }));
    expect(bytes({ ...b, areas })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "delegationBoards", b, { areas }, TOO_BIG);
  });
});

describe("P3.7 team values", () => {
  const T = "workspace.team_value_set";
  const s = TEAM_VALUE_SET;

  it("take only the deck's values and the team's own", () => {
    rejects(T, { ...s, shortlist: [...s.shortlist, "own-2"] });
    rejects(T, { ...s, shortlist: [...s.shortlist, "bravery"] });
    rejects(T, { ...s, points: { bravery: 1 } });
    rejects(T, { ...s, counts: { bravery: 1 } });
    rejects(T, { ...s, lines: [{ ...s.lines![0], valueId: "bravery" }] });
    accepts(T, {
      ...s,
      shortlist: ["openness", "own-1"],
      agreed: ["own-1"],
      points: {},
      counts: {},
      lines: [],
    });
    rejects(T, { ...s, custom: [{ id: "own-11", name: "Eleven" }] });
    rejects(T, { ...s, shortlist: ["Openness", "trust"] });
  });

  it("agree only values on the shortlist, each once", () => {
    rejects(T, { ...s, agreed: ["openness", "learning", "focus"] });
    rejects(T, { ...s, agreed: ["openness", "openness"] });
    rejects(T, { ...s, shortlist: ["openness", "openness", "trust"] });
  });

  it("hold every cap", () => {
    rejects(T, { ...s, shortlist: ["openness"], agreed: ["openness"] });
    rejects(T, {
      ...s,
      shortlist: [
        "openness",
        "courage",
        "focus",
        "commitment",
        "respect",
        "honesty",
        "trust",
        "kindness",
        "fairness",
        "learning",
        "quality",
      ],
    });
    rejects(T, {
      ...s,
      shortlist: [
        "openness",
        "courage",
        "focus",
        "commitment",
        "respect",
        "honesty",
        "trust",
        "kindness",
      ],
      agreed: [
        "openness",
        "courage",
        "focus",
        "commitment",
        "respect",
        "honesty",
        "trust",
        "kindness",
      ],
    });
    const line = (i: number, valueId = "openness") => ({ id: `l${i}`, valueId, text: "A line" });
    accepts(T, { ...s, lines: many(MANAGEMENT_KIT_MAX.linesPerValue, (i) => line(i)) });
    rejects(T, { ...s, lines: many(MANAGEMENT_KIT_MAX.linesPerValue + 1, (i) => line(i)) });
    rejects(T, {
      ...s,
      custom: many(MANAGEMENT_KIT_MAX.customValues + 1, (i) => ({ id: `own-${i}`, name: "N" })),
    });
    rejects(T, {
      ...s,
      custom: [{ id: "own-1", name: "x".repeat(MANAGEMENT_KIT_MAX.valueName + 1) }],
    });
    rejects(T, { ...s, note: "x".repeat(MANAGEMENT_KIT_MAX.setNote + 1) });
    rejects(T, { ...s, source: "vote" });
  });

  it("refuse a set too big for one row, on both transports", async () => {
    const lines = many(MANAGEMENT_KIT_MAX.linesPerValue, (i) => ({
      id: `l${i}`,
      valueId: "openness",
      text: "A line",
      sentTo: links(2000, "agreement-rule"),
    }));
    expect(bytes({ ...s, lines })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "teamValueSets", s, { lines }, TOO_BIG);
  });

  it("refuse two of the team's own values under one id, on both transports", async () => {
    const custom = [
      { id: "own-1", name: "Curiosity at work" },
      { id: "own-1", name: "Calm at work" },
    ];
    await refusedEverywhere(
      T,
      "teamValueSets",
      s,
      { custom },
      /The team's own values repeat ids \(own-1\)\. Give each its own\. Nothing was saved\./
    );
  });
});

describe("P3.8 workshop runs", () => {
  const T = "workspace.workshop_run";
  const r = WORKSHOP_RUN;
  const item = r.sections.ideas[0];
  const withItem = (over: Record<string, unknown>) => ({
    ...r,
    sections: { ideas: [{ ...item, ...over }] },
  });

  it("keep each item's marks on their scales", () => {
    rejects(T, withItem({ votes: 1000 }));
    rejects(T, withItem({ strength: 6 }));
    rejects(T, withItem({ effort: 0 }));
    rejects(T, withItem({ impact: 2.5 }));
    rejects(T, withItem({ colour: "red" }));
    rejects(T, withItem({ colourVotes: [1, 2] }));
    rejects(T, withItem({ colourVotes: [1, 2, 1000] }));
    rejects(T, withItem({ text: "x".repeat(WORKSHOP_ITEM_MAX + 1) }));
    // An item can come from a wall post, so it holds one whole post.
    expect(WORKSHOP_ITEM_MAX).toBe(WALL_LIMITS.maxPostChars);
  });

  it("hold every cap", () => {
    rejects(T, { ...r, people: 1 });
    rejects(T, { ...r, people: 10001 });
    rejects(T, { ...r, invite: "x".repeat(201) });
    rejects(T, { ...r, structureId: "" });
    rejects(T, { ...r, status: "paused" });
    rejects(T, { ...r, sections: { Ideas: [] } });
  });

  it("refuse a run too big for one row, on both transports", async () => {
    const sections = {
      ideas: many(TOOL_LIST_MAX.sectionItems, (i) => ({
        ...item,
        id: `i${i}`,
        text: wide(WORKSHOP_ITEM_MAX),
        sentTo: links(200, "backlog-story"),
      })),
    };
    expect(bytes({ ...r, sections })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "workshopRuns", r, { sections }, TOO_BIG);
  });
});

describe("P3.8 open space events", () => {
  const T = "workspace.open_space_event";
  const e = OPEN_SPACE_EVENT;
  const session = e.sessions[0];

  it("give each space, slot and session its own id, spaces and slots as lane ids", () => {
    rejects(T, { ...e, spaces: [e.spaces[0], { ...e.spaces[1], id: e.spaces[0].id }] });
    rejects(T, { ...e, slots: [e.slots[0], { ...e.slots[1], id: e.slots[0].id }] });
    rejects(T, { ...e, sessions: [session, { ...e.sessions[1], id: session.id }] });
    rejects(T, { ...e, spaces: [{ id: "Room B", name: "Room B" }] });
    rejects(T, { ...e, sessions: [{ ...session, col: "Main hall" }] });
  });

  it("hold a session's own fields and every cap", () => {
    rejects(T, { ...e, sessions: [{ ...session, interest: 1000 }] });
    rejects(T, { ...e, sessions: [{ ...session, note: "x".repeat(OPEN_SPACE_NOTE_MAX + 1) }] });
    rejects(T, {
      ...e,
      sessions: [{ ...session, notes: many(TOOL_LIST_MAX.openSpaceNotes + 1, () => "n") }],
    });
    rejects(T, { ...e, sessions: [{ ...session, notes: ["x".repeat(OPEN_SPACE_NOTE_MAX + 1)] }] });
    rejects(T, {
      ...e,
      sessions: [
        {
          ...session,
          actions: many(TOOL_LIST_MAX.openSpaceActions + 1, (i) => ({ id: `a${i}`, text: "A" })),
        },
      ],
    });
    rejects(T, { ...e, sessions: [{ ...session, shift: 3 }] });
    rejects(T, { ...e, sessions: [{ ...session, order: -1 }] });
    rejects(T, {
      ...e,
      sessions: many(TOOL_LIST_MAX.openSpaceSessions + 1, (i) => ({ ...session, id: `s${i}` })),
    });
    rejects(T, {
      ...e,
      spaces: many(TOOL_LIST_MAX.openSpaceSpaces + 1, (i) => ({ id: `s${i}`, name: "S" })),
    });
    rejects(T, {
      ...e,
      slots: many(TOOL_LIST_MAX.openSpaceSlots + 1, (i) => ({ id: `t${i}`, label: "T" })),
    });
    rejects(T, { ...e, slots: [{ ...e.slots[0], minutes: 14 }] });
    rejects(T, { ...e, spaces: [{ ...e.spaces[0], seats: 0 }] });
    rejects(T, { ...e, theme: " " });
  });

  it("refuse an event too big for one row, on both transports", async () => {
    const sessions = many(TOOL_LIST_MAX.openSpaceSessions, (i) => ({
      ...session,
      id: `s${i}`,
      sentTo: links(120, "backlog-story"),
    }));
    expect(bytes({ ...e, sessions })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "openSpaceEvents", e, { sessions }, TOO_BIG);
  });
});

describe("P3.8 product games", () => {
  const T = "workspace.product_game";
  const g = PRODUCT_GAME;

  it("hold every cap", () => {
    rejects(T, { ...g, kind: "maze" });
    rejects(T, { ...g, question: "x".repeat(281) });
    rejects(T, { ...g, leaves: [{ ...g.leaves![0], wasRing: "moon" }] });
    rejects(T, {
      ...g,
      leaves: many(TOOL_LIST_MAX.productLeaves + 1, (i) => ({ ...g.leaves![0], id: `l${i}` })),
    });
    rejects(T, {
      ...g,
      branches: many(TOOL_LIST_MAX.productBranches + 1, (i) => ({ id: `b${i}`, label: "B" })),
    });
    rejects(T, {
      ...g,
      boxes: many(TOOL_LIST_MAX.productBoxes + 1, (i) => ({ ...g.boxes![0], id: `x${i}` })),
    });
    rejects(T, {
      ...g,
      answers: many(TOOL_LIST_MAX.productAnswers + 1, (i) => ({ id: `a${i}`, text: "A" })),
    });
    rejects(T, { ...g, answers: [{ id: "a1", text: "x".repeat(281) }] });
    rejects(T, {
      ...g,
      themes: many(TOOL_LIST_MAX.productThemes + 1, (i) => ({
        id: `t${i}`,
        name: "T",
        answerIds: [],
      })),
    });
    rejects(T, { ...g, boxes: [{ ...g.boxes![0], team: "x".repeat(61) }] });
  });

  it("refuse a game too big for one row, on both transports", async () => {
    const answers = many(TOOL_LIST_MAX.productAnswers, (i) => ({
      id: `a${i}`,
      text: "A",
      sentTo: links(100, "hypothesis"),
    }));
    expect(bytes({ ...g, answers })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "productGames", g, { answers }, TOO_BIG);
  });

  it("keep where a look-back's theme was sent, and refuse an unknown route", async () => {
    const sent = [{ route: "hypothesis", targetId: "h1", at: "2026-11-20T09:00:00.000Z" }];
    const future = {
      kind: "future",
      title: "App",
      status: "open",
      answers: [{ id: "a1", text: "Fast" }],
      themes: [{ id: "t1", name: "Speed", answerIds: ["a1"], sentTo: sent }],
    };
    const parsed = parseCreate(T, future);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    const entity = (parsed.data as { entity: { themes: { sentTo?: unknown }[] } }).entity;
    expect(entity.themes[0].sentTo).toEqual(sent);
    rejects(T, {
      ...future,
      themes: [{ ...future.themes[0], sentTo: [{ ...sent[0], route: "moon" }] }],
    });
    // An MCP update of the themes keeps each theme's links, so a sent theme isn't offered again.
    const row = await updateOverMcp(T, { ...g, kind: "future" } as unknown as Doc, {
      themes: [{ id: "th_1", name: "Faster money", answerIds: ["ans_1"], sentTo: sent }],
    });
    expect((row as unknown as { themes: { sentTo?: unknown }[] }).themes[0].sentTo).toEqual(sent);
  });
});

describe("P3.10 the team map's teams", () => {
  const T = "workspace.org_team";
  const team = (i: number): OrgTeam => ({
    id: `orgteam_${i}`,
    name: `Team ${i}`,
    createdAt: NOW,
    updatedAt: NOW,
  });

  it("keep each name once on the map, ignoring case, on both transports", async () => {
    const message =
      /Payments is already on the team map \(orgteam_1\)\. Give this team another name\./;
    const twin = { ...OTHER_ORG_TEAM, id: undefined, name: " payments " };
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM] });
    await expect(create(T, twin)).rejects.toThrow(message);
    listEntities.mockResolvedValue([ORG_TEAM] as never[]);
    await expect(create(T, twin, true)).rejects.toThrow(message);
    // Renaming a team onto another's name is refused too; keeping its own is fine.
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM, OTHER_ORG_TEAM] });
    await expect(
      action(`${T}.update`).handler(
        { id: OTHER_ORG_TEAM.id, patch: { name: "PAYMENTS" } },
        makeContext("u", "agent")
      )
    ).rejects.toThrow(message);
    getEntity.mockResolvedValue(OTHER_ORG_TEAM);
    listEntities.mockResolvedValue([ORG_TEAM, OTHER_ORG_TEAM] as never[]);
    await expect(
      action(`${T}.update`).mcpHandler!(
        { id: OTHER_ORG_TEAM.id, patch: { name: "PAYMENTS" } },
        makeContext("u", "mcp")
      )
    ).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
    await action(`${T}.update`).handler(
      { id: ORG_TEAM.id, patch: { name: "payments" } },
      makeContext("u", "agent")
    );
    expect(useWorkspaceStore.getState().orgTeams?.[0].name).toBe("payments");
  });

  it("mark one team only as the workspace's own, on both transports", async () => {
    const message = /Payments is already marked as your team\. Only one team can be\./;
    const second = { ...OTHER_ORG_TEAM, id: undefined, ours: true };
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM] });
    await expect(create(T, second)).rejects.toThrow(message);
    listEntities.mockResolvedValue([ORG_TEAM] as never[]);
    await expect(create(T, second, true)).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
    await create(T, { ...OTHER_ORG_TEAM, id: undefined });
    expect(useWorkspaceStore.getState().orgTeams).toHaveLength(2);
    rejects(T, { ...ORG_TEAM, ours: false });
  });

  it("keep at most TEAM_TOPOLOGY_MAX.teams teams", async () => {
    const full = many(TEAM_TOPOLOGY_MAX.teams, team);
    useWorkspaceStore.setState({ orgTeams: full });
    await expect(create(T, { ...team(99), id: undefined })).rejects.toThrow(/already has 40 teams/);
    listEntities.mockResolvedValue(full as never[]);
    await expect(create(T, { ...team(99), id: undefined }, true)).rejects.toThrow(
      /already has 40 teams/
    );
  });

  it("hold every cap", () => {
    rejects(T, { ...ORG_TEAM, name: "x".repeat(TEAM_TOPOLOGY_MAX.name + 1) });
    rejects(T, { ...ORG_TEAM, type: "feature" });
    rejects(T, { ...ORG_TEAM, purpose: "x".repeat(TEAM_TOPOLOGY_MAX.purpose + 1) });
    rejects(T, { ...ORG_TEAM, members: many(TEAM_TOPOLOGY_MAX.members + 1, (i) => `P${i}`) });
    rejects(T, { ...ORG_TEAM, members: ["x".repeat(TEAM_TOPOLOGY_MAX.member + 1)] });
    rejects(T, { ...ORG_TEAM, size: 0 });
    rejects(T, { ...ORG_TEAM, size: 100 });
    rejects(T, {
      ...ORG_TEAM,
      areas: many(TEAM_TOPOLOGY_MAX.areas + 1, (i) => ({ id: `a${i}`, name: "A" })),
    });
    rejects(T, { ...ORG_TEAM, areas: [{ id: "a1", name: "A", complexity: "chaotic" }] });
    rejects(T, { ...ORG_TEAM, offers: "x".repeat(TEAM_TOPOLOGY_MAX.offers + 1) });
    rejects(T, { ...ORG_TEAM, contact: "x".repeat(TEAM_TOPOLOGY_MAX.contact + 1) });
    rejects(T, {
      ...ORG_TEAM,
      watch: many(TEAM_TOPOLOGY_MAX.watch + 1, (i) => ({ ...ORG_TEAM.watch![0], id: `w${i}` })),
    });
    rejects(T, {
      ...ORG_TEAM,
      watch: [{ ...ORG_TEAM.watch![0], text: "x".repeat(TEAM_TOPOLOGY_MAX.watchText + 1) }],
    });
    rejects(T, { ...ORG_TEAM, watch: [{ ...ORG_TEAM.watch![0], from: "manager" }] });
  });
});

describe("P3.10 how teams on the map work together", () => {
  const T = "workspace.team_interaction";
  const link = TEAM_INTERACTION;

  it("join two different teams", () => {
    rejects(T, { ...link, to: link.from });
  });

  it("name teams on the map, on both transports", async () => {
    seedTeamMap([ORG_TEAM]);
    await refusedEverywhere(
      T,
      "teamInteractions",
      link,
      { from: "orgteam_9" },
      /orgteam_9 isn't a team on the team map\./
    );
    seedTeamMap();
    useWorkspaceStore.setState({ teamInteractions: [] });
    await create(T, { ...link, id: undefined });
    expect(useWorkspaceStore.getState().teamInteractions).toHaveLength(1);
  });

  it("keep at most TEAM_TOPOLOGY_MAX.interactions links", async () => {
    seedTeamMap();
    const full = many(TEAM_TOPOLOGY_MAX.interactions, (i) => ({ ...link, id: `tint_${i}` }));
    useWorkspaceStore.setState({ teamInteractions: full });
    await expect(create(T, { ...link, id: undefined })).rejects.toThrow(/the most it keeps/);
  });

  it("name both teams on the confirm card as the page's list does, never their ids", async () => {
    const DATA = { ...OTHER_ORG_TEAM, id: "orgteam_3", name: "Data" };
    seedTeamMap([ORG_TEAM, OTHER_ORG_TEAM, DATA]);
    useWorkspaceStore.setState({ teamInteractions: [link] });
    const add = action(`${T}.create`);
    const createCard = (entity: Record<string, unknown>) =>
      add.confirmDetail!(add.paramsSchema.parse({ entity }) as never);
    const updateCard = (id: string, patch: Record<string, unknown>) =>
      action(`${T}.update`).confirmDetail!({ id, patch } as never);
    // Platform (orgteam_2) helps Payments (orgteam_1) until 15 Jan 2027.
    const added = await createCard({ ...link, id: undefined, to: DATA.id });
    expect(added).toBe(
      "“Platform” → “Data”, facilitating · Until: 15 Jan 2027 · Where it stands: Active · 2 more"
    );
    expect(added).not.toContain("orgteam_");
    // An update names the link as it will be, and what it was when its teams change.
    expect(await updateCard(link.id, { to: DATA.id })).toBe(
      "“Platform” → “Data”, facilitating · Was: “Platform” → “Payments”, facilitating"
    );
    expect(await updateCard(link.id, { status: "ended" })).toBe(
      "“Platform” → “Payments”, facilitating · Where it stands: Ended"
    );
    // Where the write is refused, the card falls back to its own reading.
    expect(await createCard({ ...link, id: undefined, from: "orgteam_9" })).toBeNull();
    expect(await createCard(link)).toBeNull();
    expect(await updateCard("tint_none", { status: "ended" })).toBeNull();
    expect(await updateCard(link.id, { to: "orgteam_9" })).toBeNull();
    expect(await updateCard(link.id, { to: link.from })).toBeNull();
    const full = many(TEAM_TOPOLOGY_MAX.interactions, (i) => ({ ...link, id: `tint_${i}` }));
    useWorkspaceStore.setState({ teamInteractions: full });
    expect(await createCard({ ...link, id: undefined })).toBeNull();
  });

  it("hold every cap", () => {
    rejects(T, { ...link, mode: "pairing" });
    rejects(T, { ...link, status: "paused" });
    rejects(T, { ...link, until: "2027-02-30" });
    rejects(T, { ...link, purpose: "x".repeat(TEAM_TOPOLOGY_MAX.interactionPurpose + 1) });
    rejects(T, { ...link, note: "x".repeat(TEAM_TOPOLOGY_MAX.note + 1) });
    rejects(T, { ...link, from: "" });
  });
});

describe("P3.10 reteamings", () => {
  const T = "workspace.reteaming";
  const r = RETEAMING;
  const person = (i: number) => ({ id: `p${i}`, label: `Person ${i}`, from: "Payments" });

  it("name each team and each person once, ignoring case", () => {
    rejects(T, { ...r, teams: ["Payments", " payments"] });
    rejects(T, { ...r, people: [person(1), { ...person(2), label: "PERSON 1" }] });
  });

  it("move people only between the reteaming's teams", () => {
    rejects(T, { ...r, people: [{ ...person(1), to: "Platform" }] });
    rejects(T, { ...r, people: [{ ...person(1), from: "Platform" }] });
    accepts(T, { ...r, people: [{ id: "p9", label: "New joiner", to: "Payouts" }] });
  });

  it("hold every cap", () => {
    rejects(T, { ...r, teams: [] });
    rejects(T, { ...r, teams: many(RETEAMING_MAX.teams + 1, (i) => `Team ${i}`) });
    rejects(T, { ...r, teams: ["x".repeat(RETEAMING_MAX.team + 1)] });
    rejects(T, { ...r, people: many(RETEAMING_MAX.people + 1, person) });
    rejects(T, { ...r, people: [{ ...person(1), label: "x".repeat(RETEAMING_MAX.label + 1) }] });
    rejects(T, { ...r, people: [{ ...person(1), role: "x".repeat(RETEAMING_MAX.role + 1) }] });
    rejects(T, {
      ...r,
      checklist: many(RETEAMING_MAX.checklist + 1, (i) => ({
        id: `c${i}`,
        text: "Do it",
        when: "day",
      })),
    });
    rejects(T, {
      ...r,
      checklist: [{ id: "c1", text: "x".repeat(RETEAMING_MAX.item + 1), when: "day" }],
    });
    rejects(T, { ...r, checklist: [{ id: "c1", text: "Do it", when: "later" }] });
    rejects(T, { ...r, checklist: [{ id: "c1", text: "Do it", when: "day", done: false }] });
    rejects(T, { ...r, title: "x".repeat(RETEAMING_MAX.title + 1) });
    rejects(T, { ...r, why: "x".repeat(RETEAMING_MAX.why + 1) });
    rejects(T, { ...r, notes: "x".repeat(RETEAMING_MAX.notes + 1) });
    rejects(T, { ...r, pattern: "shuffle" });
  });

  it("refuse a reteaming too big for one row, on both transports", async () => {
    const sentTo = links(6000, "decision");
    expect(bytes({ ...r, sentTo })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "reteamings", r, { sentTo }, TOO_BIG);
  });
});

describe("P3.10 team structure games", () => {
  const T = "workspace.meddlers_game";
  const g = MEDDLERS_GAME;
  const [today, split] = g.structures;

  it("place each person in one team at most in each structure", () => {
    rejects(T, {
      ...g,
      structures: [
        today,
        { ...split, teams: [split.teams[0], { ...split.teams[1], people: ["person-1"] }] },
      ],
    });
    rejects(T, {
      ...g,
      structures: [{ ...today, teams: [{ ...today.teams[0], people: ["person-9"] }] }],
    });
    // The same person in one team in each of two structures is the point of the game.
    accepts(T, g);
  });

  it("keep one structure at most as how it is today", () => {
    rejects(T, { ...g, structures: [today, { ...split, today: true }] });
  });

  it("rate only the game's structures against its challenges, once each", () => {
    const rating = g.ratings[0];
    rejects(T, { ...g, ratings: [{ ...rating, structureId: "structure-9" }] });
    rejects(T, { ...g, ratings: [{ ...rating, challengeId: "challenge-9" }] });
    rejects(T, { ...g, ratings: [rating, { ...rating, score: 4 }] });
    rejects(T, { ...g, ratings: [{ ...rating, score: 0.5 }] });
    rejects(T, { ...g, ratings: [{ ...rating, score: 5.5 }] });
    rejects(T, { ...g, ratings: [{ ...rating, source: "guess" }] });
  });

  it("hold every cap", () => {
    rejects(T, { ...g, people: [g.people[0], { ...g.people[1], label: "developer 1" }] });
    rejects(T, { ...g, people: [g.people[0], { ...g.people[1], id: "person-1" }] });
    rejects(T, {
      ...g,
      people: many(MEDDLERS_MAX.people + 1, (i) => ({ id: `person-${i}`, label: `P${i}` })),
    });
    rejects(T, {
      ...g,
      structures: many(MEDDLERS_MAX.structures + 1, (i) => ({ ...split, id: `structure-${i}` })),
      ratings: [],
    });
    rejects(T, {
      ...g,
      structures: [
        {
          ...split,
          teams: many(MEDDLERS_MAX.teams + 1, (i) => ({ id: `team-${i}`, name: "T", people: [] })),
        },
      ],
      ratings: [],
    });
    rejects(T, {
      ...g,
      structures: [{ ...split, teams: [{ id: "Team 1", name: "T", people: [] }] }],
      ratings: [],
    });
    rejects(T, {
      ...g,
      challenges: many(MEDDLERS_MAX.challenges + 1, (i) => ({ id: `challenge-${i}`, text: "C" })),
    });
    rejects(T, {
      ...g,
      challenges: [{ id: "challenge-1", text: "x".repeat(MEDDLERS_MAX.challenge + 1) }],
    });
    rejects(T, { ...g, title: "x".repeat(MEDDLERS_MAX.title + 1) });
    rejects(T, { ...g, context: "x".repeat(MEDDLERS_MAX.context + 1) });
    rejects(T, { ...g, peopleFrom: "guesses" });
  });
});

describe("P3.10 multi-team refinement sessions", () => {
  const T = "workspace.multi_team_refinement";
  const s = MULTI_TEAM_REFINEMENT;
  const open = { ...s, id: "mtref_open", status: "open" as const, closedAt: undefined };

  it("refine with 2 to 8 teams, each once ignoring case, and one pick per story", () => {
    rejects(T, { ...s, teams: ["Payments"] });
    rejects(T, { ...s, teams: many(MULTI_TEAM_REFINEMENT_MAX.teams + 1, (i) => `Team ${i}`) });
    rejects(T, { ...s, teams: ["Payments", "PAYMENTS "] });
    rejects(T, { ...s, picks: [s.picks[0], { ...s.picks[0], team: "Platform" }] });
  });

  it("hold every cap", () => {
    const pick = s.picks[0];
    rejects(T, {
      ...s,
      picks: many(MULTI_TEAM_REFINEMENT_MAX.picks + 1, (i) => ({ storyId: `story_${i}` })),
    });
    rejects(T, {
      ...s,
      picks: [{ ...pick, also: many(MULTI_TEAM_REFINEMENT_MAX.also + 1, (i) => `T${i}`) }],
    });
    rejects(T, {
      ...s,
      picks: [{ ...pick, question: "x".repeat(MULTI_TEAM_REFINEMENT_MAX.question + 1) }],
    });
    rejects(T, { ...s, title: "x".repeat(MULTI_TEAM_REFINEMENT_MAX.title + 1) });
    rejects(T, { ...s, status: "paused" });
  });

  it("refuse a second open session, on both transports", async () => {
    const message =
      /Q1 joint refinement \(mtref_open\) is still open\. Close it before you open another session with several teams\./;
    const second = { ...open, id: undefined };
    useWorkspaceStore.setState({ multiTeamRefinements: [open] });
    await expect(create(T, second)).rejects.toThrow(message);
    listEntities.mockResolvedValue([open] as never[]);
    await expect(create(T, second, true)).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
    // A closed one alongside is fine, and so is editing the open one.
    await create(T, { ...s, id: undefined });
    await action(`${T}.update`).handler(
      { id: open.id, patch: { title: "Renamed" } },
      makeContext("u", "agent")
    );
    expect(useWorkspaceStore.getState().multiTeamRefinements?.map((r) => r.title)).toContain(
      "Renamed"
    );
  });

  it("read an older session still stored open as closed, as the page does", async () => {
    // Two rows stored open (opened on two devices before they synced): the newer is the open one.
    const older = { ...open, id: "mtref_older", title: "Older joint refinement" };
    const newer = {
      ...open,
      id: "mtref_newer",
      title: "Newer joint refinement",
      createdAt: LATER,
      updatedAt: LATER,
    };
    // The refusal names the newer one (renamed in the tab first), never the older.
    const message =
      /(Renamed|Newer joint refinement) \(mtref_newer\) is still open\. Close it before you open another session with several teams\./;
    useWorkspaceStore.setState({ multiTeamRefinements: [older, newer] });
    await action(`${T}.update`).handler(
      { id: newer.id, patch: { title: "Renamed" } },
      makeContext("u", "agent")
    );
    expect(
      useWorkspaceStore.getState().multiTeamRefinements?.find((r) => r.id === newer.id)?.title
    ).toBe("Renamed");
    const second = { ...open, id: undefined, title: "Third" };
    await expect(create(T, second)).rejects.toThrow(message);
    listEntities.mockResolvedValue([older, newer] as never[]);
    await expect(create(T, second, true)).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("refuse a session too big for one row, on both transports", async () => {
    const picks = many(MULTI_TEAM_REFINEMENT_MAX.picks, (i) => ({
      storyId: `story_${i}`,
      sentTo: links(60, "dependency"),
    }));
    expect(bytes({ ...s, picks })).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    await refusedEverywhere(T, "multiTeamRefinements", s, { picks }, TOO_BIG);
  });
});

describe("the fields Phase 44 adds to existing records", () => {
  const EXTENDED: [name: string, toolId: string, slice: keyof Workspace, doc: Doc][] = [
    [
      "an ADKAR initiative's Kotter check and Lean Change, and a group's change curve (P3.10)",
      "workspace.adkar_doc",
      "adkarDocs",
      ADKAR,
    ],
    [
      "an overall retro's teams and a card's team (P3.10)",
      "workspace.retro_board",
      "retroBoards",
      RETRO_OVERALL,
    ],
  ];

  it.each(EXTENDED)("%s parses and survives update", async (_name, toolId, slice, doc) => {
    const parsed = parseCreate(toolId, doc);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect((parsed.data as { entity: Doc }).entity).toEqual(doc);
    expect(await update(toolId, slice, doc)).toEqual(doc);
    expect(await updateOverMcp(toolId, doc)).toEqual(doc);
  });

  it("ADKAR's lenses hold every cap", () => {
    const T = "workspace.adkar_doc";
    const initiative = ADKAR.initiatives[0];
    const lean = initiative.leanChange!;
    const group = initiative.groups![0];
    const withInitiative = (over: Record<string, unknown>) => ({
      ...ADKAR,
      initiatives: [{ ...initiative, ...over }],
    });
    const withGroup = (over: Record<string, unknown>) =>
      withInitiative({ groups: [{ ...group, ...over }] });
    rejects(T, withInitiative({ kotter: { culture: { status: "done" } } }));
    rejects(T, withInitiative({ kotter: { urgency: { status: "started" } } }));
    rejects(
      T,
      withInitiative({
        kotter: { urgency: { status: "done", note: "x".repeat(ADKAR_ADD_MAX.note + 1) } },
      })
    );
    rejects(T, withInitiative({ kotter: { urgency: { status: "done", on: "Monday" } } }));
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          insights: many(ADKAR_ADD_MAX.insights + 1, (i) => ({ id: `i${i}`, text: "I" })),
        },
      })
    );
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          insights: [{ id: "i1", text: "x".repeat(ADKAR_ADD_MAX.insight + 1) }],
        },
      })
    );
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          options: many(ADKAR_ADD_MAX.options + 1, (i) => ({ id: `o${i}`, text: "O" })),
        },
      })
    );
    rejects(
      T,
      withInitiative({ leanChange: { ...lean, options: [{ id: "o1", text: "O", value: 6 }] } })
    );
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          experiments: many(ADKAR_ADD_MAX.experiments + 1, (i) => ({
            id: `e${i}`,
            text: "E",
            stage: "prepare",
          })),
        },
      })
    );
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          experiments: [{ id: "e1", text: "x".repeat(ADKAR_ADD_MAX.line + 1), stage: "prepare" }],
        },
      })
    );
    rejects(
      T,
      withInitiative({
        leanChange: { ...lean, experiments: [{ id: "e1", text: "E", stage: "running" }] },
      })
    );
    rejects(
      T,
      withInitiative({
        leanChange: {
          ...lean,
          experiments: [{ id: "e1", text: "E", stage: "done", decision: "maybe" }],
        },
      })
    );
    rejects(
      T,
      withGroup({
        curve: many(ADKAR_ADD_MAX.curve + 1, (i) => ({
          id: `c${i}`,
          stage: "low",
          on: "2026-10-01",
          source: "typed",
        })),
      })
    );
    rejects(
      T,
      withGroup({ curve: [{ id: "c1", stage: "angry", on: "2026-10-01", source: "typed" }] })
    );
    rejects(
      T,
      withGroup({
        curve: [{ id: "c1", stage: "low", on: "2026-10-01", source: "room", counts: [1, 2, 3] }],
      })
    );
    // Every field stays optional, so a document from before still parses.
    const { kotter: _k, leanChange: _l, ...before } = initiative;
    void _k;
    void _l;
    accepts(T, {
      ...ADKAR,
      initiatives: [{ ...before, groups: [{ ...group, curve: undefined }] }],
    });
  });

  it("refuse an ADKAR document too big for one row, with its own sentence", async () => {
    const big = {
      ...ADKAR,
      initiatives: [{ ...ADKAR.initiatives[0], description: wide(ENTITY_ROW_MAX_BYTES / 3 + 10) }],
    };
    expect(bytes(big)).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    const message =
      /This ADKAR document is too big to save\. Shorten or remove some lines\. Nothing was saved\./;
    await expect(create("workspace.adkar_doc", big)).rejects.toThrow(message);
    await expect(create("workspace.adkar_doc", big, true)).rejects.toThrow(message);
    expect(upsertEntity).not.toHaveBeenCalled();
  });

  it("an overall retro takes 2 to 12 teams, each once, never the all-teams mark", () => {
    const T = "workspace.retro_board";
    rejects(T, { ...RETRO_OVERALL, teams: ["Payments"] });
    rejects(T, { ...RETRO_OVERALL, teams: many(13, (i) => `Team ${i}`) });
    rejects(T, { ...RETRO_OVERALL, teams: ["Payments", "payments "] });
    rejects(T, { ...RETRO_OVERALL, teams: ["Payments", "*"] });
    rejects(T, { ...RETRO_OVERALL, teams: ["Payments", "x".repeat(61)] });
    accepts(T, { ...RETRO_OVERALL, teams: many(12, (i) => `Team ${i}`) });
    accepts(T, { ...RETRO_OVERALL, teams: undefined });
  });
});

describe("the row size guard", () => {
  it("is under the database's 512 KB row limit", () => {
    expect(ENTITY_ROW_MAX_BYTES).toBe(480 * 1024);
  });
});
