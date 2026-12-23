import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import type { BacklogItem, Sprint, Story } from "@/lib/stores/workspace-types";
import { storyRoom } from "@/lib/sprints/interrupts";
import {
  selectStoriesForCapacity,
  totalStoryPoints,
  withLiveBacklogRank,
} from "@/lib/sprints/plan";
import { withStoryStatus, withStorySprint } from "@/lib/sprints/story-status";

/**
 * Compose-action: capacity-based sprint planner.
 *
 * Given a sprint id and a capacity (points), select the highest-priority
 * stories from the backlog whose total points fit and assign them to the
 * sprint. Read-only by default — set `commit: true` to apply.
 *
 * What fits is what the page's Fill to capacity fits: the capacity less the
 * stories already in the sprint and its interrupt buffer. It used to pick
 * the whole capacity again, so a sprint of 30 that held 20 was given 29
 * more. A finished or cancelled sprint can't be planned, as on the page.
 *
 * The order is the page's: each story reads its backlog item's decided rank
 * as it is now (withLiveBacklogRank), then the priority score. A committed
 * story is written as stored, with only its status and sprint changed.
 */

/** The entity kind the sync engine stores backlog items under. */
const KIND_BACKLOG_ITEM = "workspace:backlogItem";

/** What is left of the capacity beside the sprint's stories and its interrupt buffer. */
function roomIn(sprint: Sprint, stories: readonly Story[], capacityPoints: number) {
  if (sprint.status === "completed" || sprint.status === "cancelled") {
    throw new Error(
      `${sprint.name} is ${sprint.status === "completed" ? "finished" : "cancelled"}: plan the next sprint instead.`
    );
  }
  const plannedPoints = totalStoryPoints(stories.filter((s) => s.sprintId === sprint.id));
  const beside = storyRoom(capacityPoints, sprint);
  const left = (beside?.room ?? capacityPoints) - plannedPoints;
  return {
    plannedPoints,
    keptForInterrupts: beside?.kept ?? 0,
    pointsLeft: Math.round(Math.max(0, left) * 10) / 10,
  };
}

/** The pick, ordered by the live decided rank, as the stored stories. */
function pick(
  stories: readonly Story[],
  items: readonly BacklogItem[] | undefined,
  points: number
) {
  const { selected, totalPoints } = selectStoriesForCapacity(
    withLiveBacklogRank(stories, items),
    points
  );
  const stored = new Map(stories.map((s) => [s.id, s]));
  return { selected: selected.map((s) => stored.get(s.id) ?? s), totalPoints };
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
    "Propose a sprint plan: select backlog stories that fit within the sprint's capacity, in the Sprint Planning page's order (the decided rank each story's backlog item holds now, then the priority score), refined or not. Returns the proposed selection, plus notRefined {id, title}[]: the selected stories that aren't ready by their last Refinement check, as the page's toast names them (empty when no story has been through Refinement). Pass commit=true to assign them to the sprint.",
  paramsSchema: z.object({
    sprintId: z.string(),
    capacityPoints: z
      .number()
      .describe(
        "The whole sprint's capacity in points. The points already planned in it and its interrupt buffer come off here: don't take them off first."
      ),
    commit: z.boolean().optional(),
  }),
  handler: async (params: { sprintId: string; capacityPoints: number; commit?: boolean }) => {
    const state = useWorkspaceStore.getState();
    const sprint = state.sprints.find((s) => s.id === params.sprintId);
    if (!sprint) throw new Error(`Sprint ${params.sprintId} not found.`);

    // The same room and greedy pick as the Sprint Planning page's "Fill to capacity".
    const room = roomIn(sprint, state.stories, params.capacityPoints);
    const { selected, totalPoints } = pick(state.stories, state.backlogItems, room.pointsLeft);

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
      ...room,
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
    const room = roomIn(sprint, stories, params.capacityPoints);
    const { selected, totalPoints } = pick(stories, items, room.pointsLeft);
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
      ...room,
      selected: selected.map((s) => ({ id: s.id, title: s.title, points: s.points })),
      notRefined: notRefined(stories, selected),
      totalPointsSelected: totalPoints,
      committed: Boolean(params.commit),
    };
  },
});
