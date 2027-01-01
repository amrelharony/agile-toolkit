/**
 * Workspace entity CRUD actions.
 *
 * Each entity collection in the workspace store gets create/list/update/
 * delete via `defineCrudActions`. Selection helpers and intent
 * compositions live in `../intents/`.
 *
 * The zod schemas here are intentionally loose (using `passthrough` /
 * generic records) — the workspace types are large and well-documented
 * in `src/lib/stores/workspace-types.ts`; we accept the unwrapped shape
 * and let the workspace store's own runtime checks do the heavy lifting.
 */

import { z } from "zod";
import { nanoid } from "nanoid";
import { defineCrudActions, type CrudEnv } from "../define-crud";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { nameVersionClash, nameVersionClashMessage } from "@/lib/prompt-registry/versions";
import { isVectorDim, vectorDimError } from "@/lib/vector-store/dim";
import {
  AARRR_STAGES,
  AB_DECISIONS,
  AB_TEST_STATUSES,
  ADKAR_ADD_MAX,
  ADKAR_DOC_ID,
  ADKAR_ELEMENTS,
  AI_USE_NEVER_IN,
  AI_USE_REVIEW,
  ALLOCATION_ROUND_TOOLS,
  ASSESSMENT_AUDIENCES,
  ASSESSMENT_ROUND_KIND,
  ASSESSMENT_SOURCES,
  ASSESSMENT_TOOL_IDS,
  BLOCKER_CLUSTER_MAX,
  BLOCK_SIDES,
  BUG_CLOSE_REASONS,
  BUG_PRIORITIES,
  BUG_REACH,
  BUG_SEVERITIES,
  BUG_STATUSES,
  BUY_A_FEATURE_ID,
  CEREMONY_CADENCE_ID,
  CHANGE_CURVE_STAGES,
  CHARTER_TEMPLATE_IDS,
  CHARTER_TEMPLATE_MAX,
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_CADENCES,
  COMMUNITY_ITEM_MAX,
  COMMUNITY_KIND,
  COMMUNITY_KINDS,
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_PULSE_QUESTION_IDS,
  COMMUNITY_SESSION_FORMATS,
  COMMUNITY_SESSION_KIND,
  COMMUNITY_STATUSES,
  COMMUNITY_TOPIC_STATUSES,
  CORE_HOURS_PURPOSES,
  CYNEFIN_ANSWERS,
  CYNEFIN_QUESTION_IDS,
  DECISION_STATUSES,
  DECISION_TEMPLATES,
  DEFAULT_WEIGHTED_MATRIX_ID,
  DOD_DOC_ID,
  EBM_BOARD_ID,
  EBM_VALUE_AREAS,
  ENTITY_ROW_MAX_BYTES,
  EPIC_HORIZONS,
  EXAMPLE_MAP_VERDICTS,
  EXAMPLE_QUESTION_STATUSES,
  FOUR_CS,
  HANDOFF_ROUTE_IDS,
  HEALTH_DASHBOARD_ID,
  HEART_CATEGORIES,
  HIRING_COMPETENCY_NAME_MAX,
  HIRING_PLAN_KIND,
  HIRING_PLAN_STATUSES,
  HIRING_QUESTION_KINDS,
  HIRING_QUESTION_MAX,
  HIRING_ROLE_TEMPLATES,
  HIRING_WHY_MAX,
  IMPROVEMENT_METHODS,
  IMPROVEMENT_STATUSES,
  IMPROVEMENT_STEP_STATUSES,
  IMPROVEMENT_UNIT_MAX,
  INTERRUPT_KINDS,
  KATA_OBSTACLE_STATUSES,
  KICKOFF_BRIEF_MAX,
  KICKOFF_FORMATS,
  KICKOFF_ITEM_MAX,
  KICKOFF_SLIDER_LABEL_MAX,
  KICKOFF_STATUSES,
  KOTTER_STATUSES,
  KOTTER_STEPS,
  KR_CHECK_IN_CAP,
  LEAN_CHANGE_DECISIONS,
  LEAN_CHANGE_STAGES,
  LOOP_POLARITIES,
  LOOP_TEXT_MAX,
  MANAGEMENT_KIT_MAX,
  MEASURED_BY_KINDS,
  MEDDLERS_MAX,
  MEDDLERS_PEOPLE_SOURCES,
  MEETING_CADENCES,
  MEETING_NOTE_ITEM_KINDS,
  MEETING_NOTE_ITEM_STATUSES,
  MEETING_VERDICTS,
  METRIC_ROLES,
  METRIC_SOURCE_IDS,
  MOOD_TRACKER_ID,
  MULTI_TEAM_REFINEMENT_MAX,
  MULTI_TEAM_REFINEMENT_STATUSES,
  NPS_TAG_LIMIT,
  NPS_TAG_MAX_LENGTH,
  OPEN_SPACE_NOTE_MAX,
  OPEN_SPACE_STATUSES,
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_KIND,
  ORG_TEAM_TYPES,
  PARKING_LOT_STATUSES,
  PERSONA_EVIDENCE,
  PERSONA_TIERS,
  PRODUCT_BET_STATUSES,
  PRODUCT_CANVAS_EVIDENCE,
  PRODUCT_CANVAS_FORMATS,
  PRODUCT_CANVAS_MAX,
  PRODUCT_CASE_VERDICTS,
  PRODUCT_GAME_KINDS,
  PRODUCT_GAME_STATUSES,
  PRODUCT_GOAL_STATUSES,
  PRODUCT_IDEA_SOURCES,
  PRODUCT_IDEA_STATUSES,
  QUIZ_BANK_TOOL_IDS,
  QUIZ_RUN_MODES,
  RACI_ID,
  REACH_PEOPLE,
  REACH_PERIODS,
  RETEAMING_MAX,
  RETEAMING_PATTERNS,
  RETEAMING_STATUSES,
  RETEAMING_WHEN,
  ROOT_CAUSE_METHODS,
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_STATUSES,
  SHIPPED_KINDS,
  SM_AUDIT_ANSWERS,
  SM_GROWTH_STEP_STATUSES,
  STANDUP_FORMATS,
  STRATEGY_MAP_FORMATS,
  STRATEGY_NODE_STATUSES,
  TEAM_INTERACTION_KIND,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  TEAM_TIME_ANSWERS,
  TEAM_TIME_MAX,
  TEAM_TIME_POLL_STATUSES,
  TEAM_TIME_ROTATION_MODES,
  TEAM_TOPOLOGY_MAX,
  TEST_NOTE_KINDS,
  TEST_SESSION_COVERAGE,
  TEST_SESSION_STATUSES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TRAINING_MATERIAL_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  TRAINING_OBJECTIVE_MAX,
  TREE_RINGS,
  VALUES_DECK_IDS,
  WEIGHTED_CRITERION_KIND,
  WEIGHTED_MATRIX_KIND,
  WEIGHTED_OPTION_KIND,
  WORKFLOW_DEFINITION_ID,
  WORKFLOW_SLE_PERCENTILES,
  WORKING_AGREEMENT_ID,
  WORKSHOP_COLOURS,
  WORKSHOP_INVITE_MAX,
  WORKSHOP_ITEM_MAX,
  WORKSHOP_RUN_STATUSES,
  WORK_DEMANDS,
  WORK_TYPES,
  weightedMatrixRemoval,
  withoutWeightedScores,
} from "@/lib/stores/workspace-types";
import {
  serverBulkUpsertEntities,
  serverDeleteContents,
  serverDeleteEntity,
  serverGetEntity,
  serverListEntities,
  serverUpsertEntity,
} from "../server-store";
import { applyItemPatch, itemPatchChanges, rowsUnlinkedFrom } from "@/lib/prioritization/binding";
import { savedByEngine } from "@/lib/prioritization/defaults";
import {
  markLegacyDifferences,
  method,
  withLegacyLinks,
  type Values,
} from "@/lib/prioritization/methods";
import { withSince } from "@/lib/dod/model";
import { CeremonyCadenceSchema, TimeSchema } from "@/lib/sprints/cadence-schema";
import { isoDayNumber, parseClockTime, parseWallClock } from "@/lib/sprints/calendar";
import { withStartMoved } from "@/lib/sprints/series";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { MATURITY_ID } from "@/lib/maturity/assessment";
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import {
  RISK_REGISTER_KEY,
  RISK_REGISTER_MOVED_KEY,
  isPendingRiskRow,
  listedRisk,
  withPendingRisks,
} from "@/lib/risks/legacy-register";
import {
  TECH_DEBT_KEY,
  TECH_DEBT_MOVED_KEY,
  isPendingTechDebtRow,
  listedTechDebt,
  withPendingTechDebt,
} from "@/lib/tech-debt/legacy";
import { readLegacyBlob } from "../user-state-blob";
import { sectionsSchema } from "./sectioned-schema";
import { BoardLaneIdSchema, boardCardSchema } from "./board-schema";
import { instrumentMeta } from "@/lib/assessments/catalog";
import { ASSESSMENT_ROUND_MAX, countsTotal } from "@/lib/assessments/counts";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import {
  PRIVATE_VIEW_REFUSAL,
  crudRoundOf,
  isPrivateView,
} from "@/lib/team-assessments/private-views";
import { QUIZ_ID_RE, QUIZ_REF_MAX, questionProblemText, questionProblems } from "@/lib/quiz/bank";
import { openSession, readMultiTeamRefinements } from "@/lib/refinement/multi-team";
import {
  QUIZ_BOARD_MODES,
  QUIZ_CAPS,
  QUIZ_ITEM_KINDS,
  QUIZ_SECONDS_CHOICES,
} from "@/lib/quiz/limits";
import { strategyMapProblems } from "@/lib/strategy-map/rules";
import { SCRUM_PATTERN_IDS } from "@/lib/scrum-patterns/ids";
import { hiringPlanLockProblem } from "@/lib/hiring/lock";
import { edgeStatus } from "@/lib/dependencies/edges";
import { edgeForEntry, mapWithEntry } from "@/lib/dependencies/sos-entry";
import { DEPENDENCY_MAP_ID, currentDependencyMap } from "@/lib/handoffs/targets/dependency";
import { latencyBudgetProblem } from "@/lib/ai-feature-spec/latency";
import { linkConfirmLine, teamRemoval } from "@/lib/team-topologies/model";
import { delegationBoardProblems, teamValueSetProblems } from "@/lib/management-kit/rows";
import { HYPOTHESIS_UNIT_MAX } from "@/lib/hypotheses/model";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { isTimeZone } from "@/lib/team-time/zones";
import { personProblems, pollProblems, rotationProblems, samePerson } from "@/lib/team-time/rows";
import { RESPONDENT_MAX, VERBATIM_MAX, normalizeTags, tagsProblem } from "@/lib/nps/score";
import { withMirroredCheckIns } from "@/lib/okrs/progress";
import { isDashQuarter, isQuarterText } from "@/lib/roadmap/quarters";
import { targetClashes } from "@/lib/opportunity-tree/model";
import { renameChangedParticipants } from "@/lib/interviews/model";
import { isDay } from "@/lib/notebook/model";
import { savedSession, validateSession } from "@/lib/whiteboard/session";
import { CATEGORY_MAX, CAUSE_COUNT_MAX } from "@/lib/root-cause/model";
import { kickoffCatalogProblem } from "@/lib/kickoff/model";
import { communityCatalogProblem } from "@/lib/community/charter";
import { withSessionLogged } from "@/lib/community/model";
import { readCommunities } from "@/lib/community/read";
import { KIND_POLARITY, KIND_POLARITY_POLE } from "@/lib/polarity/model";
import { productCanvasWriteProblems } from "@/lib/product-canvas/model";
import { sourceProblem } from "@/lib/ebm/model";
import { withTimerWritten } from "@/lib/retro/board-timer";
import { withRetroCardDefaults } from "@/lib/retro/cards";
import { modelProblemsText, modelWriteProblems } from "@/lib/metrics/model-entry";
import { metricProblem } from "@/lib/metrics/validate";
import {
  STORY_STATUSES,
  STORY_SPRINT_HISTORY_CAP,
  STORY_STATUS_HISTORY_CAP,
  stampStoryWrite,
  withSprintRemoved,
} from "@/lib/sprints/story-status";
import { cleanCardFlowFields, stampBoardBlocks } from "@/lib/flow/block-stamps";
import {
  STORY_CRITERIA_MAX,
  STORY_LINK_MAX,
  STORY_NOTES_MAX,
  STORY_TICKET_KEY_MAX,
  cleanStoryFields,
  storyLink,
} from "@/lib/stories/fields";
import type {
  Sprint,
  SprintSeries,
  CeremonyCadenceDoc,
  Story,
  Impediment,
  Risk,
  Okr,
  Decision,
  DecisionRole,
  TechDebtItem,
  TeamMember,
  // Phase 19 — AI / LLM PM
  LLMEval,
  PromptVersion,
  Hallucination,
  TokenSpend,
  ModelEntry,
  ModelCard,
  RedTeamFinding,
  AgentWorkflow,
  AgentNode,
  HitlReview,
  RlhfPair,
  VectorCollection,
  AiFeatureSpec,
  AiSafetyChecklist,
  ModelMigration,
  // S9 — Security & Compliance
  ThreatModel,
  VulnBurndown,
  ControlMap,
  A11yTracker,
  // S10 — Quality Engineering
  TestPyramid,
  FlakyTestBoard,
  CodeReviewLog,
  // S7 — Engineering Excellence
  DoraScorecard,
  FeatureFlag,
  HealthDashboardConfig,
  SloBuilder,
  SpacePulse,
  DevexSurvey,
  PlatformMaturity,
  // S11 — Workshops & Facilitation
  WorkingAgreement,
  LiberatingStructures,
  DesignSprint,
  RiskiestAssumption,
  WardleyMap,
  // S5 — Portfolio & Discovery
  EpicRoadmap,
  HypothesisTracker,
  UserInterviewLog,
  OpportunityTree,
  // S8 — Incidents & Reliability
  RunbookScorer,
  ReleaseReadiness,
  OncallRoster,
  IncidentCommander,
  PostMortemLog,
  // S4 — Team Health & Maturity
  PsychSafetyLog,
  MaturityAssessment,
  HealthCheck,
  SkillsMatrix,
  PokerEstimationLog,
  // Phase 6 — Team & people
  DefinitionOfDone,
  RaciMatrix,
  AdkarDoc,
  MoodTrackerDoc,
  MoodPulse,
  // Phase 20 — Prioritization
  PrioritizationItem,
  // Phase 7 — Prioritize & decide
  AllocationRound,
  BuyAFeatureGame,
  WeightedMatrix,
  // Phase 21 — Decision Frameworks
  DACIDecision,
  RAPIDDecision,
  WeightedOption,
  WeightedCriterion,
  SixHatsThought,
  SixHatsSession,
  OODACycle,
  CynefinItem,
  Polarity,
  PolarityPole,
  // Ceremonies (squad S3)
  SosEntry,
  AsyncUpdate,
  StandupEntry,
  SprintReview,
  RetroBoard,
  // Sprint Planning (squad S1)
  SprintGoal,
  JobStory,
  CapacityPlan,
  StoryMap,
  BacklogItem,
  // Outcomes & Pulse (squad S6)
  NpsResponse,
  MoodEntry,
  // Flow & Delivery (squad S6)
  KanbanBoard,
  DependencyMap,
  ValueStreamStage,
  // Phase 42 — the tools plan's phase 1
  InterruptItem,
  MeetingAudit,
  NotebookEntry,
  ParkingLotItem,
  ProductGoal,
  RootCauseAnalysis,
  // Phase 43 — the tools plan's phase 2
  ExampleMap,
  BugReport,
  HillChart,
  TestSession,
  MeetingNote,
  ProductCanvas,
  StrategyMap,
  Persona,
  ProductMetric,
  AbTest,
  EbmBoard,
  WorkflowDefinition,
  Improvement,
  Kickoff,
  TeamTimePerson,
  TeamTimePoll,
  TeamTimeRotation,
  // Phase 44 — the tools plan's phase 3
  AssessmentRound,
  QuizBank,
  QuizItem,
  ScrumPatternLog,
  QuizRun,
  SmAudit,
  SmGrowthStep,
  TrainingPlan,
  PracticeCommunity,
  CommunitySession,
  HiringPlan,
  DelegationBoard,
  TeamValueSet,
  WorkshopRun,
  OpenSpaceEvent,
  ProductGame,
  OrgTeam,
  TeamInteraction,
  Reteaming,
  MeddlersGame,
  MultiTeamRefinement,
  HandoffRouteId,
  // Phase 22 — Canvas (board only — objects have a dedicated tool action set)
  Whiteboard,
} from "@/lib/stores/workspace-types";

const ws = () => useWorkspaceStore.getState();

const SprintSchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  goal: z.string().optional(),
  pointsPlanned: z.number(),
  pointsCompleted: z.number().optional(),
  status: z.enum(["planned", "active", "completed", "cancelled"]),
  interruptBuffer: z
    .object({
      pct: z.number().min(0).max(100).optional(),
      points: z.number().min(0).optional(),
    })
    .optional()
    .describe(
      "Capacity kept free for unplanned work (Interrupt Buffer): pct is a share of the sprint's planned points (0–100), points a number of points (wins when both are set); either or both."
    ),
}) as unknown as z.ZodType<Sprint>;

// Mirrors `SprintDay` / `SprintSeries` field for field: `update` writes the
// parsed record and `z.object` drops unknown keys, so a field missing here
// would be erased by every agent update.
const SprintDaySchema = z.object({
  day: z.number(),
  remaining: z.number().nullable().optional(),
  completed: z.number().nullable().optional(),
  scope: z.number().nullable().optional(),
  scopeChange: z.boolean().optional(),
  note: z.string().optional(),
});

const SprintSeriesSchema = z.object({
  id: z.string(),
  days: z.array(SprintDaySchema).optional(),
  earlierDays: z
    .array(SprintDaySchema)
    .optional()
    .describe("Readings from before the first day (day -1 is the day before it)."),
  ratings: z.record(z.string(), z.number()).optional(),
  migratedFrom: z.array(z.string()).optional(),
  updatedAt: z.string().optional(),
}) as unknown as z.ZodType<SprintSeries>;

// Hand-off links (workspace-types HandoffRef / HandoffLink). Every schema
// that holds them must list them: updates write the parsed object, and
// z.object drops keys it doesn't know.
const HandoffRefSchema = z.object({
  tool: z.string(),
  id: z.string(),
  doc: z.string().optional(),
});
const HandoffLinkSchema = z.object({
  route: z.enum(HANDOFF_ROUTE_IDS),
  targetId: z.string(),
  at: z.string(),
});
// A story-map card's link adds the HandoffLink's `sent` and `seen` notes:
// only its backlog links carry them (story-mapper/backlog.ts). They stay off
// the shared schema, which some 30 create schemas use, because a visitor's
// browser sends each tool's schema whole and the route caps the body.
const StoryMapCardLinkSchema = HandoffLinkSchema.extend({
  sent: z
    .object({ title: z.string(), points: z.number().optional() })
    .optional()
    .describe(
      "What the target took from the item (a story-map card sent to the backlog: the title and points its story got, at the send or since by Update story), so the page can tell the item changed since."
    ),
  seen: z
    .object({ title: z.string(), points: z.number().optional() })
    .optional()
    .describe(
      "What the item held when the user last chose on a change since `sent` (Keep separate, or an Update story that kept a field); the page asks again only once the item differs from this too."
    ),
});

// A blocked spell on a story or a Kanban card (workspace-types BlockSpell),
// stamped by lib/flow/block-stamps when the blocked flag changes. Listed so
// an update keeps the log; send one only to backfill or annotate it.
const BlockSpellSchema = z.object({
  from: z.string().describe("ISO time the flag went on."),
  to: z.string().optional().describe("ISO time it went off; absent while still blocked."),
  cause: z.string().max(TOOL_TEXT_MAX.short).optional(),
  cluster: z.string().max(BLOCKER_CLUSTER_MAX).optional(),
  side: z.enum(BLOCK_SIDES).optional(),
  earlier: z
    .literal(true)
    .optional()
    .describe("Flagged before tracking began: its time is a lower bound."),
  sentTo: z
    .array(HandoffLinkSchema)
    .max(HANDOFF_ROUTE_IDS.length)
    .refine((links) => new Set(links.map((l) => l.route)).size === links.length, {
      message: "one link per route",
    })
    .optional()
    .describe("Where the spell was sent: one link per route."),
});

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const IsoDay = z.string().regex(ISO_DAY, "YYYY-MM-DD");

// A 1–5 rating no row stored before Phase 8 holds (a risk's residual
// rating), so the schema itself refuses anything else. The older 1–5
// fields are judged on write instead (see "Bounds a write must meet").
const Scale5 = z.number().int().min(1).max(5);

/* ── Bounds a write must meet ─────────────────────────────────────────
 * Phase 8 tightened fields that rows stored before it can break: an NPS
 * score the page saved as 7.5 or a blank date, a tech-debt impact of 2.5
 * that "Import from Workspace" copied, a risk rating outside 1–5 in the
 * old page blob the Risk Register moves in. An update validates the whole
 * merged record (define-crud), so a strict schema would refuse every later
 * edit of such a row, a tag or a rename included. Those fields keep their
 * old loose schema, as Phase 7's backlog items do, and the CRUD's prepare
 * judges the new bound on a create and on each value an update changes;
 * a stored value the write leaves alone stays as it is. A refusal throws
 * before anything is written. */

/** Whether `v` is a whole number from `min` to `max`. */
const isWholeIn = (v: unknown, min: number, max: number): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/**
 * Whether a write sets `key` of `next` to a value other than the stored
 * record's: always on a create (no `stored`); on an update only a key the
 * patch sends (when the patch is given), and only a changed value, so an
 * agent echoing a row from `list` re-sends its legacy values unjudged.
 * Values come from JSON, so JSON equality compares them.
 */
function writes<T extends object>(
  next: T,
  stored: T | undefined,
  key: keyof T & string,
  patch?: Readonly<Record<string, unknown>>
): boolean {
  if (stored === undefined) return true;
  if (patch !== undefined && !Object.prototype.hasOwnProperty.call(patch, key)) return false;
  const a = next[key];
  const b = stored[key];
  return a !== b && JSON.stringify(a) !== JSON.stringify(b);
}

/** `next`, or a throw naming each problem (nothing is saved) when there are any. */
function unlessRefused<T>(next: T, problems: readonly string[]): T {
  if (problems.length > 0) throw new Error(`${problems.join(" ")} Nothing was saved.`);
  return next;
}

/** The 1–5 ratings among `keys` that a write sets on `next` to anything but a whole number from 1 to 5. */
function offScale5<T extends object>(
  next: T,
  stored: T | undefined,
  keys: readonly (keyof T & string)[],
  patch?: Readonly<Record<string, unknown>>
): (keyof T & string)[] {
  return keys.filter(
    (key) =>
      next[key] !== undefined && writes(next, stored, key, patch) && !isWholeIn(next[key], 1, 5)
  );
}

// Stamped by the CRUD's prepare on every create and update; a value sent is
// replaced. Its presence says the row was saved since its tool moved into
// the workspace (Phase 8), so the old page blob's copy can't be newer.
const SavedAt = z
  .string()
  .optional()
  .describe(
    "ISO timestamp of the last save; stamped by every create and update (a value given is ignored)."
  );

/**
 * The record with `updatedAt` stamped now: what a risk's, tech-debt item's
 * or model card's CRUD saves.
 */
function stampUpdatedAt<T extends { updatedAt?: string }>(next: T): T {
  return { ...next, updatedAt: new Date().toISOString() };
}

// The id of a singleton document: the one id its tool reads. Its CRUD has no
// `generateId`, so `create` needs this id and defineCrudActions' duplicate
// guard runs: a second create is an error, never a silent overwrite of the
// team's document (a generateId returning the fixed id skipped that guard),
// and no create makes an orphan under another id. The ceremony cadence's
// CRUD is the precedent.
const SingletonId = (id: string) => z.literal(id).describe(`Always "${id}", the one document.`);

const StoryStatusSchema = z.enum(STORY_STATUSES as [Story["status"], ...Story["status"][]]);

// The flow stamps are listed so an update keeps them (z.object drops keys it
// doesn't know). A status change through create/update stamps them itself
// (`stampStoryWrite`, as the app's setStoryStatus does); send them only to
// backfill. Notes, acceptance criteria, the link and the ticket key are
// capped as the app caps them (lib/stories/fields.ts): a longer value, or a
// link that isn't http or https, is rejected rather than cut.
const StorySchema = z.object({
  id: z.string(),
  title: z.string(),
  points: z.number().optional(),
  status: StoryStatusSchema,
  sprintId: z.string().optional(),
  tags: z.array(z.string()).optional(),
  priorityScore: z.number().optional(),
  owner: z.string().optional(),
  startedAt: z.string().optional().describe("When work started (ISO). Stamped on a status change."),
  doneAt: z
    .string()
    .optional()
    .describe("When it was moved to done (ISO). Stamped on a status change."),
  blocked: z.boolean().optional().describe("Flagged as blocked; cleared when it is done."),
  statusHistory: z
    .array(
      z.object({
        status: StoryStatusSchema,
        from: StoryStatusSchema.optional(),
        at: z.string(),
        seen: z.boolean().optional(),
      })
    )
    .max(STORY_STATUS_HISTORY_CAP)
    .optional()
    .describe(
      "Status changes, oldest first (latest 50). Appended on a status change. seen: an import found it in that status at that time, since when isn't known."
    ),
  createdAt: z.string().optional().describe("When the story was first saved (ISO). Stamped."),
  sprintHistory: z
    .array(
      z.object({
        sprintId: z.string().optional(),
        from: z.string().optional(),
        at: z.string(),
        points: z.number().optional(),
        carriedOver: z.boolean().optional(),
        imported: z.boolean().optional(),
      })
    )
    .max(STORY_SPRINT_HISTORY_CAP)
    .optional()
    .describe(
      "Sprint moves, oldest first (latest 20): {sprintId (joined; absent: back to the backlog), from (left), at, points, carriedOver, imported (rebuilt from a tracker export: at is the sprint's first day)}. Appended when sprintId changes."
    ),
  importedPoints: z
    .number()
    .optional()
    .describe(
      "The size an import of the tracker's file last gave it. A story sized here since (points differs) keeps its own."
    ),
  sourceRef: HandoffRefSchema.optional(),
  readiness: z
    .object({
      checked: z.array(z.string()).describe("Ids of the Definition-of-Ready criteria that passed."),
      ready: z.boolean(),
      updatedAt: z.string(),
    })
    .optional()
    .describe("Definition-of-Ready result from the last refinement of this story."),
  epicId: z.string().optional().describe("The Epic Roadmap epic this story belongs to."),
  dodChecks: z
    .object({
      checked: z.array(z.string()).describe("Ids of the Definition-of-Done criteria met."),
      updatedAt: z.string(),
    })
    .optional()
    .describe(
      "Definition-of-Done criteria ticked on the story's board card. Whether it meets the DoD is derived against today's required criteria (workspace.definition_of_done)."
    ),
  backlogRank: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      "The decided backlog order it was pulled in with (its backlog item's rank, 1 = first). Absent: not ordered."
    ),
  notes: z
    .string()
    .max(STORY_NOTES_MAX)
    .optional()
    .describe('Free notes on the story (at most 2,000 characters). "" clears them.'),
  acceptanceCriteria: z
    .string()
    .max(STORY_CRITERIA_MAX)
    .optional()
    .describe(
      'How the team will know it is done right (at most 2,000 characters). "" clears them.'
    ),
  gwt: z
    .array(
      z.object({
        id: z.string().min(1),
        given: z.string().max(TOOL_TEXT_MAX.text),
        when: z.string().max(TOOL_TEXT_MAX.text),
        then: z.string().max(TOOL_TEXT_MAX.text),
      })
    )
    .max(TOOL_LIST_MAX.gwt)
    .optional()
    .describe(
      "Structured acceptance criteria, in order: {id, given, when, then} (at most 20, each part at most 1,000 characters). They sit beside acceptanceCriteria, which they don't change."
    ),
  refinedAt: z
    .string()
    .optional()
    .describe("When the story's text, points or criteria last changed (ISO). Stamped on write."),
  link: z
    .string()
    .max(STORY_LINK_MAX)
    .refine((v) => v.trim() === "" || storyLink(v) !== undefined, {
      message: "link must be an http or https address",
    })
    .optional()
    .describe(
      'Its issue in the tracker the team uses: an http or https address (at most 500 characters). "" clears it.'
    ),
  ticketKey: z
    .string()
    .max(STORY_TICKET_KEY_MAX)
    .optional()
    .describe('Its key in the tracker, such as "PAY-12" (at most 50 characters). "" clears it.'),
  workType: z
    .enum(WORK_TYPES)
    .optional()
    .describe("What kind of work it is: a feature, a defect, debt or risk."),
  demand: z
    .enum(WORK_DEMANDS)
    .optional()
    .describe(
      "value: new work people asked for; failure: repeat work caused by an earlier failure."
    ),
  blockLog: z
    .array(BlockSpellSchema)
    .max(TOOL_LIST_MAX.blockLog)
    .optional()
    .describe(
      `Its blocked spells, oldest first (latest ${TOOL_LIST_MAX.blockLog}), stamped when blocked changes.`
    ),
}) as unknown as z.ZodType<Story>;

const ImpedimentSchema = z.object({
  id: z.string(),
  title: z.string(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  raisedAt: z.string(),
  resolvedAt: z.string().optional(),
  tags: z.array(z.string()).optional(),
  owner: z.string().optional(),
  source: z.enum(["standup", "retro", "manual"]).optional(),
  sourceRef: HandoffRefSchema.optional(),
  description: z.string().optional(),
  category: z.enum(["technical", "organizational", "external", "process"]).optional(),
  raisedBy: z.string().optional(),
  escalatedAt: z.string().optional(),
  dueDate: z.string().optional(),
  expectedResolutionDays: z.number().int().min(0).optional(),
  cluster: z
    .string()
    .max(BLOCKER_CLUSTER_MAX)
    .optional()
    .describe('The blocker cluster it belongs to, such as "Waiting for a review".'),
  blockSide: z
    .enum(BLOCK_SIDES)
    .optional()
    .describe("Whether the blocker sits inside the team or outside it."),
}) as unknown as z.ZodType<Impediment>;

// Mirrors `Risk` field for field (z.object drops keys it doesn't know).
// probability and impact stay any number here: a write that sets one is
// judged by riskWriteProblems (a stored legacy value stays editable around).
const RiskSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    probability: z
      .number()
      .describe("1–5 in whole numbers, how likely it is (a write off the scale is refused)."),
    impact: z
      .number()
      .describe("1–5 in whole numbers, how bad it would be (a write off the scale is refused)."),
    mitigation: z.string().optional(),
    mitigationDueAt: z.string().optional(),
    status: z.enum(["open", "mitigating", "closed", "accepted"]),
    raisedAt: z.string(),
    resolvedAt: z.string().optional(),
    sourceRef: HandoffRefSchema.optional(),
    owner: z
      .string()
      .trim()
      .max(120)
      .optional()
      .describe("Who owns it: the roster's spelling when they're on the team."),
    description: z.string().max(4000).optional(),
    residualProbability: Scale5.optional().describe(
      "1–5 once the mitigation has worked; set with residualImpact (both or neither)."
    ),
    residualImpact: Scale5.optional().describe(
      "1–5 once the mitigation has worked; set with residualProbability (both or neither)."
    ),
    sentTo: z.array(HandoffLinkSchema).optional(),
    updatedAt: SavedAt,
  })
  .superRefine((r, ctx) => {
    if ((r.residualProbability === undefined) !== (r.residualImpact === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: [r.residualProbability === undefined ? "residualProbability" : "residualImpact"],
        message: "Set the residual probability and impact together, or neither.",
      });
    }
  }) as unknown as z.ZodType<Risk>;

/** A risk's write, judged on the ratings it sets (see "Bounds a write must meet"). */
function riskWriteProblems(
  next: Risk,
  current: Risk | undefined,
  patch?: Readonly<Record<string, unknown>>
): string[] {
  return offScale5(next, current, ["probability", "impact"], patch).map(
    (key) => `${key}: a whole number from 1 to 5.`
  );
}

const KeyResultCheckInSchema = z.object({
  id: z.string(),
  date: IsoDay.describe("The local day the value was read (backdated; never after today)."),
  value: z.number().finite(),
  confidence: z.number().min(0).max(10).optional().describe("0–10; absent = not scored."),
  note: z.string().max(500).optional(),
});

const KeyResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  target: z.number(),
  current: z
    .number()
    .describe(
      "The latest value. With check-ins it is the newest one's value: a write setting anything else is refused (record a value with tool.okrs.check_in)."
    ),
  unit: z.string().optional(),
  // Any number here: before Phase 8 this took any, so a write that sets it
  // is judged by okrWriteProblems instead (a stored one stays editable around).
  confidence: z
    .number()
    .optional()
    .describe(
      "The latest scored confidence, 0–10; absent = not scored. A write outside 0–10 is refused, and with a scored check-in so is anything but the newest scored one's."
    ),
  baseline: z
    .number()
    .finite()
    .optional()
    .describe("The value at the start; progress runs baseline → target. Absent: read as 0."),
  direction: z
    .enum(["increase", "decrease"])
    .optional()
    .describe(
      '"decrease" for a number that should fall (target below baseline). Absent: "increase".'
    ),
  checkIns: z
    .array(KeyResultCheckInSchema)
    .max(KR_CHECK_IN_CAP)
    .optional()
    .describe(
      `Dated check-ins, at most ${KR_CHECK_IN_CAP}; stored oldest first, with current and confidence taken from the newest. An update whose keyResults leave a key result's checkIns out keeps the stored ones.`
    ),
});

/**
 * An OKR about to be saved, with each key result's stored check-ins kept
 * where the write left them out: `update` replaces the whole keyResults
 * list, so a patch that edits one key result's title would otherwise erase
 * every key result's check-ins. A key result sent with checkIns (even [])
 * keeps what was sent; a new key result id has none to keep.
 */
function keepCheckIns(next: Okr, current: Okr | undefined): Okr {
  if (!current) return next;
  const stored = new Map(current.keyResults.map((kr) => [kr.id, kr.checkIns]));
  let changed = false;
  const keyResults = next.keyResults.map((kr) => {
    const checkIns = stored.get(kr.id);
    if (kr.checkIns !== undefined || checkIns === undefined) return kr;
    changed = true;
    return { ...kr, checkIns };
  });
  return changed ? { ...next, keyResults } : next;
}

/**
 * An OKR about to be saved (its check-ins kept), with each key result's
 * `current` and `confidence` held to its check-ins as tool.okrs.check_in
 * holds them (lib/okrs withMirroredCheckIns): the next check-in re-mirrors
 * both from the newest one, so a value set apart from it would read on the
 * page until then and be dropped without a word. On a key result with a
 * readable check-in, a write that sets `current` to anything but the newest
 * check-in's value, or `confidence` to anything but the newest scored one's,
 * is a problem pointing to check_in. A key result whose write sets its
 * current, confidence or check-ins is stored mirrored (check-ins sent out
 * of order sorted oldest first; a confidence left out comes back from a
 * scored check-in). One the write leaves alone stays as stored.
 */
function withCheckInsMirrored(next: Okr, current: Okr | undefined): [Okr, string[]] {
  const stored = new Map((current?.keyResults ?? []).map((kr) => [kr.id, kr]));
  const problems: string[] = [];
  let changed = false;
  const keyResults = next.keyResults.map((kr) => {
    const mirrored = withMirroredCheckIns(kr);
    if (mirrored === kr) return kr;
    const sets = (key: "current" | "confidence" | "checkIns") => writes(kr, stored.get(kr.id), key);
    if (sets("current") && kr.current !== mirrored.current) {
      problems.push(
        `keyResults ${kr.id}: current is its newest check-in's value (${mirrored.current}); record a new value with tool.okrs.check_in.`
      );
    }
    if (
      kr.confidence !== undefined &&
      sets("confidence") &&
      kr.confidence !== mirrored.confidence
    ) {
      problems.push(
        `keyResults ${kr.id}: confidence is its newest scored check-in's (${mirrored.confidence}); score it with tool.okrs.check_in.`
      );
    }
    if (!sets("current") && !sets("confidence") && !sets("checkIns")) return kr;
    changed = true;
    return mirrored;
  });
  return [changed ? { ...next, keyResults } : next, problems];
}

/**
 * Why a quarter a write sets is refused: it isn't exactly one quarter
 * (isQuarterText), so readers would take "2026 Q14" as 2026 Q1 or free
 * text as no quarter. Judged on write only (see "Bounds a write must
 * meet"): a stored label from before the check stays editable around.
 */
const quarterProblem = (field: string, value: unknown, example = "2026 Q3") =>
  `${field}: ${JSON.stringify(value)} isn't a quarter; write one such as "${example}".`;

/**
 * The quarters a write sets on a document's rows (a DORA scorecard's
 * samples, a roadmap's epics) that `ok` refuses: on a row new to the
 * document, or one whose field differs from its stored row's (by id). A
 * stored row the write leaves alone isn't judged.
 */
function rowQuarterProblems<R extends { id: string }>(
  label: string,
  next: readonly R[],
  stored: readonly R[] | undefined,
  fields: readonly (keyof R & string)[],
  check: { ok: (q: unknown) => boolean; example: string }
): string[] {
  const before = new Map((stored ?? []).map((row) => [row.id, row]));
  return next.flatMap((row) =>
    fields
      .filter((f) => writes(row, before.get(row.id), f) && !check.ok(row[f]))
      .map((f) => quarterProblem(`${label} ${row.id} ${f}`, row[f], check.example))
  );
}

/**
 * An OKR's write, judged on what it sets: a quarter that is new or changed
 * is exactly one quarter, and a key-result confidence that is new, or
 * differs from its key result's stored value, is 0–10 (see "Bounds a write
 * must meet").
 */
function okrWriteProblems(next: Okr, current: Okr | undefined): string[] {
  const quarter =
    writes(next, current, "quarter") && !isQuarterText(next.quarter)
      ? [quarterProblem("quarter", next.quarter)]
      : [];
  const stored = new Map((current?.keyResults ?? []).map((kr) => [kr.id, kr]));
  const confidences = next.keyResults
    .filter((kr) => {
      const c = kr.confidence;
      if (c === undefined || !writes(kr, stored.get(kr.id), "confidence")) return false;
      return !(Number.isFinite(c) && c >= 0 && c <= 10);
    })
    .map((kr) => `keyResults ${kr.id}: confidence is from 0 to 10, or left out (not scored).`);
  return [...quarter, ...confidences];
}

const OkrSchema = z.object({
  id: z.string(),
  objective: z.string(),
  description: z.string().optional(),
  keyResults: z.array(KeyResultSchema),
  // Any string here, as stored rows may hold one: a write that sets it is
  // judged by okrWriteProblems instead.
  quarter: z
    .string()
    .describe(
      'A quarter, such as "2026 Q3" ("Q3 2026" and "2026-Q3" read the same). A write that sets it must be exactly one quarter.'
    ),
  owner: z.string().optional(),
}) as unknown as z.ZodType<Okr>;

// Roster spellings per decision role. DACI's Driver and RAPID's Recommend
// are one person each; strict, so an unknown role is refused, not dropped.
const RoleHolders = z.array(z.string());
const DecisionRolesSchema = z
  .object({
    driver: RoleHolders.max(1).optional().describe("DACI Driver: one person at most."),
    contributor: RoleHolders.optional().describe("DACI Contributors."),
    informed: RoleHolders.optional().describe("DACI Informed."),
    recommend: RoleHolders.max(1).optional().describe("RAPID Recommend: one person at most."),
    agree: RoleHolders.optional().describe("RAPID Agree (a veto)."),
    perform: RoleHolders.optional().describe("RAPID Perform."),
    input: RoleHolders.optional().describe("RAPID Input."),
  } satisfies Record<DecisionRole, z.ZodType>)
  .strict();

// Every Phase 7 field is listed so an update keeps it (z.object drops keys it
// doesn't know). Dates stay loose strings, as `date` always was: older rows
// and agents may hold a timestamp, which lib/decisions reads as its day.
const DecisionSchema = z.object({
  id: z.string(),
  title: z.string(),
  context: z.string().optional(),
  decision: z.string().describe('The outcome ("We will …"); "" until decided.'),
  consequences: z.string().optional(),
  alternatives: z
    .array(z.string())
    .optional()
    .describe("Pre-template ADRs: one option per line. New records use options."),
  status: z.enum(DECISION_STATUSES),
  date: z.string().describe("YYYY-MM-DD the record was raised (can be backdated)."),
  sourceRef: HandoffRefSchema.optional(),
  template: z
    .enum(DECISION_TEMPLATES)
    .optional()
    .describe('The form it was raised with; absent: "adr".'),
  number: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      "One numbering sequence across templates (ADR-0003, DACI-0004); never changed, and no two records share one."
    ),
  options: z
    .array(z.object({ id: z.string(), text: z.string(), note: z.string().optional() }))
    .optional()
    .describe("The options weighed: {id, text, note (why rejected, or its trade-offs)}."),
  chosenOptionId: z.string().optional().describe("The option the outcome picked."),
  recommendation: z
    .string()
    .optional()
    .describe("The DACI Driver's or RAPID Recommender's proposal."),
  decider: z
    .string()
    .optional()
    .describe("Roster spelling: the one person with the final say (DACI Approver, RAPID Decide)."),
  roles: DecisionRolesSchema.optional().describe(
    "Roster spellings per role; driver and recommend hold at most one."
  ),
  decidedAt: z.string().optional().describe("YYYY-MM-DD it was accepted on."),
  implementedAt: z
    .string()
    .optional()
    .describe('YYYY-MM-DD it was carried out (DACI/RAPID "implemented").'),
  reopenedAt: z
    .string()
    .optional()
    .describe('YYYY-MM-DD an accepted decision went back to proposed (DACI "revisit").'),
  supersededBy: z
    .string()
    .optional()
    .describe('Id of the decision that replaced this one (status "superseded").'),
}) as unknown as z.ZodType<Decision>;

// Mirrors `TechDebtItem` field for field (z.object drops keys it doesn't know).
// impact, effort and interestRate stay any number here: a write that sets
// one is judged by techDebtWriteProblems (a stored legacy value, a 2.5 the
// page's import copied, stays editable around).
const TechDebtSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  area: z.string().optional(),
  impact: z
    .number()
    .describe(
      "1–5 in whole numbers, how much it slows the team (a write off the scale is refused)."
    ),
  effort: z
    .number()
    .describe(
      "1–5 in whole numbers, how much work paying it down is (a write off the scale is refused)."
    ),
  interestRate: z
    .number()
    .optional()
    .describe(
      "Points of work it costs each sprint left unpaid, 0–100 (a write outside is refused). Not part of the score."
    ),
  raisedAt: z.string(),
  resolvedAt: z.string().optional(),
  tags: z.array(z.string()).optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
  updatedAt: SavedAt,
}) as unknown as z.ZodType<TechDebtItem>;

/** The highest interest rate a write sets (points of work per sprint). */
const INTEREST_RATE_MAX = 100;

/** A tech-debt item's write, judged on the ratings and the rate it sets (see "Bounds a write must meet"). */
function techDebtWriteProblems(
  next: TechDebtItem,
  current: TechDebtItem | undefined,
  patch?: Readonly<Record<string, unknown>>
): string[] {
  const problems = offScale5(next, current, ["impact", "effort"], patch).map(
    (key) => `${key}: a whole number from 1 to 5.`
  );
  const rate = next.interestRate;
  if (
    rate !== undefined &&
    writes(next, current, "interestRate", patch) &&
    !(Number.isFinite(rate) && rate >= 0 && rate <= INTEREST_RATE_MAX)
  ) {
    problems.push(`interestRate: from 0 to ${INTEREST_RATE_MAX} points of work per sprint.`);
  }
  return problems;
}

const TeamMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().optional(),
  capacityPct: z.number().optional(),
  skills: z.array(z.string()).optional(),
}) as unknown as z.ZodType<TeamMember>;

defineCrudActions<Sprint>({
  toolId: "workspace.sprint",
  entityName: "sprint",
  schema: SprintSchema,
  selectAll: () => ws().sprints,
  upsert: (s) => ws().upsertSprint(s),
  remove: (id) => ws().removeSprint(id),
  generateId: () => `sprint_${nanoid(8)}`,
  updateNote: "Moving startDate keeps the daily log's readings on their own dates.",
  // As the store's upsertSprint does in the tab.
  beforeWrite: async (next, current, { userId }) => {
    if (!userId || !current || next.startDate === current.startDate) return;
    const kind = "workspace:sprintSeries";
    const series = await serverGetEntity<SprintSeries>(userId, kind, next.id);
    const moved = series && withStartMoved(series, current, next);
    if (moved && moved !== series) await serverUpsertEntity(userId, kind, moved);
  },
  // What removeSprint does in the tab, on the user's rows (canvas links are
  // cleared in the tab only, as for every delete).
  cascade: {
    describe:
      "Its unfinished stories go back to the backlog (done ones stay done) and its daily log goes with it.",
    server: async (userId, id) => {
      const stories = await serverListEntities<Story>(userId, "workspace:story");
      const at = new Date().toISOString();
      await serverBulkUpsertEntities(
        userId,
        "workspace:story",
        stories.filter((s) => s.sprintId === id).map((s) => withSprintRemoved(s, at))
      );
      if (await serverGetEntity<SprintSeries>(userId, "workspace:sprintSeries", id)) {
        await serverDeleteEntity(userId, "workspace:sprintSeries", id);
      }
      await serverDeleteEntity(userId, "workspace:sprint", id);
    },
  },
});

// A sprint's daily log and ratings. No `generateId`: the id must be the
// sprint's own id, so a create without one is rejected.
defineCrudActions<SprintSeries>({
  toolId: "workspace.sprint_series",
  entityName: "sprint series",
  schema: SprintSeriesSchema,
  selectAll: () => ws().sprintSeries ?? [],
  upsert: (x) => ws().upsertSprintSeries(x),
  remove: (id) => ws().removeSprintSeries(id),
});

// The team's ceremony cadence: one document under CEREMONY_CADENCE_ID, the
// row the Sprint Cockpit and the team charter read (tool.ceremony_cadence.*
// has the normalised reading and a patch). The schema rejects what
// `normalizeCadence` would replace by a default, so a bad time or weekday is
// an error rather than a silent reset. No `generateId`: the id must be the
// singleton's, so a create without one is rejected.
const CeremonyCadenceDocSchema = CeremonyCadenceSchema.extend({
  id: z.literal(CEREMONY_CADENCE_ID),
}) as unknown as z.ZodType<CeremonyCadenceDoc>;

defineCrudActions<CeremonyCadenceDoc>({
  toolId: "workspace.ceremony_cadence",
  entityName: "ceremony cadence",
  schema: CeremonyCadenceDocSchema,
  selectAll: () => ws().ceremonyCadences ?? [],
  upsert: (x) => ws().upsertCeremonyCadence(x),
  remove: (id) => ws().removeCeremonyCadence(id),
});

defineCrudActions<Story>({
  toolId: "workspace.story",
  entityName: "story",
  schema: StorySchema,
  selectAll: () => ws().stories,
  upsert: (s) => ws().upsertStory(s),
  remove: (id) => ws().removeStory(id),
  generateId: () => `story_${nanoid(8)}`,
  // The four text fields are trimmed, and one sent as "" is removed.
  prepare: (next, current) => stampStoryWrite(cleanStoryFields(next), current),
});

defineCrudActions<Impediment>({
  toolId: "workspace.impediment",
  entityName: "impediment",
  schema: ImpedimentSchema,
  selectAll: () => ws().impediments,
  upsert: (i) => ws().upsertImpediment(i),
  remove: (id) => ws().removeImpediment(id),
  generateId: () => `imp_${nanoid(8)}`,
});

/* ── Rows still moving in from an old page blob ────────────────────────
 * The Risk Register's and the Tech Debt page's old blobs move into
 * workspace.risks / workspace.techDebt through each page's one-time move;
 * until it runs, the pages and the tool verbs list a row both stores hold
 * with the blob's copy folded in (lib/risks/legacy-register,
 * lib/tech-debt/legacy). The CRUD's update starts from that listed row
 * (readAs), so its updatedAt stamp, which tells the move the workspace's
 * copy is the newer one, never lands on a bare row lacking the blob's later
 * status or values. A row only the blob holds, which the reads list as
 * pending, is updated from the blob's copy as listed (readMissing) and saved
 * into the workspace, stamped, as the tool verbs save it; the move then
 * leaves it alone. A delete of a row still waiting in the blob is refused
 * ('pending_move'), as tool.*.delete refuses it: only the page can mark it
 * moved, or the move would bring it straight back. */

const RISK_PENDING_DELETE =
  "pending_move: this risk is still moving in from the old Risk Register page: open the Risk Register once, then delete it (or delete it there). Nothing was deleted.";
const TECH_DEBT_PENDING_DELETE =
  "pending_move: this item is still moving in from the old Tech Debt page: open Tech Debt once, then delete it (or delete it there). Nothing was deleted.";

/** The Risk Register's old blob and moved ids, on the CRUD's transport. */
const riskBlob = (env: CrudEnv<Risk>) =>
  readLegacyBlob(RISK_REGISTER_KEY, RISK_REGISTER_MOVED_KEY, env.userId);
/** The Tech Debt page's old blob and moved ids, on the CRUD's transport. */
const techDebtBlob = (env: CrudEnv<TechDebtItem>) =>
  readLegacyBlob(TECH_DEBT_KEY, TECH_DEBT_MOVED_KEY, env.userId);

defineCrudActions<Risk>({
  toolId: "workspace.risk",
  entityName: "risk",
  schema: RiskSchema,
  selectAll: () => ws().risks,
  upsert: (r) => ws().upsertRisk(r),
  remove: (id) => ws().removeRisk(id),
  generateId: () => `risk_${nanoid(8)}`,
  // An update merges into the risk as the register lists it, one only the
  // old blob holds included; a delete of one still in the blob is refused
  // (see above).
  readAs: async (stored, env) => {
    const { raw, moved } = await riskBlob(env);
    return listedRisk(stored, raw, moved);
  },
  readMissing: async (id, env) => {
    const { raw, moved } = await riskBlob(env);
    return withPendingRisks([], raw, moved).find((r) => r.id === id);
  },
  beforeDelete: async (id, env) => {
    const { raw, moved } = await riskBlob(env);
    if (isPendingRiskRow(id, raw, moved)) throw new Error(RISK_PENDING_DELETE);
  },
  // The ratings a write sets are judged; an agent's write is newer than the
  // old Risk Register blob (lib/risks' move).
  prepare: (next, current, patch) =>
    stampUpdatedAt(unlessRefused(next, riskWriteProblems(next, current, patch))),
});

defineCrudActions<Okr>({
  toolId: "workspace.okr",
  entityName: "OKR",
  schema: OkrSchema,
  selectAll: () => ws().okrs,
  upsert: (o) => ws().upsertOkr(o),
  remove: (id) => ws().removeOkr(id),
  generateId: () => `okr_${nanoid(8)}`,
  prepare: (next, current) => {
    const [okr, problems] = withCheckInsMirrored(keepCheckIns(next, current), current);
    return unlessRefused(okr, [...okrWriteProblems(next, current), ...problems]);
  },
});

defineCrudActions<Decision>({
  toolId: "workspace.decision",
  entityName: "decision",
  schema: DecisionSchema,
  selectAll: () => ws().decisions,
  upsert: (d) => ws().upsertDecision(d),
  remove: (id) => ws().removeDecision(id),
  generateId: () => `dec_${nanoid(8)}`,
});

defineCrudActions<TechDebtItem>({
  toolId: "workspace.tech_debt",
  entityName: "tech-debt item",
  schema: TechDebtSchema,
  selectAll: () => ws().techDebt,
  upsert: (t) => ws().upsertTechDebt(t),
  remove: (id) => ws().removeTechDebt(id),
  generateId: () => `td_${nanoid(8)}`,
  // An update merges into the item as the page lists it, one only the old
  // blob holds included; a delete of one still in the blob is refused (see
  // "Rows still moving in").
  readAs: async (stored, env) => {
    const { raw, moved } = await techDebtBlob(env);
    return listedTechDebt(stored, raw, moved);
  },
  readMissing: async (id, env) => {
    const { raw, moved } = await techDebtBlob(env);
    return withPendingTechDebt([], raw, moved).find((t) => t.id === id);
  },
  beforeDelete: async (id, env) => {
    const { raw, moved } = await techDebtBlob(env);
    if (isPendingTechDebtRow(id, raw, moved)) throw new Error(TECH_DEBT_PENDING_DELETE);
  },
  // The ratings and rate a write sets are judged; an agent's write is newer
  // than the old Tech Debt blob (lib/tech-debt's move).
  prepare: (next, current, patch) =>
    stampUpdatedAt(unlessRefused(next, techDebtWriteProblems(next, current, patch))),
});

defineCrudActions<TeamMember>({
  toolId: "workspace.team_member",
  entityName: "team member",
  schema: TeamMemberSchema,
  selectAll: () => ws().teamMembers,
  upsert: (m) => ws().upsertTeamMember(m),
  remove: (id) => ws().removeTeamMember(id),
  generateId: () => `member_${nanoid(8)}`,
  // What removeTeamMember does in the tab, on the user's rows (canvas cards
  // are cleared in the tab only, as for every delete).
  cascade: {
    describe: "Stories, OKRs and impediments whose owner is this id are left without one.",
    server: async (userId, id) => {
      for (const kind of ["workspace:story", "workspace:okr", "workspace:impediment"]) {
        const owned = await serverListEntities<Story | Okr | Impediment>(userId, kind);
        await serverBulkUpsertEntities(
          userId,
          kind,
          owned.filter((x) => x.owner === id).map((x) => ({ ...x, owner: undefined }))
        );
      }
      await serverDeleteEntity(userId, "workspace:teamMember", id);
    },
  },
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 19 — AI / LLM Product Management entities
 *
 * Schemas are intentionally loose (most fields optional) — the entity
 * shapes in workspace-types.ts have many discriminated enums that don't
 * round-trip cleanly through a typed agent tool-call. The workspace
 * store's runtime checks own validation; these schemas exist mostly so
 * the JSON-Schema export to Anthropic / MCP advertises the field names.
 * ────────────────────────────────────────────────────────────────── */

const LLMEvalSchema = z.object({
  id: z.string(),
  promptVersion: z.string().optional(),
  model: z.string(),
  requestedModel: z.string().optional(),
  modelVersion: z.string().optional(),
  dataset: z.string(),
  score: z.number(),
  cases: z.number().optional(),
  metricBreakdown: z.record(z.string(), z.number()).optional(),
  recordedAt: z.string(),
  notes: z.string().optional(),
  gradedByHand: z.boolean().optional(),
}) as unknown as z.ZodType<LLMEval>;

const PromptVersionSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  body: z.string(),
  status: z.enum(["draft", "review", "production", "deprecated"]),
  evalScore: z.number().optional(),
  publishedAt: z.string().optional(),
  author: z.string().optional(),
  changeNote: z.string().optional(),
}) as unknown as z.ZodType<PromptVersion>;

const HallucinationSchema = z.object({
  id: z.string(),
  feature: z.string().optional(),
  input: z.string(),
  expected: z.string().optional(),
  actual: z.string(),
  rerun: z
    .object({
      text: z.string(),
      at: z.string(),
      model: z.string().optional(),
      result: z.enum(["still-wrong", "right-this-time"]).optional(),
    })
    .optional(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  rootCause: z.enum(["rag-miss", "prompt", "model", "context-window", "other"]).optional(),
  fixApplied: z.string().optional(),
  loggedAt: z.string(),
  resolvedAt: z.string().optional(),
}) as unknown as z.ZodType<Hallucination>;

const TokenSpendSchema = z.object({
  id: z.string(),
  feature: z.string(),
  model: z.string(),
  date: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  costUsd: z.number(),
  costUnknown: z.boolean().optional(),
  requestedModel: z.string().optional(),
}) as unknown as z.ZodType<TokenSpend>;

const ModelEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  vendor: z.string(),
  inputCostPer1k: z.number().optional(),
  outputCostPer1k: z.number().optional(),
  contextWindow: z.number().optional(),
  latencyP50Ms: z.number().optional(),
  latencyP95Ms: z.number().optional(),
  evalScore: z.number().optional(),
  status: z.enum(["production", "evaluation", "experimental", "deprecated"]),
  notes: z.string().optional(),
  version: z.number().optional(),
}) as unknown as z.ZodType<ModelEntry>;

/** Model Card *documentation* (intended use / training data / limitations).
 *  Distinct from ModelEntry above — that's the cost/latency/status registry
 *  (kind workspace:model). This is the /model-card builder's collection
 *  (kind workspace:modelCard). modelName is the only required field; the
 *  rest are free-text doc sections the agent may fill incrementally. */
const ModelCardSchema = z.object({
  id: z.string(),
  modelName: z.string(),
  intendedUse: z.string().optional(),
  trainingData: z.string().optional(),
  evaluation: z.string().optional(),
  limitations: z.string().optional(),
  license: z.string().optional(),
  updatedAt: SavedAt,
}) as unknown as z.ZodType<ModelCard>;

const RedTeamFindingSchema = z.object({
  id: z.string(),
  attackVector: z.string(),
  promptUsed: z.string().optional(),
  successful: z.boolean(),
  tries: z.number().int().min(1).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  mitigation: z.string().optional(),
  loggedAt: z.string(),
  retestDueAt: z.string().optional(),
  resolvedAt: z.string().optional(),
}) as unknown as z.ZodType<RedTeamFinding>;

defineCrudActions<LLMEval>({
  toolId: "workspace.llm_eval",
  entityName: "LLM eval",
  schema: LLMEvalSchema,
  selectAll: () => ws().llmEvals ?? [],
  upsert: (x) => ws().upsertLLMEval(x),
  remove: (id) => ws().removeLLMEval(id),
  generateId: () => `llmEval_${nanoid(8)}`,
});

/**
 * One prompt version per name@version, as the Prompt Registry's Save draft
 * keeps it (lib/prompt-registry/versions). An update that leaves the name and
 * version as stored is let through, so a pair saved twice before this rule
 * can still be edited.
 */
async function beforePromptVersionWrite(
  next: PromptVersion,
  current: PromptVersion | undefined,
  env: CrudEnv<PromptVersion>
): Promise<void> {
  if (current && current.name === next.name && current.version === next.version) return;
  const clash = nameVersionClash(await env.all(), next);
  if (clash) {
    throw new Error(
      `duplicate_version: ${nameVersionClashMessage(clash)} (${clash.id} has it.) Nothing was saved.`
    );
  }
}

defineCrudActions<PromptVersion>({
  toolId: "workspace.prompt",
  entityName: "prompt version (one per name@version)",
  schema: PromptVersionSchema,
  selectAll: () => ws().prompts ?? [],
  upsert: (x) => ws().upsertPrompt(x),
  remove: (id) => ws().removePrompt(id),
  generateId: () => `prompt_${nanoid(8)}`,
  beforeWrite: beforePromptVersionWrite,
});

defineCrudActions<Hallucination>({
  toolId: "workspace.hallucination",
  entityName: "hallucination report",
  schema: HallucinationSchema,
  selectAll: () => ws().hallucinations ?? [],
  upsert: (x) => ws().upsertHallucination(x),
  remove: (id) => ws().removeHallucination(id),
  generateId: () => `hallucination_${nanoid(8)}`,
});

defineCrudActions<TokenSpend>({
  toolId: "workspace.token_spend",
  entityName: "token-spend entry",
  schema: TokenSpendSchema,
  selectAll: () => ws().tokenSpend ?? [],
  upsert: (x) => ws().upsertTokenSpend(x),
  remove: (id) => ws().removeTokenSpend(id),
  generateId: () => `tokenSpend_${nanoid(8)}`,
  // Spend with no real day is in the page's total but not its budget check. A
  // row saved without one can still be edited.
  prepare: (next, current) =>
    unlessRefused(
      next,
      next.date !== current?.date && !isDay(next.date)
        ? ["date must be a real YYYY-MM-DD day."]
        : []
    ),
});

/**
 * A model's measurements keep the page's rules (lib/metrics/model-entry):
 * prices and latencies 0 or more, context a whole number above 0, eval 0 to
 * 1, p95 at least p50. An update is judged only on the values it changes,
 * so a row stored before the rules can still be edited; one that sets a bad
 * value is refused and nothing is saved.
 */
function checkedModelWrite(next: ModelEntry, current: ModelEntry | undefined): ModelEntry {
  const problems = modelWriteProblems(next, current);
  if (Object.keys(problems).length > 0) {
    throw new Error(`invalid_metric: ${modelProblemsText(problems)} Nothing was saved.`);
  }
  return next;
}

defineCrudActions<ModelEntry>({
  toolId: "workspace.model",
  entityName:
    "model entry (prices and latencies 0 or more, whole-number context above 0, evalScore 0 to 1, p95 at least p50)",
  schema: ModelEntrySchema,
  selectAll: () => ws().models ?? [],
  upsert: (x) => ws().upsertModel(x),
  remove: (id) => ws().removeModel(id),
  generateId: () => `model_${nanoid(8)}`,
  prepare: checkedModelWrite,
  // ModelEntry carries a monotonic `version` and is edited by both the user
  // (the /model-comparison UI's version-guarded upsertModel) and agents
  // (tool.model_registry.* writes server-side via serverVersionedUpdate). The
  // generic workspace.model.update must use the same compare-and-set or it's a
  // lost-update back-door that clobbers a concurrent field change in the DB.
  versioned: true,
});

// workspace.model_card.* → kind "workspace:modelCard", matching
// registerCollection("modelCard", "modelCards") in workspace-store.ts. This
// is the agent surface for the /model-card documentation builder, which had
// none before (the similarly-named tool.model_registry.* operates on the
// `models` registry, a different collection).
defineCrudActions<ModelCard>({
  toolId: "workspace.model_card",
  entityName: "model card",
  schema: ModelCardSchema,
  selectAll: () => ws().modelCards ?? [],
  upsert: (x) => ws().upsertModelCard(x),
  remove: (id) => ws().removeModelCard(id),
  generateId: () => `modelCard_${nanoid(8)}`,
  // The page stamps updatedAt on every save and shows it on the card as
  // "Updated <date>"; an agent's create and update are saves too.
  prepare: (next) => stampUpdatedAt(next),
});

defineCrudActions<RedTeamFinding>({
  toolId: "workspace.red_team_finding",
  entityName: "red-team finding",
  schema: RedTeamFindingSchema,
  selectAll: () => ws().redTeamFindings ?? [],
  upsert: (x) => ws().upsertRedTeamFinding(x),
  remove: (id) => ws().removeRedTeamFinding(id),
  generateId: () => `redTeam_${nanoid(8)}`,
});

/* ── S12b: agentic-workflow, hitl-quality, rlhf-log, vector-store-inventory.
 * Entities + store wiring + registerCollection already existed; these CRUD
 * surfaces (+ the tool.<x>.* domain verbs in ../tools/) complete the agent
 * enablement. agent-workflow has two collections joined by workflowId. */

const AgentWorkflowSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
}) as unknown as z.ZodType<AgentWorkflow>;

const AgentNodeSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  label: z.string(),
  kind: z.enum(["agent", "tool", "human", "fallback", "branch"]),
  description: z.string().optional(),
  next: z.array(z.string()).optional(),
}) as unknown as z.ZodType<AgentNode>;

const HitlReviewSchema = z.object({
  id: z.string(),
  feature: z.string().optional(),
  reviewer: z.string().optional(),
  rating: z.number(),
  agreedWithModel: z.boolean(),
  reason: z.string().optional(),
  loggedAt: z.string(),
}) as unknown as z.ZodType<HitlReview>;

const RlhfPairSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  responseA: z.string(),
  responseB: z.string(),
  winner: z.enum(["A", "B", "tie"]),
  reviewer: z.string().optional(),
  reason: z.string().optional(),
  loggedAt: z.string(),
}) as unknown as z.ZodType<RlhfPair>;

const VectorCollectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  embeddingModel: z.string(),
  dim: z.number(),
  docCount: z.number(),
  refreshCadence: z.string().optional(),
  owner: z.string().optional(),
  consumers: z.array(z.string()).optional(),
  notes: z.string().optional(),
}) as unknown as z.ZodType<VectorCollection>;

defineCrudActions<AgentWorkflow>({
  toolId: "workspace.agent_workflow",
  entityName: "agent workflow",
  schema: AgentWorkflowSchema,
  selectAll: () => ws().agentWorkflows ?? [],
  upsert: (x) => ws().upsertAgentWorkflow(x),
  remove: (id) => ws().removeAgentWorkflow(id),
  generateId: () => `agentWorkflow_${nanoid(8)}`,
  cascade: {
    describe: "Its nodes go with it.",
    server: async (userId, id) => {
      const nodes = await serverListEntities<AgentNode>(userId, "workspace:agentNode");
      for (const n of nodes) {
        if (n.workflowId === id) await serverDeleteEntity(userId, "workspace:agentNode", n.id);
      }
      await serverDeleteEntity(userId, "workspace:agentWorkflow", id);
    },
  },
});

defineCrudActions<AgentNode>({
  toolId: "workspace.agent_node",
  entityName: "agent node",
  schema: AgentNodeSchema,
  selectAll: () => ws().agentNodes ?? [],
  upsert: (x) => ws().upsertAgentNode(x),
  remove: (id) => ws().removeAgentNode(id),
  generateId: () => `agentNode_${nanoid(8)}`,
  cascade: {
    describe: "Links to it from other nodes (next) go too.",
    server: async (userId, id) => {
      const nodes = await serverListEntities<AgentNode>(userId, "workspace:agentNode");
      await serverBulkUpsertEntities(
        userId,
        "workspace:agentNode",
        nodes
          .filter((n) => n.id !== id && n.next?.includes(id))
          .map((n) => ({ ...n, next: n.next?.filter((x) => x !== id) }))
      );
      await serverDeleteEntity(userId, "workspace:agentNode", id);
    },
  },
});

defineCrudActions<HitlReview>({
  toolId: "workspace.hitl_review",
  entityName: "HITL review",
  schema: HitlReviewSchema,
  selectAll: () => ws().hitlReviews ?? [],
  upsert: (x) => ws().upsertHitlReview(x),
  remove: (id) => ws().removeHitlReview(id),
  generateId: () => `hitlReview_${nanoid(8)}`,
});

defineCrudActions<RlhfPair>({
  toolId: "workspace.rlhf_pair",
  entityName: "RLHF pair",
  schema: RlhfPairSchema,
  selectAll: () => ws().rlhfPairs ?? [],
  upsert: (x) => ws().upsertRlhfPair(x),
  remove: (id) => ws().removeRlhfPair(id),
  generateId: () => `rlhfPair_${nanoid(8)}`,
});

/**
 * A collection's dimension is a whole number above 0, as the Vector Store
 * Inventory's Add and add_collection take it (lib/vector-store/dim). An
 * update that leaves the stored dimension alone goes through, so a row saved
 * with 0 before this rule can still be edited.
 */
async function beforeVectorCollectionWrite(
  next: VectorCollection,
  current: VectorCollection | undefined
): Promise<void> {
  if (current && current.dim === next.dim) return;
  if (!isVectorDim(next.dim)) {
    throw new Error(`invalid_dim: ${vectorDimError(String(next.dim))} Nothing was saved.`);
  }
}

defineCrudActions<VectorCollection>({
  toolId: "workspace.vector_collection",
  entityName: "vector collection (dim a whole number above 0)",
  schema: VectorCollectionSchema,
  selectAll: () => ws().vectorCollections ?? [],
  upsert: (x) => ws().upsertVectorCollection(x),
  remove: (id) => ws().removeVectorCollection(id),
  generateId: () => `vectorCollection_${nanoid(8)}`,
  beforeWrite: beforeVectorCollectionWrite,
});

/* ── S12b singleton-doc tools (ai-feature-spec, ai-safety-checklist,
 * model-migration). Each keeps ONE document per workspace under a fixed id
 * (see SINGLETON_ID in the matching tool action files). The generic CRUD
 * here still works, but the tool.<x>.* verbs operate on the singleton. */

const AiFeatureSpecSchema = z.object({
  id: z.string(),
  featureName: z.string(),
  problem: z.string(),
  modelChoice: z.string(),
  evalCriteria: z.string(),
  fallback: z.string(),
  latencyBudgetMs: z.string(),
  hallucinationTolerance: z.string(),
  costBudget: z.string(),
  humanLoop: z.string(),
  rolloutPlan: z.string(),
  successMetric: z.string(),
}) as unknown as z.ZodType<AiFeatureSpec>;

const AiSafetyChecklistSchema = z.object({
  id: z.string(),
  checks: z.record(z.string(), z.boolean()),
  notApplicable: z.array(z.string()).optional(),
}) as unknown as z.ZodType<AiSafetyChecklist>;

const ModelMigrationSchema = z.object({
  id: z.string(),
  fromModel: z.string(),
  toModel: z.string(),
  evalDeltaPct: z.string(),
  costDeltaPct: z.string(),
  steps: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })),
}) as unknown as z.ZodType<ModelMigration>;

/**
 * A p95 latency budget that starts with a number must be more than 0 ms, as
 * the AI Feature Spec page and update_spec take it (lib/ai-feature-spec/
 * latency). An update that leaves the stored budget alone goes through, so a
 * spec saved with -40 before this rule can still be edited.
 */
async function beforeAiFeatureSpecWrite(
  next: AiFeatureSpec,
  current: AiFeatureSpec | undefined
): Promise<void> {
  if (current && current.latencyBudgetMs === next.latencyBudgetMs) return;
  const problem = latencyBudgetProblem(next.latencyBudgetMs ?? "");
  if (problem) throw new Error(`invalid_latency: ${problem} Nothing was saved.`);
}

defineCrudActions<AiFeatureSpec>({
  toolId: "workspace.ai_feature_spec",
  entityName: "AI feature spec (a latencyBudgetMs starting with a number must be above 0)",
  schema: AiFeatureSpecSchema,
  selectAll: () => ws().aiFeatureSpecs ?? [],
  upsert: (x) => ws().upsertAiFeatureSpec(x),
  remove: (id) => ws().removeAiFeatureSpec(id),
  generateId: () => `aiFeatureSpec_${nanoid(8)}`,
  beforeWrite: beforeAiFeatureSpecWrite,
});

defineCrudActions<AiSafetyChecklist>({
  toolId: "workspace.ai_safety_checklist",
  entityName: "AI safety checklist",
  schema: AiSafetyChecklistSchema,
  selectAll: () => ws().aiSafetyChecklists ?? [],
  upsert: (x) => ws().upsertAiSafetyChecklist(x),
  remove: (id) => ws().removeAiSafetyChecklist(id),
  generateId: () => `aiSafetyChecklist_${nanoid(8)}`,
});

defineCrudActions<ModelMigration>({
  toolId: "workspace.model_migration",
  entityName: "model migration",
  schema: ModelMigrationSchema,
  selectAll: () => ws().modelMigrations ?? [],
  upsert: (x) => ws().upsertModelMigration(x),
  remove: (id) => ws().removeModelMigration(id),
  generateId: () => `modelMigration_${nanoid(8)}`,
});

/* ── S9 — Security & Compliance (singleton-doc tools). ThreatModel holds a
 * threats[] array under a fixed id (see SINGLETON_ID in the tool action
 * file); the nested Threat shape rides through as a typed array schema. */

const ThreatSchema = z.object({
  id: z.string(),
  service: z.string(),
  category: z.enum([
    "spoofing",
    "tampering",
    "repudiation",
    "information_disclosure",
    "denial_of_service",
    "elevation_of_privilege",
  ]),
  severity: z.number(),
  status: z.enum(["open", "mitigating", "mitigated", "accepted"]),
  mitigation: z.string().optional(),
  raisedAt: z.string(),
  mitigatedAt: z.string().optional(),
  description: z.string().optional(),
});

const ThreatModelSchema = z.object({
  id: z.string(),
  threats: z.array(ThreatSchema),
}) as unknown as z.ZodType<ThreatModel>;

defineCrudActions<ThreatModel>({
  toolId: "workspace.threat_model",
  entityName: "threat model",
  schema: ThreatModelSchema,
  selectAll: () => ws().threatModels ?? [],
  upsert: (x) => ws().upsertThreatModel(x),
  remove: (id) => ws().removeThreatModel(id),
  generateId: () => `threatModel_${nanoid(8)}`,
});

const VulnSchema = z.object({
  id: z.string(),
  cve: z.string().optional(),
  severity: z.enum(["critical", "high", "medium", "low"]),
  status: z.enum(["open", "in_progress", "resolved", "accepted"]),
  openedAt: z.string(),
  resolvedAt: z.string().optional(),
  slaTargetDays: z.number(),
  owner: z.string().optional(),
  description: z.string().optional(),
  exploited: z.boolean().optional(),
  exposed: z.boolean().optional(),
});

const VulnBurndownSchema = z.object({
  id: z.string(),
  vulns: z.array(VulnSchema),
}) as unknown as z.ZodType<VulnBurndown>;

const ComplianceControlSchema = z.object({
  id: z.string(),
  controlId: z.string(),
  framework: z.enum(["soc2", "iso27001", "hipaa", "gdpr", "custom"]),
  title: z.string(),
  owner: z.string().optional(),
  status: z.enum(["not_started", "in_progress", "implemented", "verified"]),
  evidenceLinks: z.array(z.string()),
  description: z.string().optional(),
});

const ControlMapSchema = z.object({
  id: z.string(),
  controls: z.array(ComplianceControlSchema),
}) as unknown as z.ZodType<ControlMap>;

const A11yIssueSchema = z.object({
  id: z.string(),
  component: z.string(),
  wcagCriterion: z.string(),
  severity: z.enum(["critical", "serious", "moderate", "minor"]),
  status: z.enum(["open", "in_progress", "resolved"]),
  openedAt: z.string(),
  resolvedAt: z.string().optional(),
  description: z.string().optional(),
});

const A11yTrackerSchema = z.object({
  id: z.string(),
  issues: z.array(A11yIssueSchema),
}) as unknown as z.ZodType<A11yTracker>;

defineCrudActions<VulnBurndown>({
  toolId: "workspace.vuln_burndown",
  entityName: "vulnerability burndown",
  schema: VulnBurndownSchema,
  selectAll: () => ws().vulnBurndowns ?? [],
  upsert: (x) => ws().upsertVulnBurndown(x),
  remove: (id) => ws().removeVulnBurndown(id),
  generateId: () => `vulnBurndown_${nanoid(8)}`,
});

defineCrudActions<ControlMap>({
  toolId: "workspace.control_map",
  entityName: "compliance control map",
  schema: ControlMapSchema,
  selectAll: () => ws().controlMaps ?? [],
  upsert: (x) => ws().upsertControlMap(x),
  remove: (id) => ws().removeControlMap(id),
  generateId: () => `controlMap_${nanoid(8)}`,
});

defineCrudActions<A11yTracker>({
  toolId: "workspace.a11y_tracker",
  entityName: "accessibility tracker",
  schema: A11yTrackerSchema,
  selectAll: () => ws().a11yTrackers ?? [],
  upsert: (x) => ws().upsertA11yTracker(x),
  remove: (id) => ws().removeA11yTracker(id),
  generateId: () => `a11yTracker_${nanoid(8)}`,
});

/* ── S10 — Quality Engineering (singleton-doc tools). quality-cost is a pure
 * calculator (no entity) — its compute action lives in ../tools/. */

// Each mirrors its workspace type field for field (z.object drops keys it
// doesn't know, so a field missing here is erased by every agent update).
const LayerMinutes = z.number().finite().min(0);
const TestLayerRuntimeSchema = z.object({
  unit: LayerMinutes.optional(),
  integration: LayerMinutes.optional(),
  e2e: LayerMinutes.optional(),
});
const LayerCount = z.number().int().min(0);

const TestPyramidSnapshotSchema = z.object({
  id: z.string(),
  takenOn: IsoDay.describe("The local day the counts are for (backdated; never after today)."),
  unit: LayerCount,
  integration: LayerCount,
  e2e: LayerCount,
  runtime: TestLayerRuntimeSchema.optional(),
  note: z.string().max(500).optional(),
});

const TestPyramidSchema = z
  .object({
    id: z.string(),
    unit: z.number(),
    integration: z.number(),
    e2e: z.number(),
    description: z.string().optional(),
    runtime: TestLayerRuntimeSchema.optional().describe(
      "Minutes of CI wall-clock per layer; a layer left out isn't timed."
    ),
    weighting: z
      .enum(["count", "runtime"])
      .optional()
      .describe(
        'What the shares are worked out from; "runtime" needs all three runtimes. Absent: "count".'
      ),
    snapshots: z
      .array(TestPyramidSnapshotSchema)
      .optional()
      .describe("Dated copies of the counts, oldest first."),
    updatedOn: IsoDay.optional().describe("The local day the counts were last saved."),
  })
  .superRefine((p, ctx) => {
    const r = p.runtime;
    if (
      p.weighting === "runtime" &&
      !(r && r.unit !== undefined && r.integration !== undefined && r.e2e !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["weighting"],
        message: "Weighting by runtime needs the minutes of all three layers.",
      });
    }
  }) as unknown as z.ZodType<TestPyramid>;

const FlakyTestSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    suite: z.string().optional(),
    owner: z.string().optional(),
    failureRate: z.number().describe("0..1; kept equal to failures / runs when both are set."),
    status: z.enum(["active", "quarantined", "fixed"]),
    firstSeenAt: z.string(),
    fixedAt: z.string().optional(),
    description: z.string().optional(),
    failures: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("Failed runs in the window counted; set with runs."),
    runs: z.number().int().min(1).optional().describe("Runs in that window, at least failures."),
    quarantinedAt: IsoDay.optional().describe("The local day it went into quarantine."),
    sentTo: z.array(HandoffLinkSchema).optional(),
  })
  .superRefine((t, ctx) => {
    if ((t.failures === undefined) !== (t.runs === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: [t.failures === undefined ? "failures" : "runs"],
        message: "Set failures and runs together, or neither.",
      });
    } else if (t.failures !== undefined && t.runs !== undefined && t.failures > t.runs) {
      ctx.addIssue({
        code: "custom",
        path: ["failures"],
        message: "A test can't fail more often than it ran.",
      });
    }
  });

const FlakyTestBoardSchema = z.object({
  id: z.string(),
  tests: z.array(FlakyTestSchema),
}) as unknown as z.ZodType<FlakyTestBoard>;

/** A wall-clock value ("YYYY-MM-DDTHH:MM") as minutes from day 0, for ordering; null when it isn't one. */
function wallClockOrder(value: string | undefined): number | null {
  const w = parseWallClock(value);
  return w === null ? null : (isoDayNumber(w.day) as number) * 1440 + w.minute;
}

const PrSampleSchema = z
  .object({
    id: z.string(),
    prNumber: z.string().optional(),
    author: z.string(),
    openedAt: z.string(),
    mergedAt: z.string().optional(),
    reviewerCount: z.number(),
    commentCount: z.number(),
    linesChanged: z.number(),
    description: z.string().optional(),
    firstReviewAt: z
      .string()
      .refine((v) => parseWallClock(v) !== null, 'a local time as "YYYY-MM-DDTHH:MM"')
      .optional()
      .describe(
        'When the first review landed, local wall-clock "YYYY-MM-DDTHH:MM", between openedAt and mergedAt.'
      ),
    openAsOf: z
      .string()
      .refine((v) => parseWallClock(v) !== null, 'a local time as "YYYY-MM-DDTHH:MM"')
      .optional()
      .describe(
        "Open PRs only: the local wall-clock time it was last known to be open; its wait counts up to here."
      ),
  })
  .superRefine((s, ctx) => {
    // Only a first review is checked against the other two: rows from
    // before Phase 8 may hold a merge before the open, which the page flags.
    const review = wallClockOrder(s.firstReviewAt);
    if (review === null) return;
    const opened = wallClockOrder(s.openedAt);
    const merged = wallClockOrder(s.mergedAt);
    if (opened !== null && review < opened) {
      ctx.addIssue({
        code: "custom",
        path: ["firstReviewAt"],
        message: "The first review can't come before the pull request was opened.",
      });
    }
    if (merged !== null && review > merged) {
      ctx.addIssue({
        code: "custom",
        path: ["firstReviewAt"],
        message: "The first review can't come after the pull request was merged.",
      });
    }
  });

const CodeReviewWorkingWindowSchema = z
  .object({
    start: TimeSchema,
    end: TimeSchema,
  })
  .superRefine((w, ctx) => {
    const start = parseClockTime(w.start);
    const end = parseClockTime(w.end);
    if (start !== null && end !== null && end <= start) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: "The window must end after it starts.",
      });
    }
  });

const CodeReviewLogSchema = z.object({
  id: z.string(),
  samples: z.array(PrSampleSchema),
  workingWindow: CodeReviewWorkingWindowSchema.optional().describe(
    'The working hours the review medians count, local "HH:MM"; absent: whole working days.'
  ),
}) as unknown as z.ZodType<CodeReviewLog>;

defineCrudActions<TestPyramid>({
  toolId: "workspace.test_pyramid",
  entityName: "test pyramid",
  schema: TestPyramidSchema,
  selectAll: () => ws().testPyramids ?? [],
  upsert: (x) => ws().upsertTestPyramid(x),
  remove: (id) => ws().removeTestPyramid(id),
  generateId: () => `testPyramid_${nanoid(8)}`,
});

defineCrudActions<FlakyTestBoard>({
  toolId: "workspace.flaky_test_board",
  entityName: "flaky-test board",
  schema: FlakyTestBoardSchema,
  selectAll: () => ws().flakyTestBoards ?? [],
  upsert: (x) => ws().upsertFlakyTestBoard(x),
  remove: (id) => ws().removeFlakyTestBoard(id),
  generateId: () => `flakyTestBoard_${nanoid(8)}`,
});

defineCrudActions<CodeReviewLog>({
  toolId: "workspace.code_review_log",
  entityName: "code-review log",
  schema: CodeReviewLogSchema,
  selectAll: () => ws().codeReviewLogs ?? [],
  upsert: (x) => ws().upsertCodeReviewLog(x),
  remove: (id) => ws().removeCodeReviewLog(id),
  generateId: () => `codeReviewLog_${nanoid(8)}`,
});

/* ── S7 — Engineering Excellence (singleton-doc tools). */

const DoraSampleSchema = z.object({
  id: z.string(),
  quarter: z.string(),
  // null: not measured that quarter (no band, a gap in the trend).
  deployFreqPerWeek: z.number().nullable(),
  leadTimeHours: z.number().nullable(),
  changeFailRate: z.number().nullable(),
  mttrHours: z.number().nullable(),
  reworkRate: z.number().nullable().optional(),
  description: z.string().optional(),
  source: z.enum(["manual", "derived"]).optional(),
  derivedFrom: z
    .object({
      releases: z.number(),
      rolledBack: z.number(),
      fixed: z.number().optional(),
      longestRestoreHours: z.number().optional(),
      items: z.number(),
      incidents: z.number(),
    })
    .optional(),
  updatedAt: z.string().optional(),
});

const DoraScorecardSchema = z.object({
  id: z.string(),
  samples: z.array(DoraSampleSchema),
}) as unknown as z.ZodType<DoraScorecard>;

const SloDefinitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  sliDescription: z.string(),
  target: z.number(),
  windowDays: z.number(),
  description: z.string().optional(),
});

const SloBurnSchema = z.object({
  id: z.string(),
  sloId: z.string(),
  date: z.string(),
  errorMinutes: z.number(),
});

const SloBuilderSchema = z.object({
  id: z.string(),
  slos: z.array(SloDefinitionSchema),
  burns: z.array(SloBurnSchema),
}) as unknown as z.ZodType<SloBuilder>;

const SpaceScoreSchema = z.object({
  id: z.string(),
  quarter: z.string(),
  satisfaction: z.number(),
  performance: z.number(),
  activity: z.number(),
  communication: z.number(),
  efficiency: z.number(),
  description: z.string().optional(),
});

const SpacePulseSchema = z.object({
  id: z.string(),
  scores: z.array(SpaceScoreSchema),
}) as unknown as z.ZodType<SpacePulse>;

const DevexResponseSchema = z.object({
  id: z.string(),
  respondent: z.string(),
  date: z.string(),
  flowState: z.number(),
  feedbackLoops: z.number(),
  cognitiveLoad: z.number(),
  comments: z.string().optional(),
});

const DevexSurveySchema = z.object({
  id: z.string(),
  responses: z.array(DevexResponseSchema),
}) as unknown as z.ZodType<DevexSurvey>;

const PlatformMaturitySchema = z.object({
  id: z.string(),
  dimensions: z.record(z.string(), z.number()),
  notes: z.record(z.string(), z.string()),
}) as unknown as z.ZodType<PlatformMaturity>;

defineCrudActions<DoraScorecard>({
  toolId: "workspace.dora_scorecard",
  entityName:
    'DORA scorecard (singleton id doraScorecard:current; a sample\'s quarter is "YYYY-Qn", e.g. "2026-Q3")',
  schema: DoraScorecardSchema,
  selectAll: () => ws().doraScorecards ?? [],
  upsert: (x) => ws().upsertDoraScorecard(x),
  remove: (id) => ws().removeDoraScorecard(id),
  generateId: () => `doraScorecard_${nanoid(8)}`,
  // The scorecard sorts its samples by quarter as text: a sample's quarter
  // a write sets is the exact dash form its add_sample takes.
  prepare: (next, current) =>
    unlessRefused(
      next,
      rowQuarterProblems("samples", next.samples, current?.samples, ["quarter"], {
        ok: isDashQuarter,
        example: "2026-Q3",
      })
    ),
});

defineCrudActions<SloBuilder>({
  toolId: "workspace.slo_builder",
  entityName: "SLO builder",
  schema: SloBuilderSchema,
  selectAll: () => ws().sloBuilders ?? [],
  upsert: (x) => ws().upsertSloBuilder(x),
  remove: (id) => ws().removeSloBuilder(id),
  generateId: () => `sloBuilder_${nanoid(8)}`,
});

defineCrudActions<SpacePulse>({
  toolId: "workspace.space_pulse",
  entityName: 'SPACE pulse (a score\'s quarter is "YYYY-Qn", e.g. "2026-Q3")',
  schema: SpacePulseSchema,
  selectAll: () => ws().spacePulses ?? [],
  upsert: (x) => ws().upsertSpacePulse(x),
  remove: (id) => ws().removeSpacePulse(id),
  generateId: () => `spacePulse_${nanoid(8)}`,
  // SPACE Pulse sorts its scores by quarter as text, so the latest pulse is
  // the last one: a score's quarter a write sets is the exact dash form.
  prepare: (next, current) =>
    unlessRefused(
      next,
      rowQuarterProblems("scores", next.scores, current?.scores, ["quarter"], {
        ok: isDashQuarter,
        example: "2026-Q3",
      })
    ),
});

defineCrudActions<DevexSurvey>({
  toolId: "workspace.devex_survey",
  entityName: "DevEx survey",
  schema: DevexSurveySchema,
  selectAll: () => ws().devexSurveys ?? [],
  upsert: (x) => ws().upsertDevexSurvey(x),
  remove: (id) => ws().removeDevexSurvey(id),
  generateId: () => `devexSurvey_${nanoid(8)}`,
});

defineCrudActions<PlatformMaturity>({
  toolId: "workspace.platform_maturity",
  entityName: "platform maturity assessment",
  schema: PlatformMaturitySchema,
  selectAll: () => ws().platformMaturities ?? [],
  upsert: (x) => ws().upsertPlatformMaturity(x),
  remove: (id) => ws().removePlatformMaturity(id),
  generateId: () => `platformMaturity_${nanoid(8)}`,
});

/* ── S11 — Workshops & Facilitation (singleton-doc tools). */

const CharterRuleCategorySchema = z.enum([
  "communication",
  "meetings",
  "decisions",
  "work",
  "conflict",
  "other",
]);

// Consent, check-ins and versions are listed so an update keeps them
// (z.object drops keys it doesn't know). workspace.working_agreement.create
// is among the biggest tools an AI client reads up front, so the consent
// fields carry no descriptions here: list_state's description and
// docs/MCP-AGENTS.md say what they mean. A described schema used twice is
// described twice, so CharterConsentSchema's name is described on `consent`.
const CharterConsentSchema = z.object({
  name: z.string(),
  vote: z.enum(["consent", "concern", "object"]),
  note: z.string().optional(),
  at: z.string(),
});

const CharterRuleSchema = z.object({
  id: z.string(),
  category: CharterRuleCategorySchema,
  text: z.string(),
  agreedBy: z
    .array(z.string())
    .describe("Who agreed; derived from consent (the names voting consent) once that is set."),
  description: z.string().optional(),
  stillWorking: z
    .union([z.boolean(), z.literal("partly")])
    .optional()
    .describe("The draft of the check-in in progress: true, false or 'partly'."),
  consent: z
    .array(CharterConsentSchema)
    .optional()
    .describe("Each person's answer to the rule (name: the roster spelling when on the team)."),
  // Answers given to an earlier wording (text); they don't count now.
  earlierConsent: z.object({ text: z.string(), consent: z.array(CharterConsentSchema) }).optional(),
  sourceRef: HandoffRefSchema.optional().describe("The item it was sent from (a kickoff's rule)."),
  template: z
    .object({
      id: z.enum(CHARTER_TEMPLATE_IDS),
      slot: z.string().max(CHARTER_TEMPLATE_MAX.slot),
    })
    .optional()
    .describe("The charter template that wrote it, and which of its lines."),
});

/* The Working Agreement's charter templates (P2.9), every field listed so an
 * update keeps them. Times are plain strings here: IsoTime is defined
 * further down. */

/** A weekday, 0 Sunday to 6 Saturday. */
const Weekday = z.number().int().min(0).max(6);

/** An IANA time zone Intl knows, such as "Europe/Berlin". */
const TimeZoneName = z
  .string()
  .max(TEAM_TIME_MAX.zone)
  .refine(isTimeZone, { message: 'an IANA time zone, such as "Europe/Berlin"' });

const CharterTemplatesSchema = z.object({
  urgencyLadder: z
    .object({
      levels: z
        .array(
          z.object({
            id: z.string().min(1).max(64),
            label: z.string().max(CHARTER_TEMPLATE_MAX.levelLabel),
            when: z.string().max(CHARTER_TEMPLATE_MAX.levelWhen),
            channel: z.string().max(CHARTER_TEMPLATE_MAX.levelChannel),
            replyWithin: z.string().max(CHARTER_TEMPLATE_MAX.levelReplyWithin),
          })
        )
        .min(CHARTER_TEMPLATE_MAX.levelsMin)
        .max(CHARTER_TEMPLATE_MAX.levels),
      afterHours: z.boolean(),
      appliedAt: z.string(),
    })
    .optional(),
  coreHours: z
    .object({
      start: TimeSchema,
      end: TimeSchema,
      timeZone: TimeZoneName,
      days: z.array(Weekday).max(7),
      purposes: z.array(z.enum(CORE_HOURS_PURPOSES)).min(1).max(CORE_HOURS_PURPOSES.length),
      anchorDays: z
        .array(
          z.object({
            site: z.string().max(CHARTER_TEMPLATE_MAX.site),
            days: z.array(Weekday).max(7),
          })
        )
        .max(CHARTER_TEMPLATE_MAX.anchorDays)
        .optional(),
      appliedAt: z.string(),
    })
    .optional(),
  focusTime: z
    .object({
      days: z.array(Weekday).max(7),
      start: TimeSchema,
      end: TimeSchema,
      timeZone: TimeZoneName.nullable().describe("null: each person's own clock."),
      weeklyMinHours: z
        .number()
        .min(CHARTER_TEMPLATE_MAX.weeklyMinHoursMin)
        .max(CHARTER_TEMPLATE_MAX.weeklyMinHours)
        .optional(),
      appliedAt: z.string(),
    })
    .optional(),
  aiUse: z
    .object({
      tools: z.array(z.string().max(CHARTER_TEMPLATE_MAX.aiTool)).max(CHARTER_TEMPLATE_MAX.aiTools),
      neverIn: z.array(z.enum(AI_USE_NEVER_IN)).max(AI_USE_NEVER_IN.length),
      neverInOther: z.string().max(CHARTER_TEMPLATE_MAX.aiNote).optional(),
      review: z.enum(AI_USE_REVIEW),
      customerFacing: z.boolean(),
      shareWhere: z.string().max(CHARTER_TEMPLATE_MAX.aiNote).optional(),
      appliedAt: z.string(),
    })
    .optional(),
});

const CharterMetaSchema = z.object({
  teamName: z.string().optional(),
  version: z.number(),
  publishedAt: z.string().optional(),
  description: z.string().optional(),
});

const CharterCheckInSchema = z.object({
  id: z.string(),
  date: IsoDay,
  sprintId: z.string().optional(),
  version: z.number().int().min(0).describe("The meta.version checked."),
  results: z
    .record(z.string(), z.enum(["working", "partly", "not_working"]))
    .describe("Rule id → result ('partly' counts as half); a rule left out was skipped."),
  ruleTexts: z.record(z.string(), z.string()).optional(),
  note: z.string().optional(),
});

const CharterVersionSchema = z.object({
  version: z.number().int().min(0),
  publishedAt: z.string(),
  teamName: z.string().optional(),
  description: z.string().optional(),
  rules: z.array(
    z.object({
      id: z.string(),
      category: CharterRuleCategorySchema,
      text: z.string(),
      description: z.string().optional(),
      // The rule's answers when published, as counts (of: the roster then
      // plus anyone else who answered). Absent on versions from before
      // consent was kept, as rosterSize is.
      consent: z
        .object({
          consented: z.number().int().min(0),
          concerns: z.number().int().min(0),
          objections: z.number().int().min(0),
          of: z.number().int().min(0),
        })
        .optional(),
    })
  ),
  rosterSize: z.number().int().min(0).optional(),
});

const WorkingAgreementSchema = z.object({
  id: SingletonId(WORKING_AGREEMENT_ID),
  rules: z.array(CharterRuleSchema),
  meta: CharterMetaSchema,
  checkIns: z
    .array(CharterCheckInSchema)
    .optional()
    .describe("Saved check-ins, oldest first (the latest 52 are kept)."),
  versions: z
    .array(CharterVersionSchema)
    .optional()
    .describe("Published versions, oldest first (the latest 20 are kept)."),
  templates: CharterTemplatesSchema.optional().describe(
    "The charter templates applied: an urgency ladder, core hours, focus time and AI use."
  ),
}) as unknown as z.ZodType<WorkingAgreement>;

const LsFavoriteSchema = z.object({
  id: z.string(),
  structureId: z.string(),
  ts: z.string(),
});

const LiberatingStructuresSchema = z.object({
  id: z.string(),
  favorites: z.array(LsFavoriteSchema),
}) as unknown as z.ZodType<LiberatingStructures>;

const DesignSprintTaskSchema = z.object({
  id: z.string(),
  text: z.string(),
  done: z.boolean(),
  owner: z.string().optional(),
});

const DesignSprintOutputSchema = z.object({
  id: z.string(),
  kind: z.enum([
    "long-term-goal",
    "sprint-question",
    "target",
    "sketch",
    "decision",
    "storyboard",
    "prototype",
    "finding",
    "note",
  ]),
  text: z.string(),
  url: z.string().optional(),
  signal: z.enum(["positive", "negative", "mixed"]).optional(),
  seenIn: z.number().int().min(0).max(5).optional(),
  answer: z.enum(["yes", "no", "unclear"]).optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
  createdAt: z.string().optional(),
});

const DesignSprintDaySchema = z.object({
  day: z.number(),
  dayName: z.enum(["Map", "Sketch", "Decide", "Prototype", "Test"]),
  tasks: z.array(DesignSprintTaskSchema),
  artifacts: z.array(z.string()),
  outputs: z.array(DesignSprintOutputSchema).optional(),
});

const DesignSprintPlanSchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  currentDay: z.number(),
  days: z.array(DesignSprintDaySchema),
  description: z.string().optional(),
  decider: z.string().optional(),
  facilitator: z.string().optional(),
  completedAt: z.string().optional(),
});

const DesignSprintSchema = z.object({
  id: z.string(),
  sprint: DesignSprintPlanSchema.nullable(),
}) as unknown as z.ZodType<DesignSprint>;

// The ratings stay any number here: one a write sets is judged by
// assumptionWriteProblems, so one stored legacy value can't block every
// update of the whole canvas.
const AssumptionSchema = z.object({
  id: z.string(),
  statement: z.string(),
  riskLevel: z
    .number()
    .optional()
    .describe("1–5 in whole numbers, how badly it hurts if wrong; absent = not rated."),
  evidenceLevel: z
    .number()
    .optional()
    .describe("1–5 in whole numbers, how much evidence backs it; absent = not rated."),
  testIdea: z.string().optional(),
  status: z.enum(["untested", "testing", "validated", "invalidated"]),
  description: z.string().optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
});

const RiskiestAssumptionSchema = z.object({
  id: z.string(),
  assumptions: z.array(AssumptionSchema),
}) as unknown as z.ZodType<RiskiestAssumption>;

/**
 * The canvas's write, judged on the ratings it sets: on each assumption
 * that is new, a rating given; on a stored one, a rating that differs from
 * its stored value (see "Bounds a write must meet"). Absent is not rated.
 */
function assumptionWriteProblems(
  next: RiskiestAssumption,
  current: RiskiestAssumption | undefined
): string[] {
  const stored = new Map((current?.assumptions ?? []).map((a) => [a.id, a]));
  return next.assumptions.flatMap((a) =>
    offScale5(a, stored.get(a.id), ["riskLevel", "evidenceLevel"]).map(
      (key) => `assumptions ${a.id}: ${key} is a whole number from 1 to 5, or left out (not rated).`
    )
  );
}

const WardleyComponentSchema = z.object({
  id: z.string(),
  name: z.string(),
  evolution: z.number(),
  visibility: z.number(),
  description: z.string().optional(),
});

const WardleyLinkSchema = z.object({
  id: z.string(),
  fromId: z.string(),
  toId: z.string(),
});

const WardleyMapSchema = z.object({
  id: z.string(),
  components: z.array(WardleyComponentSchema),
  links: z.array(WardleyLinkSchema),
}) as unknown as z.ZodType<WardleyMap>;

defineCrudActions<WorkingAgreement>({
  toolId: "workspace.working_agreement",
  entityName: `working agreement (singleton id ${WORKING_AGREEMENT_ID})`,
  schema: WorkingAgreementSchema,
  selectAll: () => ws().workingAgreements ?? [],
  upsert: (x) => ws().upsertWorkingAgreement(x),
  remove: (id) => ws().removeWorkingAgreement(id),
  // No generateId: the page and tool.working_agreement.* read only the
  // singleton id (a generated `workingAgreement_<nanoid>` doc was an orphan
  // nothing showed), and create must name it so it never overwrites.
});

defineCrudActions<LiberatingStructures>({
  toolId: "workspace.liberating_structures",
  entityName: "liberating-structures favorites",
  schema: LiberatingStructuresSchema,
  selectAll: () => ws().liberatingStructures ?? [],
  upsert: (x) => ws().upsertLiberatingStructures(x),
  remove: (id) => ws().removeLiberatingStructures(id),
  generateId: () => `liberatingStructures_${nanoid(8)}`,
});

defineCrudActions<DesignSprint>({
  toolId: "workspace.design_sprint",
  entityName: "design sprint",
  schema: DesignSprintSchema,
  selectAll: () => ws().designSprints ?? [],
  upsert: (x) => ws().upsertDesignSprint(x),
  remove: (id) => ws().removeDesignSprint(id),
  generateId: () => `designSprint_${nanoid(8)}`,
});

defineCrudActions<RiskiestAssumption>({
  toolId: "workspace.riskiest_assumption",
  entityName: "riskiest-assumption canvas",
  schema: RiskiestAssumptionSchema,
  selectAll: () => ws().riskiestAssumptions ?? [],
  upsert: (x) => ws().upsertRiskiestAssumption(x),
  remove: (id) => ws().removeRiskiestAssumption(id),
  generateId: () => `riskiestAssumption_${nanoid(8)}`,
  prepare: (next, current) => unlessRefused(next, assumptionWriteProblems(next, current)),
});

/**
 * A Wardley map's coordinates keep the page's rule (and tool.wardley_map's):
 * each component's evolution and visibility from 0 to 1. A write is judged
 * only on the components it adds and the coordinates it changes, so a map
 * stored with an older value can still be edited; one that sets a bad value
 * is refused with the page's message and nothing is saved.
 */
function checkedWardleyWrite(next: WardleyMap, current: WardleyMap | undefined): WardleyMap {
  const stored = new Map((current?.components ?? []).map((c) => [c.id, c]));
  const problems = next.components.flatMap((c) =>
    (["evolution", "visibility"] as const).flatMap((axis) => {
      const before = stored.get(c.id);
      if (before && Object.is(before[axis], c[axis])) return [];
      const problem = metricProblem("fraction", c[axis]);
      return problem ? [`components ${c.id} ${axis}: ${problem}`] : [];
    })
  );
  if (problems.length > 0) {
    throw new Error(`invalid_metric: ${problems.join("; ")} Nothing was saved.`);
  }
  return next;
}

defineCrudActions<WardleyMap>({
  toolId: "workspace.wardley_map",
  entityName: "Wardley map (each component's evolution and visibility from 0 to 1)",
  schema: WardleyMapSchema,
  selectAll: () => ws().wardleyMaps ?? [],
  upsert: (x) => ws().upsertWardleyMap(x),
  remove: (id) => ws().removeWardleyMap(id),
  generateId: () => `wardleyMap_${nanoid(8)}`,
  prepare: checkedWardleyWrite,
});

/* ── S5 — Portfolio & Discovery (singleton-doc tools; each wraps a flat array). */

const EpicSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  // Any string here, as stored epics may hold one: the CRUD's prepare
  // judges a quarter a write sets.
  startQuarter: z
    .string()
    .describe('A quarter, such as "2026 Q3"; a write that sets it must be exactly one quarter.'),
  endQuarter: z
    .string()
    .describe('A quarter, such as "2026 Q4"; a write that sets it must be exactly one quarter.'),
  progress: z.number(),
  owner: z.string().optional(),
  color: z.string().optional(),
  horizon: z
    .enum(EPIC_HORIZONS)
    .optional()
    .describe(
      "Its place on the Now, Next, Later board, set by hand; absent: read from its quarters."
    ),
  sourceRef: HandoffRefSchema.optional().describe(
    "The item it was sent from (an impact map's deliverable, a strategy tree's initiative)."
  ),
});

const EpicRoadmapSchema = z.object({
  id: z.string(),
  epics: z.array(EpicSchema),
}) as unknown as z.ZodType<EpicRoadmap>;

const HypothesisSchema = z.object({
  id: z.string(),
  description: z.string().optional(),
  believe: z.string(),
  willDo: z.string(),
  toLearn: z.string(),
  successMetric: z.string(),
  experiment: z.string().optional(),
  outcome: z.string().optional(),
  status: z.enum(["drafted", "running", "validated", "invalidated", "inconclusive"]),
  raisedAt: z.string(),
  resolvedAt: z.string().optional(),
  sourceRef: HandoffRefSchema.optional(),
  target: z
    .object({
      direction: z.enum(["increase", "decrease"]),
      value: z.number().finite(),
      unit: z.string().max(40).optional(),
      baseline: z.number().finite().optional(),
    })
    .optional()
    .describe("Success is at least (increase) or at most (decrease) value."),
  actual: z.number().finite().optional().describe("The measured result, in target.unit."),
  // Value checks (P2.5). Plain strings for the ids and times: the Phase 43
  // helpers are defined further down.
  measuredBy: z
    .object({
      kind: z.enum(MEASURED_BY_KINDS),
      metricId: z.string().max(TOOL_TEXT_MAX.short).optional(),
      okrId: z.string().max(TOOL_TEXT_MAX.short).optional(),
      keyResultId: z.string().max(TOOL_TEXT_MAX.short).optional(),
      note: z.string().max(TOOL_TEXT_MAX.short).optional(),
    })
    .refine(
      (m) =>
        m.kind === "metric"
          ? Boolean(m.metricId)
          : m.kind === "key-result"
            ? Boolean(m.okrId && m.keyResultId)
            : Boolean(m.note?.trim()),
      { message: "metric needs metricId, key-result needs okrId and keyResultId, words a note" }
    )
    .optional()
    .describe(
      "How it is measured: a product metric (metricId), a key result (okrId and keyResultId) or in words (note)."
    ),
  shipped: z
    .object({
      kind: z.enum(SHIPPED_KINDS),
      id: z.string().min(1).max(TOOL_TEXT_MAX.short),
      title: z.string().max(TOOL_TEXT_MAX.short),
      doneAt: z.string(),
    })
    .optional()
    .describe("The shipped story or epic it checks: set, it is a value check."),
  checkOn: IsoDay.optional().describe("The day to read the result."),
});

const HypothesisTrackerSchema = z.object({
  id: z.string(),
  hypotheses: z.array(HypothesisSchema),
}) as unknown as z.ZodType<HypothesisTracker>;

const InterviewQuoteSchema = z.object({
  id: z.string(),
  text: z.string(),
  tags: z.array(z.string()),
  sentTo: z.array(HandoffLinkSchema).optional(),
});

const InterviewSchema = z.object({
  id: z.string(),
  date: z.string(),
  participant: z.string(),
  context: z.string().optional(),
  quotes: z.array(InterviewQuoteSchema),
});

const UserInterviewLogSchema = z.object({
  id: z.string(),
  interviews: z.array(InterviewSchema),
}) as unknown as z.ZodType<UserInterviewLog>;

const PsychSafetyResponseSchema = z.object({
  id: z.string(),
  ts: z.string(),
  scores: z.record(z.string(), z.number()),
  respondent: z.string().optional(),
  description: z.string().optional(),
});

// A count of people: a whole number, never negative.
const PeopleCount = z.number().int().min(0);

// How many answered 1..5 to one question, raw (not reversed).
const PsychSafetyCountsSchema = z.tuple([
  PeopleCount,
  PeopleCount,
  PeopleCount,
  PeopleCount,
  PeopleCount,
]);

const PsychSafetyRoundSchema = z.object({
  id: z.string(),
  name: z.string(),
  date: IsoDay,
  sprintId: z.string().optional(),
  source: z.enum(["room", "facilitator", "legacy"]),
  responses: PeopleCount.describe("How many people answered."),
  counts: z
    .object({
      q1: PsychSafetyCountsSchema,
      q2: PsychSafetyCountsSchema,
      q3: PsychSafetyCountsSchema,
      q4: PsychSafetyCountsSchema,
      q5: PsychSafetyCountsSchema,
      q6: PsychSafetyCountsSchema,
      q7: PsychSafetyCountsSchema,
    })
    .describe("Per question, how many answered 1, 2, 3, 4 and 5 (raw, not reversed)."),
  createdAt: z.string(),
  sentTo: z.array(HandoffLinkSchema).optional(),
});

const PsychSafetyLogSchema = z.object({
  id: z.string(),
  responses: z
    .array(PsychSafetyResponseSchema)
    .describe(
      "The answer sheets the tool kept one by one before rounds, each one person's answers. They are read as one legacy round and stay until the team deletes that round."
    ),
  rounds: z
    .array(PsychSafetyRoundSchema)
    .optional()
    .describe("Survey rounds as counts per question, oldest first."),
}) as unknown as z.ZodType<PsychSafetyLog>;

// A maturity level: a whole number 1-5.
const MaturityScore = z.number().int().min(1).max(5);

const MaturityAssessmentSchema = z.object({
  id: SingletonId(MATURITY_ID),
  scores: z
    .record(z.string(), MaturityScore)
    .describe(
      "The draft being scored: dimensionId -> level 1-5; a missing dimension is not scored."
    ),
  targetLevel: z.number(),
  history: z
    .array(
      z.object({
        id: z.string(),
        assessedAt: IsoDay,
        scores: z.record(z.string(), MaturityScore),
        targetLevel: MaturityScore.optional(),
        note: z.string().optional(),
      })
    )
    .optional()
    .describe("Saved assessments, oldest first. The latest one sets the workspace maturity level."),
}) as unknown as z.ZodType<MaturityAssessment>;

const HealthVotesSchema = z.object({
  green: PeopleCount,
  yellow: PeopleCount,
  red: PeopleCount,
});

const HealthDimensionScoreSchema = z.object({
  light: z.string(),
  // Optional at parse: it is stamped at save from the previous check.
  trend: z.string().optional().describe("Derived at save from the previous saved check."),
  votes: HealthVotesSchema.optional().describe("The vote counts the light came from."),
  note: z.string().max(500).optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
});

const HealthCheckSourceSchema = z.enum(["room", "facilitator"]);

const HealthCheckSnapshotSchema = z.object({
  sprintName: z.string(),
  scores: z.record(z.string(), HealthDimensionScoreSchema),
  sprintId: z.string().optional(),
  date: IsoDay.optional().describe("The day to save it under (backdated); absent: today."),
  rated: z
    .array(z.string())
    .optional()
    .describe("Dimension keys rated in this draft (built-in names and custom ids)."),
  customScores: z.record(z.string(), HealthDimensionScoreSchema).optional(),
  source: HealthCheckSourceSchema.optional(),
  responses: PeopleCount.optional(),
});

const HealthCheckSchema = z.object({
  id: z.string(),
  current: HealthCheckSnapshotSchema,
  history: z.array(
    z.object({
      id: z.string(),
      sprintName: z.string(),
      date: z.string(),
      scores: z.record(z.string(), HealthDimensionScoreSchema),
      sprintId: z.string().optional(),
      customScores: z.record(z.string(), HealthDimensionScoreSchema).optional(),
      source: HealthCheckSourceSchema.optional(),
      responses: PeopleCount.optional(),
    })
  ),
  customDimensions: z
    .array(
      z.object({
        id: z.string().describe('"custom-<id>": the key its lights use in customScores.'),
        name: z.string(),
        description: z.string().optional(),
        archived: z.boolean().optional(),
      })
    )
    .optional(),
}) as unknown as z.ZodType<HealthCheck>;

const SkillsMatrixEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
});

const SkillTargetLevelSchema = z.union([z.literal(2), z.literal(3), z.literal(4)]);

const SkillsMatrixSkillSchema = SkillsMatrixEntrySchema.extend({
  targetPeople: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("People needed at targetLevel or above; unset = no target."),
  targetLevel: SkillTargetLevelSchema.optional().describe("Default 2."),
});

const SkillsTrainingPairSchema = z.object({
  id: z.string(),
  skillId: z.string(),
  learnerId: z.string(),
  mentorId: z.string().optional().describe("Unset = outside help."),
  formerLearnerName: z.string().optional(),
  formerMentorName: z.string().optional(),
  toLevel: SkillTargetLevelSchema,
  createdAt: z.string(),
  due: z.string().optional(),
  doneAt: z.string().optional(),
});

const SkillsMatrixSchema = z.object({
  id: SingletonId(SKILLS_MATRIX_ID),
  members: z.array(SkillsMatrixEntrySchema),
  skills: z.array(SkillsMatrixSkillSchema),
  grid: z
    .record(z.string(), z.record(z.string(), z.number().int().min(0).max(4)))
    .describe("skillId -> column id -> level 0-4. A missing key is Not rated."),
  version: z
    .literal(2)
    .optional()
    .describe("2 once a 0 means rated None; on older docs a 0 reads as Not rated."),
  training: z.array(SkillsTrainingPairSchema).optional(),
}) as unknown as z.ZodType<SkillsMatrix>;

/* ── Phase 6 — Team & people singletons (DoD, RACI, ADKAR). */

const DodCriterionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  category: z.enum(["code", "testing", "docs", "performance", "security", "other"]),
  required: z.boolean().describe("A story meets the DoD when every required criterion is ticked."),
  since: z.iso
    .datetime({ offset: true })
    .optional()
    .describe(
      "When it became required. Leave it out: it is stamped. A closed sprint's stories aren't held to a criterion that became required after they were done."
    ),
  done: z
    .boolean()
    .optional()
    .describe("Deprecated team-level tick; read only for a release with no linked stories."),
});

const DefinitionOfDoneSchema = z.object({
  id: SingletonId(DOD_DOC_ID),
  items: z.array(DodCriterionSchema),
  history: z
    .array(
      z.object({
        sprintName: z.string(),
        totalRequired: z.number(),
        completed: z.number(),
        ts: z.string(),
      })
    )
    .describe("Pre-Phase-6 sprint snapshots, read-only."),
}) as unknown as z.ZodType<DefinitionOfDone>;

const RaciMatrixSchema = z.object({
  id: SingletonId(RACI_ID),
  roles: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().optional(),
      memberId: z
        .string()
        .optional()
        .describe("TeamMember.id when the column is one roster person; absent for a group role."),
    })
  ),
  activities: z.array(
    z.object({ id: z.string(), name: z.string(), description: z.string().optional() })
  ),
  cells: z
    .record(z.string(), z.record(z.string(), z.array(z.enum(["R", "A", "C", "I"]))))
    .describe(
      "Activity id → role id → letters: [], [R], [A], [A, R], [C] or [I]. A missing cell is empty."
    ),
}) as unknown as z.ZodType<RaciMatrix>;

const AdkarElementSchema = z.enum(ADKAR_ELEMENTS);
const AdkarScoreSchema = z.number().int().min(1).max(5);

// ADKAR's lenses (the tools plan's phase 3, P3.10): Kotter's steps, Lean
// Change and the change curve. Every field is optional, so older documents
// parse as they are. IsoTime, Filled and fitsRow are defined further down
// (the Phase 42 and 43 blocks), so these use IsoDay and plain strings.
const AdkarItemId = z.string().min(1).max(64);

const AdkarKotterStepSchema = z.object({
  status: z.enum(KOTTER_STATUSES).describe("not-yet, partly or done."),
  note: z.string().max(ADKAR_ADD_MAX.note).optional(),
  on: IsoDay.optional().describe("The day it was last checked."),
});

const AdkarLeanChangeSchema = z.object({
  insights: z
    .array(
      z.object({
        id: AdkarItemId,
        text: z.string().max(ADKAR_ADD_MAX.insight),
        on: IsoDay.optional(),
      })
    )
    .max(ADKAR_ADD_MAX.insights)
    .describe("What was learned about how the change lands."),
  options: z
    .array(
      z.object({
        id: AdkarItemId,
        text: z.string().max(ADKAR_ADD_MAX.line),
        value: AdkarScoreSchema.optional().describe("Its value, 1–5."),
        cost: AdkarScoreSchema.optional().describe("Its cost, 1–5."),
      })
    )
    .max(ADKAR_ADD_MAX.options)
    .describe("Ways the change could go."),
  experiments: z
    .array(
      z.object({
        id: AdkarItemId,
        text: z.string().max(ADKAR_ADD_MAX.line),
        optionId: AdkarItemId.optional().describe("The option it tries."),
        expect: z.string().max(ADKAR_ADD_MAX.line).optional().describe("What we expect."),
        stage: z.enum(LEAN_CHANGE_STAGES).describe("prepare, introduce, review or done."),
        startedOn: IsoDay.optional(),
        reviewOn: IsoDay.optional().describe("The day to look back on it."),
        learned: z.string().max(ADKAR_ADD_MAX.note).optional(),
        decision: z.enum(LEAN_CHANGE_DECISIONS).optional().describe("keep, adapt or drop."),
      })
    )
    .max(ADKAR_ADD_MAX.experiments)
    .describe("Small experiments to try the change."),
});

const ChangeCurveReadingSchema = z.object({
  id: AdkarItemId,
  stage: z.enum(CHANGE_CURVE_STAGES),
  on: IsoDay,
  source: z.enum(["typed", "room"]),
  counts: z
    .array(z.number().int().min(0))
    .length(CHANGE_CURVE_STAGES.length)
    .optional()
    .describe("A room's counts, one per stage, surprised first."),
  answers: z.number().int().min(0).optional(),
});

const AdkarInitiativeSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string().optional(),
  startDate: IsoDay,
  description: z.string().optional(),
  currentStage: AdkarElementSchema,
  stagesCompleted: z
    .array(AdkarElementSchema)
    .optional()
    .describe("Legacy; derived from currentStage."),
  stageHistory: z
    .array(z.object({ stage: AdkarElementSchema, enteredAt: IsoDay }))
    .describe("Oldest first; entry 0 is { awareness, startDate }."),
  groups: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        scores: z
          .partialRecord(AdkarElementSchema, AdkarScoreSchema)
          .describe("Element → score 1-5; a missing element is not scored."),
        assessedAt: IsoDay.optional(),
        note: z.string().optional(),
        curve: z
          .array(ChangeCurveReadingSchema)
          .max(ADKAR_ADD_MAX.curve)
          .optional()
          .describe("Where the group is on the change curve, oldest first."),
      })
    )
    .optional(),
  kotter: z
    .partialRecord(z.enum(KOTTER_STEPS), AdkarKotterStepSchema)
    .optional()
    .describe("Its check against Kotter's 8 steps, by step; a missing step is not checked yet."),
  leanChange: AdkarLeanChangeSchema.optional(),
});

const AdkarDocSchema = z
  .object({
    id: SingletonId(ADKAR_DOC_ID),
    initiatives: z.array(AdkarInitiativeSchema),
  })
  // fitsRow's check, written out: it is defined further down.
  .refine((d) => new TextEncoder().encode(JSON.stringify(d)).length <= ENTITY_ROW_MAX_BYTES, {
    message:
      "This ADKAR document is too big to save. Shorten or remove some lines. Nothing was saved.",
  }) as unknown as z.ZodType<AdkarDoc>;

const PokerEstimationLogSchema = z.object({
  id: z.string(),
  estimates: z.array(
    z.object({
      id: z.string(),
      storyTitle: z.string(),
      finalEstimate: z.string(),
      scaleType: z.string(),
      votes: z.array(z.string()).optional(),
      decidedAt: z.string(),
      sourceRef: HandoffRefSchema.optional(),
      sessionStoryId: z.string().optional(),
    })
  ),
  queue: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string().optional(),
        sourceRef: HandoffRefSchema,
        queuedAt: z.string(),
        sessionStoryId: z.string().optional(),
      })
    )
    .optional(),
}) as unknown as z.ZodType<PokerEstimationLog>;

const TreeNodeSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["outcome", "opportunity", "solution", "experiment"]),
    text: z.string(),
    parentId: z.string().nullable(),
    evidence: z.string().optional(),
    description: z.string().optional(),
    target: z
      .boolean()
      .optional()
      .describe(
        "The opportunity pursued under its outcome: opportunities only, one per outcome (a write leaving two under one is refused; tool.opportunity_tree.set_target clears the others)."
      ),
    sentTo: z.array(HandoffLinkSchema).optional(),
    sourceRef: HandoffRefSchema.optional(),
  })
  .superRefine((n, ctx) => {
    if (n.target === true && n.kind !== "opportunity") {
      ctx.addIssue({
        code: "custom",
        path: ["target"],
        message: "Only an opportunity can be its outcome's target.",
      });
    }
  });

const OpportunityTreeSchema = z.object({
  id: z.string(),
  nodes: z.array(TreeNodeSchema),
}) as unknown as z.ZodType<OpportunityTree>;

/**
 * A tree's write, judged on its targets: at most one target opportunity per
 * outcome (lib/opportunity-tree targetClashes), as the page's toggle and
 * tool.opportunity_tree.set_target keep it. No verb moves a node, so a
 * re-parent goes through this update with the whole nodes list, and could
 * otherwise put a target under an outcome that has one.
 */
function treeTargetProblems(next: OpportunityTree): string[] {
  return targetClashes(next.nodes ?? []).map(
    (c) =>
      `nodes: one target opportunity per outcome, and ${c.outcomeId === null ? "the opportunities under no outcome hold" : `outcome ${c.outcomeId} holds`} ${c.ids.length} (${c.ids.join(", ")}); clear all but one, or set it with tool.opportunity_tree.set_target.`
  );
}

// S8 — Incidents & Reliability
const RunbookSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string().optional(),
  lastReviewedAt: z.string().optional(),
  // Absent until scored: a new runbook isn't a 3 / 3 / untested rating.
  freshness: z.number().int().min(1).max(5).optional(),
  freshnessSetAt: z
    .string()
    .optional()
    .describe(
      "The day (YYYY-MM-DD) freshness was set by hand; it ages from it, else from lastReviewedAt."
    ),
  completeness: z.number().int().min(1).max(5).optional(),
  testedRecently: z.boolean().optional(),
  description: z.string().optional(),
});

const RunbookScorerSchema = z.object({
  id: z.string(),
  runbooks: z.array(RunbookSchema),
}) as unknown as z.ZodType<RunbookScorer>;

const ReleasePlansSchema = z
  .array(z.object({ date: z.string(), on: z.string().optional() }))
  .optional()
  .describe("The days it was planned for, first to last, each with the day it was set.");
const ReleaseFixesSchema = z
  .string()
  .optional()
  .describe("The id of the earlier release this one is an unplanned fix for (a hotfix).");

const ReleaseGateDefSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  auto: z.enum(["flags", "dod"]).optional(),
  archived: z.boolean().optional(),
});

const ReleaseShipSchema = z.object({
  shippedDate: z.string(),
  plannedDate: z.string().optional(),
  plans: ReleasePlansSchema,
  fixes: ReleaseFixesSchema,
  rolledBackAt: z.string().optional(),
  gateSnapshot: z.array(ReleaseGateDefSchema).optional(),
  gateIds: z.array(z.string()).optional(),
  gates: z.record(z.string(), z.boolean()).optional(),
  gatesOpenAtShip: z.number().optional(),
  // IsoTime is defined further down; this is the same check.
  reopenedAt: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("When the release was reopened after this ship (ISO time)."),
});

const ReleaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  plannedDate: z.string(),
  status: z.enum(["planning", "shipped", "rolled_back"]),
  shippedDate: z.string().optional(),
  gates: z.record(z.string(), z.boolean()),
  gatesOpenAtShip: z.number().optional(),
  description: z.string().optional(),
  gateSnapshot: z.array(ReleaseGateDefSchema).optional(),
  gateIds: z.array(z.string()).optional().describe("Gates that applied, frozen at ship."),
  rolledBackAt: z.string().optional(),
  previousShips: z.array(ReleaseShipSchema).optional(),
  plans: ReleasePlansSchema,
  fixes: ReleaseFixesSchema,
  storyIds: z.array(z.string()).optional(),
  releaseNotes: z
    .object({
      audience: z.enum(["customers", "team"]),
      text: z.string().max(TOOL_TEXT_MAX.releaseNotes),
      updatedAt: z.string(),
    })
    .optional()
    .describe("Its release notes, for customers or for the team."),
});

const ReleaseReadinessSchema = z.object({
  id: z.string(),
  releases: z.array(ReleaseSchema),
  gates: z.array(ReleaseGateDefSchema).optional(),
}) as unknown as z.ZodType<ReleaseReadiness>;

const OncallShiftSchema = z.object({
  id: z.string(),
  person: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  description: z.string().optional(),
});

const OncallPageSchema = z.object({
  id: z.string(),
  shiftId: z.string(),
  ts: z.string(),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  description: z.string().optional(),
});

const OncallRosterSchema = z.object({
  id: z.string(),
  shifts: z.array(OncallShiftSchema),
  pages: z.array(OncallPageSchema),
  expectedPagesPerWeek: z.number().optional(),
}) as unknown as z.ZodType<OncallRoster>;

const IncidentTimelineEntrySchema = z.object({
  id: z.string(),
  ts: z.string(),
  author: z.string(),
  text: z.string(),
});

const IncidentSchema = z.object({
  id: z.string(),
  title: z.string(),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  status: z.enum(["active", "mitigated", "resolved"]),
  openedAt: z.string(),
  mitigatedAt: z.string().optional(),
  resolvedAt: z.string().optional(),
  commander: z.string().optional(),
  scribe: z.string().optional(),
  description: z.string().optional(),
  timeline: z.array(IncidentTimelineEntrySchema),
});

const IncidentCommanderSchema = z.object({
  id: z.string(),
  incidents: z.array(IncidentSchema),
}) as unknown as z.ZodType<IncidentCommander>;

const PostMortemActionSchema = z.object({
  id: z.string(),
  text: z.string(),
  owner: z.string().optional(),
  dueDate: z.string().optional(),
  status: z.enum(["open", "in_progress", "done"]),
});

const PostMortemSchema = z.object({
  id: z.string(),
  title: z.string(),
  incidentDate: z.string(),
  status: z.enum(["draft", "review", "published"]),
  summary: z.string().optional(),
  contributingFactors: z.array(z.string()),
  timeline: z.array(IncidentTimelineEntrySchema),
  actions: z.array(PostMortemActionSchema),
  description: z.string().optional(),
  createdAt: z.string().optional(),
  publishedAt: z.string().optional(),
});

const PostMortemLogSchema = z.object({
  id: z.string(),
  postmortems: z.array(PostMortemSchema),
}) as unknown as z.ZodType<PostMortemLog>;

defineCrudActions<EpicRoadmap>({
  toolId: "workspace.epic_roadmap",
  entityName: "epic roadmap",
  schema: EpicRoadmapSchema,
  selectAll: () => ws().epicRoadmaps ?? [],
  upsert: (x) => ws().upsertEpicRoadmap(x),
  remove: (id) => ws().removeEpicRoadmap(id),
  generateId: () => `epicRoadmap_${nanoid(8)}`,
  // An epic's start or end quarter a write sets is exactly one quarter.
  prepare: (next, current) =>
    unlessRefused(
      next,
      rowQuarterProblems("epics", next.epics, current?.epics, ["startQuarter", "endQuarter"], {
        ok: isQuarterText,
        example: "2026 Q3",
      })
    ),
});

defineCrudActions<HypothesisTracker>({
  toolId: "workspace.hypothesis_tracker",
  entityName: "hypothesis tracker",
  schema: HypothesisTrackerSchema,
  selectAll: () => ws().hypothesisTrackers ?? [],
  upsert: (x) => ws().upsertHypothesisTracker(x),
  remove: (id) => ws().removeHypothesisTracker(id),
  generateId: () => `hypothesisTracker_${nanoid(8)}`,
});

defineCrudActions<UserInterviewLog>({
  toolId: "workspace.user_interview_log",
  entityName: "user-interview log",
  schema: UserInterviewLogSchema,
  selectAll: () => ws().userInterviewLogs ?? [],
  upsert: (x) => ws().upsertUserInterviewLog(x),
  remove: (id) => ws().removeUserInterviewLog(id),
  generateId: () => `userInterviewLog_${nanoid(8)}`,
  // A patch that gives an interview a new participant renames it as the
  // page does: the old name goes where the new one stands in that
  // interview's context and quotes and in the tags that hold it, in any
  // interview, so no anonymised export meets it again (E01). To keep the
  // text or the tags as typed, and to see which tags change, an agent uses
  // tool.user_interviews.update_interview (replaceMentions, renameTags).
  updateNote:
    "An interview given a new participant also gets the old name replaced with the new one in its context and quotes and in the tags that hold it, in every interview (an ordinary word that is also the name too). To keep either as typed, or to see which tags changed, use tool.user_interviews.update_interview.",
  prepare: (next, current) =>
    current
      ? {
          ...next,
          interviews: renameChangedParticipants(next.interviews ?? [], current.interviews ?? []),
        }
      : next,
});

defineCrudActions<PsychSafetyLog>({
  toolId: "workspace.psych_safety_log",
  entityName: "psych-safety log",
  schema: PsychSafetyLogSchema,
  selectAll: () => ws().psychSafetyLogs ?? [],
  upsert: (x) => ws().upsertPsychSafetyLog(x),
  remove: (id) => ws().removePsychSafetyLog(id),
  generateId: () => `psychSafetyLog_${nanoid(8)}`,
  // kindFromToolId("workspace.psych_safety_log") → "workspace:psychSafetyLog",
  // but the browser sync engine registers this collection — and the
  // tool.psych_safety.* verbs write — under "workspace:psychSafety"
  // (registerCollection("psychSafety", ...) in workspace-store.ts). Without
  // this override the MCP CRUD writes/reads an orphaned kind the app never
  // syncs, so create/update/delete vanish and list always returns [].
  serverKind: "workspace:psychSafety",
});

// The page and tool.maturity.* read only MATURITY_ID, so there is no
// generateId (see SingletonId): a minted `maturityAssessment_<nanoid>` doc
// was an orphan no page showed, and create must name the id so it never
// overwrites.
defineCrudActions<MaturityAssessment>({
  toolId: "workspace.maturity_assessment",
  entityName: `maturity assessment (singleton id ${MATURITY_ID})`,
  schema: MaturityAssessmentSchema,
  selectAll: () => ws().maturityAssessments ?? [],
  upsert: (x) => ws().upsertMaturityAssessment(x),
  remove: (id) => ws().removeMaturityAssessment(id),
});

defineCrudActions<HealthCheck>({
  toolId: "workspace.health_check",
  entityName: "health check",
  schema: HealthCheckSchema,
  selectAll: () => ws().healthChecks ?? [],
  upsert: (x) => ws().upsertHealthCheck(x),
  remove: (id) => ws().removeHealthCheck(id),
  generateId: () => `healthCheck_${nanoid(8)}`,
});

// Like the maturity assessment: the page and tool.skills_matrix.* read only
// SKILLS_MATRIX_ID, so create needs it and there is no generateId.
defineCrudActions<SkillsMatrix>({
  toolId: "workspace.skills_matrix",
  entityName: `skills matrix (singleton id ${SKILLS_MATRIX_ID})`,
  schema: SkillsMatrixSchema,
  selectAll: () => ws().skillsMatrices ?? [],
  upsert: (x) => ws().upsertSkillsMatrix(x),
  remove: (id) => ws().removeSkillsMatrix(id),
});

// Phase 6 singletons: each tool reads only its fixed id, so the schema's id is
// that literal and there is no generateId (see SingletonId): create needs the
// id and refuses when the document exists. The toolId suffixes camelCase to
// the kinds the browser registers (DOD_KIND, RACI_KIND, ADKAR_KIND), so no
// serverKind override is needed.
defineCrudActions<DefinitionOfDone>({
  toolId: "workspace.definition_of_done",
  entityName: `Definition of Done (singleton id ${DOD_DOC_ID})`,
  schema: DefinitionOfDoneSchema,
  selectAll: () => ws().definitionsOfDone ?? [],
  upsert: (x) => ws().upsertDefinitionOfDone(x),
  remove: (id) => ws().removeDefinitionOfDone(id),
  prepare: (next, current) => withSince(next, current, new Date().toISOString()),
});

defineCrudActions<RaciMatrix>({
  toolId: "workspace.raci_matrix",
  entityName: `RACI matrix (singleton id ${RACI_ID})`,
  schema: RaciMatrixSchema,
  selectAll: () => ws().raciMatrices ?? [],
  upsert: (x) => ws().upsertRaciMatrix(x),
  remove: (id) => ws().removeRaciMatrix(id),
});

defineCrudActions<AdkarDoc>({
  toolId: "workspace.adkar_doc",
  entityName: `ADKAR initiatives document (singleton id ${ADKAR_DOC_ID})`,
  schema: AdkarDocSchema,
  selectAll: () => ws().adkarDocs ?? [],
  upsert: (x) => ws().upsertAdkarDoc(x),
  remove: (id) => ws().removeAdkarDoc(id),
});

defineCrudActions<PokerEstimationLog>({
  toolId: "workspace.poker_estimation_log",
  entityName: "poker estimation log",
  schema: PokerEstimationLogSchema,
  selectAll: () => ws().pokerEstimationLogs ?? [],
  upsert: (x) => ws().upsertPokerEstimationLog(x),
  remove: (id) => ws().removePokerEstimationLog(id),
  generateId: () => `pokerEstimationLog_${nanoid(8)}`,
});

defineCrudActions<OpportunityTree>({
  toolId: "workspace.opportunity_tree",
  entityName: "opportunity solution tree",
  schema: OpportunityTreeSchema,
  selectAll: () => ws().opportunityTrees ?? [],
  upsert: (x) => ws().upsertOpportunityTree(x),
  remove: (id) => ws().removeOpportunityTree(id),
  generateId: () => `opportunityTree_${nanoid(8)}`,
  prepare: (next) => unlessRefused(next, treeTargetProblems(next)),
});

defineCrudActions<RunbookScorer>({
  toolId: "workspace.runbook_scorer",
  entityName: "runbook scorecard",
  schema: RunbookScorerSchema,
  selectAll: () => ws().runbookScorers ?? [],
  upsert: (x) => ws().upsertRunbookScorer(x),
  remove: (id) => ws().removeRunbookScorer(id),
  generateId: () => `runbookScorer_${nanoid(8)}`,
});

defineCrudActions<ReleaseReadiness>({
  toolId: "workspace.release_readiness",
  entityName: "release readiness board",
  schema: ReleaseReadinessSchema,
  selectAll: () => ws().releaseReadinesses ?? [],
  upsert: (x) => ws().upsertReleaseReadiness(x),
  remove: (id) => ws().removeReleaseReadiness(id),
  generateId: () => `releaseReadiness_${nanoid(8)}`,
});

defineCrudActions<OncallRoster>({
  toolId: "workspace.oncall_roster",
  entityName: "on-call roster",
  schema: OncallRosterSchema,
  selectAll: () => ws().oncallRosters ?? [],
  upsert: (x) => ws().upsertOncallRoster(x),
  remove: (id) => ws().removeOncallRoster(id),
  generateId: () => `oncallRoster_${nanoid(8)}`,
});

defineCrudActions<IncidentCommander>({
  toolId: "workspace.incident_commander",
  entityName: "incident board",
  schema: IncidentCommanderSchema,
  selectAll: () => ws().incidentCommanders ?? [],
  upsert: (x) => ws().upsertIncidentCommander(x),
  remove: (id) => ws().removeIncidentCommander(id),
  generateId: () => `incidentCommander_${nanoid(8)}`,
});

defineCrudActions<PostMortemLog>({
  toolId: "workspace.post_mortem",
  entityName: "post-mortem log",
  schema: PostMortemLogSchema,
  selectAll: () => ws().postMortemLogs ?? [],
  upsert: (x) => ws().upsertPostMortemLog(x),
  remove: (id) => ws().removePostMortemLog(id),
  generateId: () => `postMortemLog_${nanoid(8)}`,
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 20 — Prioritization
 * ────────────────────────────────────────────────────────────────── */

const PrioritizationItemSchema = z.object({
  id: z.string(),
  framework: z.enum([
    "rice",
    "ice",
    "moscow",
    "kano",
    "wsjf",
    "cost-of-delay",
    "value-effort",
    "buy-feature",
    "hundred-dollar",
    "eisenhower",
    "walking-skeleton",
  ]),
  title: z.string(),
  description: z.string().optional(),
  score: z.number().optional(),
  fields: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  status: z.enum(["open", "scored", "decided", "shipped", "dropped"]).optional(),
  updatedAt: z.string(),
  backlogItemId: z.string().optional(),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where this row was sent (a funded Buy-a-Feature feature: a backlog story)."),
}) as unknown as z.ZodType<PrioritizationItem>;

defineCrudActions<PrioritizationItem>({
  toolId: "workspace.prioritization",
  entityName: "prioritization item",
  schema: PrioritizationItemSchema,
  selectAll: () => ws().prioritizations ?? [],
  upsert: (x) => ws().upsertPrioritization(x),
  remove: (id) => ws().removePrioritization(id),
  generateId: () => `prio_${nanoid(8)}`,
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 7 — Prioritize & decide: group allocation rounds and the
 * Buy-a-Feature game
 * ────────────────────────────────────────────────────────────────── */

// Whole units of play money: the vote-room kit's allocation budget bounds.
const AllocationBudget = z.number().int().min(10).max(9_999);
const AllocationUnit = z.string().max(4);

/**
 * The record rules the vote-room kit applies before it saves a round, so an
 * agent's create or update can't store what no room would: it was revealed
 * (ballots ≥ minN), each item's bands cover every ballot once on the round's
 * band edges, nobody counted twice as a backer, nothing above what everyone
 * had to give, and no spread (backers, bands) under MIN_SAMPLE.distribution
 * answers (the Phase 7 decisions: totals from 3 answers, bands from 5) or
 * for totals typed by hand (spreadKnown false, a count entry's only).
 * zod runs it only on a record whose fields already parsed.
 */
function checkAllocationRound(r: AllocationRound, ctx: z.RefinementCtx): void {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path, message });
  if (r.ballots < r.minN) {
    issue(
      ["ballots"],
      `A round is saved once revealed: ballots must be at least minN (${r.minN}).`
    );
  }
  if (r.bandEdges[0] !== 0 || r.bandEdges.some((e, i) => i > 0 && e <= r.bandEdges[i - 1])) {
    issue(["bandEdges"], "Band edges start at 0 and ascend.");
  }
  const typed = r.spreadKnown === false;
  if (typed && r.source !== "facilitator") {
    issue(
      ["spreadKnown"],
      "Only totals typed by hand (source facilitator) have an unknown spread."
    );
  }
  const spreadShown = !typed && r.ballots >= MIN_SAMPLE.distribution;
  const withheld = typed
    ? "Null for typed totals (spreadKnown false): the spread isn't known."
    : `Withheld (null) under ${MIN_SAMPLE.distribution} answers.`;
  r.items.forEach((item, i) => {
    if (item.total > r.budget * r.ballots) {
      issue(["items", i, "total"], "More than everyone's budget added up.");
    }
    if (item.backers !== null) {
      if (!spreadShown) {
        issue(["items", i, "backers"], withheld);
      } else if (item.backers > r.ballots) {
        issue(["items", i, "backers"], "More backers than ballots.");
      }
    }
    if (item.bands !== null) {
      if (!spreadShown) {
        issue(["items", i, "bands"], withheld);
      } else if (item.bands.length !== r.bandEdges.length) {
        issue(["items", i, "bands"], "One count per band edge.");
      } else if (item.bands.reduce((a, b) => a + b, 0) !== r.ballots) {
        issue(
          ["items", i, "bands"],
          "Each ballot falls in exactly one band: they add up to ballots."
        );
      }
    }
  });
}

const AllocationRoundSchema = z
  .object({
    id: z.string(),
    tool: z.enum(ALLOCATION_ROUND_TOOLS),
    roundId: z.string().describe('The live round\'s id, or "tally-<base36>" for a count entry.'),
    title: z.string(),
    budget: AllocationBudget.describe("Whole units each person split."),
    unit: AllocationUnit.describe('Shown before amounts, e.g. "$".'),
    spendAll: z
      .boolean()
      .describe("true: each split used the whole budget ($100 Test); false: up to it."),
    date: IsoDay.describe("The day the round is for (can be backdated)."),
    closedAt: z.string(),
    minN: PeopleCount.min(1).describe("The fewest answers the totals showed from."),
    ballots: PeopleCount.describe("How many people answered."),
    source: z.enum(["room", "facilitator"]),
    spreadKnown: z
      .boolean()
      .optional()
      .describe(
        "false: the totals were typed by hand, so the spread isn't known (no backers or bands). Absent: read from the bands."
      ),
    bandEdges: z
      .array(z.number().int().min(0))
      .describe("Lower edge of each band, ascending from 0."),
    items: z
      .array(
        z.object({
          itemId: z.string().describe("The prioritization row this line was."),
          text: z.string(),
          cap: z.number().int().min(0).optional(),
          total: z.number().int().min(0).describe("Everyone's amounts on the item, added up."),
          backers: PeopleCount.nullable().describe(
            "People who gave it more than 0; null when the spread was withheld."
          ),
          bands: z
            .array(PeopleCount)
            .nullable()
            .describe(
              "People per band; null when withheld (under 5 answers, or totals typed by hand)."
            ),
        })
      )
      // Two items at least, as on every sheet. The 20-item limit is the
      // live round's only (VOTE_LIMITS.maxAllocationItems): a round counted
      // on paper or typed in, and saved by the page or record_round, can
      // hold more, so no maximum here.
      .min(2)
      .describe(
        "Aggregates per item only, never anyone's split. 2 items at least; a live round holds up to 20, one counted on paper or typed in can hold more."
      ),
  })
  .superRefine((r, ctx) =>
    checkAllocationRound(r as AllocationRound, ctx)
  ) as unknown as z.ZodType<AllocationRound>;

defineCrudActions<AllocationRound>({
  toolId: "workspace.allocation_round",
  entityName: "anonymous allocation round",
  schema: AllocationRoundSchema,
  selectAll: () => ws().allocationRounds ?? [],
  upsert: (x) => ws().upsertAllocationRound(x),
  remove: (id) => ws().removeAllocationRound(id),
  generateId: () => `allocationRound_${nanoid(8)}`,
});

const BuyAFeatureGameSchema = z.object({
  id: SingletonId(BUY_A_FEATURE_ID),
  budgetPerPlayer: AllocationBudget.optional().describe(
    "Play money each player gets. Unset until the facilitator sets it."
  ),
  players: z
    .number()
    .int()
    .min(1)
    .max(999)
    .optional()
    .describe("Players in the game. Unset until set (never assumed from the roster)."),
  unit: AllocationUnit.optional().describe('Shown before amounts, e.g. "$".'),
  updatedAt: z.string(),
}) as unknown as z.ZodType<BuyAFeatureGame>;

// A singleton like the Phase 6 documents: the page and tool.buy_a_feature.*
// read only BUY_A_FEATURE_ID, so there is no generateId and create needs the
// id (see SingletonId). The kind kindFromToolId derives is BUY_A_FEATURE_KIND.
defineCrudActions<BuyAFeatureGame>({
  toolId: "workspace.buy_a_feature_game",
  entityName: `Buy-a-Feature game settings (singleton id ${BUY_A_FEATURE_ID})`,
  schema: BuyAFeatureGameSchema,
  selectAll: () => ws().buyAFeatureGames ?? [],
  upsert: (x) => ws().upsertBuyAFeatureGame(x),
  remove: (id) => ws().removeBuyAFeatureGame(id),
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 21 — Decision Frameworks
 * ────────────────────────────────────────────────────────────────── */

const DACIDecisionSchema = z.object({
  id: z.string(),
  title: z.string(),
  context: z.string().optional(),
  driver: z.string().optional(),
  approver: z.string().optional(),
  contributors: z.array(z.string()).optional(),
  informed: z.array(z.string()).optional(),
  options: z.array(z.string()).optional(),
  recommendation: z.string().optional(),
  status: z.enum(["open", "decided", "implemented", "revisit"]),
  date: z.string(),
}) as unknown as z.ZodType<DACIDecision>;

const RAPIDDecisionSchema = z.object({
  id: z.string(),
  title: z.string(),
  context: z.string().optional(),
  recommend: z.string().optional(),
  agree: z.array(z.string()).optional(),
  perform: z.array(z.string()).optional(),
  input: z.array(z.string()).optional(),
  decide: z.string().optional(),
  status: z.enum(["open", "decided", "implemented"]),
  date: z.string(),
}) as unknown as z.ZodType<RAPIDDecision>;

// Not "": an empty id would put the row in no matrix (weightedMatrixIdOf
// reads it as the default one, but nothing should write it).
const WeightedMatrixIdField = z
  .string()
  .min(1)
  .optional()
  .describe(`The matrix it is in; absent: the default matrix (${DEFAULT_WEIGHTED_MATRIX_ID}).`);

const WeightedOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  scores: z.record(z.string(), z.number()),
  matrixId: WeightedMatrixIdField,
  note: z.string().optional().describe("Why it scored as it did, or a caveat."),
}) as unknown as z.ZodType<WeightedOption>;

const WeightedCriterionSchema = z.object({
  id: z.string(),
  name: z.string(),
  weight: z.number().min(0),
  matrixId: WeightedMatrixIdField,
  low: z.string().optional().describe("What a score of 1 means on this criterion."),
  high: z.string().optional().describe("What a score of 10 means on this criterion."),
}) as unknown as z.ZodType<WeightedCriterion>;

const WeightedMatrixSchema = z.object({
  id: z.string(),
  name: z.string(),
  question: z
    .string()
    .optional()
    .describe("What is being decided; becomes the decision record's title."),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where the result went (a decision record)."),
}) as unknown as z.ZodType<WeightedMatrix>;

const SixHatsHatSchema = z.enum(["white", "red", "black", "yellow", "green", "blue"]);

const SixHatsThoughtSchema = z.object({
  id: z.string(),
  hat: SixHatsHatSchema,
  text: z.string(),
  loggedAt: z.string(),
  sessionId: z.string().optional(),
}) as unknown as z.ZodType<SixHatsThought>;

const SixHatsSessionSchema = z.object({
  id: z.string(),
  topic: z.string(),
  order: z.array(SixHatsHatSchema),
  roundMinutes: z.number(),
  currentRound: z.number().int().min(0).optional(),
  summary: z.string().optional(),
  startedAt: z.string(),
  closedAt: z.string().optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
}) as unknown as z.ZodType<SixHatsSession>;

const OODACycleSchema = z.object({
  id: z.string(),
  topic: z.string(),
  observe: z.string().optional(),
  orient: z.string().optional(),
  decide: z.string().optional(),
  act: z.string().optional(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
}) as unknown as z.ZodType<OODACycle>;

const CynefinItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  domain: z.enum(["clear", "complicated", "complex", "chaotic", "confused"]),
  rationale: z.string().optional(),
  recommendedAction: z.string().optional(),
  loggedAt: z.string(),
  answers: z
    .partialRecord(z.enum(CYNEFIN_QUESTION_IDS), z.enum(CYNEFIN_ANSWERS))
    .optional()
    .describe(
      "The guided sense-making answers (crisis, known, analysable, emergent, disagree: yes, no or unsure) the suggested domain came from."
    ),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where it was sent (a complex item: a hypothesis to test)."),
}) as unknown as z.ZodType<CynefinItem>;

const PolaritySchema = z.object({
  id: z.string(),
  title: z.string(),
  greaterPurpose: z.string().optional(),
  deeperFear: z.string().optional(),
}) as unknown as z.ZodType<Polarity>;

const SosEntrySchema = z.object({
  id: z.string(),
  meetingDate: z.string(),
  team: z.string(),
  kind: z.enum(["blocker", "dependency", "decision", "update"]),
  text: z.string(),
  blockedBy: z.string().optional(),
  status: z.enum(["open", "resolved"]),
  resolvedAt: z.string().optional(),
  loggedAt: z.string(),
}) as unknown as z.ZodType<SosEntry>;

const AsyncUpdateSchema = z.object({
  teamMemberId: z.string().optional(),
  id: z.string(),
  member: z.string(),
  date: z.string(),
  yesterday: z.string(),
  today: z.string(),
  blockers: z.string().optional(),
  description: z.string().optional(),
}) as unknown as z.ZodType<AsyncUpdate>;

const StandupEntrySchema = z.object({
  teamMemberId: z.string().optional(),
  id: z.string(),
  member: z.string(),
  date: z.string(),
  yesterday: z.string(),
  today: z.string(),
  blockers: z.string(),
  timestamp: z.number(),
  blockerResolved: z.boolean().optional(),
  blockerResolvedAt: z
    .string()
    .optional()
    .describe("When it was resolved (ISO); tool.standup.resolve_blocker sets it."),
  sentTo: z.array(HandoffLinkSchema).optional(),
  mode: z.enum(["live", "async"]).optional(),
  description: z.string().optional(),
  format: z
    .enum(STANDUP_FORMATS)
    .optional()
    .describe(
      "classic (yesterday, today, blockers) or ppp (Progress, Plans, Problems); absent: classic."
    ),
  blockerDri: z
    .string()
    .max(120)
    .optional()
    .describe(
      "Who is directly responsible for the blocker. Leave it out to keep the name an earlier day gave; empty takes it away."
    ),
  handoff: z.string().max(4000).optional().describe("A hand-over to the next time zone."),
}) as unknown as z.ZodType<StandupEntry>;

const SprintReviewSchema = z.object({
  id: z.string(),
  sprintId: z.string().optional(),
  sprintName: z.string(),
  sprintNumber: z.string(),
  features: z.array(z.record(z.string(), z.unknown())),
  meetingDate: z.string(),
  feedbackItems: z.array(z.record(z.string(), z.unknown())),
  checklistItems: z.array(z.record(z.string(), z.unknown())),
  committed: z.number(),
  completed: z.number(),
  totalBacklog: z.number(),
  backlogDone: z.number(),
}) as unknown as z.ZodType<SprintReview>;

const RetroBoardSchema = z.object({
  id: z.string(),
  format: z.record(z.string(), z.unknown()),
  phase: z.enum(["write", "vote", "discuss", "actions"]),
  cards: z.array(z.record(z.string(), z.unknown())),
  userVotes: z.number(),
  timerSeconds: z.number(),
  timerRunning: z.boolean(),
  timerEndsAt: z
    .number()
    .optional()
    .describe("While the timer runs: when it ends, in epoch milliseconds."),
  discussingIndex: z.number(),
  archivedAt: z.string().optional(),
  previousRetroId: z.string().optional(),
  votesBy: z.record(z.string(), z.number()).optional(),
  // "Votes each": absent means 3 (lib/retro/board retroVotes).
  votesPerPerson: z.union([z.literal(3), z.literal(5), z.literal(8)]).optional(),
  sprintId: z.string().optional(),
  // An overall retro's teams (the tools plan's phase 3, P3.10). A card's
  // `team` rides `cards` as it is. IsoTime and Filled are defined further down.
  teams: z
    .array(
      z
        .string()
        .min(1)
        .max(60)
        .regex(new RegExp("[\\p{L}\\p{N}]", "u"), "a team name with a letter or a digit")
    )
    .min(2)
    .max(12)
    .refine((teams) => new Set(teams.map((t) => t.trim().toLowerCase())).size === teams.length, {
      message: "each team once, ignoring case",
    })
    .optional()
    .describe(
      "An overall retro's teams, 2 to 12, each once; a card's team is one of them, or * on an action all of them take."
    ),
}) as unknown as z.ZodType<RetroBoard>;

const SprintGoalSchema = z.object({
  id: z.string(),
  businessObjective: z.string(),
  goal: z.string(),
  criteria: z.array(z.object({ id: z.string(), text: z.string(), relevantChecked: z.boolean() })),
  keyResults: z.array(z.string()),
  sprintId: z
    .string()
    .optional()
    .describe("The sprint this goal is for (id sprint-goal:sprint:<sprintId>)."),
  okrIds: z.array(z.string()).optional().describe("Linked OKR ids."),
  outcome: z
    .object({
      met: z.enum(["met", "partly", "not-met"]),
      note: z.string().optional(),
      decidedAt: z.string(),
    })
    .optional()
    .describe("Whether the sprint met its goal, answered when it ends."),
}) as unknown as z.ZodType<SprintGoal>;

const JobStorySchema = z.object({
  id: z.string(),
  situation: z.string(),
  motivation: z.string(),
  outcome: z.string(),
  parentJobId: z.string().optional(),
  description: z.string().optional(),
  opportunityId: z
    .string()
    .optional()
    .describe("The Opportunity Tree node (kind opportunity) this job serves."),
}) as unknown as z.ZodType<JobStory>;

const CapacityPlanSchema = z.object({
  id: z.string(),
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.string(),
      description: z.string().optional(),
      availability: z.number(),
      daysOff: z.number(),
      teamMemberId: z.string().optional(),
    })
  ),
  config: z.object({
    sprintDays: z.number(),
    ceremonyOverhead: z.number(),
    focusFactor: z.number(),
    hoursPerDay: z.number(),
    pointsCommitted: z.string(),
  }),
  sprintId: z
    .string()
    .optional()
    .describe("The sprint this plan is for (id capacity-planner:sprint:<sprintId>)."),
}) as unknown as z.ZodType<CapacityPlan>;

const StoryMapSchema = z.object({
  id: z.string(),
  steps: z.array(z.object({ id: z.string(), name: z.string() })),
  slices: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      cards: z.record(
        z.string(),
        z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            description: z.string(),
            color: z.string(),
            estimate: z.string().optional(),
            sentTo: z.array(StoryMapCardLinkSchema).optional(),
          })
        )
      ),
    })
  ),
}) as unknown as z.ZodType<StoryMap>;

// Every method input is optional since Phase 7: a missing one is Not scored,
// never a default. The bounds stay as loose as before (any number), so no
// stored item stops validating on update; the CRUD's prepare judges what a
// write sets by the methods' own rules (prepareBacklogItem).
const BacklogItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  moscow: z
    .enum(["must", "should", "could", "wont"])
    .optional()
    .describe("MoSCoW bucket; absent: not sorted yet."),
  businessValue: z
    .number()
    .optional()
    .describe(
      "THE value: WSJF business value and the Value/Effort value axis, Fibonacci 1, 2, 3, 5, 8, 13, 20. A write off the scale is refused unless the item already holds that value."
    ),
  timeCriticality: z.number().optional().describe("WSJF time criticality, Fibonacci 1-20."),
  riskReduction: z
    .number()
    .optional()
    .describe("WSJF risk reduction / opportunity enablement, Fibonacci 1-20."),
  jobSize: z.number().optional().describe("WSJF job size, Fibonacci 1-20."),
  reach: z.number().optional().describe("RICE reach: people per reachPeriod."),
  reachPeriod: z
    .enum(REACH_PERIODS)
    .optional()
    .describe("The period reach counts over; absent: per quarter."),
  reachPeople: z
    .enum(REACH_PEOPLE)
    .optional()
    .describe(
      "Who a weekly or monthly reach counts: same (the same people come back, counted once a quarter) or new; absent: new."
    ),
  impact: z.number().optional().describe("RICE impact: 3, 2, 1, 0.5 or 0.25 (exact value kept)."),
  confidence: z.number().optional().describe("RICE confidence, percent: 100, 80 or 50."),
  effort: z.number().optional().describe("RICE effort, person-months (minimum 0.5)."),
  value: z
    .number()
    .optional()
    .describe(
      "Deprecated, read-only: the old 1-10 matrix value, read only when businessValue is missing. A create or update that writes it is refused; write businessValue instead (which drops it)."
    ),
  matrixEffort: z.number().optional().describe("Value/Effort effort, 1-10."),
  rank: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("The decided order, 1 = first (set by the Prioritizer's Decide order)."),
  updatedAt: z
    .string()
    .optional()
    .describe(
      "Stamped by every create and update (a value given is ignored). An item without it was never saved by the current code, so a method whose every input still holds the old Add item default reads as Not scored; an update that changes the item clears those defaults from it."
    ),
}) as unknown as z.ZodType<BacklogItem>;

// score and date stay as loose as before Phase 8 (any number, any string):
// the page saved fractions (it clamps, never rounds) and blank dates, and a
// strict schema would refuse every later update of such a row, tagging
// included. npsWriteProblems judges the score and day a write sets.
const NpsResponseSchema = z.object({
  id: z.string(),
  kind: z.enum(["nps", "csat"]),
  // A timestamp an earlier agent stored ("YYYY-MM-DDT…") reads as its day,
  // so any update to such a row stores the day.
  date: z
    .preprocess(
      (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v),
      z.string()
    )
    .describe("The day the answer was given, YYYY-MM-DD (a timestamp is read as its day)."),
  score: z
    .number()
    .describe("A whole number: NPS 0–10, CSAT 1–5 (a write off the kind's scale is refused)."),
  respondent: z.string().optional(),
  verbatim: z.string().optional(),
  tags: z
    .array(z.string().min(1).max(NPS_TAG_MAX_LENGTH))
    .max(NPS_TAG_LIMIT)
    .optional()
    .describe(
      `Theme tags on the verbatim; stored lower-case and once each (as tool.nps_csat.record stores them), at most ${NPS_TAG_LIMIT} of up to ${NPS_TAG_MAX_LENGTH} characters.`
    ),
}) as unknown as z.ZodType<NpsResponse>;

/**
 * A survey response's write, judged on what it sets (see "Bounds a write
 * must meet"): a score, or a kind that re-reads the score, is a whole
 * number on the kind's scale (NPS 0–10, CSAT 1–5); a date is a
 * "YYYY-MM-DD" day; tags fit lib/nps's limits.
 */
function npsWriteProblems(
  next: NpsResponse,
  current: NpsResponse | undefined,
  patch?: Readonly<Record<string, unknown>>
): string[] {
  const problems: string[] = [];
  const tags = next.tags !== undefined && writes(next, current, "tags", patch);
  const tagProblem = tags ? tagsProblem(next.tags ?? []) : null;
  if (tagProblem) problems.push(`tags: ${tagProblem}`);
  const scored = writes(next, current, "score", patch) || writes(next, current, "kind", patch);
  const [min, max] = next.kind === "nps" ? [0, 10] : [1, 5];
  if (scored && !isWholeIn(next.score, min, max)) {
    problems.push(
      `score: ${next.kind === "nps" ? "an NPS" : "a CSAT"} score is a whole number from ${min} to ${max}.`
    );
  }
  if (writes(next, current, "date", patch) && !ISO_DAY.test(next.date)) {
    problems.push('date: the day the answer was given, as "YYYY-MM-DD".');
  }
  // The page's form and import caps: a longer one would be stored, then
  // refused by the form's next edit. Only what the write sets is judged.
  const tooLong = (key: "respondent" | "verbatim", max: number) =>
    writes(next, current, key, patch) && (next[key]?.trim().length ?? 0) > max;
  if (tooLong("respondent", RESPONDENT_MAX)) {
    problems.push(`respondent: at most ${RESPONDENT_MAX} characters.`);
  }
  if (tooLong("verbatim", VERBATIM_MAX)) {
    problems.push(`verbatim: at most ${VERBATIM_MAX} characters.`);
  }
  return problems;
}

/**
 * The response with the tags a write sets stored as lib/nps stores them:
 * lower-case, once each, the key dropped when none is left. The page's tag
 * chip and filter, and tool.nps_csat.record, read and write that form, so a
 * "Pricing" saved as typed would filter nothing. Stored tags the write
 * leaves alone stay as they are.
 */
function withStoredTags(
  next: NpsResponse,
  current: NpsResponse | undefined,
  patch?: Readonly<Record<string, unknown>>
): NpsResponse {
  if (next.tags === undefined || !writes(next, current, "tags", patch)) return next;
  const tags = normalizeTags(next.tags);
  const out: NpsResponse = { ...next, tags };
  if (tags.length === 0) delete out.tags;
  return out;
}

// A check-in's day. Before Phase 6 this CRUD and tool.mood_tracker.record took
// any string, so an agent may have stored a timestamp. One is read as its
// first ten characters, the day record itself derives from toISOString(), so
// an update to such a row stores the day instead of failing on it.
const MoodEntryDay = z.preprocess(
  (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v),
  IsoDay
);

const MoodEntrySchema = z.object({
  id: z.string(),
  memberId: z.string(),
  date: MoodEntryDay.describe("The day the check-in is for."),
  score: z.number().int().min(1).max(5).describe("1 rough … 5 great."),
  note: z.string().optional(),
  isPlaceholder: z.boolean().optional(),
  loggedAt: z
    .string()
    .optional()
    .describe("When it was entered (ISO), for a day filled in afterwards."),
}) as unknown as z.ZodType<MoodEntry>;

const MoodPulseSchema = z.object({
  id: z.string(),
  date: IsoDay.describe("The day the pulse is for (can be backdated)."),
  counts: z
    .object({ 1: PeopleCount, 2: PeopleCount, 3: PeopleCount, 4: PeopleCount, 5: PeopleCount })
    .describe("How many picked each face, 1 rough … 5 great. Counts only, never who."),
  source: z.enum(["room", "facilitator"]),
  createdAt: z.string(),
}) as unknown as z.ZodType<MoodPulse>;

const MoodTrackerDocSchema = z.object({
  id: SingletonId(MOOD_TRACKER_ID),
  mode: z
    .enum(["named", "anonymous"])
    .describe("named: each person logs a check-in; anonymous: team pulses only."),
  streaks: z
    .array(
      z.object({
        start: IsoDay,
        end: IsoDay,
        sentTo: z.array(HandoffLinkSchema).optional(),
      })
    )
    .optional()
    .describe("Low team-mood runs that went to the retro."),
}) as unknown as z.ZodType<MoodTrackerDoc>;

const KanbanBoardSchema = z.object({
  id: z.string(),
  cards: z.array(z.record(z.string(), z.unknown())),
  wipLimits: z.record(z.string(), z.number()),
}) as unknown as z.ZodType<KanbanBoard>;

const DependencyMapSchema = z.object({
  id: z.string(),
  nodes: z.array(z.record(z.string(), z.unknown())),
  edges: z.array(z.record(z.string(), z.unknown())),
}) as unknown as z.ZodType<DependencyMap>;

const ValueStreamStageSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  processTime: z.number(),
  leadTime: z.number(),
  completeAccurate: z.number(),
  order: z.number().int().min(0).optional().describe("Position in its map, 0 first."),
  state: z.enum(["current", "future"]).optional().describe("Which map; absent reads as current."),
}) as unknown as z.ZodType<ValueStreamStage>;

const KpiThresholdSchema = z.object({ green: z.number(), amber: z.number() });

const HealthDashboardConfigSchema = z.object({
  id: SingletonId(HEALTH_DASHBOARD_ID),
  thresholds: z.record(z.string(), KpiThresholdSchema).optional(),
  sprintWindow: z.number().int().min(1).optional(),
  blockerWindowDays: z.number().int().min(1).optional(),
  cycleWindowDays: z.number().int().min(1).optional(),
  updatedAt: z.string().optional(),
}) as unknown as z.ZodType<HealthDashboardConfig>;

const FeatureFlagSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string().optional(),
  status: z.enum(["on", "off", "retired"]),
  purpose: z.enum(["rollout", "experiment", "kill_switch", "permission"]),
  environment: z.enum(["dev", "staging", "prod", "all"]).optional(),
  createdAt: IsoDay,
  removeBy: IsoDay.optional(),
  retiredAt: IsoDay.optional(),
  releaseId: z.string().optional(),
  description: z.string().optional(),
  sentTo: z.array(HandoffLinkSchema).optional(),
}) as unknown as z.ZodType<FeatureFlag>;

defineCrudActions<HealthDashboardConfig>({
  toolId: "workspace.health_dashboard",
  entityName: `health dashboard settings (singleton id ${HEALTH_DASHBOARD_ID})`,
  schema: HealthDashboardConfigSchema,
  selectAll: () => ws().healthDashboards ?? [],
  upsert: (x) => ws().upsertHealthDashboard(x),
  remove: (id) => ws().removeHealthDashboard(id),
  // No generateId: create names the singleton id, so it refuses when the
  // settings exist instead of replacing them (see SingletonId).
});

defineCrudActions<FeatureFlag>({
  toolId: "workspace.feature_flag",
  entityName: "feature flag",
  schema: FeatureFlagSchema,
  selectAll: () => ws().featureFlags ?? [],
  upsert: (x) => ws().upsertFeatureFlag(x),
  remove: (id) => ws().removeFeatureFlag(id),
  generateId: () => `featureFlag_${nanoid(8)}`,
});

defineCrudActions<DACIDecision>({
  toolId: "workspace.daci_decision",
  entityName: "DACI decision",
  schema: DACIDecisionSchema,
  selectAll: () => ws().daciDecisions ?? [],
  upsert: (x) => ws().upsertDACIDecision(x),
  remove: (id) => ws().removeDACIDecision(id),
  generateId: () => `daci_${nanoid(8)}`,
});

defineCrudActions<RAPIDDecision>({
  toolId: "workspace.rapid_decision",
  entityName: "RAPID decision",
  schema: RAPIDDecisionSchema,
  selectAll: () => ws().rapidDecisions ?? [],
  upsert: (x) => ws().upsertRAPIDDecision(x),
  remove: (id) => ws().removeRAPIDDecision(id),
  generateId: () => `rapid_${nanoid(8)}`,
});

defineCrudActions<WeightedOption>({
  toolId: "workspace.weighted_option",
  entityName: "weighted-decision option",
  schema: WeightedOptionSchema,
  selectAll: () => ws().weightedOptions ?? [],
  upsert: (x) => ws().upsertWeightedOption(x),
  remove: (id) => ws().removeWeightedOption(id),
  generateId: () => `weightedOpt_${nanoid(8)}`,
});

// The criteria the page always kept (WEIGHTED_CRITERION_KIND) had no CRUD
// before Phase 7; kindFromToolId derives the kind the browser syncs. Delete
// strips the criterion's score from every option on both transports, as
// removeWeightedCriterion does in the tab (its R5 fix).
defineCrudActions<WeightedCriterion>({
  toolId: "workspace.weighted_criterion",
  entityName: "weighted-decision criterion",
  schema: WeightedCriterionSchema,
  selectAll: () => ws().weightedCriteria ?? [],
  upsert: (x) => ws().upsertWeightedCriterion(x),
  remove: (id) => ws().removeWeightedCriterion(id),
  generateId: () => `weightedCrit_${nanoid(8)}`,
  cascade: {
    describe: "Also removes its score from every option.",
    server: async (userId, id) => {
      const options = await serverListEntities<WeightedOption>(userId, WEIGHTED_OPTION_KIND);
      await serverBulkUpsertEntities(
        userId,
        WEIGHTED_OPTION_KIND,
        withoutWeightedScores(options, new Set([id]))
      );
      await serverDeleteEntity(userId, WEIGHTED_CRITERION_KIND, id);
    },
  },
});

// Kind WEIGHTED_MATRIX_KIND, which kindFromToolId derives. Delete removes
// the matrix's options and criteria on both transports: removeWeightedMatrix
// in the tab, the same weightedMatrixRemoval plan server-side (canvas links
// are cleared in the tab only, as for every delete).
defineCrudActions<WeightedMatrix>({
  toolId: "workspace.weighted_matrix",
  entityName: "weighted-decision matrix",
  schema: WeightedMatrixSchema,
  selectAll: () => ws().weightedMatrices ?? [],
  upsert: (x) => ws().upsertWeightedMatrix(x),
  remove: (id) => ws().removeWeightedMatrix(id),
  generateId: () => `weightedMatrix_${nanoid(8)}`,
  cascade: {
    describe: `Also deletes the options and criteria in it (for the default matrix ${DEFAULT_WEIGHTED_MATRIX_ID}, which needs no stored row: every option and criterion without a matrixId), and removes those criteria's scores from other options. There is no undo.`,
    server: async (userId, id) => {
      const [options, criteria] = await Promise.all([
        serverListEntities<WeightedOption>(userId, WEIGHTED_OPTION_KIND),
        serverListEntities<WeightedCriterion>(userId, WEIGHTED_CRITERION_KIND),
      ]);
      const plan = weightedMatrixRemoval(id, options, criteria);
      await serverBulkUpsertEntities(userId, WEIGHTED_OPTION_KIND, plan.rescored);
      await Promise.all([
        ...plan.optionIds.map((o) => serverDeleteEntity(userId, WEIGHTED_OPTION_KIND, o)),
        ...plan.criterionIds.map((c) => serverDeleteEntity(userId, WEIGHTED_CRITERION_KIND, c)),
      ]);
      await serverDeleteEntity(userId, WEIGHTED_MATRIX_KIND, id);
    },
  },
});

defineCrudActions<SixHatsThought>({
  toolId: "workspace.six_hats_thought",
  entityName: "Six Hats thought",
  schema: SixHatsThoughtSchema,
  selectAll: () => ws().sixHatsThoughts ?? [],
  upsert: (x) => ws().upsertSixHatsThought(x),
  remove: (id) => ws().removeSixHatsThought(id),
  generateId: () => `sixHats_${nanoid(8)}`,
});

defineCrudActions<SixHatsSession>({
  toolId: "workspace.six_hats_session",
  entityName: "Six Hats session",
  schema: SixHatsSessionSchema,
  selectAll: () => ws().sixHatsSessions ?? [],
  upsert: (x) => ws().upsertSixHatsSession(x),
  remove: (id) => ws().removeSixHatsSession(id),
  generateId: () => `sixHatsSession_${nanoid(8)}`,
});

defineCrudActions<OODACycle>({
  toolId: "workspace.ooda_cycle",
  entityName: "OODA cycle",
  schema: OODACycleSchema,
  selectAll: () => ws().oodaCycles ?? [],
  upsert: (x) => ws().upsertOODACycle(x),
  remove: (id) => ws().removeOODACycle(id),
  generateId: () => `ooda_${nanoid(8)}`,
});

defineCrudActions<CynefinItem>({
  toolId: "workspace.cynefin_item",
  entityName: "Cynefin item",
  schema: CynefinItemSchema,
  selectAll: () => ws().cynefinItems ?? [],
  upsert: (x) => ws().upsertCynefinItem(x),
  remove: (id) => ws().removeCynefinItem(id),
  generateId: () => `cynefin_${nanoid(8)}`,
});

defineCrudActions<Polarity>({
  toolId: "workspace.polarity",
  entityName: "polarity",
  schema: PolaritySchema,
  selectAll: () => ws().polarities ?? [],
  upsert: (x) => ws().upsertPolarity(x),
  remove: (id) => ws().removePolarity(id),
  generateId: () => `polarity_${nanoid(8)}`,
  // As removePolarity does in the tab (canvas links there only).
  cascade: {
    describe: "Its poles go with it.",
    server: async (userId, id) => {
      const poles = await serverListEntities<PolarityPole>(userId, KIND_POLARITY_POLE);
      for (const p of poles) {
        if (p.polarityId === id) await serverDeleteEntity(userId, KIND_POLARITY_POLE, p.id);
      }
      await serverDeleteEntity(userId, KIND_POLARITY, id);
    },
  },
});

defineCrudActions<SosEntry>({
  toolId: "workspace.sos_entry",
  entityName: "Scrum of Scrums entry",
  schema: SosEntrySchema,
  selectAll: () => ws().sosEntries ?? [],
  upsert: (x) => ws().upsertSosEntry(x),
  remove: (id) => ws().removeSosEntry(id),
  generateId: () => `sos_${nanoid(8)}`,
  updateNote:
    "Resolving or reopening a dependency does the same to its edge on the Dependency Map, as the page does, and a new resolvedAt is its edge's too. An entry resolved without a resolvedAt gets today's, and one reopened loses it; an empty resolvedAt counts as none given.",
  // Past minutes list an item by the day it was resolved: without one it
  // would vanish from meetings it was open at. An empty one is no day: one
  // resolved already keeps the day it has.
  prepare: (next, current, patch) => {
    if (!current || patch?.resolvedAt) return next;
    const turned = current.status !== next.status;
    if (!turned && patch?.resolvedAt === undefined) return next;
    const { resolvedAt, ...rest } = next;
    void resolvedAt;
    if (next.status !== "resolved") return rest;
    const day = turned ? todayLocalISO() : current.resolvedAt;
    return day ? { ...rest, resolvedAt: day } : rest;
  },
  beforeWrite: async (next, current, { userId }, _loaded, patch) => {
    if (!current || current.kind !== "dependency") return;
    // The status the entry already stores counts only when it is all the patch
    // asks for: the map may have moved on alone ("reopen it" on one resolved
    // there), but an edit that sends the whole entry back changes no status.
    const asked =
      patch?.status !== undefined &&
      Object.keys(patch).every((k) => k === "status" || k === "resolvedAt");
    const turned = current.status !== next.status || asked;
    // A corrected day is the edge's too, but resolves no edge that is open.
    const on = patch?.resolvedAt ? next.resolvedAt : undefined;
    const dated = next.status === "resolved" && on !== undefined && on !== current.resolvedAt;
    if (!turned && !dated) return;
    const kind = "workspace:dependencyMap";
    const stored = userId
      ? await serverGetEntity<DependencyMap>(userId, kind, DEPENDENCY_MAP_ID)
      : currentDependencyMap();
    const edge = stored ? edgeForEntry(stored, current) : undefined;
    if (!turned && edge && edgeStatus(edge) !== "resolved") return;
    const map = mapWithEntry(stored, current, next.status === "resolved", on);
    if (!map) return;
    if (userId) await serverUpsertEntity<DependencyMap>(userId, kind, map);
    else ws().upsertDependencyMap(map);
  },
});

defineCrudActions<AsyncUpdate>({
  toolId: "workspace.async_update",
  entityName: "async standup update",
  schema: AsyncUpdateSchema,
  selectAll: () => ws().asyncUpdates ?? [],
  upsert: (x) => ws().upsertAsyncUpdate(x),
  remove: (id) => ws().removeAsyncUpdate(id),
  generateId: () => `async_${nanoid(8)}`,
});

defineCrudActions<StandupEntry>({
  toolId: "workspace.standup_entry",
  entityName: "standup entry",
  schema: StandupEntrySchema,
  selectAll: () => ws().standupEntries ?? [],
  upsert: (x) => ws().upsertStandupEntry(x),
  remove: (id) => ws().removeStandupEntry(id),
  generateId: () => `standup_${nanoid(8)}`,
});

defineCrudActions<SprintReview>({
  toolId: "workspace.sprint_review",
  entityName: "sprint review",
  schema: SprintReviewSchema,
  selectAll: () => ws().sprintReviews ?? [],
  upsert: (x) => ws().upsertSprintReview(x),
  remove: (id) => ws().removeSprintReview(id),
  generateId: () => `sprintReview_${nanoid(8)}`,
});

defineCrudActions<RetroBoard>({
  toolId: "workspace.retro_board",
  entityName: "retro board",
  schema: RetroBoardSchema,
  selectAll: () => ws().retroBoards ?? [],
  upsert: (x) => ws().upsertRetroBoard(x),
  remove: (id) => ws().removeRetroBoard(id),
  generateId: () => `retro_${nanoid(8)}`,
  // The schema takes any card shape, and a card written without groupedWith
  // (or votes, isActionItem, assignee, discussing) is drawn nowhere on the
  // page while every count holds it: fill the page's defaults on every card.
  // The timer's fields belong together: written alone, one would leave the
  // others behind (an end that has passed on a timer started again).
  prepare: (next, current, patch) => withRetroCardDefaults(withTimerWritten(next, current, patch)),
});

defineCrudActions<SprintGoal>({
  toolId: "workspace.sprint_goal",
  entityName: "sprint goal",
  schema: SprintGoalSchema,
  selectAll: () => ws().sprintGoals ?? [],
  upsert: (x) => ws().upsertSprintGoal(x),
  remove: (id) => ws().removeSprintGoal(id),
  generateId: () => `sprintGoal_${nanoid(8)}`,
});

defineCrudActions<JobStory>({
  toolId: "workspace.job_story",
  entityName: "job story",
  schema: JobStorySchema,
  selectAll: () => ws().jobStories ?? [],
  upsert: (x) => ws().upsertJobStory(x),
  remove: (id) => ws().removeJobStory(id),
  generateId: () => `job_${nanoid(8)}`,
});

defineCrudActions<CapacityPlan>({
  toolId: "workspace.capacity_plan",
  entityName: "capacity plan",
  schema: CapacityPlanSchema,
  selectAll: () => ws().capacityPlans ?? [],
  upsert: (x) => ws().upsertCapacityPlan(x),
  remove: (id) => ws().removeCapacityPlan(id),
  generateId: () => `capacityPlan_${nanoid(8)}`,
});

defineCrudActions<StoryMap>({
  toolId: "workspace.story_map",
  entityName: "story map",
  schema: StoryMapSchema,
  selectAll: () => ws().storyMaps ?? [],
  upsert: (x) => ws().upsertStoryMap(x),
  remove: (id) => ws().removeStoryMap(id),
  generateId: () => `storyMap_${nanoid(8)}`,
});

// The kinds kindFromToolId derives for workspace.backlog_item and
// workspace.prioritization (the method tools' rows).
const BACKLOG_ITEM_KIND = "workspace:backlogItem";
const PRIORITIZATION_KIND = "workspace:prioritization";

/** The methods whose rules judge a backlog item's inputs (MoSCoW's bucket is the schema's enum). */
const CHECKED_BACKLOG_METHODS = ["wsjf", "rice", "value-effort"] as const;

/** The engine's own keys: never something a write sets. */
const ENGINE_KEYS = new Set(["id", "updatedAt"]);

/**
 * What `next` sets differently from the stored item: each changed key with
 * its new value, and a key `next` no longer holds as undefined (a clear).
 * The id and `updatedAt` are the engine's, never a change. For a write
 * without the caller's patch at hand; an update judges the patch itself
 * (patchedFields).
 */
function backlogItemChanges(next: BacklogItem, current: BacklogItem): Partial<BacklogItem> {
  const a = next as unknown as Record<string, unknown>;
  const b = current as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const keys = Object.keys(b).concat(Object.keys(a).filter((k) => !(k in b)));
  for (const key of keys) {
    if (!ENGINE_KEYS.has(key) && a[key] !== b[key]) out[key] = a[key];
  }
  return out as Partial<BacklogItem>;
}

/**
 * The fields an update's patch sets, as validated (`next` is the patch
 * merged over the stored item): every key the caller sent, also one equal
 * to what the item stores, so a stored old default sent again is a choice,
 * as the hub's saveBacklogItem takes it. A key the schema doesn't know
 * (dropped from `next`) and the engine's keys are left out, and so is the
 * read-only legacy `value` sent back unchanged (an item echoed from list):
 * re-sending what is stored there is never a write.
 */
function patchedFields(
  next: BacklogItem,
  patch: Readonly<Record<string, unknown>>,
  current: BacklogItem
): Partial<BacklogItem> {
  const valid = next as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    if (ENGINE_KEYS.has(key) || !(key in valid)) continue;
    if (key === "value" && valid.value === current.value) continue;
    out[key] = valid[key];
  }
  return out as Partial<BacklogItem>;
}

/**
 * The problems with the inputs a write sets, by each method's own rule
 * (lib/prioritization/methods), as tool.prioritizer.add_item and the hub's
 * editors judge them: the WSJF parts and the one value field on the
 * Fibonacci steps, RICE's confidence and 0.5 effort minimum, the matrix
 * effort 1-10. `keep` is what the item reads as now, so a value it already
 * holds stays valid; inputs the write leaves as they are aren't judged (a
 * rename never fails on a legacy value). The legacy 1-10 `value` is never
 * written again.
 */
function backlogInputProblems(set: Partial<BacklogItem>, current?: BacklogItem): string[] {
  const problems = new Map<string, string>();
  if (set.value !== undefined) {
    problems.set(
      "value",
      "value: the old 1-10 matrix value is read-only; write businessValue (1, 2, 3, 5, 8, 13 or 20) instead."
    );
  }
  for (const id of CHECKED_BACKLOG_METHODS) {
    const m = method(id);
    const draft: Values = {};
    for (const input of m.inputs) {
      const v = input.backlogKey ? set[input.backlogKey] : undefined;
      if (typeof v === "number" || typeof v === "string") draft[input.key] = v;
    }
    if (Object.keys(draft).length === 0) continue;
    const checked = m.validate(
      draft,
      current && m.fromBacklog ? m.fromBacklog(current) : undefined
    );
    if (checked.ok) continue;
    for (const input of m.inputs) {
      const message = checked.errors[input.key];
      const key = input.backlogKey;
      if (message && key && input.key in draft && !problems.has(key)) {
        problems.set(key, `${key}: ${message}`);
      }
    }
  }
  return Array.from(problems.values());
}

/** What a backlog item's write reads besides the item (backlogWriteRows). */
interface BacklogWriteContext {
  /** The method rows, for an update of an item the new code never saved; else none. */
  rows: readonly PrioritizationItem[];
}

/** The method rows on a write's transport: the browser store's, or the caller's on the server. */
const prioritizationRowsOn = async (
  env: CrudEnv<BacklogItem>
): Promise<readonly PrioritizationItem[]> =>
  env.userId
    ? serverListEntities<PrioritizationItem>(env.userId, PRIORITIZATION_KIND)
    : (ws().prioritizations ?? []);

/**
 * The rows an update of an item the new code never saved works from: its
 * links made before Phase 7 may hold the values it reads as (methods
 * withLegacyLinks), and the ones that disagree with it are marked before
 * its stamp (markLegacyDifferences). None for a create or a stamped item:
 * nothing reads them there, so no list is fetched.
 */
async function backlogWriteRows(
  current: BacklogItem | undefined,
  env: CrudEnv<BacklogItem>
): Promise<BacklogWriteContext> {
  return { rows: current && !savedByEngine(current) ? await prioritizationRowsOn(env) : [] };
}

/**
 * The item as the engine saves it, the server twin of the hub's
 * saveBacklogItem: the inputs a write sets are checked first (nothing is
 * saved on a problem), a create is stamped as createBacklogItem stamps it,
 * and an update starts from the item as its links made before Phase 7 say
 * it reads (withLegacyLinks), takes each key the patch sets that differs
 * from what the item reads as (itemPatchChanges: a stored old default sent
 * again is a choice; a value equal to what it reads is no change) and
 * applies them through applyItemPatch, which clears the old-default
 * fingerprints in every method, drops the legacy `value` when
 * businessValue is written and stamps `updatedAt` (lib/prioritization/
 * defaults reads an unstamped item's old defaults as Not scored). An
 * update that changes nothing leaves the item as it is.
 */
function prepareBacklogItem(
  next: BacklogItem,
  current: BacklogItem | undefined,
  patch?: Readonly<Record<string, unknown>>,
  loaded?: BacklogWriteContext
): BacklogItem {
  const now = new Date().toISOString();
  if (!current) {
    const problems = backlogInputProblems(next);
    if (problems.length > 0) throw new Error(`${problems.join(" ")} Nothing was saved.`);
    return { ...next, updatedAt: now };
  }
  const base = withLegacyLinks(current, loaded?.rows ?? []);
  const set = itemPatchChanges(
    base,
    patch ? patchedFields(next, patch, current) : backlogItemChanges(next, current)
  );
  if (Object.keys(set).length === 0) return current;
  const problems = backlogInputProblems(set, base);
  if (problems.length > 0) throw new Error(`${problems.join(" ")} Nothing was saved.`);
  return applyItemPatch(base, set, now);
}

/**
 * The last step before a backlog item's create or update writes, on both
 * transports. A rank the write sets that another item holds is refused:
 * rank is the decided order, one place per item, and
 * tool.prioritizer.set_order saves a whole order. Then, as the hub's
 * saves do, the first save of an item the new code never saved marks its
 * legacy rows that disagree with it (markLegacyDifferences, from the item
 * as stored and the rows its save base was read from), so their tools
 * still ask which value to keep once the stamp is on.
 */
async function beforeBacklogItemWrite(
  next: BacklogItem,
  current: BacklogItem | undefined,
  env: CrudEnv<BacklogItem>,
  loaded?: BacklogWriteContext
): Promise<void> {
  if (next === current) return;
  if (typeof next.rank === "number" && next.rank !== current?.rank) {
    const holder = (await env.all()).find((b) => b.id !== next.id && b.rank === next.rank);
    if (holder) {
      throw new Error(
        `rank: ${next.rank} is already the place of “${holder.name}” (${holder.id}) in the decided order, and each place holds one item. Save a whole order with tool.prioritizer.set_order. Nothing was saved.`
      );
    }
  }
  if (!current || !loaded?.rows.length) return;
  const marks = markLegacyDifferences(current, loaded.rows, { now: next.updatedAt, after: next });
  if (marks.length === 0) return;
  if (env.userId) await serverBulkUpsertEntities(env.userId, PRIORITIZATION_KIND, marks);
  else for (const row of marks) ws().upsertPrioritization(row);
}

// Create and update go through the engine as the hub's writes do
// (backlogWriteRows, prepareBacklogItem, then beforeBacklogItemWrite's
// rank check and legacy marks). Delete keeps the method rows that scored
// the item on both transports: removeBacklogItem in the tab, the same
// rowsUnlinkedFrom server-side, each row frozen with the values it read
// through to the item, then unlinked.
defineCrudActions<BacklogItem, BacklogWriteContext>({
  toolId: "workspace.backlog_item",
  entityName: "backlog item",
  schema: BacklogItemSchema,
  selectAll: () => ws().backlogItems ?? [],
  upsert: (x) => ws().upsertBacklogItem(x),
  remove: (id) => ws().removeBacklogItem(id),
  generateId: () => `backlog_${nanoid(8)}`,
  load: backlogWriteRows,
  prepare: prepareBacklogItem,
  beforeWrite: beforeBacklogItemWrite,
  cascade: {
    describe:
      "The method rows that scored it (RICE, WSJF, MoSCoW, …) stay, unlinked, each keeping the values it showed.",
    server: async (userId, id) => {
      const [item, rows] = await Promise.all([
        serverGetEntity<BacklogItem>(userId, BACKLOG_ITEM_KIND, id),
        serverListEntities<PrioritizationItem>(userId, PRIORITIZATION_KIND),
      ]);
      const unlinked = rowsUnlinkedFrom(rows, id, item ?? undefined);
      if (unlinked.length > 0) {
        await serverBulkUpsertEntities(userId, PRIORITIZATION_KIND, unlinked);
      }
      await serverDeleteEntity(userId, BACKLOG_ITEM_KIND, id);
    },
  },
});

defineCrudActions<NpsResponse>({
  toolId: "workspace.nps_response",
  entityName: "NPS/CSAT response",
  schema: NpsResponseSchema,
  selectAll: () => ws().npsResponses ?? [],
  upsert: (x) => ws().upsertNpsResponse(x),
  remove: (id) => ws().removeNpsResponse(id),
  generateId: () => `nps_${nanoid(8)}`,
  prepare: (next, current, patch) =>
    withStoredTags(unlessRefused(next, npsWriteProblems(next, current, patch)), current, patch),
});

defineCrudActions<MoodEntry>({
  toolId: "workspace.mood_entry",
  entityName: "mood entry",
  schema: MoodEntrySchema,
  selectAll: () => ws().moodEntries ?? [],
  upsert: (x) => ws().upsertMoodEntry(x),
  remove: (id) => ws().removeMoodEntry(id),
  generateId: () => `mood_${nanoid(8)}`,
});

defineCrudActions<MoodPulse>({
  toolId: "workspace.mood_pulse",
  entityName: "anonymous mood pulse",
  schema: MoodPulseSchema,
  selectAll: () => ws().moodPulses ?? [],
  upsert: (x) => ws().upsertMoodPulse(x),
  remove: (id) => ws().removeMoodPulse(id),
  generateId: () => `moodPulse_${nanoid(8)}`,
});

// Kind MOOD_TRACKER_KIND (workspace:moodTrackerDoc), which is what
// kindFromToolId derives (the browser registers the same), so no serverKind
// override. A singleton: create needs MOOD_TRACKER_ID (see SingletonId).
defineCrudActions<MoodTrackerDoc>({
  toolId: "workspace.mood_tracker_doc",
  entityName: `mood tracker settings (singleton id ${MOOD_TRACKER_ID})`,
  schema: MoodTrackerDocSchema,
  selectAll: () => ws().moodTrackerDocs ?? [],
  upsert: (x) => ws().upsertMoodTrackerDoc(x),
  remove: (id) => ws().removeMoodTrackerDoc(id),
});

defineCrudActions<KanbanBoard>({
  toolId: "workspace.kanban_board",
  entityName: "kanban board",
  schema: KanbanBoardSchema,
  selectAll: () => ws().kanbanBoards ?? [],
  upsert: (x) => ws().upsertKanbanBoard(x),
  remove: (id) => ws().removeKanbanBoard(id),
  generateId: () => `kanban_${nanoid(8)}`,
  // The schema takes cards as loose records, so each card's flow fields are
  // cleaned and capped here (a bad blockLog, workType or demand), and a
  // card's blocked flag going on or off opens or closes a blocked spell, as
  // the store's own writes do (lib/flow/block-stamps). In the browser the
  // store then sees a log this write set and keeps it: nothing is stamped
  // twice.
  prepare: (next, current) =>
    stampBoardBlocks(
      { ...next, cards: next.cards.map((card) => cleanCardFlowFields(card)) },
      current
    ),
});

defineCrudActions<DependencyMap>({
  toolId: "workspace.dependency_map",
  entityName: "dependency map",
  schema: DependencyMapSchema,
  selectAll: () => ws().dependencyMaps ?? [],
  upsert: (x) => ws().upsertDependencyMap(x),
  remove: (id) => ws().removeDependencyMap(id),
  generateId: () => `depmap_${nanoid(8)}`,
});

defineCrudActions<ValueStreamStage>({
  toolId: "workspace.value_stream_stage",
  entityName: "value-stream stage",
  schema: ValueStreamStageSchema,
  selectAll: () => ws().valueStreamStages ?? [],
  upsert: (x) => ws().upsertValueStreamStage(x),
  remove: (id) => ws().removeValueStreamStage(id),
  generateId: () => `vsstage_${nanoid(8)}`,
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 42 — the tools plan's phase 1: Parking Lot, Root Cause, Product
 * Goal, Interrupt Buffer, the Scrum Master Notebook and Meeting Audit.
 *
 * New collections with no older rows, so each schema holds the caps the
 * pages use too (TOOL_TEXT_MAX, TOOL_LIST_MAX): a record a page saved always
 * validates, and an agent can't write one the page couldn't show. Every
 * field is listed, since update writes what the schema parsed. createdAt and
 * updatedAt are stamped on create and update (a value sent is ignored), so an
 * agent needn't send them. The times an agent may write (an interrupt's
 * loggedAt and resolvedAt, a goal's closedAt) must be ISO timestamps, so the
 * pages' gauges and sorting never meet "last Tuesday". Each toolId's suffix
 * camelCases to its registered kind (PARKING_LOT_ITEM_KIND, …), so no
 * serverKind override.
 * ────────────────────────────────────────────────────────────────── */

/** Text that can't be blank, capped at `max`. */
const Filled = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => v.trim() !== "", { message: "can't be blank" });

const StampedAt = z
  .string()
  .optional()
  .describe("ISO timestamp, stamped by every create and update (a value given is ignored).");

/** A time an agent may write: an ISO timestamp such as "2026-11-12T09:30:00Z", any UTC offset. */
const IsoTime = z.iso.datetime({ offset: true });

/** The shape of every id in the tool registry (lib/constants/tools.ts): "sm-notebook". */
const TOOL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The record with createdAt kept (now on create, or when the stored record
 * has none) and updatedAt now: what these CRUDs save. A createdAt or
 * updatedAt the caller sent is never kept.
 */
function stampedTimes<T extends { createdAt?: string; updatedAt?: string }>(
  next: T,
  current: T | undefined
): T {
  const now = new Date().toISOString();
  return { ...next, createdAt: current?.createdAt ?? now, updatedAt: now };
}

const ParkingLotItemSchema = z.object({
  id: z.string(),
  text: Filled(TOOL_TEXT_MAX.text).describe("The point, as raised."),
  meeting: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe('The meeting it came up in, such as "Daily Scrum".'),
  raisedBy: z.string().max(TOOL_TEXT_MAX.short).optional().describe("Who raised it."),
  status: z
    .enum(PARKING_LOT_STATUSES)
    .describe('"open" until it is discussed, sent to another tool or dropped.'),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where it was sent: the backlog, the Impediment Tracker or Retro Actions."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<ParkingLotItem>;

defineCrudActions<ParkingLotItem>({
  toolId: "workspace.parking_lot_item",
  entityName: "parking lot item",
  schema: ParkingLotItemSchema,
  selectAll: () => ws().parkingLotItems ?? [],
  upsert: (x) => ws().upsertParkingLotItem(x),
  remove: (id) => ws().removeParkingLotItem(id),
  generateId: () => `parking_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const RootCauseAnalysisSchema = z.object({
  id: z.string(),
  title: Filled(TOOL_TEXT_MAX.short),
  problem: z
    .string()
    .max(TOOL_TEXT_MAX.text)
    .describe("The problem as a fact: what happened, where and how often."),
  method: z.enum(ROOT_CAUSE_METHODS),
  whys: z
    .array(z.object({ id: z.string().min(1), text: z.string().max(TOOL_TEXT_MAX.text) }))
    .max(TOOL_LIST_MAX.whys)
    .describe("The 5 Whys chain in order; the first answers why the problem happened."),
  causes: z
    .array(
      z.object({
        id: z.string().min(1),
        // The page's caps (lib/root-cause/model): it rewrites anything longer.
        category: z.string().max(CATEGORY_MAX),
        text: z.string().max(TOOL_TEXT_MAX.text),
        count: z
          .number()
          .int()
          .min(0)
          .max(CAUSE_COUNT_MAX)
          .describe("How often it happened (the Pareto order)."),
      })
    )
    .max(TOOL_LIST_MAX.causes)
    .describe("Fishbone causes, each under a category such as people, process or tools."),
  rootCause: z.string().max(TOOL_TEXT_MAX.text).optional(),
  countermeasure: z.string().max(TOOL_TEXT_MAX.text).optional(),
  retroBoardId: z.string().optional().describe("The retro board it came from or was raised at."),
  postMortemId: z.string().optional().describe("The post-mortem it came from."),
  sourceRef: HandoffRefSchema.optional(),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where the countermeasure was sent (Retro Actions)."),
  loop: z
    .object({
      nodes: z
        .array(z.object({ id: z.string().min(1).max(64), text: Filled(LOOP_TEXT_MAX.node) }))
        .max(TOOL_LIST_MAX.loopNodes),
      links: z
        .array(
          z.object({
            id: z.string().min(1).max(64),
            from: z.string().min(1).max(64),
            to: z.string().min(1).max(64),
            polarity: z
              .enum(LOOP_POLARITIES)
              .describe("same: both move the same way (+); opposite: they move apart (−)."),
            delay: z.boolean().optional().describe("The effect comes later."),
          })
        )
        .max(TOOL_LIST_MAX.loopLinks),
      names: z
        .array(z.object({ key: z.string().max(1000), name: Filled(LOOP_TEXT_MAX.name) }))
        .max(TOOL_LIST_MAX.loopNames)
        .optional(),
    })
    .optional()
    .describe("Its causal loop: the things that go up or down, and the arrows between them."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<RootCauseAnalysis>;

defineCrudActions<RootCauseAnalysis>({
  toolId: "workspace.root_cause_analysis",
  entityName: "root-cause analysis (5 Whys or fishbone)",
  schema: RootCauseAnalysisSchema,
  selectAll: () => ws().rootCauseAnalyses ?? [],
  upsert: (x) => ws().upsertRootCauseAnalysis(x),
  remove: (id) => ws().removeRootCauseAnalysis(id),
  generateId: () => `rca_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const ProductGoalSchema = z.object({
  id: z.string(),
  statement: Filled(TOOL_TEXT_MAX.text).describe("The goal: one sentence about the outcome."),
  why: z.string().max(TOOL_TEXT_MAX.text).optional().describe("Why it matters."),
  measures: z
    .array(z.string().max(TOOL_TEXT_MAX.short))
    .max(TOOL_LIST_MAX.measures)
    .describe("How progress is measured, one short line each."),
  targetDate: IsoDay.optional(),
  status: z
    .enum(PRODUCT_GOAL_STATUSES)
    .describe(
      'At most one goal is "active": close the active one (achieved or abandoned) before making another active.'
    ),
  closedAt: IsoTime.optional().describe(
    "ISO time it was marked achieved or abandoned; stamped when the status closes it, cleared when it is active."
  ),
  note: z
    .string()
    .max(TOOL_TEXT_MAX.text)
    .optional()
    .describe("A note on the outcome, such as why it was abandoned."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<ProductGoal>;

/**
 * Times stamped, and `closedAt` with the status: set when a write leaves the
 * goal achieved or abandoned without one, cleared when it is active.
 */
function prepareProductGoal(next: ProductGoal, current: ProductGoal | undefined): ProductGoal {
  const out = stampedTimes(next, current);
  if (out.status === "active") {
    const { closedAt: _closed, ...open } = out;
    void _closed;
    return open;
  }
  return out.closedAt ? out : { ...out, closedAt: out.updatedAt };
}

/** A goal made active while another is active is refused: at most one active goal. */
async function beforeProductGoalWrite(
  next: ProductGoal,
  _current: ProductGoal | undefined,
  env: CrudEnv<ProductGoal>
): Promise<void> {
  if (next.status !== "active") return;
  const other = (await env.all()).find((g) => g.id !== next.id && g.status === "active");
  if (other) {
    throw new Error(
      `Another Product Goal is active (“${other.statement}”, ${other.id}). Mark it achieved or abandoned first: one goal is active at a time. Nothing was saved.`
    );
  }
}

defineCrudActions<ProductGoal>({
  toolId: "workspace.product_goal",
  entityName: "Product Goal (at most one active)",
  schema: ProductGoalSchema,
  selectAll: () => ws().productGoals ?? [],
  upsert: (x) => ws().upsertProductGoal(x),
  remove: (id) => ws().removeProductGoal(id),
  generateId: () => `goal_${nanoid(8)}`,
  prepare: prepareProductGoal,
  beforeWrite: beforeProductGoalWrite,
});

const InterruptItemSchema = z.object({
  id: z.string(),
  sprintId: z.string().optional().describe("The sprint it landed in."),
  title: Filled(TOOL_TEXT_MAX.text),
  kind: z.enum(INTERRUPT_KINDS),
  size: z.number().min(0).optional().describe("Its size in points, when known."),
  emergency: z.boolean().describe("It couldn't wait: the team stopped other work for it."),
  loggedAt: IsoTime.optional().describe(
    'ISO time it landed, such as "2026-11-12T09:30:00Z"; can be backdated. Stamped now on create when not given.'
  ),
  resolvedAt: z
    .union([IsoTime, z.literal("")])
    .optional()
    .describe('ISO time it was resolved; absent while open. "" reopens a resolved one.'),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where it was sent (the backlog, the Impediment Tracker)."),
  sourceRef: HandoffRefSchema.optional().describe(
    "The item it was sent from (a bug fixed now, from Bug Triage)."
  ),
}) as unknown as z.ZodType<InterruptItem>;

/**
 * loggedAt: a value sent (backdating) wins; otherwise the stored one, or now
 * on create. resolvedAt "" is how an agent reopens it (JSON has no
 * undefined), so the key goes: an open interrupt never holds one.
 */
function prepareInterruptItem(
  next: InterruptItem,
  current: InterruptItem | undefined
): InterruptItem {
  const { resolvedAt, ...rest } = next;
  const out: InterruptItem = {
    ...rest,
    loggedAt: next.loggedAt ?? current?.loggedAt ?? new Date().toISOString(),
  };
  return resolvedAt ? { ...out, resolvedAt } : out;
}

defineCrudActions<InterruptItem>({
  toolId: "workspace.interrupt_item",
  entityName: "interrupt (unplanned work in a sprint)",
  schema: InterruptItemSchema,
  selectAll: () => ws().interruptItems ?? [],
  upsert: (x) => ws().upsertInterruptItem(x),
  remove: (id) => ws().removeInterruptItem(id),
  generateId: () => `interrupt_${nanoid(8)}`,
  prepare: prepareInterruptItem,
});

const NotebookEntrySchema = z.object({
  id: z.string(),
  date: IsoDay.describe("The day the note is about."),
  title: z.string().max(TOOL_TEXT_MAX.short).optional(),
  body: Filled(TOOL_TEXT_MAX.long),
  tags: z.array(z.string().max(TOOL_TEXT_MAX.short)).max(TOOL_LIST_MAX.tags),
  event: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe('The Scrum event it came from, such as "daily-scrum" or "retro".'),
  // A tool id only (lowercase words joined by hyphens): the page links to
  // `/<id>`, so nothing written here may turn that into a link off the site
  // ("//evil.example") or into another path.
  linkedTool: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .regex(TOOL_ID_PATTERN, "a tool id, such as impediments")
    .optional()
    .describe('The tool it is about, by tool id, such as "impediments".'),
  sentTo: z
    .array(HandoffLinkSchema)
    .optional()
    .describe("Where it was sent (an impediment, a retro action)."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<NotebookEntry>;

defineCrudActions<NotebookEntry>({
  toolId: "workspace.notebook_entry",
  entityName: "Scrum Master Notebook entry",
  schema: NotebookEntrySchema,
  selectAll: () => ws().notebookEntries ?? [],
  upsert: (x) => ws().upsertNotebookEntry(x),
  remove: (id) => ws().removeNotebookEntry(id),
  generateId: () => `note_${nanoid(8)}`,
  // The schema checks only the day's shape: a day the calendar doesn't have
  // ("2026-02-30") is refused when a write sets or changes it. A stored one
  // the write leaves alone stays (the page shows it to fix).
  prepare: (next, current) =>
    stampedTimes(
      unlessRefused(
        next,
        next.date !== current?.date && !isDay(next.date)
          ? [`date ${next.date} is not a day on the calendar (YYYY-MM-DD).`]
          : []
      ),
      current
    ),
});

const MeetingAuditSchema = z.object({
  id: z.string(),
  meeting: Filled(TOOL_TEXT_MAX.short).describe("The meeting's name."),
  cadence: z.enum(MEETING_CADENCES),
  minutes: z
    .number()
    .positive()
    .max(24 * 60)
    .describe("Length of one occurrence, in minutes."),
  attendees: z.number().int().min(1).max(1000).describe("How many people attend."),
  purpose: z.string().max(TOOL_TEXT_MAX.text).describe("What it is for."),
  ratings: z
    .record(z.string().max(TOOL_TEXT_MAX.short), z.number())
    .refine((r) => Object.keys(r).length <= TOOL_LIST_MAX.ratings, {
      message: `at most ${TOOL_LIST_MAX.ratings} ratings`,
    })
    .describe("The team's ratings by the tool's question id."),
  verdict: z.enum(MEETING_VERDICTS).optional(),
  notes: z.string().max(TOOL_TEXT_MAX.long).optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<MeetingAudit>;

defineCrudActions<MeetingAudit>({
  toolId: "workspace.meeting_audit",
  entityName: "meeting audit (one recurring meeting)",
  schema: MeetingAuditSchema,
  selectAll: () => ws().meetingAudits ?? [],
  upsert: (x) => ws().upsertMeetingAudit(x),
  remove: (id) => ws().removeMeetingAudit(id),
  generateId: () => `meeting_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 22 — Canvas board (whiteboard) — board itself, not its objects.
 * Object-level actions live in `../tools/canvas.ts` because they have
 * canvas-specific semantics (z-ordering, world coords) that don't fit
 * the generic CRUD shape.
 * ────────────────────────────────────────────────────────────────── */

const WhiteboardSchema = z.object({
  id: z.string(),
  name: z.string(),
  defaultCamera: z.object({ x: z.number(), y: z.number(), zoom: z.number() }).optional(),
  template: z.string().optional(),
  // Listed so an update keeps it (the parse drops what it doesn't list);
  // read by the CRUD's prepare (boardSession), never by the schema.
  session: z
    .unknown()
    .optional()
    .describe(
      "The board session the owner's canvas saved (who runs the board, its settings). Leave it as it is."
    ),
  createdAt: z.string(),
  updatedAt: z.string(),
}) as unknown as z.ZodType<Whiteboard>;

/**
 * A board's session (lib/whiteboard/session) as the board keeps it: a
 * record for this board, its live run never kept, or none. The owner's
 * canvas saves it; an update carries it through as it was.
 */
function boardSession(next: Whiteboard): Whiteboard {
  if (next.session === undefined) return next;
  const read = validateSession(next.session, next.id);
  const out: Whiteboard = { ...next };
  if (read) out.session = savedSession(read);
  else delete out.session;
  return out;
}

/** What goes with a board, each naming it in `boardId`: what removeWhiteboard drops in the tab. */
const WHITEBOARD_CONTENT_KINDS = [
  "workspace:whiteboardObject",
  "workspace:whiteboardCommentThread",
  "workspace:whiteboardGroup",
  "workspace:whiteboardActivity",
];

defineCrudActions<Whiteboard>({
  toolId: "workspace.whiteboard",
  entityName: "whiteboard",
  schema: WhiteboardSchema,
  selectAll: () => ws().whiteboards ?? [],
  upsert: (x) => ws().upsertWhiteboard(x),
  remove: (id) => ws().removeWhiteboard(id),
  prepare: (next) => boardSession(next),
  // A board id names its Realtime channels (tool:canvas:room:<id>), so it
  // must not be guessable: nanoid's full 21 characters (~126 bits).
  generateId: () => `wb_${nanoid()}`,
  cascade: {
    describe:
      "Also deletes everything on it: its objects, comment threads, groups and activity log. There is no undo.",
    server: async (userId, id) => {
      await serverDeleteEntity(userId, "workspace:whiteboard", id);
      await serverDeleteContents(userId, WHITEBOARD_CONTENT_KINDS, "boardId", id);
    },
  },
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 43 — the tools plan's phase 2, by PR in plan order.
 *
 * New collections, so each schema holds the caps the pages use too, as in
 * Phase 42: a record a page saved always validates, and every field is
 * listed, since update writes what the schema parsed. createdAt and
 * updatedAt are stamped (stampedTimes), never taken from the caller. Each
 * toolId's suffix camelCases to its registered kind (EXAMPLE_MAP_KIND, …).
 * The records that can grow past a synced row's limit at their caps refuse
 * a row over ENTITY_ROW_MAX_BYTES (fitsRow), worded the same for each.
 * ────────────────────────────────────────────────────────────────── */

/** Whether a record fits one synced row (ENTITY_ROW_MAX_BYTES of UTF-8 JSON). */
const fitsRow = (row: unknown) =>
  new TextEncoder().encode(JSON.stringify(row)).length <= ENTITY_ROW_MAX_BYTES;

/** The refusal of a record too big for one row, naming what it is. */
const tooBigToSave = (entity: string) => ({
  message: `This ${entity} is too big to save. Shorten or remove some lines. Nothing was saved.`,
});

/** An id inside a record (a rule's, a node's): what the pages mint, and a bound on it. */
const ItemId = z.string().min(1).max(64);

/** Where an item was sent: one link per route, as every hand-off source records it. */
const SentTo = z.array(HandoffLinkSchema).optional();

/* P2.1 — Example Mapping. Planning Poker's estimates without a meeting
 * (pokerAsyncRounds) have no CRUD: their replies hold other people's names
 * and notes. */

const ExampleMapSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short).describe("The story it maps, as typed or its title."),
    storyId: z
      .string()
      .max(TOOL_TEXT_MAX.short)
      .optional()
      .describe("The backlog story it maps (a workspace.story id)."),
    rules: z
      .array(
        z.object({
          id: ItemId,
          text: z.string().max(TOOL_TEXT_MAX.short),
          sentTo: SentTo.describe('The story "Split by rule" made from it ("backlog-story").'),
        })
      )
      .max(TOOL_LIST_MAX.mapRules)
      .describe("The rules the story must follow."),
    examples: z
      .array(
        z
          .object({
            id: ItemId,
            ruleId: ItemId.describe("The rule it illustrates."),
            text: z.string().max(TOOL_TEXT_MAX.short),
            given: z.string().max(TOOL_TEXT_MAX.text).optional(),
            when: z.string().max(TOOL_TEXT_MAX.text).optional(),
            then: z.string().max(TOOL_TEXT_MAX.text).optional(),
          })
          .refine(
            (e) =>
              [e.given, e.when, e.then].every((v) => v === undefined) ||
              [e.given, e.when, e.then].every((v) => v !== undefined),
            { message: "an example has Given, When and Then all three, or none" }
          )
      )
      .max(TOOL_LIST_MAX.mapExamples)
      .describe("Concrete examples, each under a rule; Given, When and Then all three or none."),
    questions: z
      .array(
        z.object({
          id: ItemId,
          text: z.string().max(TOOL_TEXT_MAX.short),
          ruleId: ItemId.optional().describe("The rule it is about, when it is about one."),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional().describe("Who finds the answer."),
          status: z.enum(EXAMPLE_QUESTION_STATUSES),
          answer: z.string().max(TOOL_TEXT_MAX.text).optional(),
        })
      )
      .max(TOOL_LIST_MAX.mapQuestions)
      .describe("Questions nobody can answer yet."),
    verdict: z
      .enum(EXAMPLE_MAP_VERDICTS)
      .optional()
      .describe("Ready to build, split by rule, or not yet (waiting on answers)."),
    timeboxMinutes: z.number().int().min(5).max(60).optional(),
    sentAt: IsoTime.optional().describe("When its rules and examples were last sent to the story."),
    sentTo: SentTo.describe('Where it was sent: the story ("backlog-story").'),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  // The page reads a map with readMap, which drops an example whose rule isn't on the
  // map, so the next save would delete it with no word: refuse it here instead.
  .refine((m) => m.examples.every((e) => m.rules.some((r) => r.id === e.ruleId)), {
    message: "Every example goes under a rule on the map.",
  })
  .refine(fitsRow, tooBigToSave("example map")) as unknown as z.ZodType<ExampleMap>;

defineCrudActions<ExampleMap>({
  toolId: "workspace.example_map",
  entityName: "example map (a story's rules, examples and open questions)",
  schema: ExampleMapSchema,
  selectAll: () => ws().exampleMaps ?? [],
  upsert: (x) => ws().upsertExampleMap(x),
  remove: (id) => ws().removeExampleMap(id),
  generateId: () => `exmap_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/* P2.2 — Bug Triage, Hill Chart, Test Sessions and Notes to Actions. */

const BugReportSchema = z.object({
  id: z.string(),
  title: Filled(TOOL_TEXT_MAX.short).describe("The bug in one line."),
  steps: z.string().max(TOOL_TEXT_MAX.text).optional().describe("How to make it happen."),
  expected: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What should have happened."),
  actual: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What happened instead."),
  environment: z.string().max(TOOL_TEXT_MAX.short).optional(),
  area: z.string().max(TOOL_TEXT_MAX.short).optional().describe("The product area."),
  reportedBy: z.string().max(TOOL_TEXT_MAX.short).optional(),
  severity: z.enum(BUG_SEVERITIES).optional().describe("How bad it is."),
  priority: z.enum(BUG_PRIORITIES).optional().describe("How soon it needs fixing."),
  checks: z
    .object({
      dataLoss: z.boolean().optional(),
      security: z.boolean().optional(),
      workaround: z.boolean().optional(),
      blocksRelease: z.boolean().optional(),
      reach: z.enum(BUG_REACH).optional(),
    })
    .optional()
    .describe("The quick checks answered before it is placed on the grid."),
  status: z.enum(BUG_STATUSES),
  closeReason: z.enum(BUG_CLOSE_REASONS).optional().describe('Why it was closed ("closed").'),
  duplicateOf: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe('The bug it repeats (closed as "duplicate").'),
  triagedAt: IsoTime.optional(),
  closedAt: IsoTime.optional(),
  sourceRef: HandoffRefSchema.optional(),
  sentTo: SentTo.describe("Where it was sent: the backlog or an interrupt in the sprint."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<BugReport>;

defineCrudActions<BugReport>({
  toolId: "workspace.bug_report",
  entityName: "bug report (Bug Triage)",
  schema: BugReportSchema,
  selectAll: () => ws().bugReports ?? [],
  upsert: (x) => ws().upsertBugReport(x),
  remove: (id) => ws().removeBugReport(id),
  generateId: () => `bug_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/** A spot on the hill: a whole number from 0 (just started) to 100 (done); 50 is the top. */
const HillPosition = z.number().int().min(0).max(100);

const HillChartSchema = z.object({
  id: z.string(),
  title: Filled(TOOL_TEXT_MAX.short),
  about: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What it covers."),
  sprintId: z.string().max(TOOL_TEXT_MAX.short).optional(),
  epicId: z.string().max(TOOL_TEXT_MAX.short).optional(),
  scopes: z
    .array(
      z.object({
        id: ItemId,
        title: z.string().max(TOOL_TEXT_MAX.short),
        position: HillPosition.describe(
          "Uphill (below 50) while it is being worked out, downhill after; 100 is done."
        ),
        storyId: z.string().max(TOOL_TEXT_MAX.short).optional(),
        epicId: z.string().max(TOOL_TEXT_MAX.short).optional(),
        note: z.string().max(TOOL_TEXT_MAX.capture).optional(),
        movedAt: IsoTime.describe("When its position last changed."),
        doneAt: IsoTime.optional(),
        sentTo: SentTo.describe("Where it was sent (an impediment, when it is stuck)."),
      })
    )
    .max(TOOL_LIST_MAX.hillScopes)
    .describe("The pieces of work on the hill."),
  checkIns: z
    .array(
      z.object({
        id: ItemId,
        at: IsoTime,
        positions: z
          .array(z.object({ scopeId: ItemId, position: HillPosition }))
          .max(TOOL_LIST_MAX.hillScopes),
        note: z.string().max(TOOL_TEXT_MAX.capture).optional(),
      })
    )
    .max(TOOL_LIST_MAX.hillCheckIns)
    .describe("Weekly check-ins, oldest first: every scope's position at the time."),
  archived: z.boolean().optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<HillChart>;

defineCrudActions<HillChart>({
  toolId: "workspace.hill_chart",
  entityName: "hill chart (scopes uphill or downhill, with weekly check-ins)",
  schema: HillChartSchema,
  selectAll: () => ws().hillCharts ?? [],
  upsert: (x) => ws().upsertHillChart(x),
  remove: (id) => ws().removeHillChart(id),
  generateId: () => `hill_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/** A whole percent. */
const Percent = z.number().int().min(0).max(100);

const TestSessionSchema = z
  .object({
    id: z.string(),
    charter: z
      .object({
        target: Filled(TOOL_TEXT_MAX.short).describe("What to explore."),
        using: z.string().max(TOOL_TEXT_MAX.short).optional().describe("With what."),
        toLearn: z.string().max(TOOL_TEXT_MAX.text).describe("What you want to learn."),
      })
      .describe("What the session explores, with what, and what it wants to learn."),
    tester: z.string().max(TOOL_TEXT_MAX.short).optional(),
    storyId: z.string().max(TOOL_TEXT_MAX.short).optional(),
    area: z.string().max(TOOL_TEXT_MAX.short).optional(),
    minutes: z.number().int().min(15).max(240).describe("Its length in minutes."),
    status: z.enum(TEST_SESSION_STATUSES),
    startedAt: IsoTime.optional(),
    endedAt: IsoTime.optional(),
    coverage: z
      .enum(TEST_SESSION_COVERAGE)
      .optional()
      .describe("How much of the charter it covered."),
    split: z
      .object({ testing: Percent, bugs: Percent, setup: Percent })
      .refine((s) => s.testing + s.bugs + s.setup === 100, {
        message: "the time split adds up to 100",
      })
      .optional()
      .describe("How the time split between testing, bugs and setup, in whole percents (sum 100)."),
    notes: z
      .array(
        z.object({
          id: ItemId,
          at: IsoTime,
          kind: z.enum(TEST_NOTE_KINDS),
          text: z.string().max(TOOL_TEXT_MAX.capture),
          sentTo: SentTo.describe("Where it was sent (a bug, to Bug Triage)."),
        })
      )
      .max(TOOL_LIST_MAX.sessionNotes)
      .describe("Notes, bugs, questions and ideas, one line each."),
    debrief: z.string().max(TOOL_TEXT_MAX.text).optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("test session")) as unknown as z.ZodType<TestSession>;

defineCrudActions<TestSession>({
  toolId: "workspace.test_session",
  entityName: "exploratory test session (a charter, notes and a debrief)",
  schema: TestSessionSchema,
  selectAll: () => ws().testSessions ?? [],
  upsert: (x) => ws().upsertTestSession(x),
  remove: (id) => ws().removeTestSession(id),
  generateId: () => `tsess_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const MeetingNoteSchema = z
  .object({
    id: z.string(),
    meeting: z.string().max(TOOL_TEXT_MAX.short).optional().describe("The meeting's name."),
    date: IsoDay.describe("The day of the meeting."),
    text: z
      .string()
      .max(TOOL_TEXT_MAX.paste)
      .describe('The pasted notes; "" once they are forgotten.'),
    forgottenAt: IsoTime.optional().describe("When the pasted text was forgotten."),
    items: z
      .array(
        z.object({
          id: ItemId,
          kind: z.enum(MEETING_NOTE_ITEM_KINDS),
          text: z.string().max(TOOL_TEXT_MAX.short),
          detail: z.string().max(TOOL_TEXT_MAX.text).optional(),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
          due: IsoDay.optional(),
          quote: z
            .string()
            .max(TOOL_TEXT_MAX.short)
            .optional()
            .describe("The line of the notes it came from."),
          status: z.enum(MEETING_NOTE_ITEM_STATUSES),
          keptAt: IsoTime,
          sentTo: SentTo.describe("Where it was sent: one link per route."),
        })
      )
      .max(TOOL_LIST_MAX.noteItems)
      .describe("The actions, decisions, blockers, stories, bugs and questions kept."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("meeting note")) as unknown as z.ZodType<MeetingNote>;

defineCrudActions<MeetingNote>({
  toolId: "workspace.meeting_note",
  entityName: "meeting note (pasted notes and the items kept from them)",
  schema: MeetingNoteSchema,
  selectAll: () => ws().meetingNotes ?? [],
  upsert: (x) => ws().upsertMeetingNote(x),
  remove: (id) => ws().removeMeetingNote(id),
  generateId: () => `mnote_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/* P2.3 — Product Canvas. Its items are the sectioned kit's, keyed by the
 * format's section ids (sectionsSchema). The CRUD can't tell a list box
 * from a long one without the format catalog, so every item takes up to
 * TOOL_TEXT_MAX.text; the page's own per-kind caps are its write guard. */

const ProductCanvasSchema = z
  .object({
    id: z.string(),
    format: z.enum(PRODUCT_CANVAS_FORMATS),
    title: Filled(TOOL_TEXT_MAX.short),
    sections: sectionsSchema({
      itemMax: TOOL_TEXT_MAX.text,
      itemExtra: {
        detail: z.string().max(TOOL_TEXT_MAX.text).optional(),
        evidence: z
          .enum(PRODUCT_CANVAS_EVIDENCE)
          .optional()
          .describe("A known fact, or an assumption still to test."),
        links: z.array(z.string().max(40)).max(TOOL_LIST_MAX.itemLinks).optional(),
        promptId: z
          .string()
          .max(TOOL_TEXT_MAX.short)
          .optional()
          .describe("The hard question it answers."),
        niceToHave: z.boolean().optional(),
      },
      totalMax: TOOL_LIST_MAX.canvasItems,
    }).describe("The items by the format's section id."),
    appetiteWeeks: z
      .number()
      .int()
      .min(1)
      .max(PRODUCT_CANVAS_MAX.weeks)
      .optional()
      .describe("A Shape Up pitch's appetite, in weeks."),
    intake: z
      .object({
        requesters: z.array(z.string().max(TOOL_TEXT_MAX.short)).max(TOOL_LIST_MAX.requesters),
        source: z.enum(PRODUCT_IDEA_SOURCES),
        demand: z
          .number()
          .int()
          .min(1)
          .max(PRODUCT_CANVAS_MAX.demand)
          .describe("How many asked for it."),
        status: z.enum(PRODUCT_IDEA_STATUSES),
        mergedInto: z.string().max(TOOL_TEXT_MAX.short).optional(),
        note: z.string().max(TOOL_TEXT_MAX.text).optional(),
      })
      .optional()
      .describe("The idea inbox's fields: who asked, where from, how many, and its status."),
    decision: z
      .object({
        verdict: z.enum(PRODUCT_CASE_VERDICTS),
        note: z.string().max(TOOL_TEXT_MAX.text).optional(),
        decidedAt: IsoTime.optional(),
      })
      .optional()
      .describe("A business case's decision."),
    bet: z
      .object({
        status: z.enum(PRODUCT_BET_STATUSES),
        cycle: z.number().int().min(1).max(PRODUCT_CANVAS_MAX.cycle).optional(),
        start: IsoDay.optional(),
        weeks: z.number().int().min(1).max(PRODUCT_CANVAS_MAX.weeks).optional(),
        decidedAt: IsoTime.optional(),
      })
      .optional()
      .describe("A Shape Up pitch's place on the betting table."),
    productGoalId: z
      .string()
      .max(TOOL_TEXT_MAX.short)
      .optional()
      .describe("The Product Goal it was drafted from."),
    sentTo: SentTo,
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("product canvas")) as unknown as z.ZodType<ProductCanvas>;

defineCrudActions<ProductCanvas>({
  toolId: "workspace.product_canvas",
  entityName:
    "product canvas (a product vision, value proposition, idea in the inbox, Lean UX canvas, PR/FAQ, lean business case or Shape Up pitch)",
  schema: ProductCanvasSchema,
  selectAll: () => ws().productCanvases ?? [],
  upsert: (x) => ws().upsertProductCanvas(x),
  remove: (id) => ws().removeProductCanvas(id),
  generateId: () => `pcanvas_${nanoid(8)}`,
  prepare: (next, current) =>
    stampedTimes(unlessRefused(next, productCanvasWriteProblems(next, current)), current),
});

/* P2.4 — Impact Map and Strategy Tree (one StrategyMap entity, by format)
 * and the Persona Library. A map's tree rules (one root, each node one
 * level below its parent, the impact map's own fields) are judged by
 * strategyMapProblems on both transports. */

const StrategyMapSchema = z
  .object({
    id: z.string(),
    format: z
      .enum(STRATEGY_MAP_FORMATS)
      .describe("An impact map, or a strategy tree's shape; fixed once the map is made."),
    title: Filled(TOOL_TEXT_MAX.short),
    nodes: z
      .array(
        z.object({
          id: ItemId,
          parentId: ItemId.nullable().describe("The node above it; null for the root."),
          level: z
            .number()
            .int()
            .min(0)
            .max(3)
            .describe("0 the root; impact map: 1 actor, 2 impact, 3 deliverable."),
          text: Filled(TOOL_TEXT_MAX.short),
          detail: z.string().max(TOOL_TEXT_MAX.text).optional(),
          measure: z.string().max(TOOL_TEXT_MAX.short).optional(),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
          status: z
            .enum(STRATEGY_NODE_STATUSES)
            .optional()
            .describe("A strategy tree's part only."),
          note: z.string().max(TOOL_TEXT_MAX.text).optional().describe("A strategy tree's only."),
          personaId: z
            .string()
            .max(TOOL_TEXT_MAX.short)
            .optional()
            .describe("The persona an impact map's actor (level 1) is."),
          focus: z.boolean().optional().describe("The impact map's one focus impact (level 2)."),
          sentTo: SentTo,
        })
      )
      .max(TOOL_LIST_MAX.strategyNodes)
      .describe("The tree: one root at level 0, each node one level below its parent."),
    productGoalId: z.string().max(TOOL_TEXT_MAX.short).optional(),
    targetDate: IsoDay.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("strategy map")) as unknown as z.ZodType<StrategyMap>;

defineCrudActions<StrategyMap>({
  toolId: "workspace.strategy_map",
  entityName:
    "strategy map (an impact map, or a DIBB, Lean Value Tree or Hoshin Kanri strategy tree)",
  schema: StrategyMapSchema,
  selectAll: () => ws().strategyMaps ?? [],
  upsert: (x) => ws().upsertStrategyMap(x),
  remove: (id) => ws().removeStrategyMap(id),
  generateId: () => `strategyMap_${nanoid(8)}`,
  prepare: (next, current) =>
    stampedTimes(unlessRefused(next, strategyMapProblems(next, current)), current),
});

/** A persona's goals, frustrations or habits: short points, at most TOOL_LIST_MAX.personaPoints. */
const PersonaPoints = z.array(z.string().max(TOOL_TEXT_MAX.short)).max(TOOL_LIST_MAX.personaPoints);

const PersonaSchema = z.object({
  id: z.string(),
  name: Filled(TOOL_TEXT_MAX.short).describe("A made-up name."),
  role: Filled(TOOL_TEXT_MAX.short),
  summary: z.string().max(TOOL_TEXT_MAX.text).optional(),
  tier: z.enum(PERSONA_TIERS).describe("A main, secondary or anti-persona."),
  evidence: z.enum(PERSONA_EVIDENCE).describe("How much of it comes from research."),
  goals: PersonaPoints,
  pains: PersonaPoints.describe("Frustrations."),
  behaviours: PersonaPoints.describe("Habits: how they work."),
  quote: z.string().max(TOOL_TEXT_MAX.short).optional(),
  context: z.string().max(TOOL_TEXT_MAX.text).optional(),
  tags: z.array(z.string().max(TOOL_TEXT_MAX.short)).max(TOOL_LIST_MAX.tags),
  interviewIds: z
    .array(z.string().max(TOOL_TEXT_MAX.short))
    .max(TOOL_LIST_MAX.personaInterviews)
    .optional()
    .describe("The User Interview Log interviews it comes from."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<Persona>;

defineCrudActions<Persona>({
  toolId: "workspace.persona",
  entityName: "persona (someone the team builds for)",
  schema: PersonaSchema,
  selectAll: () => ws().personas ?? [],
  upsert: (x) => ws().upsertPersona(x),
  remove: (id) => ws().removePersona(id),
  generateId: () => `persona_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/* P2.5 — Product Metrics, the A/B Calculator and the EBM Dashboard. */

/** A day an agent writes: the YYYY-MM-DD shape, and a day the calendar has. */
const CalendarDay = IsoDay.refine(isDay, { message: "a day on the calendar (YYYY-MM-DD)" });

const ProductMetricSchema = z.object({
  id: z.string(),
  name: Filled(TOOL_TEXT_MAX.short),
  definition: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What it means."),
  unit: z.string().max(HYPOTHESIS_UNIT_MAX).optional(),
  direction: z.enum(["increase", "decrease"]).describe("Which way counts as progress."),
  baseline: z.number().finite().optional(),
  target: z.number().finite().optional(),
  owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
  role: z
    .enum(METRIC_ROLES)
    .optional()
    .describe(
      `The North Star (one) or one of its inputs (at most ${TOOL_LIST_MAX.northStarInputs}).`
    ),
  heart: z
    .object({
      category: z.enum(HEART_CATEGORIES),
      feature: Filled(TOOL_TEXT_MAX.short),
      goal: z.string().max(TOOL_TEXT_MAX.short).optional(),
      signal: z.string().max(TOOL_TEXT_MAX.short).optional(),
    })
    .optional()
    .describe("Its HEART goal for one feature: one metric per feature and category."),
  aarrr: z.enum(AARRR_STAGES).optional().describe("Its funnel stage: one metric per stage."),
  kva: z.enum(EBM_VALUE_AREAS).optional().describe("Its EBM key value area (an EBM measure)."),
  source: z
    .enum(METRIC_SOURCE_IDS)
    .optional()
    .describe("The toolkit's own number its readings come from."),
  readings: z
    .array(
      z.object({
        id: ItemId,
        date: CalendarDay,
        value: z.number().finite(),
        note: z.string().max(TOOL_TEXT_MAX.short).optional(),
        origin: z
          .enum(["typed", ...METRIC_SOURCE_IDS])
          .optional()
          .describe(
            "Where it came from: typed (by a person or an agent), or the toolkit source it was read from. Send it back as read, or leave it out: a reading the row holds keeps its stored origin while its day and value stay the same, and one whose day or value you change is stored as typed. A new reading without one is stored as typed. A reading saved before origins were kept has none."
          ),
      })
    )
    .max(KR_CHECK_IN_CAP)
    .describe(
      `Dated readings, at most ${KR_CHECK_IN_CAP}; stored oldest first, one per day (a later one on the same day replaces it).`
    ),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<ProductMetric>;

type MetricReadingRow = ProductMetric["readings"][number];

/**
 * A written reading's origin. A reading new to the row keeps the origin it
 * gives, and with none is typed: an agent wrote it. A reading the row holds,
 * sent back on the same day with the same value, keeps the origin it gives,
 * and with none the stored one (none for a reading saved before origins were
 * kept). One whose day or value changed is typed when it gives none or gives
 * back the origin it holds: the schema asks for that back as read, so it
 * says nothing about the new number. Another origin it gives is kept.
 */
function readingWithOrigin(
  reading: MetricReadingRow,
  held: MetricReadingRow | undefined
): MetricReadingRow {
  const typed = { ...reading, origin: "typed" as const };
  if (!held) return reading.origin ? reading : typed;
  if (held.date === reading.date && held.value === reading.value) {
    return reading.origin || !held.origin ? reading : { ...reading, origin: held.origin };
  }
  return reading.origin && reading.origin !== held.origin ? reading : typed;
}

/**
 * Times stamped, and the readings oldest first, one per day: the later one
 * on a day wins. Each reading's origin as readingWithOrigin gives it.
 */
function prepareProductMetric(
  next: ProductMetric,
  current: ProductMetric | undefined
): ProductMetric {
  const held = new Map((current?.readings ?? []).map((r) => [r.id, r]));
  const byDay = new Map<string, MetricReadingRow>();
  for (const reading of next.readings) {
    byDay.set(reading.date, readingWithOrigin(reading, held.get(reading.id)));
  }
  const readings = Array.from(byDay.values()).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  );
  return stampedTimes({ ...next, readings }, current);
}

/**
 * One North Star, at most TOOL_LIST_MAX.northStarInputs inputs, one metric
 * per funnel stage and per HEART feature and category, and at most
 * TOOL_LIST_MAX.productMetrics metrics, each counted among the rows of the
 * same kind (real rows apart from the example's).
 */
async function beforeProductMetricWrite(
  next: ProductMetric,
  current: ProductMetric | undefined,
  env: CrudEnv<ProductMetric>
): Promise<void> {
  const example = isExampleId(next.id);
  const others = (await env.all()).filter((m) => m.id !== next.id && isExampleId(m.id) === example);
  const problems: string[] = [];
  const northStar = others.find((m) => m.role === "north-star");
  if (next.role === "north-star" && northStar) {
    problems.push(
      `Another metric is the North Star (“${northStar.name}”, ${northStar.id}). Make it an input or clear its role first: there is one North Star.`
    );
  }
  const inputs = others.filter((m) => m.role === "input");
  if (next.role === "input" && inputs.length >= TOOL_LIST_MAX.northStarInputs) {
    problems.push(
      `The North Star already has ${inputs.length} inputs, the most it takes. Remove one or clear its role first.`
    );
  }
  const onStage = next.aarrr ? others.find((m) => m.aarrr === next.aarrr) : undefined;
  if (onStage) {
    problems.push(
      `Another metric is on the ${next.aarrr} stage (“${onStage.name}”, ${onStage.id}): one metric per funnel stage.`
    );
  }
  const heart = next.heart;
  const feature = heart?.feature.trim().toLowerCase();
  const sameGoal = heart
    ? others.find(
        (m) =>
          m.heart?.category === heart.category && m.heart.feature.trim().toLowerCase() === feature
      )
    : undefined;
  if (heart && sameGoal) {
    problems.push(
      `Another metric covers ${heart.category} for “${heart.feature.trim()}” (“${sameGoal.name}”, ${sameGoal.id}): one metric per HEART feature and category.`
    );
  }
  if (!current && others.length >= TOOL_LIST_MAX.productMetrics) {
    problems.push(
      `There are already ${others.length} metrics, the most the tool keeps. Remove one first.`
    );
  }
  // An EBM measure read from the toolkit takes the source's own area and direction.
  if (next.kva && next.source) {
    const wrong = sourceProblem(next.kva, next.source, next.direction);
    if (wrong) problems.push(wrong);
  }
  unlessRefused(next, problems);
}

defineCrudActions<ProductMetric>({
  toolId: "workspace.product_metric",
  entityName:
    "product metric (a North Star, an input, a HEART goal, a funnel stage or an EBM measure)",
  schema: ProductMetricSchema,
  selectAll: () => ws().productMetrics ?? [],
  upsert: (x) => ws().upsertProductMetric(x),
  remove: (id) => ws().removeProductMetric(id),
  generateId: () => `metric_${nanoid(8)}`,
  prepare: prepareProductMetric,
  beforeWrite: beforeProductMetricWrite,
});

/** A whole-number count, 0 or more. */
const Count = z.number().int().min(0);

const AbTestSchema = z.object({
  id: z.string(),
  name: Filled(TOOL_TEXT_MAX.short),
  question: z.string().max(TOOL_TEXT_MAX.text).optional(),
  metricName: z.string().max(TOOL_TEXT_MAX.short).optional(),
  metricId: z.string().max(TOOL_TEXT_MAX.short).optional().describe("The product metric it moves."),
  hypothesisId: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe("The hypothesis it tests (Hypothesis Tracker)."),
  plan: z
    .object({
      baseline: z.number().min(0).max(1).describe("The current conversion rate, a fraction."),
      mde: z.number().positive().finite().describe("The smallest change worth finding."),
      mdeMode: z.enum(["relative", "absolute"]),
      confidence: z.union([z.literal(0.9), z.literal(0.95), z.literal(0.99)]),
      power: z.union([z.literal(0.8), z.literal(0.9)]),
      sided: z.enum(["two", "one"]),
      dailyTraffic: z.number().int().positive().optional().describe("Visitors a day."),
      direction: z
        .enum(["increase", "decrease"])
        .optional()
        .describe("Which way the rate should move; left out, it should rise."),
      shareA: z
        .number()
        .min(0.01)
        .max(0.99)
        .optional()
        .describe("The share of visitors planned for A; left out, an even split."),
    })
    .refine((p) => p.mdeMode === "relative" || p.mde <= 1, {
      message: "an absolute smallest change is a fraction, at most 1",
    })
    .describe("The plan, every rate a fraction from 0 to 1."),
  variants: z
    .array(
      z
        .object({
          id: ItemId,
          name: z.string().max(TOOL_TEXT_MAX.short),
          visitors: Count,
          conversions: Count,
        })
        .refine((v) => v.conversions <= v.visitors, {
          message: "conversions are at most visitors",
        })
    )
    .length(2)
    .describe("Exactly two: the control, then B."),
  guardrails: z
    .array(
      z.object({
        name: z.string().max(TOOL_TEXT_MAX.short),
        why: z.string().max(TOOL_TEXT_MAX.text).optional(),
      })
    )
    .max(TOOL_LIST_MAX.abGuardrails)
    .optional(),
  status: z.enum(AB_TEST_STATUSES),
  startedOn: IsoDay.optional(),
  endedOn: IsoDay.optional(),
  decision: z.enum(AB_DECISIONS).optional(),
  note: z.string().max(TOOL_TEXT_MAX.text).optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<AbTest>;

defineCrudActions<AbTest>({
  toolId: "workspace.ab_test",
  entityName: "A/B test (its plan, two versions' counts and the decision)",
  schema: AbTestSchema,
  selectAll: () => ws().abTests ?? [],
  upsert: (x) => ws().upsertAbTest(x),
  remove: (id) => ws().removeAbTest(id),
  generateId: () => `abtest_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/** A key value area's score, from 0 to 1. */
const AreaScore = z.number().min(0).max(1);

const EbmBoardSchema = z.object({
  id: SingletonId(EBM_BOARD_ID),
  strategicGoal: z.string().max(TOOL_TEXT_MAX.text).optional(),
  strategicWhy: z.string().max(TOOL_TEXT_MAX.text).optional().describe("Why it matters."),
  reviews: z
    .array(
      z.object({
        id: ItemId,
        date: IsoDay,
        focus: z.enum(EBM_VALUE_AREAS).describe("The area to focus on next."),
        note: z.string().max(TOOL_TEXT_MAX.text).optional(),
        areas: z
          .object(Object.fromEntries(EBM_VALUE_AREAS.map((area) => [area, AreaScore.optional()])))
          .describe("Each area's score, 0 to 1; an area left out was not measured."),
      })
    )
    .max(TOOL_LIST_MAX.ebmReviews)
    .describe("Recorded reviews, oldest first."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<EbmBoard>;

// A singleton: create needs EBM_BOARD_ID (see SingletonId). The measures are
// workspace.product_metric rows with kva set.
defineCrudActions<EbmBoard>({
  toolId: "workspace.ebm_board",
  entityName: "EBM board (the strategic goal and the reviews; one document)",
  schema: EbmBoardSchema,
  selectAll: () => ws().ebmBoards ?? [],
  upsert: (x) => ws().upsertEbmBoard(x),
  remove: (id) => ws().removeEbmBoard(id),
  prepare: (next, current) => stampedTimes(next, current),
});

/* P2.6 — Kanban's Definition of Workflow, one document. Flow Insights reads
 * its work-type targets; the stories' and cards' work types and blocked
 * spells ride StorySchema above and the Kanban board's cards. Every policy
 * and short text is capped at TOOL_TEXT_MAX.short, so 12 saved versions
 * keep the row small. */

const KANBAN_COLUMNS = ["backlog", "ready", "in_progress", "review", "done"] as const;
const KANBAN_CLASSES = ["standard", "expedite", "fixed_date", "intangible"] as const;

/** The workflow fields a saved version keeps a copy of. */
const WorkflowFields = {
  board: z.enum(["sprint", "flow"]).optional().describe("The board it describes."),
  workItem: z.string().max(TOOL_TEXT_MAX.short).optional().describe("What one item of work is."),
  startPoint: z.string().max(TOOL_TEXT_MAX.short).optional(),
  finishPoint: z.string().max(TOOL_TEXT_MAX.short).optional(),
  workTypes: z
    .array(
      z.object({
        type: z.enum(WORK_TYPES),
        meaning: z.string().max(TOOL_TEXT_MAX.short).optional(),
        targetPct: Percent.optional().describe("The target share of finished work, 0–100."),
      })
    )
    .max(WORK_TYPES.length)
    .optional(),
  policies: z
    .array(
      z.object({
        stage: z.string().max(20),
        enter: z.string().max(TOOL_TEXT_MAX.short).optional(),
        exit: z.string().max(TOOL_TEXT_MAX.short).optional(),
      })
    )
    .max(6)
    .optional()
    .describe("When work enters and leaves each stage."),
  classPolicies: z
    .array(z.object({ class: z.enum(KANBAN_CLASSES), policy: z.string().max(TOOL_TEXT_MAX.short) }))
    .max(KANBAN_CLASSES.length)
    .optional(),
  wipPolicy: z.string().max(TOOL_TEXT_MAX.short).optional(),
  pullPolicy: z.string().max(TOOL_TEXT_MAX.short).optional(),
  blockerPolicy: z.string().max(TOOL_TEXT_MAX.short).optional(),
  sle: z
    .object({
      days: z.number().int().min(1).max(365),
      pct: z.literal(WORKFLOW_SLE_PERCENTILES),
    })
    .optional()
    .describe("The service level expectation: pct percent of items finish within days."),
};

const WorkflowDefinitionSchema = z.object({
  id: SingletonId(WORKFLOW_DEFINITION_ID),
  ...WorkflowFields,
  statik: z
    .object({
      inside: z.string().max(TOOL_TEXT_MAX.text).optional(),
      outside: z.string().max(TOOL_TEXT_MAX.text).optional(),
      demand: z.string().max(TOOL_TEXT_MAX.text).optional(),
      capability: z.string().max(TOOL_TEXT_MAX.text).optional(),
      workflow: z.string().max(TOOL_TEXT_MAX.text).optional(),
      classes: z.string().max(TOOL_TEXT_MAX.text).optional(),
      design: z.string().max(TOOL_TEXT_MAX.text).optional(),
      rollout: z.string().max(TOOL_TEXT_MAX.text).optional(),
    })
    .optional()
    .describe("Notes from the STATIK steps, one per step."),
  cadences: z
    .array(
      z.object({
        id: ItemId,
        name: Filled(TOOL_TEXT_MAX.short),
        cadence: z.enum(MEETING_CADENCES),
        minutes: z.number().int().min(5).max(240).optional(),
        purpose: z.string().max(TOOL_TEXT_MAX.short).optional(),
      })
    )
    .max(TOOL_LIST_MAX.kanbanCadences)
    .optional()
    .describe("The team's recurring Kanban meetings."),
  versions: z
    .array(
      z.object({
        version: z.number().int().min(1),
        savedAt: z.string(),
        note: z.string().max(TOOL_TEXT_MAX.short).optional(),
        expect: z.string().max(TOOL_TEXT_MAX.short).optional(),
        snapshot: z.object({
          ...WorkflowFields,
          wipLimits: z.partialRecord(z.enum(KANBAN_COLUMNS), z.number()),
        }),
      })
    )
    .max(TOOL_LIST_MAX.workflowVersions)
    .optional()
    .describe(
      `Saved versions, oldest first (the latest ${TOOL_LIST_MAX.workflowVersions}), each with the board's WIP limits at the time.`
    ),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<WorkflowDefinition>;

// A singleton: create needs WORKFLOW_DEFINITION_ID (see SingletonId).
defineCrudActions<WorkflowDefinition>({
  toolId: "workspace.workflow_definition",
  entityName: "workflow definition (Kanban's Definition of Workflow; one document)",
  schema: WorkflowDefinitionSchema,
  selectAll: () => ws().workflowDefinitions ?? [],
  upsert: (x) => ws().upsertWorkflowDefinition(x),
  remove: (id) => ws().removeWorkflowDefinition(id),
  prepare: (next, current) => stampedTimes(next, current),
});

/* P2.7 — Improve: an A3 or an Improvement Kata. Root Cause's causal loop
 * rides RootCauseAnalysisSchema (Phase 42 block) and a retro card's day the
 * retro board's cards. Only the title can't be blank: between "Reached it"
 * and the next target a Kata's target text is blank, and updates must still
 * be taken. */

const ImprovementConditionSchema = z.object({
  text: z.string().max(TOOL_TEXT_MAX.text),
  metric: z.string().max(TOOL_TEXT_MAX.short).optional().describe("What is measured."),
  value: z.number().finite().optional(),
  unit: z.string().max(IMPROVEMENT_UNIT_MAX).optional(),
  date: IsoDay.optional(),
});

const ImprovementSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short),
    method: z
      .enum(IMPROVEMENT_METHODS)
      .describe("An A3 or an Improvement Kata; fixed when it starts."),
    status: z
      .enum(IMPROVEMENT_STATUSES)
      .describe("closedAt is stamped when it is closed or dropped, cleared when it is open again."),
    owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
    coach: z.string().max(TOOL_TEXT_MAX.short).optional(),
    background: z
      .string()
      .max(TOOL_TEXT_MAX.text)
      .describe("Why it matters (an A3), or the challenge (a Kata)."),
    current: ImprovementConditionSchema.describe("Where things stand today."),
    target: ImprovementConditionSchema.describe("Where the team wants them."),
    pastTargets: z
      .array(ImprovementConditionSchema.extend({ reachedAt: IsoTime }))
      .max(TOOL_LIST_MAX.improvePastTargets)
      .optional()
      .describe("Kata targets reached, oldest first."),
    analysis: z.string().max(TOOL_TEXT_MAX.text).optional().describe("Why it happens (an A3)."),
    rootCauseId: z.string().max(64).optional().describe("The Root Cause analysis it links."),
    obstacles: z
      .array(
        z.object({
          id: ItemId,
          text: z.string().max(TOOL_TEXT_MAX.text),
          status: z.enum(KATA_OBSTACLE_STATUSES).describe("At most one is working."),
          sentTo: SentTo,
        })
      )
      .max(TOOL_LIST_MAX.kataObstacles)
      .describe("A Kata's obstacles to its target."),
    steps: z
      .array(
        z.object({
          id: ItemId,
          text: z.string().max(TOOL_TEXT_MAX.text),
          expect: z.string().max(TOOL_TEXT_MAX.text).optional(),
          result: z.string().max(TOOL_TEXT_MAX.text).optional(),
          learned: z.string().max(TOOL_TEXT_MAX.text).optional(),
          obstacleId: ItemId.optional().describe("The obstacle a Kata experiment works on."),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
          due: IsoDay.optional(),
          status: z.enum(IMPROVEMENT_STEP_STATUSES),
          doneAt: IsoTime.optional().describe("Stamped when the step is done."),
          sentTo: SentTo.describe("Where it was sent: Retro Actions or the backlog."),
        })
      )
      .max(TOOL_LIST_MAX.improveSteps)
      .describe("An A3's countermeasures or a Kata's experiments."),
    readings: z
      .array(
        z.object({
          id: ItemId,
          date: IsoDay,
          value: z.number().finite(),
          note: z.string().max(TOOL_TEXT_MAX.short).optional(),
        })
      )
      .max(TOOL_LIST_MAX.improveReadings)
      .describe("Dated readings of its number."),
    check: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What the check showed (an A3)."),
    followUp: z.string().max(TOOL_TEXT_MAX.text).optional(),
    nextCoachingAt: IsoDay.optional().describe("The next coaching talk (a Kata)."),
    closedAt: IsoTime.optional(),
    sentTo: SentTo,
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("improvement")) as unknown as z.ZodType<Improvement>;

/**
 * Times stamped; closedAt set when the improvement is closed or dropped
 * (when it has none) and cleared when it is open or being checked; a done
 * step gets doneAt when it has none, and a step that isn't done loses it;
 * only the first working obstacle stays working, the rest read as open.
 */
function prepareImprovement(next: Improvement, current: Improvement | undefined): Improvement {
  const stamped = stampedTimes(next, current);
  let item: Improvement;
  if (stamped.status === "closed" || stamped.status === "dropped") {
    item = stamped.closedAt ? stamped : { ...stamped, closedAt: stamped.updatedAt };
  } else {
    const { closedAt: _closed, ...open } = stamped;
    void _closed;
    item = open;
  }
  const steps = item.steps.map((step) => {
    if (step.status === "done") return step.doneAt ? step : { ...step, doneAt: item.updatedAt };
    if (step.doneAt === undefined) return step;
    const { doneAt: _done, ...rest } = step;
    void _done;
    return rest;
  });
  let working = false;
  const obstacles = item.obstacles.map((obstacle) => {
    if (obstacle.status !== "working") return obstacle;
    if (!working) {
      working = true;
      return obstacle;
    }
    return { ...obstacle, status: "open" as const };
  });
  return { ...item, steps, obstacles };
}

/** An update that changes the method is refused: an A3 and a Kata hold different things. */
async function beforeImprovementWrite(
  next: Improvement,
  current: Improvement | undefined
): Promise<void> {
  if (current && current.method !== next.method) {
    throw new Error("An improvement keeps the method it started with. Nothing was saved.");
  }
}

defineCrudActions<Improvement>({
  toolId: "workspace.improvement",
  entityName: "improvement (an A3 or an Improvement Kata)",
  schema: ImprovementSchema,
  selectAll: () => ws().improvements ?? [],
  upsert: (x) => ws().upsertImprovement(x),
  remove: (id) => ws().removeImprovement(id),
  generateId: () => `improve_${nanoid(8)}`,
  prepare: prepareImprovement,
  beforeWrite: beforeImprovementWrite,
});

/* P2.8 — Kickoff. Its items are the sectioned kit's (sectionsSchema), with a
 * worry's ratings and the worry an item answers. */

/** Whether every item has its text, or an owner (a person whose role isn't known yet). */
const textOrOwner = (sections: Record<string, { text: string; owner?: string }[]>) =>
  Object.values(sections).every((items) =>
    items.every((item) => item.text.trim() !== "" || (item.owner ?? "").trim() !== "")
  );

const KickoffSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short),
    format: z.enum(KICKOFF_FORMATS),
    brief: z.string().max(KICKOFF_BRIEF_MAX).optional().describe("What the kickoff is for."),
    date: IsoDay.optional(),
    participants: z
      .array(z.string().max(TOOL_TEXT_MAX.short))
      .max(TOOL_LIST_MAX.kickoffParticipants)
      .optional(),
    sections: sectionsSchema({
      itemMax: KICKOFF_ITEM_MAX,
      itemExtra: {
        likelihood: Scale5.optional().describe("A worry's likelihood, 1–5."),
        impact: Scale5.optional().describe("A worry's impact, 1–5."),
        covers: ItemId.optional().describe("The worry item in this kickoff it answers."),
      },
    })
      .refine(textOrOwner, {
        message: "a kickoff item needs its text, or an owner when it has none",
      })
      .describe("The items by the format's section id."),
    sliders: z
      .array(
        z.object({
          id: ItemId,
          label: Filled(KICKOFF_SLIDER_LABEL_MAX),
          position: z
            .number()
            .int()
            .min(1)
            .max(TOOL_LIST_MAX.kickoffSliders)
            .describe("Its place in the order, 1 first; each position once."),
          note: z.string().max(TOOL_TEXT_MAX.short).optional(),
        })
      )
      .max(TOOL_LIST_MAX.kickoffSliders)
      .refine((sliders) => new Set(sliders.map((s) => s.position)).size === sliders.length, {
        message: "each slider has its own position",
      })
      .optional()
      .describe("The trade-off sliders, in their order."),
    slidersSetAt: IsoTime.optional(),
    status: z.enum(KICKOFF_STATUSES),
    agreedAt: IsoTime.optional(),
    sentTo: SentTo.describe("The slider order's decision link."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("kickoff")) as unknown as z.ZodType<Kickoff>;

defineCrudActions<Kickoff>({
  toolId: "workspace.kickoff",
  entityName:
    "kickoff (Team Alignment Map, Project Poster, Team Canvas, Inception deck, trade-off sliders or problem framing)",
  schema: KickoffSchema,
  selectAll: () => ws().kickoffs ?? [],
  upsert: (x) => ws().upsertKickoff(x),
  remove: (id) => ws().removeKickoff(id),
  generateId: () => `kickoff_${nanoid(8)}`,
  prepare: (next, current) => {
    // What the kickoff's format doesn't take, the page's reader drops, and
    // the next page or verb write would delete it: refused, not saved.
    const problem = kickoffCatalogProblem(next);
    if (problem) throw new Error(`${problem} Nothing was saved.`);
    return stampedTimes(next, current);
  },
});

/* P2.9 — Team Time: people, meeting-time polls and rotations. The rules a
 * write is refused for live in lib/team-time/rows, which the page shares;
 * none of them is "in the future". */

/** A meeting's length in minutes: a whole number up to a day. */
const MeetingMinutes = z
  .number()
  .int()
  .min(1)
  .max(24 * 60);

const TeamTimePersonSchema = z.object({
  id: z.string(),
  teamMemberId: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe("The roster member it is (workspace.team_member id)."),
  name: Filled(TOOL_TEXT_MAX.short),
  timeZone: TimeZoneName.describe('Their IANA time zone, such as "Asia/Tokyo".'),
  start: TimeSchema.describe("Working hours start, HH:MM in their zone."),
  end: TimeSchema.describe("Working hours end, HH:MM in their zone."),
  workingDays: z.array(Weekday).min(1).max(7).describe("Days they work, 0 Sunday to 6 Saturday."),
  officeDays: z
    .array(Weekday)
    .max(7)
    .optional()
    .describe("Days in the office, among the working days."),
  site: z.string().max(TEAM_TIME_MAX.site).optional().describe("Their office."),
  note: z.string().max(TOOL_TEXT_MAX.text).optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<TeamTimePerson>;

/**
 * One row per person (the same roster member, or the same name when either
 * has none), and at most TEAM_TIME_MAX.people of them.
 */
async function beforeTeamTimePersonWrite(
  next: TeamTimePerson,
  current: TeamTimePerson | undefined,
  env: CrudEnv<TeamTimePerson>
): Promise<void> {
  const others = (await env.all()).filter((p) => p.id !== next.id);
  const twin = others.find((p) => samePerson(p, next));
  const problems: string[] = [];
  if (twin) {
    problems.push(
      `${twin.name} is already on Team Time (${twin.id}). Edit that row instead: one row per person.`
    );
  }
  if (!current && others.length >= TEAM_TIME_MAX.people) {
    problems.push(
      `Team Time already has ${others.length} people, the most it keeps. Remove one first.`
    );
  }
  unlessRefused(next, problems);
}

defineCrudActions<TeamTimePerson>({
  toolId: "workspace.team_time_person",
  entityName: "Team Time person (their time zone, working hours and office days)",
  schema: TeamTimePersonSchema,
  selectAll: () => ws().teamTimePeople ?? [],
  upsert: (x) => ws().upsertTeamTimePerson(x),
  remove: (id) => ws().removeTeamTimePerson(id),
  generateId: () => `ttp_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(unlessRefused(next, personProblems(next)), current),
  beforeWrite: beforeTeamTimePersonWrite,
});

const TeamTimePollSchema = z.object({
  id: z.string(),
  title: Filled(TOOL_TEXT_MAX.short),
  minutes: MeetingMinutes.describe("The meeting's length."),
  slots: z
    .array(z.object({ id: ItemId, start: IsoTime.describe("The time offered, an ISO instant.") }))
    .max(TEAM_TIME_MAX.slots)
    .describe("The times the poll offers."),
  answers: z
    .array(
      z.object({
        name: z.string().max(TOOL_TEXT_MAX.short),
        personId: ItemId.optional(),
        picks: z
          .record(z.string().max(64), z.enum(TEAM_TIME_ANSWERS))
          .describe("Yes, maybe or no, by slot id."),
      })
    )
    .max(TEAM_TIME_MAX.answers)
    .describe("Who can make each time, recorded by the facilitator."),
  status: z.enum(TEAM_TIME_POLL_STATUSES),
  chosenSlotId: z.string().max(64).optional(),
  note: z.string().max(TOOL_TEXT_MAX.text).optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<TeamTimePoll>;

defineCrudActions<TeamTimePoll>({
  toolId: "workspace.team_time_poll",
  entityName: "Team Time poll for a meeting time",
  schema: TeamTimePollSchema,
  selectAll: () => ws().teamTimePolls ?? [],
  upsert: (x) => ws().upsertTeamTimePoll(x),
  remove: (id) => ws().removeTeamTimePoll(id),
  generateId: () => `ttpoll_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(unlessRefused(next, pollProblems(next)), current),
});

const TeamTimeRotationSchema = z.object({
  id: z.string(),
  meeting: Filled(TOOL_TEXT_MAX.short).describe("The meeting that rotates."),
  minutes: MeetingMinutes,
  everyWeeks: z.literal([1, 2, 3, 4]).describe("How often it meets, in weeks."),
  startDate: IsoDay,
  mode: z
    .enum(TEAM_TIME_ROTATION_MODES)
    .describe("in-turn: each time in order; fairest: whoever has had it worst."),
  options: z
    .array(
      z.object({
        id: ItemId,
        label: z.string().max(TEAM_TIME_MAX.label).optional(),
        weekday: Weekday,
        time: TimeSchema,
        timeZone: TimeZoneName,
      })
    )
    .max(TEAM_TIME_MAX.options)
    .describe(`The times it moves between, 2 to ${TEAM_TIME_MAX.options}.`),
  attendees: z
    .array(z.string().max(TOOL_TEXT_MAX.short))
    .max(TEAM_TIME_MAX.attendees)
    .optional()
    .describe("Who attends (workspace.team_time_person ids)."),
  held: z
    .array(
      z.object({
        date: IsoDay.describe("The day, in the option's zone."),
        optionId: ItemId,
        skipped: z.literal(true).optional(),
      })
    )
    .max(TEAM_TIME_MAX.held)
    .describe("Meetings held or skipped, oldest first."),
  meetingAuditId: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe("The Meeting Audit row of the same meeting."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<TeamTimeRotation>;

defineCrudActions<TeamTimeRotation>({
  toolId: "workspace.team_time_rotation",
  entityName: "Team Time meeting rotation (a meeting that moves between times)",
  schema: TeamTimeRotationSchema,
  selectAll: () => ws().teamTimeRotations ?? [],
  upsert: (x) => ws().upsertTeamTimeRotation(x),
  remove: (id) => ws().removeTeamTimeRotation(id),
  generateId: () => `ttrot_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(unlessRefused(next, rotationProblems(next)), current),
});

/* ────────────────────────────────────────────────────────────────────
 * Phase 44 — the tools plan's phase 3, by PR in plan order.
 *
 * New collections, as in Phases 42 and 43: each schema holds the caps the
 * pages use too, and lists every field, since update writes what the schema
 * parsed. createdAt and updatedAt are stamped (stampedTimes), never taken
 * from the caller. Each toolId's suffix camelCases to its registered kind
 * (TRAINING_PLAN_KIND, …). The records that can pass a synced row's limit at
 * their caps refuse a row over ENTITY_ROW_MAX_BYTES (fitsRow).
 *
 * No CRUD, on purpose (types and store only, as pokerAsyncRounds): Coaching
 * Studio's coaching sessions, agreements, stance readings and practice
 * plans (a coachee's words and other people's names), Know Each Other's
 * profiles (people's own words), and the Management Kit's motivator and
 * values sorts (one person's sorts). The engines' own records come first
 * (P3.0).
 * ────────────────────────────────────────────────────────────────── */

/** Whether no two of `items` share `key(item)`. */
const allDifferent = <T>(items: readonly T[], key: (item: T) => string) =>
  new Set(items.map(key)).size === items.length;

/** The same text, ignoring case and the spaces around it: how names are told apart. */
const nameKey = (s: string) => s.trim().toLowerCase();

/**
 * Whether `day` isn't after today anywhere: the latest calendar day on Earth
 * now (UTC+14), so a day a person writes in their own time zone is never
 * refused for being early, wherever the check runs.
 */
const notAfterToday = (day: string) =>
  day <= new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** A day on the calendar that isn't in the future. */
const PastDay = CalendarDay.refine(notAfterToday, { message: "a day that isn't in the future" });

/** Hand-off links on the given routes only. */
const LinksOn = (routes: readonly HandoffRouteId[]) =>
  z
    .array(HandoffLinkSchema)
    .refine((links) => links.every((l) => routes.includes(l.route)), {
      message: `only ${routes.join(" or ")} links`,
    })
    .optional();

/** A whole number from 0 to 999 (a vote, a head count, a count of answers). */
const Count999 = z.number().int().min(0).max(999);

/* P3.0 — the engines' own records. Assessment rounds (Team Assessments,
 * Feedback Studio, Scrum Master Growth and Team Types, one collection
 * filtered by toolId) hold how many gave each answer, never anyone's
 * answers. Quizzes (Quiz and Ice Breaker) hold questions an agent may draft
 * but never check. Each CRUD reaches only its engine's light modules
 * (lib/assessments' catalog, counts and next-tools; lib/quiz's bank and
 * limits): no instrument, React, realtime code or the vote room's protocol
 * (test/assessments/boundary.test.ts). */

const AssessmentFocusSchema = z.object({
  dimensionId: Filled(ASSESSMENT_ROUND_MAX.focusDimensionId).describe(
    "The check's dimension it is about, by id."
  ),
  text: Filled(ASSESSMENT_ROUND_MAX.focusText),
  toolId: z
    .enum(ASSESSMENT_NEXT_TOOLS)
    .optional()
    .describe("A tool that helps, by id (lib/assessments' ASSESSMENT_NEXT_TOOLS)."),
  sentTo: SentTo.describe(
    "Where the line was sent: a retro topic, a retro action or an impediment."
  ),
});

const AssessmentSummarySchema = z.object({
  text: Filled(ASSESSMENT_ROUND_MAX.summaryText),
  focus: z
    .array(AssessmentFocusSchema)
    .max(ASSESSMENT_ROUND_MAX.focus)
    .describe("What to work on next, one line per dimension."),
  questions: z
    .array(Filled(ASSESSMENT_ROUND_MAX.questionText))
    .max(ASSESSMENT_ROUND_MAX.questions)
    .optional()
    .describe("Questions to talk about."),
  source: z.enum(["ai", "fallback"]).describe("ai (Amr's AI) or fallback (suggested without AI)."),
  at: IsoTime.describe("When it was kept."),
});

const AssessmentRoundSchema = z
  .object({
    id: z.string(),
    toolId: z
      .enum(ASSESSMENT_TOOL_IDS)
      .describe("team-assessments, feedback-studio, sm-growth or team-topologies."),
    instrumentId: z
      .string()
      .max(ASSESSMENT_ROUND_MAX.instrumentId)
      .describe("The check it used, by its id in lib/assessments' catalog."),
    version: z
      .number()
      .int()
      .min(1)
      .describe("The check's version when the round was taken: at most the catalog's."),
    name: Filled(ASSESSMENT_ROUND_MAX.name),
    date: PastDay.describe("The day it was taken."),
    audience: z
      .enum(ASSESSMENT_AUDIENCES)
      .describe(
        "Who answered: team, stakeholders, self (one person about themselves) or others (colleagues about one person)."
      ),
    subject: Filled(ASSESSMENT_ROUND_MAX.subject)
      .optional()
      .describe("Team Types' rounds only: the team on the team map it is about, by id."),
    pairId: Filled(ASSESSMENT_ROUND_MAX.pairId)
      .optional()
      .describe("Ties a self round to the others' round, or a team's to its stakeholders'."),
    sprintId: z.string().max(ASSESSMENT_ROUND_MAX.sprintId).optional(),
    source: z
      .enum(ASSESSMENT_SOURCES)
      .describe(
        "room (a live round), count (counts typed in), device (one phone passed round) or self."
      ),
    responses: Count999.min(1).describe("How many people answered: 1 for a self round."),
    minN: Count999.min(1).describe(
      "The fewest answers a statement needed to show; a statement with fewer is left out."
    ),
    counts: z
      .record(z.string(), z.array(z.number().int().min(0)))
      .describe(
        "Statement id → how many gave each answer, one count per scale point in the scale's order. Never anyone's own answers; a statement held back is left out."
      ),
    summary: AssessmentSummarySchema.optional(),
    note: z.string().max(ASSESSMENT_ROUND_MAX.note).optional(),
    sentTo: SentTo,
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .superRefine((r, ctx) => {
    const problem = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    if (r.subject !== undefined && r.toolId !== "team-topologies") {
      problem(["subject"], "Only a Team Types round names a subject.");
    }
    const self = r.audience === "self";
    if (self !== (r.responses === 1 && r.source === "self")) {
      problem(
        ["audience"],
        'A self round is one person\'s own answers: audience "self", responses 1 and source "self", all three or none.'
      );
    }
    const meta = instrumentMeta(r.instrumentId);
    if (!meta) {
      problem(["instrumentId"], `"${r.instrumentId}" isn't a check the catalog has.`);
      return;
    }
    // A round is its tool's: another tool's check would show on a page that never offers it.
    if (meta.toolId !== r.toolId) {
      problem(
        ["instrumentId"],
        `${meta.name} belongs to another tool, so this tool can't save a round of it.`
      );
    }
    if (r.version > meta.version) {
      problem(["version"], `${meta.name} is at version ${meta.version}.`);
    }
    if (meta.respondent === "self" && !self) {
      problem(["audience"], `${meta.name} is answered alone, so its rounds are "self".`);
    }
    if (!self) {
      // Never fewer than the check's own floor or MIN_SAMPLE.anonymous, so no
      // one's answers can be singled out.
      const floor = Math.max(meta.minResponses, MIN_SAMPLE.anonymous);
      if (r.minN < floor)
        problem(["minN"], `A round of ${meta.name} needs a minN of ${floor} or more.`);
      if (r.responses < Math.max(r.minN, floor)) {
        problem(["responses"], `A round needs at least ${Math.max(r.minN, floor)} people.`);
      }
    }
    const statements = new Set([...meta.itemIds, ...meta.retiredItemIds]);
    for (const [id, row] of Object.entries(r.counts)) {
      if (!statements.has(id)) {
        problem(["counts", id], `"${id}" isn't a statement of ${meta.name}.`);
      } else if (row.length !== meta.points) {
        problem(["counts", id], `${id} needs ${meta.points} counts, one per scale point.`);
      } else if (countsTotal(row) > r.responses) {
        problem(
          ["counts", id],
          `${id} has more answers than the ${r.responses} people who answered.`
        );
      }
    }
  })
  .refine(fitsRow, tooBigToSave("assessment round")) as unknown as z.ZodType<AssessmentRound>;

defineCrudActions<AssessmentRound>({
  toolId: "workspace.assessment_round",
  entityName: "assessment round (totals per statement, never anyone's answers)",
  schema: AssessmentRoundSchema,
  selectAll: () => ws().assessmentRounds ?? [],
  upsert: (x) => ws().upsertAssessmentRound(x),
  remove: (id) => ws().removeAssessmentRound(id),
  generateId: () => `asmt_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
  // A coach's own conflict view (Team Assessments' Levels of conflict) is listed only by
  // its id, kind and day, and never changed here (CONFLICT_CHECK_NOTE).
  listAs: (items) => items.map(crudRoundOf),
  beforeWrite: async (_next, current) => {
    if (current && isPrivateView(current)) throw new Error(PRIVATE_VIEW_REFUSAL);
  },
});

/** A question's time limit in seconds, one of QUIZ_SECONDS_CHOICES (0: no time limit). */
const QuizSeconds = z.literal([...QUIZ_SECONDS_CHOICES]);

const QuizItemSchema = z
  .object({
    id: z
      .string()
      .regex(QUIZ_ID_RE, "up to 64 letters, digits, ':', '_' or '-'")
      .describe("The question's id, such as qq_ab12cd34."),
    kind: z
      .enum(QUIZ_ITEM_KINDS)
      .describe(
        "single (one right option), multi (some right), truefalse, order (the options' right order) or poll (no right answer)."
      ),
    prompt: z.string().max(QUIZ_CAPS.prompt),
    options: z
      .array(z.string().max(QUIZ_CAPS.option))
      .min(QUIZ_CAPS.minOptions)
      .max(QUIZ_CAPS.maxOptions)
      .describe(
        'The options, all different. A truefalse question has exactly ["True", "False"]; an order question lists them in the right order.'
      ),
    answer: z
      .array(z.number().int().min(0))
      .max(QUIZ_CAPS.maxOptions)
      .describe(
        "The right options by index: one for single and truefalse, some but not all for multi, every index in order for order, none for a poll."
      ),
    explain: z.string().max(QUIZ_CAPS.explain).optional(),
    tags: z.array(z.string().max(QUIZ_CAPS.tag)).max(QUIZ_CAPS.tags).optional(),
    seconds: QuizSeconds.optional().describe(
      "Its time limit in seconds (0: none); absent: the quiz's default."
    ),
    checked: z
      .boolean()
      .optional()
      .describe(
        "Only the page's Mark as checked sets it: a question a write adds or changes is stored unchecked, and an unchecked question is never played."
      ),
    source: z.enum(["ai", "bank", "typed"]).optional(),
    ref: z
      .string()
      .min(1)
      .max(QUIZ_REF_MAX)
      .optional()
      .describe("The built-in question it was copied from."),
    sourceRef: HandoffRefSchema.optional(),
  })
  .superRefine((q, ctx) => {
    // The quiz's own rules (lib/quiz/bank), worded as the page words them.
    const problems = questionProblems(q);
    if (problems.length > 0) {
      ctx.addIssue({ code: "custom", message: questionProblemText(problems[0]) });
    }
  });

const QuizBankSchema = z
  .object({
    id: z.string(),
    toolId: z
      .enum(QUIZ_BANK_TOOL_IDS)
      .describe("quiz or icebreaker: the tool the quiz belongs to. It never changes."),
    title: Filled(QUIZ_CAPS.title),
    about: z.string().max(QUIZ_CAPS.about).optional(),
    questions: z
      .array(QuizItemSchema)
      .max(QUIZ_CAPS.bankItems)
      .refine((qs) => allDifferent(qs, (q) => q.id), { message: "each question has its own id" })
      .describe("Its questions, in order."),
    defaultSeconds: QuizSeconds.optional().describe(
      "A question's time limit when it sets none (0: none)."
    ),
    speed: z.boolean().optional().describe("Faster answers score more."),
    board: z
      .enum(QUIZ_BOARD_MODES)
      .optional()
      .describe(
        "When a live quiz shows its leaderboard: each (after each question), end or never."
      ),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  // A minted id always fits; a quiz under another id is one no reader keeps (readQuizBank).
  .refine((b: { id?: string }) => b.id === undefined || QUIZ_ID_RE.test(b.id), {
    path: ["id"],
    message: "a quiz's id is up to 64 letters, digits, ':', '_' or '-'",
  })
  .refine(fitsRow, tooBigToSave("quiz")) as unknown as z.ZodType<QuizBank>;

/** Whether a question's words or answer differ from the stored one's: what makes it need checking again. */
const quizQuestionChanged = (q: QuizItem, was: QuizItem) =>
  q.prompt !== was.prompt ||
  JSON.stringify(q.options) !== JSON.stringify(was.options) ||
  JSON.stringify(q.answer) !== JSON.stringify(was.answer);

/**
 * `next` with each question's `checked` as a write may store it: a question
 * that is new, or whose prompt, options or answer changed, is unchecked;
 * every other keeps the stored question's flag (absent stays absent),
 * whatever the write sent. Only the page's "Mark as checked", a store write,
 * checks a question, so nothing an agent writes is played unchecked.
 */
function withQuizChecks(next: QuizBank, current: QuizBank | undefined): QuizBank {
  const stored = Array.isArray(current?.questions) ? current.questions : [];
  const before = new Map(stored.map((q) => [q.id, q]));
  const questions = next.questions.map((q): QuizItem => {
    const was = before.get(q.id);
    const out: QuizItem = { ...q };
    delete out.checked;
    if (!was || quizQuestionChanged(q, was)) return { ...out, checked: false };
    return was.checked === undefined ? out : { ...out, checked: was.checked };
  });
  return { ...next, questions };
}

defineCrudActions<QuizBank>({
  toolId: "workspace.quiz_bank",
  entityName: "quiz (its questions; drafts stay unchecked until someone checks them on the page)",
  schema: QuizBankSchema,
  selectAll: () => ws().quizBanks ?? [],
  upsert: (x) => ws().upsertQuizBank(x),
  remove: (id) => ws().removeQuizBank(id),
  generateId: () => `quiz_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(withQuizChecks(next, current), current),
  beforeWrite: async (next, current) => {
    if (current && current.toolId !== next.toolId) {
      throw new Error("A quiz keeps the tool it was made in. Nothing was saved.");
    }
  },
});

/* P3.5 — Scrum Guide & Patterns (the patterns the team uses), Quiz (results,
 * counts only) and Scrum Master Growth (the audit and the growth plan). Its
 * checks and Quiz's quizzes are the engines' rows. */

const ScrumPatternMarkSchema = z.object({
  id: ItemId,
  patternId: z
    .enum(SCRUM_PATTERN_IDS)
    .describe("The pattern's id (lib/scrum-patterns/ids), such as yesterdays-weather."),
  status: z.enum(SCRUM_PATTERN_STATUSES).describe("using, trying, or not-now (set aside for now)."),
  since: CalendarDay.describe("The day it took this status."),
  note: z.string().max(TOOL_TEXT_MAX.capture).optional(),
  reviewedAt: CalendarDay.optional().describe("The day the team last looked at it."),
  sentTo: LinksOn(["retro-action"]).describe("Its Retro Actions link."),
  updatedAt: IsoTime.describe("When the mark last changed."),
});

const ScrumPatternLogSchema = z
  .object({
    id: SingletonId(SCRUM_PATTERN_LOG_ID),
    marks: z
      .array(ScrumPatternMarkSchema)
      .max(TOOL_LIST_MAX.patternMarks)
      .refine((marks) => allDifferent(marks, (m) => m.patternId), {
        message: "one mark per pattern",
      })
      .refine((marks) => allDifferent(marks, (m) => m.id), {
        message: "each mark has its own id",
      })
      .describe("The patterns the team marked, one mark each."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("Scrum pattern log")) as unknown as z.ZodType<ScrumPatternLog>;

defineCrudActions<ScrumPatternLog>({
  toolId: "workspace.scrum_pattern_log",
  entityName: "Scrum pattern log (patterns the team uses, is trying or set aside)",
  schema: ScrumPatternLogSchema,
  selectAll: () => ws().scrumPatternLogs ?? [],
  upsert: (x) => ws().upsertScrumPatternLog(x),
  remove: (id) => ws().removeScrumPatternLog(id),
  prepare: (next, current) => stampedTimes(next, current),
});

const QuizRunQuestionSchema = z
  .object({
    prompt: Filled(QUIZ_CAPS.prompt),
    topic: z.string().max(QUIZ_CAPS.tag).optional(),
    guideRef: z
      .string()
      .max(40)
      .optional()
      .describe("A built-in question's Scrum Guide part, by id."),
    answered: Count999.describe("How many answered it."),
    right: Count999.describe("How many got it right: at most answered."),
    skipped: z.literal(true).optional(),
  })
  .refine((q) => q.right <= q.answered, { message: "right can't be more than answered" });

const QuizRunSchema = z.object({
  id: z.string(),
  source: z
    .union([
      z.strictObject({ quizId: z.string().min(1).max(64) }),
      z.strictObject({ builtInId: z.string().min(1).max(64) }),
    ])
    .describe("The quiz it played: { quizId } (workspace.quiz_bank) or { builtInId }."),
  title: Filled(QUIZ_CAPS.title),
  mode: z.enum(QUIZ_RUN_MODES).describe("practice, live (on the team's phones) or screen."),
  day: CalendarDay,
  finishedAt: IsoTime,
  players: z
    .number()
    .int()
    .min(1)
    .max(99)
    .optional()
    .describe("Live: how many played; on one screen: how many teams."),
  questions: z
    .array(QuizRunQuestionSchema)
    .min(1)
    .max(QUIZ_CAPS.gameItems)
    .describe("How each question went: counts only, no names."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<QuizRun>;

defineCrudActions<QuizRun>({
  toolId: "workspace.quiz_run",
  entityName: "quiz result (counts only, no names)",
  schema: QuizRunSchema,
  selectAll: () => ws().quizRuns ?? [],
  upsert: (x) => ws().upsertQuizRun(x),
  remove: (id) => ws().removeQuizRun(id),
  generateId: () => `qrun_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/** An audit line's or a growth area's id: a lowercase letter, then up to 23 lowercase letters, digits or hyphens. */
const SM_ITEM_ID = /^[a-z][a-z0-9-]{0,23}$/;

const SmAuditSchema = z.object({
  id: z.string(),
  version: z.number().int().min(1).describe("The audit's line set it was answered on."),
  day: PastDay.describe("The day it was answered."),
  lines: z
    .array(
      z.object({
        itemId: z.string().regex(SM_ITEM_ID, "an audit line's id, such as goal-visible"),
        answer: z.enum(SM_AUDIT_ANSWERS),
        sentTo: LinksOn(["retro-action", "retro-topic"]).describe(
          "Where the line was sent: Retro Actions or the retro."
        ),
      })
    )
    .max(TOOL_LIST_MAX.smAuditLines)
    .refine((lines) => allDifferent(lines, (l) => l.itemId), { message: "one line per item" })
    .describe("The answered lines, one per item."),
  note: z.string().max(TOOL_TEXT_MAX.capture).optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<SmAudit>;

defineCrudActions<SmAudit>({
  toolId: "workspace.sm_audit",
  entityName: "Scrum audit",
  schema: SmAuditSchema,
  selectAll: () => ws().smAudits ?? [],
  upsert: (x) => ws().upsertSmAudit(x),
  remove: (id) => ws().removeSmAudit(id),
  generateId: () => `saud_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const SM_STEP_OPEN: readonly SmGrowthStep["status"][] = ["todo", "doing"];

const SmGrowthStepSchema = z.object({
  id: z.string(),
  area: z
    .string()
    .regex(SM_ITEM_ID, "an area's id, such as facilitation")
    .describe("The Scrum Master Growth area it grows (the check's dimension id)."),
  text: Filled(TOOL_TEXT_MAX.short),
  why: z.string().max(TOOL_TEXT_MAX.short).optional(),
  source: z.enum(["own", "idea", "ai", "fallback"]),
  status: z.enum(SM_GROWTH_STEP_STATUSES),
  due: CalendarDay.optional(),
  doneAt: CalendarDay.optional().describe("The day it was done."),
  roundId: z.string().max(64).optional().describe("The check it came from."),
  evidence: z
    .array(z.object({ id: ItemId, day: CalendarDay, text: Filled(TOOL_TEXT_MAX.capture) }))
    .max(TOOL_LIST_MAX.growthEvidence)
    .optional()
    .describe("What was tried, with its day."),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<SmGrowthStep>;

defineCrudActions<SmGrowthStep, number>({
  toolId: "workspace.sm_growth_step",
  entityName: "Scrum Master Growth step",
  schema: SmGrowthStepSchema,
  selectAll: () => ws().smGrowthSteps ?? [],
  upsert: (x) => ws().upsertSmGrowthStep(x),
  remove: (id) => ws().removeSmGrowthStep(id),
  generateId: () => `gstep_${nanoid(8)}`,
  // The real open steps (to do or doing) besides this one: example steps are
  // never counted, as on the page and in Amr's add_step and set_step.
  load: async (current, env) =>
    (await env.all()).filter(
      (s) => s.id !== current?.id && SM_STEP_OPEN.includes(s.status) && !isExampleId(s.id)
    ).length,
  prepare: (next, current) => stampedTimes(next, current),
  // A plan keeps at most TOOL_LIST_MAX.growthOpenSteps open: a create or a
  // status change that opens one more is refused; an open step stays editable.
  beforeWrite: async (next, current, _env, open) => {
    const opens =
      SM_STEP_OPEN.includes(next.status) && !(current && SM_STEP_OPEN.includes(current.status));
    if (opens && (open ?? 0) >= TOOL_LIST_MAX.growthOpenSteps) {
      throw new Error(
        `${open} steps are open, the most a growth plan keeps. Finish or drop a step first. Nothing was saved.`
      );
    }
  },
});

/* P3.6 — Training Planner (4Cs training plans), the Community of Practice
 * Kit (communities and their sessions) and the Hiring Kit (hiring plans;
 * its candidates stay in the kit's own store and never come here). */

const TrainingPartSchema = z.object({
  c: z.enum(FOUR_CS).describe("connections, concepts, practice or conclusions."),
  minutes: z.number().int().min(0).max(TRAINING_MODULE_MAX_MINUTES),
  activity: z.string().max(TOOL_TEXT_MAX.text),
  tool: z
    .string()
    .max(64)
    .regex(TOOL_ID_PATTERN, "a tool id, such as icebreaker")
    .optional()
    .describe("A tool that helps, by id."),
  structure: z.string().max(64).optional().describe('A Liberating Structure\'s "ls-" id.'),
  materials: z
    .array(z.string().max(TRAINING_MATERIAL_MAX))
    .max(TOOL_LIST_MAX.trainingMaterials)
    .optional(),
});

const TrainingModuleSchema = z
  .object({
    id: ItemId,
    title: Filled(200),
    parts: z.array(TrainingPartSchema).describe("Its four parts, once each, in the 4Cs order."),
    serves: z
      .array(ItemId)
      .max(TOOL_LIST_MAX.trainingObjectives)
      .optional()
      .describe("The objectives it serves, by id."),
    breakAfter: z.number().int().min(0).max(60).optional().describe("A break after it, minutes."),
  })
  .refine((m) => m.parts.length === FOUR_CS.length && m.parts.every((p, i) => p.c === FOUR_CS[i]), {
    message: "a module has its four parts once each, in the 4Cs order",
  })
  .refine((m) => m.parts.reduce((n, p) => n + p.minutes, 0) <= TRAINING_MODULE_MAX_MINUTES, {
    message: `A module runs ${TRAINING_MODULE_MAX_MINUTES} minutes at most. Split it in two.`,
  });

const TrainingPlanSchema = z
  .object({
    id: z.string(),
    title: Filled(200),
    audience: z.string().max(200).optional().describe("Who it's for."),
    minutes: z.number().int().min(15).max(960).optional().describe("The time you have."),
    date: CalendarDay.optional().describe("The next delivery's day."),
    startTime: TimeSchema.optional(),
    objectives: z
      .array(z.object({ id: ItemId, text: Filled(TRAINING_OBJECTIVE_MAX) }))
      .max(TOOL_LIST_MAX.trainingObjectives),
    modules: z.array(TrainingModuleSchema).max(TOOL_LIST_MAX.trainingModules),
    deliveries: z
      .array(
        z.object({
          id: ItemId,
          date: CalendarDay,
          people: z.number().int().min(1).max(999).optional(),
          roti: z
            .array(Count999)
            .length(5)
            .optional()
            .describe("The ROTI's five counts, 1 (a waste of time) first."),
          source: z.enum(["room", "count", "typed"]),
          change: z
            .string()
            .max(TOOL_TEXT_MAX.text)
            .optional()
            .describe("What to change next time."),
          moduleIds: z
            .array(ItemId)
            .max(TOOL_LIST_MAX.trainingModules)
            .optional()
            .describe("The modules it ran, by id."),
          createdAt: IsoTime,
        })
      )
      .max(TOOL_LIST_MAX.trainingDeliveries)
      .optional()
      .describe("Each time it was run, and how it went."),
    questions: z
      .array(z.object({ id: ItemId, text: Filled(500), sentTo: SentTo }))
      .max(TOOL_LIST_MAX.trainingQuestions)
      .optional()
      .describe("Open questions left after a session."),
    communityId: z
      .string()
      .max(64)
      .optional()
      .describe("The community of practice it's for (workspace.practice_community id)."),
    skillId: z.string().max(64).optional().describe("The Team Skills Matrix skill it builds."),
    sourceRef: HandoffRefSchema.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(
    (plan) => {
      const objectives = new Set(plan.objectives.map((o) => o.id));
      return plan.modules.every((m) => (m.serves ?? []).every((id) => objectives.has(id)));
    },
    { message: "a module serves only the plan's own objectives" }
  )
  .refine(
    (plan) => {
      const modules = new Set(plan.modules.map((m) => m.id));
      return (plan.deliveries ?? []).every((d) =>
        (d.moduleIds ?? []).every((id) => modules.has(id))
      );
    },
    { message: "a delivery names only the plan's own modules" }
  )
  .refine(fitsRow, tooBigToSave("training plan")) as unknown as z.ZodType<TrainingPlan>;

defineCrudActions<TrainingPlan>({
  toolId: "workspace.training_plan",
  entityName: "training plan (4Cs modules)",
  schema: TrainingPlanSchema,
  selectAll: () => ws().trainingPlans ?? [],
  upsert: (x) => ws().upsertTrainingPlan(x),
  remove: (id) => ws().removeTrainingPlan(id),
  generateId: () => `tplan_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const PracticeCommunitySchema = z
  .object({
    id: z.string(),
    name: Filled(TOOL_TEXT_MAX.short),
    kind: z.enum(COMMUNITY_KINDS),
    status: z.enum(COMMUNITY_STATUSES).describe("forming, active or resting."),
    brief: z.string().max(COMMUNITY_BRIEF_MAX).optional(),
    sections: sectionsSchema({ itemMax: COMMUNITY_ITEM_MAX }).describe(
      "The charter's items by section id."
    ),
    coordinators: z
      .array(z.string().max(TOOL_TEXT_MAX.short))
      .max(TOOL_LIST_MAX.communityCoordinators)
      .optional(),
    members: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(TOOL_TEXT_MAX.short),
          team: z.string().max(TOOL_TEXT_MAX.short).optional(),
          role: z.enum(COMMUNITY_MEMBER_ROLES),
          joinedAt: CalendarDay.optional(),
        })
      )
      .max(TOOL_LIST_MAX.communityMembers)
      .optional(),
    cadence: z
      .object({
        every: z.enum(COMMUNITY_CADENCES),
        from: CalendarDay.describe("The first meeting's day."),
        time: TimeSchema.optional(),
        minutes: z.number().int().min(15).max(480).optional(),
      })
      .optional()
      .describe("How often it meets."),
    topics: z
      .array(
        z.object({
          id: ItemId,
          title: Filled(TOOL_TEXT_MAX.short),
          detail: z.string().max(TOOL_TEXT_MAX.capture).optional(),
          proposedBy: z.string().max(TOOL_TEXT_MAX.short).optional(),
          votes: Count999,
          status: z.enum(COMMUNITY_TOPIC_STATUSES),
          createdAt: IsoTime,
          doneIn: z
            .string()
            .max(64)
            .optional()
            .describe("The session it was done in (workspace.community_session id)."),
          sourceRef: HandoffRefSchema.optional(),
        })
      )
      .max(TOOL_LIST_MAX.communityTopics)
      .refine((topics) => allDifferent(topics, (t) => t.id), {
        message: "each topic has its own id",
      })
      .optional()
      .describe("The topic backlog the group votes on."),
    pulses: z
      .array(
        z.object({
          id: ItemId,
          at: CalendarDay,
          source: z.enum(["room", "count"]),
          responses: Count999,
          counts: z
            .record(z.enum(COMMUNITY_PULSE_QUESTION_IDS), z.array(Count999).length(5))
            .describe("Per question, how many picked each of the five answers, 1 first."),
        })
      )
      .max(TOOL_LIST_MAX.communityPulses)
      .optional()
      .describe("How the community is going: totals per question, never anyone's answers."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("community")) as unknown as z.ZodType<PracticeCommunity>;

defineCrudActions<PracticeCommunity>({
  toolId: "workspace.practice_community",
  entityName: "community of practice",
  schema: PracticeCommunitySchema,
  selectAll: () => ws().practiceCommunities ?? [],
  upsert: (x) => ws().upsertPracticeCommunity(x),
  remove: (id) => ws().removePracticeCommunity(id),
  generateId: () => `cop_${nanoid(8)}`,
  prepare: (next, current) => {
    // A charter section the kit's format doesn't have, or a list past its size, the
    // page's reader drops, and the next page or verb write would delete it: refused.
    const problem = communityCatalogProblem(next);
    if (problem) throw new Error(`${problem} Nothing was saved.`);
    return stampedTimes(next, current);
  },
});

const CommunitySessionSchema = z.object({
  id: z.string(),
  communityId: z
    .string()
    .min(1)
    .max(64)
    .describe("The community it belongs to (workspace.practice_community id)."),
  // A session is logged once it has met, as on the page and in log_session.
  date: PastDay.describe("The day it met: today or before."),
  title: Filled(TOOL_TEXT_MAX.short),
  format: z.enum(COMMUNITY_SESSION_FORMATS),
  host: z.string().max(TOOL_TEXT_MAX.short).optional(),
  topicIds: z
    .array(ItemId)
    .max(TOOL_LIST_MAX.communitySessionTopics)
    .optional()
    .describe(
      "The community's topics it covered, by id. On create, the open ones are marked done in the community, as tool.community_of_practice.log_session does."
    ),
  attendees: Count999.optional(),
  notes: z.string().max(TOOL_TEXT_MAX.text).optional(),
  takeaways: z
    .array(z.object({ id: ItemId, text: Filled(TOOL_TEXT_MAX.capture), sentTo: SentTo }))
    .max(TOOL_LIST_MAX.communitySessionTakeaways)
    .optional(),
  createdAt: StampedAt,
  updatedAt: StampedAt,
}) as unknown as z.ZodType<CommunitySession>;

/**
 * The community a session belongs to, read as its page reads it, on the
 * transport the write runs on: undefined when it isn't stored.
 */
async function sessionCommunity(
  id: string,
  env: CrudEnv<CommunitySession>
): Promise<PracticeCommunity | undefined> {
  const raw = env.userId
    ? await serverGetEntity<PracticeCommunity>(env.userId, COMMUNITY_KIND, id)
    : (ws().practiceCommunities ?? []).find((c) => c.id === id);
  return readCommunities(raw ? [raw] : [])[0];
}

defineCrudActions<CommunitySession>({
  toolId: "workspace.community_session",
  entityName: "community of practice session",
  schema: CommunitySessionSchema,
  selectAll: () => ws().communitySessions ?? [],
  upsert: (x) => ws().upsertCommunitySession(x),
  remove: (id) => ws().removeCommunitySession(id),
  generateId: () => `cops_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
  // A new session marks the open topics it covered done in its stored
  // community (withSessionLogged), as the page's log and log_session do, so
  // the same session gives the same community whichever verb saves it.
  beforeWrite: async (next, current, env) => {
    if (current) return;
    const community = await sessionCommunity(next.communityId, env);
    if (!community) return;
    const { community: marked, done } = withSessionLogged(community, next, next.updatedAt);
    if (done === 0) return;
    if (!fitsRow(marked)) {
      throw new Error(
        `Community ${community.id} would be too big to save with its topics marked done. Nothing was saved.`
      );
    }
    if (env.userId) await serverUpsertEntity<PracticeCommunity>(env.userId, COMMUNITY_KIND, marked);
    else ws().upsertPracticeCommunity(marked);
  },
  // Nothing else goes with it: the delete only says what stays.
  cascade: {
    describe:
      "The topics it covered stay done in their community, which shows them as done in a removed session.",
    server: (userId, id) => serverDeleteEntity(userId, COMMUNITY_SESSION_KIND, id),
  },
});

/** A hiring plan's look-for, follow-up or score anchor, at most this many characters. */
const HIRING_LINE_MAX = 200;

const HiringPlanSchema = z
  .object({
    id: z.string(),
    role: Filled(120),
    template: z.enum(HIRING_ROLE_TEMPLATES),
    summary: z.string().max(TOOL_TEXT_MAX.text).optional(),
    status: z.enum(HIRING_PLAN_STATUSES),
    competencies: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(HIRING_COMPETENCY_NAME_MAX),
          why: z.string().max(HIRING_WHY_MAX).optional(),
          weight: z.literal([1, 2, 3]),
          low: z.string().max(HIRING_LINE_MAX).optional().describe("What a low score looks like."),
          high: z
            .string()
            .max(HIRING_LINE_MAX)
            .optional()
            .describe("What a high score looks like."),
          bankId: z.string().max(64).optional().describe("The built-in competency it came from."),
        })
      )
      .max(TOOL_LIST_MAX.hiringCompetencies),
    questions: z
      .array(
        z.object({
          id: ItemId,
          competencyId: ItemId,
          text: Filled(HIRING_QUESTION_MAX),
          kind: z.enum(HIRING_QUESTION_KINDS),
          lookFor: z
            .array(Filled(HIRING_LINE_MAX))
            .min(1)
            .max(TOOL_LIST_MAX.hiringLookFors)
            .describe("What to look for in an answer."),
          followUps: z.array(Filled(HIRING_LINE_MAX)).max(TOOL_LIST_MAX.hiringFollowUps).optional(),
          bankId: z.string().max(64).optional().describe("The built-in question it came from."),
        })
      )
      .max(TOOL_LIST_MAX.hiringQuestions),
    stages: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(TOOL_TEXT_MAX.short),
          minutes: z.number().int().min(10).max(480),
          questionIds: z.array(ItemId).max(TOOL_LIST_MAX.hiringStageQuestions),
          interviewers: z
            .array(z.string().max(TOOL_TEXT_MAX.short))
            .max(TOOL_LIST_MAX.hiringInterviewers),
        })
      )
      .max(TOOL_LIST_MAX.hiringStages),
    lockedAt: IsoTime.optional().describe("When the plan was locked for scoring."),
    closedAt: IsoTime.optional(),
    copiedFrom: z.string().max(64).optional().describe("The plan it was copied from, by id."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(
    (plan) => {
      const competencies = new Set(plan.competencies.map((c) => c.id));
      return plan.questions.every((q) => competencies.has(q.competencyId));
    },
    { message: "each question is for one of the plan's competencies" }
  )
  .refine(
    (plan) => {
      const questions = new Set(plan.questions.map((q) => q.id));
      return plan.stages.every((s) => s.questionIds.every((id) => questions.has(id)));
    },
    { message: "a stage asks only the plan's own questions" }
  ) as unknown as z.ZodType<HiringPlan>;

defineCrudActions<HiringPlan>({
  toolId: "workspace.hiring_plan",
  entityName: "hiring plan (competencies, questions and stages; never candidates)",
  schema: HiringPlanSchema,
  selectAll: () => ws().hiringPlans ?? [],
  upsert: (x) => ws().upsertHiringPlan(x),
  remove: (id) => ws().removeHiringPlan(id),
  generateId: () => `hire_${nanoid(8)}`,
  // A locked plan keeps what it scores against, and its lock (lib/hiring/lock).
  prepare: (next, current) =>
    stampedTimes(unlessRefused(next, hiringPlanLockProblem(next, current)), current),
  // Nothing else goes with it: the delete only says what stays.
  cascade: {
    describe:
      "Deleting a plan here leaves its candidates in the Hiring Kit, under Candidates of a removed role, until they're removed there or expire.",
    server: (userId, id) => serverDeleteEntity(userId, HIRING_PLAN_KIND, id),
  },
});

/* P3.7 — the Management Kit: delegation boards and team value sets. Its
 * motivator and values sorts have no CRUD (one person's sorts). */

const DelegationLevelSchema = z
  .literal([1, 2, 3, 4, 5, 6, 7])
  .describe("The level of say, 1 (the leader tells) to 7 (the team decides).");

const DelegationBoardSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short),
    note: z.string().max(MANAGEMENT_KIT_MAX.boardNote).optional().describe("What it is for."),
    leader: Filled(MANAGEMENT_KIT_MAX.party).describe(
      "The leader's role, such as Engineering manager."
    ),
    team: Filled(MANAGEMENT_KIT_MAX.party).describe(
      "The team's role label, such as Payments team."
    ),
    areas: z
      .array(
        z.object({
          id: ItemId,
          text: Filled(TOOL_TEXT_MAX.short),
          situation: z.string().max(MANAGEMENT_KIT_MAX.situation).optional(),
          level: DelegationLevelSchema.optional(),
          agreedAt: IsoTime.optional(),
          reviewBy: CalendarDay.optional().describe("The day to check it again by."),
          note: z.string().max(TOOL_TEXT_MAX.text).optional(),
          lastRound: z
            .object({
              at: IsoTime,
              source: z.enum(["room", "facilitator"]),
              responses: Count,
              counts: z.array(Count).length(7).describe("How many picked each level, 1 first."),
            })
            .optional()
            .describe("The last round's totals."),
          previousRound: z
            .object({
              at: IsoTime,
              source: z.enum(["room", "facilitator"]),
              responses: Count,
              counts: z.array(Count).length(7).describe("How many picked each level, 1 first."),
            })
            .optional()
            .describe("The round before the last one, kept when a new round is saved."),
          history: z
            .array(z.object({ at: IsoTime, level: DelegationLevelSchema }))
            .max(MANAGEMENT_KIT_MAX.areaHistory)
            .optional()
            .describe("Earlier agreed levels, oldest first."),
          sentTo: SentTo,
        })
      )
      .max(MANAGEMENT_KIT_MAX.areas)
      .describe("The decision areas and the level each is agreed at."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("delegation board")) as unknown as z.ZodType<DelegationBoard>;

defineCrudActions<DelegationBoard>({
  toolId: "workspace.delegation_board",
  entityName: "delegation levels (decision areas and the level of say each is agreed at)",
  schema: DelegationBoardSchema,
  selectAll: () => ws().delegationBoards ?? [],
  upsert: (x) => ws().upsertDelegationBoard(x),
  remove: (id) => ws().removeDelegationBoard(id),
  generateId: () => `dlg_${nanoid(8)}`,
  prepare: (next, current) =>
    stampedTimes(unlessRefused(next, delegationBoardProblems(next, current)), current),
});

/** A value's id: a deck value's, or one of the team's own ("own-1" … "own-10"). */
const ValueId = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "a value id, such as openness or own-1");

const TeamValueSetSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short),
    note: z.string().max(MANAGEMENT_KIT_MAX.setNote).optional(),
    date: CalendarDay,
    shortlist: z
      .array(ValueId)
      .min(MANAGEMENT_KIT_MAX.shortlistMin)
      .max(MANAGEMENT_KIT_MAX.shortlist)
      .refine((ids) => allDifferent(ids, (id) => id), { message: "each value once" })
      .describe("The values the team chose from."),
    points: z.record(ValueId, Count).optional().describe("Points by value, from a room's ranking."),
    counts: z
      .record(ValueId, Count)
      .optional()
      .describe("Hands by value, or how many top fives held it (from 3 or more sorts)."),
    ballots: Count.optional(),
    source: z.enum(["room", "facilitator", "sorts", "hands"]).optional(),
    agreed: z
      .array(ValueId)
      .max(MANAGEMENT_KIT_MAX.teamValues)
      .refine((ids) => allDifferent(ids, (id) => id), { message: "each value once" })
      .describe("The values the team agreed, all on the shortlist."),
    agreedAt: IsoTime.optional(),
    custom: z
      .array(
        z.object({
          id: z
            .string()
            .regex(/^own-(?:[1-9]|10)$/, 'a value of the team\'s own: "own-1" to "own-10"'),
          name: Filled(MANAGEMENT_KIT_MAX.valueName),
          meaning: z.string().max(MANAGEMENT_KIT_MAX.valueMeaning).optional(),
        })
      )
      .max(MANAGEMENT_KIT_MAX.customValues)
      .optional()
      .describe("Values of the team's own, beside the deck."),
    lines: z
      .array(
        z.object({
          id: ItemId,
          valueId: ValueId,
          text: Filled(TOOL_TEXT_MAX.short),
          sentTo: SentTo,
        })
      )
      .max(MANAGEMENT_KIT_MAX.valueLines)
      .optional()
      .describe(
        `What each agreed value looks like at work, at most ${MANAGEMENT_KIT_MAX.linesPerValue} a value.`
      ),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(
    (set) => {
      const known = new Set<string>([...VALUES_DECK_IDS, ...(set.custom ?? []).map((c) => c.id)]);
      return [
        ...set.shortlist,
        ...set.agreed,
        ...Object.keys(set.points ?? {}),
        ...Object.keys(set.counts ?? {}),
        ...(set.lines ?? []).map((l) => l.valueId),
      ].every((id) => known.has(id));
    },
    { message: "every value is one of the deck's or one of the team's own" }
  )
  .refine((set) => set.agreed.every((id) => set.shortlist.includes(id)), {
    message: "the agreed values are on the shortlist",
  })
  .refine(
    (set) => {
      const per = new Map<string, number>();
      for (const l of set.lines ?? []) per.set(l.valueId, (per.get(l.valueId) ?? 0) + 1);
      return Array.from(per.values()).every((n) => n <= MANAGEMENT_KIT_MAX.linesPerValue);
    },
    { message: `at most ${MANAGEMENT_KIT_MAX.linesPerValue} lines a value` }
  )
  .refine(fitsRow, tooBigToSave("set of team values")) as unknown as z.ZodType<TeamValueSet>;

defineCrudActions<TeamValueSet>({
  toolId: "workspace.team_value_set",
  entityName: "team values (the values a team agreed and what each looks like at work)",
  schema: TeamValueSetSchema,
  selectAll: () => ws().teamValueSets ?? [],
  upsert: (x) => ws().upsertTeamValueSet(x),
  remove: (id) => ws().removeTeamValueSet(id),
  generateId: () => `tvs_${nanoid(8)}`,
  prepare: (next, current) =>
    stampedTimes(unlessRefused(next, teamValueSetProblems(next, current)), current),
});

/* P3.8 — workshop runs (Liberating Structures & Workshops), Open Space
 * events and the product games beside Buy-a-Feature. */

const WorkshopRunSchema = z
  .object({
    id: z.string(),
    structureId: z
      .string()
      .min(1)
      .max(64)
      .describe("The structure it ran (lib/liberating-structures' catalog id)."),
    title: Filled(TOOL_TEXT_MAX.short),
    invite: z
      .string()
      .max(WORKSHOP_INVITE_MAX)
      .optional()
      .describe("The invitation, the question the group works on."),
    date: CalendarDay.optional(),
    people: z.number().int().min(2).max(10000).optional(),
    sections: sectionsSchema({
      itemMax: WORKSHOP_ITEM_MAX,
      itemExtra: {
        votes: Count999.optional(),
        strength: Scale5.optional(),
        colour: z.enum(WORKSHOP_COLOURS).optional().describe("How-Now-Wow's colour."),
        colourVotes: z
          .tuple([Count999, Count999, Count999])
          .optional()
          .describe("Now, how and wow votes."),
        effort: Scale5.optional(),
        impact: Scale5.optional(),
        covers: ItemId.optional().describe("The item of the section it answers."),
      },
    }).describe("What each step collected, by the structure's section id."),
    status: z.enum(WORKSHOP_RUN_STATUSES),
    doneAt: IsoTime.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("workshop run")) as unknown as z.ZodType<WorkshopRun>;

defineCrudActions<WorkshopRun>({
  toolId: "workspace.workshop_run",
  entityName: "workshop run (one run of a Liberating Structure and what each step collected)",
  schema: WorkshopRunSchema,
  selectAll: () => ws().workshopRuns ?? [],
  upsert: (x) => ws().upsertWorkshopRun(x),
  remove: (id) => ws().removeWorkshopRun(id),
  generateId: () => `wsrun_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const OpenSpaceSessionSchema = boardCardSchema({
  textMax: TOOL_TEXT_MAX.short,
  noteMax: OPEN_SPACE_NOTE_MAX,
}).extend({
  interest: Count999.optional().describe("How many said they'd go."),
  notes: z.array(z.string().max(OPEN_SPACE_NOTE_MAX)).max(TOOL_LIST_MAX.openSpaceNotes).optional(),
  actions: z
    .array(
      z.object({
        id: ItemId,
        text: Filled(TOOL_TEXT_MAX.short),
        owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
        sentTo: SentTo,
      })
    )
    .max(TOOL_LIST_MAX.openSpaceActions)
    .optional(),
});

const OpenSpaceEventSchema = z
  .object({
    id: z.string(),
    title: Filled(TOOL_TEXT_MAX.short),
    theme: Filled(TOOL_TEXT_MAX.short).describe("The question the event is about."),
    date: CalendarDay.optional(),
    spaces: z
      .array(
        z.object({
          id: BoardLaneIdSchema,
          name: Filled(40),
          seats: z.number().int().min(1).max(999).optional(),
        })
      )
      .max(TOOL_LIST_MAX.openSpaceSpaces)
      .describe("Where sessions run: the agenda's columns."),
    slots: z
      .array(
        z.object({
          id: BoardLaneIdSchema,
          label: Filled(40),
          start: TimeSchema.optional(),
          minutes: z.number().int().min(15).max(240).optional(),
        })
      )
      .max(TOOL_LIST_MAX.openSpaceSlots)
      .describe("The time slots: the agenda's rows."),
    sessions: z
      .array(OpenSpaceSessionSchema)
      .max(TOOL_LIST_MAX.openSpaceSessions)
      .refine((sessions) => allDifferent(sessions, (s) => s.id), {
        message: "each session has its own id",
      })
      .describe(
        "The sessions people convened: text the title, note the detail, owner the convener, col the space and row the slot (null: not placed yet)."
      ),
    status: z.enum(OPEN_SPACE_STATUSES),
    proceedings: z.string().max(TOOL_TEXT_MAX.text).optional(),
    closedAt: IsoTime.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine((e) => allDifferent(e.spaces, (s) => s.id), { message: "each space has its own id" })
  .refine((e) => allDifferent(e.slots, (s) => s.id), { message: "each slot has its own id" })
  .refine(fitsRow, tooBigToSave("open space")) as unknown as z.ZodType<OpenSpaceEvent>;

defineCrudActions<OpenSpaceEvent>({
  toolId: "workspace.open_space_event",
  entityName: "open space event (its spaces, time slots and the sessions people convened)",
  schema: OpenSpaceEventSchema,
  selectAll: () => ws().openSpaceEvents ?? [],
  upsert: (x) => ws().upsertOpenSpaceEvent(x),
  remove: (id) => ws().removeOpenSpaceEvent(id),
  generateId: () => `ospace_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/** A look-back's answer, at most this many characters (a wall post's, WALL_LIMITS.maxPostChars). */
const PRODUCT_ANSWER_MAX = 280;

const ProductGameSchema = z
  .object({
    id: z.string(),
    kind: z.enum(PRODUCT_GAME_KINDS).describe("tree, box or future (a look back from the future)."),
    title: Filled(TOOL_TEXT_MAX.short),
    question: z.string().max(280).optional(),
    date: CalendarDay.optional(),
    branches: z
      .array(z.object({ id: BoardLaneIdSchema, label: Filled(40) }))
      .max(TOOL_LIST_MAX.productBranches)
      .optional()
      .describe("A tree's branches: its board's rows."),
    leaves: z
      .array(
        boardCardSchema({ textMax: TOOL_TEXT_MAX.short, noteMax: TOOL_TEXT_MAX.text }).extend({
          wasRing: z.enum(TREE_RINGS).optional().describe("The ring it was on before it moved."),
          votes: Count999.optional(),
        })
      )
      .max(TOOL_LIST_MAX.productLeaves)
      .optional()
      .describe("A tree's leaves: col the ring, row the branch (null: not placed yet)."),
    boxes: z
      .array(
        z.object({
          id: ItemId,
          team: Filled(60),
          sections: sectionsSchema({ itemMax: TOOL_TEXT_MAX.short }),
        })
      )
      .max(TOOL_LIST_MAX.productBoxes)
      .optional()
      .describe("A box game's boxes, one per team."),
    answers: z
      .array(
        z.object({
          id: ItemId,
          text: Filled(PRODUCT_ANSWER_MAX),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
          sentTo: SentTo,
          votes: Count999.optional(),
        })
      )
      .max(TOOL_LIST_MAX.productAnswers)
      .optional()
      .describe("A look-back's answers."),
    themes: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(60),
          answerIds: z.array(ItemId).max(TOOL_LIST_MAX.productAnswers),
          sentTo: SentTo,
        })
      )
      .max(TOOL_LIST_MAX.productThemes)
      .optional()
      .describe("The themes a look-back's answers fall under."),
    status: z.enum(PRODUCT_GAME_STATUSES),
    finishedAt: IsoTime.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("product game")) as unknown as z.ZodType<ProductGame>;

defineCrudActions<ProductGame>({
  toolId: "workspace.product_game",
  entityName: "product game (a feature tree, product boxes or a look back from the future)",
  schema: ProductGameSchema,
  selectAll: () => ws().productGames ?? [],
  upsert: (x) => ws().upsertProductGame(x),
  remove: (id) => ws().removeProductGame(id),
  generateId: () => `pgame_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

/* P3.10 — Team Types (the team map: its teams and how they work together),
 * Reteaming, the Team Structure Game and multi-team Refinement. ADKAR's
 * lenses ride AdkarInitiativeSchema and an overall retro's teams
 * RetroBoardSchema. */

const OrgTeamSchema = z
  .object({
    id: z.string(),
    name: Filled(TEAM_TOPOLOGY_MAX.name).describe("Unique on the map, ignoring case."),
    type: z.enum(ORG_TEAM_TYPES).optional(),
    purpose: z.string().max(TEAM_TOPOLOGY_MAX.purpose).optional(),
    members: z
      .array(z.string().max(TEAM_TOPOLOGY_MAX.member))
      .max(TEAM_TOPOLOGY_MAX.members)
      .optional()
      .describe("Who is in it, by name."),
    size: z
      .number()
      .int()
      .min(1)
      .max(99)
      .optional()
      .describe("How many are in it, when members is empty."),
    areas: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(TEAM_TOPOLOGY_MAX.area),
          complexity: z.enum(ORG_AREA_COMPLEXITY).optional(),
        })
      )
      .max(TEAM_TOPOLOGY_MAX.areas)
      .optional()
      .describe("The parts of the product it owns."),
    offers: z
      .string()
      .max(TEAM_TOPOLOGY_MAX.offers)
      .optional()
      .describe("What it offers other teams."),
    contact: z.string().max(TEAM_TOPOLOGY_MAX.contact).optional().describe("How to reach it."),
    ours: z.literal(true).optional().describe("The workspace's own team; at most one."),
    watch: z
      .array(
        z.object({
          id: ItemId,
          text: Filled(TEAM_TOPOLOGY_MAX.watchText),
          addedAt: IsoTime,
          from: z.enum(["ai", "rules"]),
        })
      )
      .max(TEAM_TOPOLOGY_MAX.watch)
      .optional()
      .describe("Things to look at about the team."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("team")) as unknown as z.ZodType<OrgTeam>;

/**
 * A team's name once on the map (ignoring case), at most one team marked as
 * the workspace's own, and at most TEAM_TOPOLOGY_MAX.teams teams.
 */
async function beforeOrgTeamWrite(
  next: OrgTeam,
  current: OrgTeam | undefined,
  env: CrudEnv<OrgTeam>
): Promise<void> {
  const others = (await env.all()).filter((t) => t.id !== next.id);
  const problems: string[] = [];
  const twin = others.find((t) => nameKey(t.name) === nameKey(next.name));
  if (twin) {
    problems.push(
      `${twin.name} is already on the team map (${twin.id}). Give this team another name.`
    );
  }
  const ours = next.ours ? others.find((t) => t.ours) : undefined;
  if (ours) problems.push(`${ours.name} is already marked as your team. Only one team can be.`);
  if (!current && others.length >= TEAM_TOPOLOGY_MAX.teams) {
    problems.push(
      `The team map already has ${others.length} teams, the most it keeps. Remove one first.`
    );
  }
  unlessRefused(next, problems);
}

/** Rows of a list that are objects (a malformed stored row is skipped, never read). */
const rowsOnly = <T>(rows: readonly (T | null | undefined)[] | null | undefined): T[] =>
  (rows ?? []).filter((r): r is T => Boolean(r) && typeof r === "object");

// A team goes with every link it is in and its Team Types load checks, on
// both transports, as tool.team_topologies.remove_team and the page's
// Remove do (teamRemoval): a link left behind would still count toward the
// map's cap on links.
defineCrudActions<OrgTeam>({
  toolId: "workspace.org_team",
  entityName: "team on the team map (Team Types: its type, purpose, areas and how to reach it)",
  schema: OrgTeamSchema,
  selectAll: () => ws().orgTeams ?? [],
  upsert: (x) => ws().upsertOrgTeam(x),
  remove: (id) => {
    const gone = teamRemoval(id, rowsOnly(ws().teamInteractions), rowsOnly(ws().assessmentRounds));
    for (const l of gone.links) ws().removeTeamInteraction(l.id);
    for (const r of gone.rounds) ws().removeAssessmentRound(r.id);
    ws().removeOrgTeam(id);
  },
  generateId: () => `orgteam_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
  beforeWrite: beforeOrgTeamWrite,
  cascade: {
    describe:
      "Also deletes every link it is in (workspace.team_interaction) and its Team Types load checks, as tool.team_topologies.remove_team does. There is no undo.",
    server: async (userId, id) => {
      const [links, rounds] = await Promise.all([
        serverListEntities<TeamInteraction>(userId, TEAM_INTERACTION_KIND),
        serverListEntities<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND),
      ]);
      const gone = teamRemoval(id, rowsOnly(links), rowsOnly(rounds));
      await Promise.all([
        ...gone.links.map((l) => serverDeleteEntity(userId, TEAM_INTERACTION_KIND, l.id)),
        ...gone.rounds.map((r) => serverDeleteEntity(userId, ASSESSMENT_ROUND_KIND, r.id)),
      ]);
      await serverDeleteEntity(userId, ORG_TEAM_KIND, id);
    },
  },
});

const TeamInteractionSchema = z
  .object({
    id: z.string(),
    from: z
      .string()
      .min(1)
      .max(64)
      .describe("The team that offers or helps (workspace.org_team id)."),
    to: z
      .string()
      .min(1)
      .max(64)
      .describe("The team that uses or is helped (workspace.org_team id)."),
    mode: z.enum(TEAM_INTERACTION_MODES),
    status: z.enum(TEAM_INTERACTION_STATUSES),
    purpose: z.string().max(TEAM_TOPOLOGY_MAX.interactionPurpose).optional(),
    until: CalendarDay.optional().describe("When a collaboration or a facilitation should end."),
    note: z.string().max(TEAM_TOPOLOGY_MAX.note).optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine((link) => link.from !== link.to, {
    message: "two different teams: a team doesn't work with itself",
  }) as unknown as z.ZodType<TeamInteraction>;

/** The team map's teams, where the write runs (a check across kinds, as prioritizationRowsOn does). */
const orgTeamsOn = (env: CrudEnv<TeamInteraction>): Promise<readonly OrgTeam[]> =>
  env.userId
    ? serverListEntities<OrgTeam>(env.userId, ORG_TEAM_KIND)
    : Promise.resolve(ws().orgTeams ?? []);

/**
 * A link's create or update on the confirm card: the two teams by name, as
 * the page's list says the link, never their ids (linkConfirmLine). Null,
 * for the fields read one by one, where the write is refused: an update
 * that leaves the link invalid, a team that isn't on the map, a full map.
 */
function teamInteractionDetail(
  sent: Readonly<Record<string, unknown>>,
  current: TeamInteraction | undefined
): string | null {
  // Read as the update checks its merged record (a create's entity is checked already).
  const link = TeamInteractionSchema.safeParse({ ...current, ...sent, id: current?.id ?? "" }).data;
  if (!link) return null;
  if (!current && (ws().teamInteractions ?? []).length >= TEAM_TOPOLOGY_MAX.interactions) {
    return null;
  }
  return linkConfirmLine(link, sent, ws().orgTeams ?? [], current);
}

defineCrudActions<TeamInteraction, readonly OrgTeam[]>({
  toolId: "workspace.team_interaction",
  entityName:
    "how two teams on the team map work together (collaborating, as a service or facilitating)",
  schema: TeamInteractionSchema,
  selectAll: () => ws().teamInteractions ?? [],
  upsert: (x) => ws().upsertTeamInteraction(x),
  remove: (id) => ws().removeTeamInteraction(id),
  generateId: () => `tint_${nanoid(8)}`,
  load: (_current, env) => orgTeamsOn(env),
  prepare: (next, current, _patch, teams) => {
    const ids = new Set((teams ?? []).map((t) => t.id));
    const missing = [next.from, next.to].filter((id) => !ids.has(id));
    const problems = missing.map((id) => `${id} isn't a team on the team map.`);
    return stampedTimes(unlessRefused(next, problems), current);
  },
  beforeWrite: async (next, current, env) => {
    const others = (await env.all()).filter((l) => l.id !== next.id);
    if (!current && others.length >= TEAM_TOPOLOGY_MAX.interactions) {
      unlessRefused(next, [
        `The team map already has ${others.length} links between teams, the most it keeps. Remove one first.`,
      ]);
    }
  },
  confirmDetail: teamInteractionDetail,
});

const ReteamingSchema = z
  .object({
    id: z.string(),
    title: Filled(RETEAMING_MAX.title),
    pattern: z
      .enum(RETEAMING_PATTERNS)
      .describe("one-by-one, grow-and-split, isolation, merge or switch."),
    status: z.enum(RETEAMING_STATUSES),
    why: z.string().max(RETEAMING_MAX.why).optional(),
    date: CalendarDay.optional().describe("The day it is planned for, or the day it happened."),
    teams: z
      .array(Filled(RETEAMING_MAX.team))
      .min(1)
      .max(RETEAMING_MAX.teams)
      .refine((teams) => allDifferent(teams, nameKey), {
        message: "each team once, ignoring case",
      })
      .describe("The teams it changes, by name."),
    people: z
      .array(
        z.object({
          id: ItemId,
          label: Filled(RETEAMING_MAX.label),
          from: z
            .string()
            .max(RETEAMING_MAX.team)
            .optional()
            .describe("Their team before; absent: not in these teams before."),
          to: z
            .string()
            .max(RETEAMING_MAX.team)
            .optional()
            .describe("Their team after; absent: not in them after."),
          role: z.string().max(RETEAMING_MAX.role).optional(),
        })
      )
      .max(RETEAMING_MAX.people)
      .refine((people) => allDifferent(people, (p) => nameKey(p.label)), {
        message: "each person once, ignoring case",
      }),
    checklist: z
      .array(
        z.object({
          id: ItemId,
          text: Filled(RETEAMING_MAX.item),
          when: z.enum(RETEAMING_WHEN),
          done: z.literal(true).optional(),
          owner: z.string().max(TOOL_TEXT_MAX.short).optional(),
          due: CalendarDay.optional(),
        })
      )
      .max(RETEAMING_MAX.checklist),
    notes: z.string().max(RETEAMING_MAX.notes).optional(),
    appliedAt: IsoTime.optional().describe("When it was applied to the team map."),
    dayMoved: z
      .object({ from: CalendarDay.optional(), to: CalendarDay })
      .optional()
      .describe("The day it had before it was marked done, and the day that gave it."),
    checkInOn: CalendarDay.optional().describe("A day to check in on how the teams settle."),
    sentTo: SentTo.describe("The decision it was recorded as."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(
    (r) =>
      r.people.every((p) =>
        [p.from, p.to].every((team) => team === undefined || r.teams.includes(team))
      ),
    { message: "a person's teams before and after are among the reteaming's teams" }
  )
  .refine(fitsRow, tooBigToSave("reteaming")) as unknown as z.ZodType<Reteaming>;

defineCrudActions<Reteaming>({
  toolId: "workspace.reteaming",
  entityName: "reteaming (a planned change to who is in which team)",
  schema: ReteamingSchema,
  selectAll: () => ws().reteamings ?? [],
  upsert: (x) => ws().upsertReteaming(x),
  remove: (id) => ws().removeReteaming(id),
  generateId: () => `reteam_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const MeddlersGameSchema = z
  .object({
    id: z.string(),
    title: Filled(MEDDLERS_MAX.title),
    context: z.string().max(MEDDLERS_MAX.context).optional(),
    peopleFrom: z.enum(MEDDLERS_PEOPLE_SOURCES).optional(),
    people: z
      .array(
        z.object({
          id: ItemId,
          label: Filled(MEDDLERS_MAX.label),
          memberId: z.string().max(64).optional().describe("A roster id, when added by name."),
        })
      )
      .max(MEDDLERS_MAX.people)
      .refine((people) => allDifferent(people, (p) => p.id), {
        message: "each person has their own id",
      })
      .refine((people) => allDifferent(people, (p) => nameKey(p.label)), {
        message: "each person once, ignoring case",
      }),
    structures: z
      .array(
        z.object({
          id: ItemId,
          name: Filled(60),
          today: z.literal(true).optional().describe("How it is today; at most one structure."),
          teams: z
            .array(
              z.object({
                id: BoardLaneIdSchema,
                name: Filled(60),
                type: z.enum(ORG_TEAM_TYPES).optional(),
                people: z.array(ItemId).max(MEDDLERS_MAX.people).describe("Its people, by id."),
              })
            )
            .max(MEDDLERS_MAX.teams),
          note: z.string().max(MEDDLERS_MAX.note).optional(),
        })
      )
      .max(MEDDLERS_MAX.structures)
      .refine((structures) => structures.filter((s) => s.today).length <= 1, {
        message: "at most one structure is how it is today",
      }),
    challenges: z
      .array(
        z.object({
          id: ItemId,
          text: Filled(MEDDLERS_MAX.challenge),
          deckId: z.string().max(64).optional().describe("The built-in card it came from."),
        })
      )
      .max(MEDDLERS_MAX.challenges),
    ratings: z
      .array(
        z.object({
          structureId: ItemId,
          challengeId: ItemId,
          score: z.number().min(1).max(5).describe("1–5; one decimal from a room."),
          source: z.enum(["typed", "room"]),
          answers: Count.optional(),
        })
      )
      .max(MEDDLERS_MAX.ratings)
      .refine((ratings) => allDifferent(ratings, (r) => `${r.structureId} ${r.challengeId}`), {
        message: "one rating per structure and challenge",
      }),
    chosenId: z.string().max(64).optional().describe("The structure chosen, by id."),
    reteamingId: z
      .string()
      .max(64)
      .optional()
      .describe("The reteaming it became (workspace.reteaming id)."),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(
    (g) => {
      const people = new Set(g.people.map((p) => p.id));
      return g.structures.every((s) => {
        const placed = s.teams.flatMap((t) => t.people);
        return allDifferent(placed, (id) => id) && placed.every((id) => people.has(id));
      });
    },
    { message: "each of the game's people is in one team at most in each structure" }
  )
  .refine(
    (g) => {
      const structures = new Set(g.structures.map((s) => s.id));
      const challenges = new Set(g.challenges.map((c) => c.id));
      return g.ratings.every((r) => structures.has(r.structureId) && challenges.has(r.challengeId));
    },
    { message: "each rating is of one of the game's structures against one of its challenges" }
  )
  .refine(fitsRow, tooBigToSave("team structure game")) as unknown as z.ZodType<MeddlersGame>;

defineCrudActions<MeddlersGame>({
  toolId: "workspace.meddlers_game",
  entityName: "team structure game (team set-ups tried against challenges)",
  schema: MeddlersGameSchema,
  selectAll: () => ws().meddlersGames ?? [],
  upsert: (x) => ws().upsertMeddlersGame(x),
  remove: (id) => ws().removeMeddlersGame(id),
  generateId: () => `meddlers_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
});

const MultiTeamRefinementSchema = z
  .object({
    id: z.string(),
    title: Filled(MULTI_TEAM_REFINEMENT_MAX.title),
    date: CalendarDay,
    teams: z
      .array(Filled(MULTI_TEAM_REFINEMENT_MAX.team))
      .min(2)
      .max(MULTI_TEAM_REFINEMENT_MAX.teams)
      .refine((teams) => allDifferent(teams, nameKey), {
        message: "each team once, ignoring case",
      })
      .describe("The teams refining together, by name."),
    picks: z
      .array(
        z.object({
          storyId: z.string().min(1).max(64).describe("The story (workspace.story id)."),
          team: z
            .string()
            .max(MULTI_TEAM_REFINEMENT_MAX.team)
            .optional()
            .describe("The team that likely takes it."),
          also: z
            .array(z.string().max(MULTI_TEAM_REFINEMENT_MAX.team))
            .max(MULTI_TEAM_REFINEMENT_MAX.also)
            .optional()
            .describe("Other teams it also needs."),
          question: z.string().max(MULTI_TEAM_REFINEMENT_MAX.question).optional(),
          questionFor: z
            .string()
            .max(MULTI_TEAM_REFINEMENT_MAX.team)
            .optional()
            .describe("The team the question is for."),
          sentTo: SentTo.describe("The dependency it was sent as."),
        })
      )
      .max(MULTI_TEAM_REFINEMENT_MAX.picks)
      .refine((picks) => allDifferent(picks, (p) => p.storyId), {
        message: "one pick per story",
      }),
    status: z.enum(MULTI_TEAM_REFINEMENT_STATUSES),
    closedAt: IsoTime.optional(),
    createdAt: StampedAt,
    updatedAt: StampedAt,
  })
  .refine(fitsRow, tooBigToSave("refinement session")) as unknown as z.ZodType<MultiTeamRefinement>;

defineCrudActions<MultiTeamRefinement>({
  toolId: "workspace.multi_team_refinement",
  entityName: "multi-team refinement session",
  schema: MultiTeamRefinementSchema,
  selectAll: () => ws().multiTeamRefinements ?? [],
  upsert: (x) => ws().upsertMultiTeamRefinement(x),
  remove: (id) => ws().removeMultiTeamRefinement(id),
  generateId: () => `mtref_${nanoid(8)}`,
  prepare: (next, current) => stampedTimes(next, current),
  // One session open at a time: a second is refused, as the page refuses it.
  beforeWrite: async (next, _current, env) => {
    if (next.status !== "open") return;
    // As the page and the verbs read them: an older row still stored open reads as closed.
    const open = openSession(readMultiTeamRefinements(await env.all()));
    if (open && open.id !== next.id) {
      unlessRefused(next, [
        `${open.title} (${open.id}) is still open. Close it before you open another session with several teams.`,
      ]);
    }
  },
});
