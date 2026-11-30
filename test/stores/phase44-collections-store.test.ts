/**
 * The Phase 44 workspace collections (the tools plan's phase 3). Each
 * upserts by id and removes, rides export and import, is cleared by reset,
 * is in the workspace snapshot, and cloud-syncs under the kind its
 * workspace.* CRUD derives (or, with no CRUD, the kind its constant names).
 * Also: the fields Phase 44 adds to existing records ride the same paths.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const registered = vi.hoisted(() => ({
  entities: [] as {
    kind: string;
    getEntities: () => ReadonlyArray<{ id: string }>;
    setEntities: (next: ReadonlyArray<{ id: string }>) => void;
  }[],
  blobs: [] as { storeKey: string }[],
}));

// Capture what the store registers with the sync engine, instead of
// starting a real one.
vi.mock("@/lib/sync/register", () => ({
  registerEntityCollection: (opts: (typeof registered.entities)[number]) => {
    registered.entities.push(opts);
  },
  registerBlobStore: (opts: (typeof registered.blobs)[number]) => {
    registered.blobs.push(opts);
  },
}));

import { getWorkspaceSnapshot, useWorkspaceStore } from "@/lib/stores/workspace-store";
import { kindFromToolId } from "@/lib/actions/server-store";
import {
  ASSESSMENT_ROUND_KIND,
  COACHING_AGREEMENT_KIND,
  COACHING_SESSION_KIND,
  COMMUNITY_KIND,
  COMMUNITY_SESSION_KIND,
  DELEGATION_BOARD_KIND,
  HIRING_PLAN_KIND,
  KNOW_PROFILE_KIND,
  MEDDLERS_GAME_KIND,
  MOTIVATOR_SORT_KIND,
  MULTI_TEAM_REFINEMENT_KIND,
  OPEN_SPACE_KIND,
  ORG_TEAM_KIND,
  PRACTICE_PLAN_KIND,
  PRODUCT_GAME_KIND,
  QUIZ_BANK_KIND,
  QUIZ_RUN_KIND,
  RETEAMING_KIND,
  SCRUM_PATTERN_LOG_KIND,
  SM_AUDIT_KIND,
  SM_GROWTH_STEP_KIND,
  STANCE_READING_KIND,
  TEAM_INTERACTION_KIND,
  TEAM_VALUE_SET_KIND,
  TRAINING_PLAN_KIND,
  VALUES_SORT_KIND,
  WORKSHOP_RUN_KIND,
  emptyWorkspace,
  type Workspace,
} from "@/lib/stores/workspace-types";
import {
  ASSESSMENT_ROUND,
  COACHING_AGREEMENT,
  COACHING_SESSION,
  COMMUNITY_SESSION,
  DELEGATION_BOARD,
  HIRING_PLAN,
  KNOW_PROFILE,
  MEDDLERS_GAME,
  MOTIVATOR_SORT,
  MULTI_TEAM_REFINEMENT,
  OPEN_SPACE_EVENT,
  ORG_TEAM,
  PRACTICE_COMMUNITY,
  PRACTICE_PLAN,
  PRODUCT_GAME,
  QUIZ_BANK,
  QUIZ_RUN,
  RETEAMING,
  RETRO_OVERALL,
  SCRUM_PATTERN_LOG,
  SM_AUDIT,
  SM_GROWTH_STEP,
  STANCE_READING,
  TEAM_INTERACTION,
  TEAM_VALUE_SET,
  TRAINING_PLAN,
  VALUES_SORT,
  WORKSHOP_RUN,
} from "./phase44-fixtures";
import { ADKAR } from "../team/phase6-fixtures";

type Doc = { id: string };

const ws = () => useWorkspaceStore.getState();

/**
 * Each new collection: its slice, store actions, a full record, the toolId
 * its kind derives from (none for a collection with no CRUD, on purpose)
 * and its exported kind. The assessment rounds' and quizzes' CRUDs arrive
 * with their engines; their kinds already derive from those toolIds.
 */
const COLLECTIONS: {
  slice: keyof Workspace;
  doc: Doc;
  upsert: (x: never) => void;
  remove: (id: string) => void;
  toolId?: string;
  kind: string;
}[] = [
  {
    slice: "assessmentRounds",
    doc: ASSESSMENT_ROUND,
    upsert: (x) => ws().upsertAssessmentRound(x),
    remove: (id) => ws().removeAssessmentRound(id),
    toolId: "workspace.assessment_round",
    kind: ASSESSMENT_ROUND_KIND,
  },
  {
    slice: "quizBanks",
    doc: QUIZ_BANK,
    upsert: (x) => ws().upsertQuizBank(x),
    remove: (id) => ws().removeQuizBank(id),
    toolId: "workspace.quiz_bank",
    kind: QUIZ_BANK_KIND,
  },
  {
    slice: "coachingSessions",
    doc: COACHING_SESSION,
    upsert: (x) => ws().upsertCoachingSession(x),
    remove: (id) => ws().removeCoachingSession(id),
    kind: COACHING_SESSION_KIND,
  },
  {
    slice: "coachingAgreements",
    doc: COACHING_AGREEMENT,
    upsert: (x) => ws().upsertCoachingAgreement(x),
    remove: (id) => ws().removeCoachingAgreement(id),
    kind: COACHING_AGREEMENT_KIND,
  },
  {
    slice: "stanceReadings",
    doc: STANCE_READING,
    upsert: (x) => ws().upsertStanceReading(x),
    remove: (id) => ws().removeStanceReading(id),
    kind: STANCE_READING_KIND,
  },
  {
    slice: "practicePlans",
    doc: PRACTICE_PLAN,
    upsert: (x) => ws().upsertPracticePlan(x),
    remove: (id) => ws().removePracticePlan(id),
    kind: PRACTICE_PLAN_KIND,
  },
  {
    slice: "knowProfiles",
    doc: KNOW_PROFILE,
    upsert: (x) => ws().upsertKnowProfile(x),
    remove: (id) => ws().removeKnowProfile(id),
    kind: KNOW_PROFILE_KIND,
  },
  {
    slice: "scrumPatternLogs",
    doc: SCRUM_PATTERN_LOG,
    upsert: (x) => ws().upsertScrumPatternLog(x),
    remove: (id) => ws().removeScrumPatternLog(id),
    toolId: "workspace.scrum_pattern_log",
    kind: SCRUM_PATTERN_LOG_KIND,
  },
  {
    slice: "quizRuns",
    doc: QUIZ_RUN,
    upsert: (x) => ws().upsertQuizRun(x),
    remove: (id) => ws().removeQuizRun(id),
    toolId: "workspace.quiz_run",
    kind: QUIZ_RUN_KIND,
  },
  {
    slice: "smAudits",
    doc: SM_AUDIT,
    upsert: (x) => ws().upsertSmAudit(x),
    remove: (id) => ws().removeSmAudit(id),
    toolId: "workspace.sm_audit",
    kind: SM_AUDIT_KIND,
  },
  {
    slice: "smGrowthSteps",
    doc: SM_GROWTH_STEP,
    upsert: (x) => ws().upsertSmGrowthStep(x),
    remove: (id) => ws().removeSmGrowthStep(id),
    toolId: "workspace.sm_growth_step",
    kind: SM_GROWTH_STEP_KIND,
  },
  {
    slice: "trainingPlans",
    doc: TRAINING_PLAN,
    upsert: (x) => ws().upsertTrainingPlan(x),
    remove: (id) => ws().removeTrainingPlan(id),
    toolId: "workspace.training_plan",
    kind: TRAINING_PLAN_KIND,
  },
  {
    slice: "practiceCommunities",
    doc: PRACTICE_COMMUNITY,
    upsert: (x) => ws().upsertPracticeCommunity(x),
    remove: (id) => ws().removePracticeCommunity(id),
    toolId: "workspace.practice_community",
    kind: COMMUNITY_KIND,
  },
  {
    slice: "communitySessions",
    doc: COMMUNITY_SESSION,
    upsert: (x) => ws().upsertCommunitySession(x),
    remove: (id) => ws().removeCommunitySession(id),
    toolId: "workspace.community_session",
    kind: COMMUNITY_SESSION_KIND,
  },
  {
    slice: "hiringPlans",
    doc: HIRING_PLAN,
    upsert: (x) => ws().upsertHiringPlan(x),
    remove: (id) => ws().removeHiringPlan(id),
    toolId: "workspace.hiring_plan",
    kind: HIRING_PLAN_KIND,
  },
  {
    slice: "delegationBoards",
    doc: DELEGATION_BOARD,
    upsert: (x) => ws().upsertDelegationBoard(x),
    remove: (id) => ws().removeDelegationBoard(id),
    toolId: "workspace.delegation_board",
    kind: DELEGATION_BOARD_KIND,
  },
  {
    slice: "motivatorSorts",
    doc: MOTIVATOR_SORT,
    upsert: (x) => ws().upsertMotivatorSort(x),
    remove: (id) => ws().removeMotivatorSort(id),
    kind: MOTIVATOR_SORT_KIND,
  },
  {
    slice: "valuesSorts",
    doc: VALUES_SORT,
    upsert: (x) => ws().upsertValuesSort(x),
    remove: (id) => ws().removeValuesSort(id),
    kind: VALUES_SORT_KIND,
  },
  {
    slice: "teamValueSets",
    doc: TEAM_VALUE_SET,
    upsert: (x) => ws().upsertTeamValueSet(x),
    remove: (id) => ws().removeTeamValueSet(id),
    toolId: "workspace.team_value_set",
    kind: TEAM_VALUE_SET_KIND,
  },
  {
    slice: "workshopRuns",
    doc: WORKSHOP_RUN,
    upsert: (x) => ws().upsertWorkshopRun(x),
    remove: (id) => ws().removeWorkshopRun(id),
    toolId: "workspace.workshop_run",
    kind: WORKSHOP_RUN_KIND,
  },
  {
    slice: "openSpaceEvents",
    doc: OPEN_SPACE_EVENT,
    upsert: (x) => ws().upsertOpenSpaceEvent(x),
    remove: (id) => ws().removeOpenSpaceEvent(id),
    toolId: "workspace.open_space_event",
    kind: OPEN_SPACE_KIND,
  },
  {
    slice: "productGames",
    doc: PRODUCT_GAME,
    upsert: (x) => ws().upsertProductGame(x),
    remove: (id) => ws().removeProductGame(id),
    toolId: "workspace.product_game",
    kind: PRODUCT_GAME_KIND,
  },
  {
    slice: "orgTeams",
    doc: ORG_TEAM,
    upsert: (x) => ws().upsertOrgTeam(x),
    remove: (id) => ws().removeOrgTeam(id),
    toolId: "workspace.org_team",
    kind: ORG_TEAM_KIND,
  },
  {
    slice: "teamInteractions",
    doc: TEAM_INTERACTION,
    upsert: (x) => ws().upsertTeamInteraction(x),
    remove: (id) => ws().removeTeamInteraction(id),
    toolId: "workspace.team_interaction",
    kind: TEAM_INTERACTION_KIND,
  },
  {
    slice: "reteamings",
    doc: RETEAMING,
    upsert: (x) => ws().upsertReteaming(x),
    remove: (id) => ws().removeReteaming(id),
    toolId: "workspace.reteaming",
    kind: RETEAMING_KIND,
  },
  {
    slice: "meddlersGames",
    doc: MEDDLERS_GAME,
    upsert: (x) => ws().upsertMeddlersGame(x),
    remove: (id) => ws().removeMeddlersGame(id),
    toolId: "workspace.meddlers_game",
    kind: MEDDLERS_GAME_KIND,
  },
  {
    slice: "multiTeamRefinements",
    doc: MULTI_TEAM_REFINEMENT,
    upsert: (x) => ws().upsertMultiTeamRefinement(x),
    remove: (id) => ws().removeMultiTeamRefinement(id),
    toolId: "workspace.multi_team_refinement",
    kind: MULTI_TEAM_REFINEMENT_KIND,
  },
];

/**
 * The fields Phase 44 adds to existing records: each record with them set,
 * how the store writes it and the slice it lands in.
 */
const EXTENDED: {
  name: string;
  slice: keyof Workspace;
  doc: Doc;
  upsert: (x: never) => void;
}[] = [
  {
    name: "an ADKAR initiative's Kotter check and Lean Change, and a group's change curve (P3.10)",
    slice: "adkarDocs",
    doc: ADKAR,
    upsert: (x) => ws().upsertAdkarDoc(x),
  },
  {
    name: "an overall retro's teams and a card's team (P3.10)",
    slice: "retroBoards",
    doc: RETRO_OVERALL,
    upsert: (x) => ws().upsertRetroBoard(x),
  },
];

const slice = (k: keyof Workspace) => ws()[k] as Doc[] | undefined;

beforeAll(async () => {
  // The store registers its sync targets from a dynamic import.
  await vi.waitFor(() => {
    expect(registered.blobs.length).toBeGreaterThan(0);
  });
  await Promise.resolve(useWorkspaceStore.persist.rehydrate());
});

beforeEach(() => {
  ws().resetWorkspace();
});

describe("the Phase 44 collections", () => {
  it("are the 27 of the tools plan's phase 3, each once", () => {
    expect(COLLECTIONS).toHaveLength(27);
    expect(new Set(COLLECTIONS.map((c) => c.slice)).size).toBe(27);
    expect(new Set(COLLECTIONS.map((c) => c.kind)).size).toBe(27);
  });

  it("start empty, and an empty workspace has each one", () => {
    for (const c of COLLECTIONS) {
      expect(slice(c.slice), c.slice).toEqual([]);
      expect(emptyWorkspace[c.slice as keyof typeof emptyWorkspace], c.slice).toEqual([]);
    }
  });

  it.each(COLLECTIONS.map((c) => [c.slice, c] as const))("%s upserts by id and removes", (_, c) => {
    c.upsert(c.doc as never);
    expect(slice(c.slice)).toEqual([c.doc]);
    const changed = { ...c.doc, marker: 1 };
    c.upsert(changed as never);
    expect(slice(c.slice)).toEqual([changed]);
    c.upsert({ ...c.doc, id: "other" } as never);
    expect(slice(c.slice)?.map((d) => d.id)).toEqual([c.doc.id, "other"]);
    c.remove(c.doc.id);
    expect(slice(c.slice)?.map((d) => d.id)).toEqual(["other"]);
  });

  it("stamp nothing on a store write: the page stamps its own times", () => {
    for (const c of COLLECTIONS) {
      c.upsert(c.doc as never);
      expect(slice(c.slice), c.slice).toEqual([c.doc]);
    }
  });

  it("ride export and import, are in the snapshot, and reset clears them", () => {
    for (const c of COLLECTIONS) c.upsert(c.doc as never);
    const snapshot = getWorkspaceSnapshot();
    for (const c of COLLECTIONS) expect(snapshot[c.slice], c.slice).toEqual([c.doc]);

    const json = ws().exportJSON();
    ws().resetWorkspace();
    for (const c of COLLECTIONS) expect(slice(c.slice), c.slice).toEqual([]);

    ws().importJSON(json);
    for (const c of COLLECTIONS) expect(slice(c.slice), c.slice).toEqual([c.doc]);
  });

  it("import leaves a collection empty when the file has none", () => {
    for (const c of COLLECTIONS) c.upsert(c.doc as never);
    ws().importJSON(JSON.stringify({ teamMembers: [] }));
    for (const c of COLLECTIONS) expect(slice(c.slice), c.slice).toEqual([]);
  });

  it("import takes each collection's rows as they are, for its readers to normalise", () => {
    // Plain arr(): a reader in the store would put every tool's reader on /.
    // An odd row comes back as written, and every page, verb and next step
    // reads it through its own reader.
    const odd = { id: "odd", status: "unknown", extra: [1, 2] };
    const file = Object.fromEntries(COLLECTIONS.map((c) => [c.slice, [odd]]));
    ws().importJSON(JSON.stringify(file));
    for (const c of COLLECTIONS) expect(slice(c.slice), c.slice).toEqual([odd]);
    // Something other than a list is left out, as for every collection.
    ws().importJSON(JSON.stringify({ orgTeams: { id: "not-a-list" } }));
    expect(slice("orgTeams")).toEqual([]);
  });

  it.each(COLLECTIONS.map((c) => [c.slice, c] as const))(
    "%s syncs under the kind its CRUD derives and the exported constant names",
    (_, c) => {
      if (c.toolId) expect(c.kind, "exported kind").toBe(kindFromToolId(c.toolId));
      const target = registered.entities.filter((e) => e.kind === c.kind);
      expect(target, c.kind).toHaveLength(1);
      // The sync target reads and writes this collection.
      c.upsert(c.doc as never);
      expect(target[0].getEntities()).toEqual([c.doc]);
      target[0].setEntities([]);
      expect(slice(c.slice)).toEqual([]);
    }
  );
});

describe("the fields Phase 44 adds to existing records", () => {
  it.each(EXTENDED.map((e) => [e.name, e] as const))(
    "%s survives upsert, export and import",
    (_, e) => {
      e.upsert(e.doc as never);
      const stored = () => slice(e.slice)?.find((d) => d.id === e.doc.id);
      expect(stored()).toEqual(e.doc);
      const json = ws().exportJSON();
      ws().resetWorkspace();
      expect(stored()).toBeUndefined();
      ws().importJSON(json);
      expect(stored()).toEqual(e.doc);
    }
  );
});
