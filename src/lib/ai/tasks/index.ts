/**
 * Every tool AI task's browser-safe half, listed by hand (no codegen). Add a
 * tool's task here and its prompt to `index.server.ts`; the contract test
 * fails until both are in.
 */

import type { AiTaskDef } from "../task-types";
import { suggestOptionsTask } from "./_example";
import { abPlanCheckTask } from "./ab-calculator";
import { adkarLeanOptionsTask } from "./adkar";
import { asyncStandupDigestTask } from "./async-standup";
import { clusterTask, mergeQuestionsTask, toBacklogTask } from "./audience-wall";
import { backlogHealthReviewTask } from "./backlog-health";
import { bugTriageSeverityTask } from "./bug-triage";
import { cardForMoodTask, generateCardsTask } from "./card-decks";
import { practiceDebriefTask, practiceReplyTask } from "./coaching-practice";
import { coachNextQuestionTask, coachSumUpTask } from "./coaching-studio";
import { communityCharterTask, communityTopicsTask } from "./community-of-practice";
import { ebmMeasuresTask } from "./ebm-dashboard";
import { mapExamplesTask, mapQuestionsTask, mapRulesTask } from "./example-mapping";
import { agendaTask } from "./facilitator-timers";
import { feedbackStudioSummaryTask } from "./feedback-studio";
import { feedbackRewriteTask } from "./feedback-studio-rewrite";
import { flowGamesDebriefTask } from "./flow-games";
import { flowInsightsClassifyTask } from "./flow-insights";
import { hillChartUpdateNoteTask } from "./hill-chart";
import { hiringDraftQuestionsTask, hiringReviewQuestionsTask } from "./hiring-kit";
import { icebreakerPromptsTask, icebreakerWordsTask } from "./icebreaker";
import { impactMapDraftTask } from "./impact-map";
import { impedimentsClusterTask } from "./impediments";
import { improveNextExperimentTask } from "./improve";
import { interruptClassifyTask } from "./interrupt-buffer";
import { kanbanPoliciesTask } from "./kanban";
import { kickoffDraftTask } from "./kickoff";
import { knowPromptsTask } from "./know-each-other";
import { lsInviteTask, lsReframeTask } from "./liberating-structures";
import { managementKitAreasTask, managementKitBehavioursTask } from "./management-kit";
import { meddlersChallengesTask } from "./meddlers";
import { meetingAuditSuggestTask } from "./meeting-audit";
import { notesToActionsExtractTask } from "./notes-to-actions";
import { openSpaceProceedingsTask } from "./open-space";
import { parkingRouteTask } from "./parking-lot";
import { personaFromNotesTask } from "./persona-library";
import { roamTask } from "./pi-planning";
import { themeNamesTask } from "./picker";
import { pokerSimilarTask } from "./planning-poker";
import { productCanvasDraftTask, productCanvasGapsTask } from "./product-canvas";
import { productGoalDraftTask } from "./product-goal";
import { productMetricsSuggestTask } from "./product-metrics";
import { quizDraftTask } from "./quiz";
import { refinementSuggestTeamsTask } from "./refinement";
import { sizingDiscussTask, sizingSplitTask } from "./relative-sizing";
import { releaseReadinessNotesTask } from "./release-readiness";
import { reteamingChecklistTask } from "./reteaming";
import { groupTopicsTask, overallThemesTask, surprisePlanTask } from "./retro";
import { retroActionsThemesTask } from "./retro-actions";
import { categoriesTask, countermeasureTask, loopLinksTask, nextWhyTask } from "./root-cause";
import { matchPatternsTask } from "./scrum-guide";
import { smGrowthSummaryTask } from "./sm-growth";
import { notebookTagTask, notebookWeeklySummaryTask } from "./sm-notebook";
import { sprintRiskNoteTask } from "./sprint";
import { strategyTreeDraftTask } from "./strategy-tree";
import { teamAssessmentsSummaryTask } from "./team-assessments";
import { teamTimeScheduleNoteTask } from "./team-time";
import { teamTopologiesLoadTask, teamTopologiesReviewTask } from "./team-topologies";
import { testSessionsChartersTask } from "./test-sessions";
import { trainingDraftModuleTask, trainingOutlineTask } from "./training-planner";

// `any` here only erases each task's own input/output types for the list; the
// routes check every input and output against the task's schemas at run time.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const AI_TASKS: readonly AiTaskDef<any, any>[] = [
  suggestOptionsTask,
  abPlanCheckTask,
  adkarLeanOptionsTask,
  asyncStandupDigestTask,
  clusterTask,
  mergeQuestionsTask,
  toBacklogTask,
  backlogHealthReviewTask,
  bugTriageSeverityTask,
  generateCardsTask,
  cardForMoodTask,
  practiceReplyTask,
  practiceDebriefTask,
  coachNextQuestionTask,
  coachSumUpTask,
  communityCharterTask,
  communityTopicsTask,
  ebmMeasuresTask,
  mapRulesTask,
  mapExamplesTask,
  mapQuestionsTask,
  agendaTask,
  feedbackStudioSummaryTask,
  feedbackRewriteTask,
  flowGamesDebriefTask,
  flowInsightsClassifyTask,
  hillChartUpdateNoteTask,
  hiringDraftQuestionsTask,
  hiringReviewQuestionsTask,
  icebreakerPromptsTask,
  icebreakerWordsTask,
  impactMapDraftTask,
  impedimentsClusterTask,
  improveNextExperimentTask,
  interruptClassifyTask,
  kanbanPoliciesTask,
  kickoffDraftTask,
  knowPromptsTask,
  lsInviteTask,
  lsReframeTask,
  managementKitAreasTask,
  managementKitBehavioursTask,
  meddlersChallengesTask,
  meetingAuditSuggestTask,
  notesToActionsExtractTask,
  openSpaceProceedingsTask,
  parkingRouteTask,
  personaFromNotesTask,
  roamTask,
  themeNamesTask,
  pokerSimilarTask,
  productCanvasDraftTask,
  productCanvasGapsTask,
  productGoalDraftTask,
  productMetricsSuggestTask,
  quizDraftTask,
  refinementSuggestTeamsTask,
  sizingDiscussTask,
  sizingSplitTask,
  releaseReadinessNotesTask,
  reteamingChecklistTask,
  surprisePlanTask,
  groupTopicsTask,
  overallThemesTask,
  retroActionsThemesTask,
  nextWhyTask,
  categoriesTask,
  countermeasureTask,
  loopLinksTask,
  matchPatternsTask,
  smGrowthSummaryTask,
  notebookWeeklySummaryTask,
  notebookTagTask,
  sprintRiskNoteTask,
  strategyTreeDraftTask,
  teamAssessmentsSummaryTask,
  teamTimeScheduleNoteTask,
  teamTopologiesLoadTask,
  teamTopologiesReviewTask,
  testSessionsChartersTask,
  trainingOutlineTask,
  trainingDraftModuleTask,
];
