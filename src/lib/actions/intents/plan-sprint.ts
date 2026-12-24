import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import type { BacklogItem, Sprint, Story } from "@/lib/stores/workspace-types";
import {
  selectStoriesForCapacity,
  totalStoryPoints,
  withLiveBacklogRank,
} from "@/lib/sprints/plan";
import { withStoryStatus, withStorySprint } from "@/lib/sprints/story-status";

/**
 * Compose-action: capacity-based sprint planner.
 *
 * Given a sprint id and its capacity (points), select the highest-priority
 * stories from the backlog that fit in what the stories already planned
 * leave of it, and assign them to the sprint. Read-only by default — set
 * `commit: true` to apply.
 *
 * The order is the page's: each story reads its backlog item's decided rank
 * as it is now (withLiveBacklogRank), then the priority score. A committed
 * story is written as stored, with only its status and sprint changed.
 */

/** The entity kind the sync engine stores backlog items under. */
const KIND_BACKLOG_ITEM = "workspace:backlogItem";

/**
 * The pick, ordered by the live decided rank, as the stored stories: into the
 * room the sprint's own stories (done ones too) leave, as the page's Fill to
 * capacity does. A closed sprint takes no more stories, there or here.
 */
function pick(
  sprint: Sprint,
  stories: readonly Story[],
  items: readonly BacklogItem[] | undefined,
  capacityPoints: number
) {
  if (sprint.status === "completed" || sprint.status === "cancelled") {
    throw new Error(
      `${sprint.name} is ${sprint.status}, so no stories can be planned into it. Choose a planned or active sprint.`
    );
  }
  const alreadyPlanned = totalStoryPoints(stories.filter((s) => s.sprintId === sprint.id));
  const room = Math.max(0, Math.round((capacityPoints - alreadyPlanned) * 10) / 10);
  const { selected, totalPoints } = selectStoriesForCapacity(
    withLiveBacklogRank(stories, items),
    room
  );
  const stored = new Map(stories.map((s) => [s.id, s]));
  return { selected: selected.map((s) => stored.get(s.id) ?? s), totalPoints, alreadyPlanned };
}

/**
 * The picked stories that aren't refined, as the page's Fill to capacity
 * toast names them: none unless the team checks readiness (any story has
 * been through Refinement, Sprint Planning's usesReadiness), else each
 * picked story not ready by its last check (isReady).
 */
function notRefined(stories: readonly Story[], selected: readonly Story[]) {
  if (!stories.some((s) => s.readiness)) return [];
  return selected
    .filter((s) => s.readiness?.ready !== true)
    .map((s) => ({ id: s.id, title: s.title }));
}

registry.register({
  id: "intent.plan_sprint",
  toolId: "intent",
  name: "plan_sprint",
  category: "intent",
  confirmLabel: "Plan the sprint",
  description:
    "Propose a sprint plan: select backlog stories that fit in what is left of the sprint's capacity, in the Sprint Planning page's order (the decided rank each story's backlog item holds now, then the priority score), refined or not. Pass the sprint's whole capacity: the points of the stories already in the sprint are taken off here. A completed or cancelled sprint is refused. Returns the proposed selection, alreadyPlanned (the points the sprint already held; with totalPointsSelected they make the sprint's total), plus notRefined {id, title}[]: the selected stories that aren't ready by their last Refinement check, as the page's toast names them (empty when no story has been through Refinement). Pass commit=true to assign them to the sprint.",
  paramsSchema: z.object({
    sprintId: z.string(),
    capacityPoints: z
      .number()
      .describe("The sprint's whole capacity in points; points already planned are taken off."),
    commit: z.boolean().optional(),
  }),
  handler: async (params: { sprintId: string; capacityPoints: number; commit?: boolean }) => {
    const state = useWorkspaceStore.getState();
    const sprint = state.sprints.find((s) => s.id === params.sprintId);
    if (!sprint) throw new Error(`Sprint ${params.sprintId} not found.`);

    // The same greedy pick as the Sprint Planning page's "Fill to capacity".
    const { selected, totalPoints, alreadyPlanned } = pick(
      sprint,
      state.stories,
      state.backlogItems,
      params.capacityPoints
    );

    if (params.commit) {
      for (const story of selected) {
        // Stamped like the app's setStoryStatus (backlog → to do is logged),
        // and the move into the sprint is recorded.
        useWorkspaceStore
          .getState()
          .upsertStory(withStorySprint(withStoryStatus(story, "todo"), params.sprintId));
      }
    }

    return {
      sprintId: params.sprintId,
      sprintName: sprint.name,
      capacityPoints: params.capacityPoints,
      alreadyPlanned,
      selected: selected.map((s) => ({ id: s.id, title: s.title, points: s.points })),
      notRefined: notRefined(state.stories, selected),
      totalPointsSelected: totalPoints,
      committed: Boolean(params.commit),
    };
  },
  mcpHandler: async (params, ctx) => {
    // C1 follow-up: server-side variant against Supabase.
    const sprint = await serverGetEntity<Sprint>(ctx.userId, "workspace:sprint", params.sprintId);
    if (!sprint) throw new Error(`Sprint ${params.sprintId} not found.`);
    const [stories, items] = await Promise.all([
      serverListEntities<Story>(ctx.userId, "workspace:story"),
      serverListEntities<BacklogItem>(ctx.userId, KIND_BACKLOG_ITEM),
    ]);
    const { selected, totalPoints, alreadyPlanned } = pick(
      sprint,
      stories,
      items,
      params.capacityPoints
    );
    if (params.commit) {
      for (const story of selected) {
        await serverUpsertEntity<Story>(
          ctx.userId,
          "workspace:story",
          withStorySprint(withStoryStatus(story, "todo"), params.sprintId)
        );
      }
    }
    return {
      sprintId: params.sprintId,
      sprintName: sprint.name,
      capacityPoints: params.capacityPoints,
      alreadyPlanned,
      selected: selected.map((s) => ({ id: s.id, title: s.title, points: s.points })),
      notRefined: notRefined(stories, selected),
      totalPointsSelected: totalPoints,
      committed: Boolean(params.commit),
    };
  },
});
