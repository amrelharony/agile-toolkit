/**
 * Every tool AI task's server prompt, by task id. Server-only. Add a tool's
 * prompt here when its task goes into `index.ts`.
 */

import "server-only";
import type { AiTaskPrompt } from "../task-types";
import { suggestOptionsPrompt } from "./_example.server";
import { abPlanCheckPrompt } from "./ab-calculator.server";
import { adkarLeanOptionsPrompt } from "./adkar.server";
import { asyncStandupDigestPrompt } from "./async-standup.server";
import { clusterPrompt, mergeQuestionsPrompt, toBacklogPrompt } from "./audience-wall.server";
import { backlogHealthReviewPrompt } from "./backlog-health.server";
import { bugTriageSeverityPrompt } from "./bug-triage.server";
import { cardForMoodPrompt, generateCardsPrompt } from "./card-decks.server";
import { practiceDebriefPrompt, practiceReplyPrompt } from "./coaching-practice.server";
import { coachNextQuestionPrompt, coachSumUpPrompt } from "./coaching-studio.server";
import { communityCharterPrompt, communityTopicsPrompt } from "./community-of-practice.server";
import { ebmMeasuresPrompt } from "./ebm-dashboard.server";
import { mapExamplesPrompt, mapQuestionsPrompt, mapRulesPrompt } from "./example-mapping.server";
import { agendaPrompt } from "./facilitator-timers.server";
import { feedbackStudioSummaryPrompt } from "./feedback-studio.server";
import { feedbackRewritePrompt } from "./feedback-studio-rewrite.server";
import { flowGamesDebriefPrompt } from "./flow-games.server";
import { flowInsightsClassifyPrompt } from "./flow-insights.server";
import { hillChartUpdateNotePrompt } from "./hill-chart.server";
import { hiringDraftQuestionsPrompt, hiringReviewQuestionsPrompt } from "./hiring-kit.server";
import { icebreakerPromptsPrompt, icebreakerWordsPrompt } from "./icebreaker.server";
import { impactMapDraftPrompt } from "./impact-map.server";
import { impedimentsClusterPrompt } from "./impediments.server";
import { improveNextExperimentPrompt } from "./improve.server";
import { interruptClassifyPrompt } from "./interrupt-buffer.server";
import { kanbanPoliciesPrompt } from "./kanban.server";
import { kickoffDraftPrompt } from "./kickoff.server";
import { knowPromptsPrompt } from "./know-each-other.server";
import { lsInvitePrompt, lsReframePrompt } from "./liberating-structures.server";
import { managementKitAreasPrompt, managementKitBehavioursPrompt } from "./management-kit.server";
import { meddlersChallengesPrompt } from "./meddlers.server";
import { meetingAuditSuggestPrompt } from "./meeting-audit.server";
import { notesToActionsExtractPrompt } from "./notes-to-actions.server";
import { openSpaceProceedingsPrompt } from "./open-space.server";
import { parkingRoutePrompt } from "./parking-lot.server";
import { personaFromNotesPrompt } from "./persona-library.server";
import { roamPrompt } from "./pi-planning.server";
import { themeNamesPrompt } from "./picker.server";
import { pokerSimilarPrompt } from "./planning-poker.server";
import { productCanvasDraftPrompt, productCanvasGapsPrompt } from "./product-canvas.server";
import { productGoalDraftPrompt } from "./product-goal.server";
import { productMetricsSuggestPrompt } from "./product-metrics.server";
import { quizDraftPrompt } from "./quiz.server";
import { refinementSuggestTeamsPrompt } from "./refinement.server";
import { sizingDiscussPrompt, sizingSplitPrompt } from "./relative-sizing.server";
import { releaseReadinessNotesPrompt } from "./release-readiness.server";
import { reteamingChecklistPrompt } from "./reteaming.server";
import { groupTopicsPrompt, overallThemesPrompt, surprisePlanPrompt } from "./retro.server";
import { retroActionsThemesPrompt } from "./retro-actions.server";
import {
  categoriesPrompt,
  countermeasurePrompt,
  loopLinksPrompt,
  nextWhyPrompt,
} from "./root-cause.server";
import { matchPatternsPrompt } from "./scrum-guide.server";
import { smGrowthSummaryPrompt } from "./sm-growth.server";
import { notebookTagPrompt, notebookWeeklySummaryPrompt } from "./sm-notebook.server";
import { sprintRiskNotePrompt } from "./sprint.server";
import { strategyTreeDraftPrompt } from "./strategy-tree.server";
import { teamAssessmentsSummaryPrompt } from "./team-assessments.server";
import { teamTimeScheduleNotePrompt } from "./team-time.server";
import { teamTopologiesLoadPrompt, teamTopologiesReviewPrompt } from "./team-topologies.server";
import { testSessionsChartersPrompt } from "./test-sessions.server";
import { trainingDraftModulePrompt, trainingOutlinePrompt } from "./training-planner.server";

// See index.ts on `any`: each prompt's input is checked by its task's schema first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const AI_PROMPTS: readonly (AiTaskPrompt<any> & { taskId: string })[] = [
  suggestOptionsPrompt,
  abPlanCheckPrompt,
  adkarLeanOptionsPrompt,
  asyncStandupDigestPrompt,
  clusterPrompt,
  mergeQuestionsPrompt,
  toBacklogPrompt,
  backlogHealthReviewPrompt,
  bugTriageSeverityPrompt,
  generateCardsPrompt,
  cardForMoodPrompt,
  practiceReplyPrompt,
  practiceDebriefPrompt,
  coachNextQuestionPrompt,
  coachSumUpPrompt,
  communityCharterPrompt,
  communityTopicsPrompt,
  ebmMeasuresPrompt,
  mapRulesPrompt,
  mapExamplesPrompt,
  mapQuestionsPrompt,
  agendaPrompt,
  feedbackStudioSummaryPrompt,
  feedbackRewritePrompt,
  flowGamesDebriefPrompt,
  flowInsightsClassifyPrompt,
  hillChartUpdateNotePrompt,
  hiringDraftQuestionsPrompt,
  hiringReviewQuestionsPrompt,
  icebreakerPromptsPrompt,
  icebreakerWordsPrompt,
  impactMapDraftPrompt,
  impedimentsClusterPrompt,
  improveNextExperimentPrompt,
  interruptClassifyPrompt,
  kanbanPoliciesPrompt,
  kickoffDraftPrompt,
  knowPromptsPrompt,
  lsInvitePrompt,
  lsReframePrompt,
  managementKitAreasPrompt,
  managementKitBehavioursPrompt,
  meddlersChallengesPrompt,
  meetingAuditSuggestPrompt,
  notesToActionsExtractPrompt,
  openSpaceProceedingsPrompt,
  parkingRoutePrompt,
  personaFromNotesPrompt,
  roamPrompt,
  themeNamesPrompt,
  pokerSimilarPrompt,
  productCanvasDraftPrompt,
  productCanvasGapsPrompt,
  productGoalDraftPrompt,
  productMetricsSuggestPrompt,
  quizDraftPrompt,
  refinementSuggestTeamsPrompt,
  sizingDiscussPrompt,
  sizingSplitPrompt,
  releaseReadinessNotesPrompt,
  reteamingChecklistPrompt,
  surprisePlanPrompt,
  groupTopicsPrompt,
  overallThemesPrompt,
  retroActionsThemesPrompt,
  nextWhyPrompt,
  categoriesPrompt,
  countermeasurePrompt,
  loopLinksPrompt,
  matchPatternsPrompt,
  smGrowthSummaryPrompt,
  notebookWeeklySummaryPrompt,
  notebookTagPrompt,
  sprintRiskNotePrompt,
  strategyTreeDraftPrompt,
  teamAssessmentsSummaryPrompt,
  teamTimeScheduleNotePrompt,
  teamTopologiesLoadPrompt,
  teamTopologiesReviewPrompt,
  testSessionsChartersPrompt,
  trainingOutlinePrompt,
  trainingDraftModulePrompt,
];
