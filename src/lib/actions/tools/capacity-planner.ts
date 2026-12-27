/**
 * Capacity Planner — tool-local actions.
 *
 * Category: Sprint Planning & Estimation (squad S1)
 * Agent surface: tool.capacity_planner.*
 * Backing CRUD : workspace.capacity_plan.* (auto-generated). One plan per
 *                sprint (`capacity-planner:sprint:<sprintId>`), with the
 *                `capacity-planner:current` plan as the fallback for a sprint
 *                that has none — the same lookup the page and Sprint Planning
 *                use (lib/sprints/capacity: findCapacityPlan).
 *
 *   1. list_state  — the sprint's plan (or the fallback), its effective hours
 *                    per member and in total, its share of a normal sprint
 *                    (what the sprints behind the velocity had, else the
 *                    same people over a usual sprint), and the points that
 *                    suggests at the team's velocity.
 *   2. add_member  — add a team member to a sprint's plan (or the general one).
 *   3. set_config  — patch a plan's config (sprintDays, focusFactor, …).
 *
 * The hours and the forecast come from lib/sprints/capacity (planCapacity,
 * pointsForecast), read with the team's cadence and the other sprints'
 * plans as the page reads them, so an agent's numbers match the page.
 *
 * Entity kind "workspace:capacityPlan" (camelCase via kindFromToolId) matches
 * the browser sync engine so writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  CEREMONY_CADENCE_ID,
  type CapacityPlan,
  type CapacityMember,
  type CapacityConfig,
  type CeremonyCadenceDoc,
  type Sprint,
} from "@/lib/stores/workspace-types";
import { normalizeCadence, sprintLength } from "@/lib/sprints/cadence";
import {
  CAPACITY_PLAN_ID,
  capacityPlanIdFor,
  countedPlan,
  effectiveHours,
  findCapacityPlan,
  forecastContext,
  forecastHint,
  fromGeneralPlan,
  planCapacity,
  pointsForecast,
} from "@/lib/sprints/capacity";
import { velocity } from "@/lib/sprints/metrics";

const KIND_CP = "workspace:capacityPlan";
const KIND_SPRINT = "workspace:sprint";
const KIND_CADENCE = "workspace:ceremonyCadence";

const ws = () => useWorkspaceStore.getState();

const DEFAULT_CONFIG: Omit<CapacityConfig, "sprintDays"> = {
  ceremonyOverhead: 15,
  focusFactor: 0.8,
  hoursPerDay: 8,
  pointsCommitted: "",
};

interface EditedPlan {
  plan: CapacityPlan;
  /** A sprint's first own plan, copied from the general one: the answer says so. */
  startedFrom?: "general";
}

/**
 * A new plan for `sprintId` (or the general plan), as long as the page would
 * start it: the sprint's working days by its dates, else the cadence's. A
 * sprint's takes the people and settings of the general plan, which every
 * tool counted for it until now: starting empty, adding one person left the
 * sprint with only them. Empty when there is no general plan to copy.
 */
function newPlan(
  sprintId: string | undefined,
  sprint: Sprint | null | undefined,
  cadence: CeremonyCadenceDoc | null | undefined,
  general: CapacityPlan | null | undefined
): EditedPlan {
  const { workingDays } = sprintLength(sprint ?? undefined, normalizeCadence(cadence));
  const copy = sprintId && general ? fromGeneralPlan(general) : null;
  return {
    plan: {
      id: capacityPlanIdFor(sprintId),
      members: copy?.members ?? [],
      config: { ...DEFAULT_CONFIG, ...copy?.config, sprintDays: workingDays },
      ...(sprintId ? { sprintId } : {}),
    },
    ...(copy ? { startedFrom: "general" as const } : {}),
  };
}

const cadenceDoc = () => (ws().ceremonyCadences ?? []).find((d) => d.id === CEREMONY_CADENCE_ID);

/** The plan to write to in the browser: the stored one, else a new one. */
function planToEdit(sprintId?: string): EditedPlan {
  const plans = ws().capacityPlans ?? [];
  const id = capacityPlanIdFor(sprintId);
  const stored = plans.find((p) => p.id === id);
  if (stored) return { plan: stored };
  return newPlan(
    sprintId,
    (ws().sprints ?? []).find((s) => s.id === sprintId),
    cadenceDoc(),
    plans.find((p) => p.id === CAPACITY_PLAN_ID)
  );
}

/** The same on the server, which reads the rest only for a new plan. */
async function serverPlanToEdit(userId: string, sprintId?: string): Promise<EditedPlan> {
  const stored = await serverGetEntity<CapacityPlan>(userId, KIND_CP, capacityPlanIdFor(sprintId));
  if (stored) return { plan: stored };
  const [sprint, cadence, general] = await Promise.all([
    sprintId ? serverGetEntity<Sprint>(userId, KIND_SPRINT, sprintId) : null,
    serverGetEntity<CeremonyCadenceDoc>(userId, KIND_CADENCE, CEREMONY_CADENCE_ID),
    sprintId ? serverGetEntity<CapacityPlan>(userId, KIND_CP, CAPACITY_PLAN_ID) : null,
  ]);
  return newPlan(sprintId, sprint, cadence, general);
}

/** What the descriptions say of a sprint's first own plan. */
const FIRST_PLAN =
  "A sprint without a plan of its own gets one, a copy of the general plan's people (with their availability and days off) and settings, else an empty one";

const SprintIdParam = z
  .string()
  .min(1)
  .optional()
  .describe(
    "The sprint whose plan to use. Omit for the general plan (capacity-planner:current), which also stands in for any sprint without its own."
  );

interface CapacityData {
  plans: readonly CapacityPlan[];
  sprints: readonly Sprint[];
  cadence: CeremonyCadenceDoc | null | undefined;
}

function summarize({ plans, sprints, cadence }: CapacityData, sprintId: string | undefined) {
  const found = findCapacityPlan(plans, sprintId);
  if (!found) {
    return {
      exists: false,
      sprintId: sprintId ?? null,
      perSprint: false,
      memberCount: 0,
      totalEffectiveHours: 0,
      countedDays: 0,
      personDays: 0,
      normalPersonDays: 0,
      normalHours: 0,
      normalFrom: null,
      capacityRatio: null,
      suggestedPoints: null,
      note: null,
      config: null,
      perMember: [],
    };
  }
  const { perSprint } = found;
  // A blank row (older plans started with one) is nobody, as on the page.
  const plan = countedPlan(found.plan);
  const summary = planCapacity(plan);
  // The page's velocity: the latest finished sprints, never the one being planned.
  const recent = velocity(sprints.filter((s) => s.status === "completed" && s.id !== sprintId));
  const context = forecastContext({
    plans,
    sprints,
    sprintId,
    cadence: normalizeCadence(cadence),
    velocitySprintIds: recent.sprintIds,
  });
  const forecast = pointsForecast(plan, recent.average, context);
  const { ratio, points, personDays, days, normal } = forecast;
  // The normal sprint in this plan's hours, so the two compare as the
  // person-days do: a past sprint's own plan may have had another focus
  // factor, and the forecast may count other days than the plan's hours.
  const hoursADay = effectiveHours(
    { availability: 100, daysOff: 0 },
    { ...plan.config, sprintDays: 1 }
  );
  const hoursAPersonDay = personDays ? summary.totalHours / personDays : hoursADay;
  return {
    exists: true,
    planId: plan.id,
    sprintId: sprintId ?? null,
    perSprint,
    memberCount: plan.members.length,
    totalEffectiveHours: summary.totalHours,
    countedDays: days ?? 0,
    personDays: personDays ?? 0,
    normalPersonDays: normal?.personDays ?? 0,
    normalHours: normal ? Math.round(normal.personDays * hoursAPersonDay * 10) / 10 : 0,
    normalFrom: normal
      ? normal.from === "past"
        ? ("past_sprints" as const)
        : ("usual_sprint" as const)
      : null,
    capacityRatio: ratio,
    suggestedPoints: points,
    note: forecastHint(plan, recent.average, context),
    config: plan.config,
    perMember: plan.members.map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      effectiveHours: summary.perMember.find((p) => p.id === m.id)?.effectiveHours ?? 0,
    })),
  };
}

// ──────── tool.capacity_planner.list_state ────────
registry.register({
  id: "tool.capacity_planner.list_state",
  toolId: "tool.capacity_planner",
  name: "list_state",
  category: "read",
  description:
    "Read a sprint's capacity plan (its own, else the general plan) with computed effective hours. Returns {exists, planId, sprintId, perSprint (false when the general plan stands in), memberCount, totalEffectiveHours, countedDays (the working days the forecast counts: config.sprintDays plus the sprint's last day, which it leaves out for Monday-to-Friday dates; or the days the dates cover, when config.sprintDays is longer, or still the cadence's default and no finished sprint was that long; without a dated sprint, the finished sprints' average), personDays (countedDays less days off, × availability), normalPersonDays (a normal sprint's, which the forecast measures personDays against), normalHours (what totalEffectiveHours is capacityRatio of, at this plan's hours a day, focus factor and overhead, not what past sprints' own plans added up to), normalFrom ('past_sprints': the average of the last 3 finished sprints velocity is taken from, when each has its own capacity plan; 'usual_sprint': until then, the same people at the availability in the plan over the team's usual sprint with no days off, where someone at 0% counts as away; null with nobody in the plan), capacityRatio (personDays as a share of normalPersonDays: never a share of everyone at 100%, since velocity was earned at the team's own availability), suggestedPoints (recent velocity × that share), note (what the page says under the forecast when the plan's length and the dates don't agree, or an availability can be misread; else null), config, perMember: {id, name, role, effectiveHours}[]}.",
  paramsSchema: z.object({ sprintId: SprintIdParam }),
  handler: async ({ sprintId }) =>
    summarize(
      {
        plans: ws().capacityPlans ?? [],
        sprints: ws().sprints ?? [],
        cadence: cadenceDoc(),
      },
      sprintId
    ),
  mcpHandler: async ({ sprintId }, ctx) => {
    const [plans, sprints, cadence] = await Promise.all([
      serverListEntities<CapacityPlan>(ctx.userId, KIND_CP),
      serverListEntities<Sprint>(ctx.userId, KIND_SPRINT),
      serverGetEntity<CeremonyCadenceDoc>(ctx.userId, KIND_CADENCE, CEREMONY_CADENCE_ID),
    ]);
    return summarize({ plans, sprints, cadence }, sprintId);
  },
});

function newMember(params: {
  name: string;
  role?: string;
  availability?: number;
  daysOff?: number;
}): CapacityMember {
  return {
    id: crypto.randomUUID(),
    name: params.name,
    role: params.role ?? "",
    availability: params.availability ?? 100,
    daysOff: params.daysOff ?? 0,
  };
}

// ──────── tool.capacity_planner.add_member ────────
registry.register({
  id: "tool.capacity_planner.add_member",
  toolId: "tool.capacity_planner",
  name: "add_member",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a team member to a sprint's capacity plan, or to the general plan without sprintId (availability 0–100, defaults 100; daysOff defaults 0). " +
    `${FIRST_PLAN}, as long as the sprint's working days by its dates (else the cadence's). Returns {added: true, id, planId, startedFrom?: 'general' (the plan was just copied from the general one: say so)}.`,
  paramsSchema: z.object({
    name: z.string().min(1),
    role: z.string().optional(),
    availability: z.number().min(0).max(100).optional(),
    daysOff: z.number().min(0).optional(),
    sprintId: SprintIdParam,
  }),
  handler: async ({ sprintId, ...params }) => {
    const { plan, startedFrom } = planToEdit(sprintId);
    const member = newMember(params);
    ws().upsertCapacityPlan({ ...plan, members: [...plan.members, member] });
    return { added: true, id: member.id, planId: plan.id, ...(startedFrom && { startedFrom }) };
  },
  mcpHandler: async ({ sprintId, ...params }, ctx) => {
    const { plan, startedFrom } = await serverPlanToEdit(ctx.userId, sprintId);
    const member = newMember(params);
    await serverUpsertEntity<CapacityPlan>(ctx.userId, KIND_CP, {
      ...plan,
      members: [...plan.members, member],
    });
    return { added: true, id: member.id, planId: plan.id, ...(startedFrom && { startedFrom }) };
  },
});

// ──────── tool.capacity_planner.set_config ────────
const ConfigPatch = z
  .object({
    sprintDays: z.number().min(0).optional(),
    ceremonyOverhead: z.number().min(0).max(100).optional(),
    focusFactor: z.number().min(0).max(1).optional(),
    hoursPerDay: z.number().min(0).optional(),
    pointsCommitted: z.string().optional(),
    sprintId: SprintIdParam,
  })
  .refine((p) => Object.entries(p).some(([key, v]) => key !== "sprintId" && v !== undefined), {
    message: "Provide at least one config field.",
  });

registry.register({
  id: "tool.capacity_planner.set_config",
  toolId: "tool.capacity_planner",
  name: "set_config",
  category: "write",
  requiresConfirmation: false,
  description:
    "Patch a capacity plan's config: sprintDays, ceremonyOverhead (0–100%), focusFactor (0–1, applied to the hours left after the Scrum events), hoursPerDay, pointsCommitted. Only the provided fields change. Targets the sprint's plan with sprintId, else the general plan. " +
    `${FIRST_PLAN}, with sprintDays from the sprint's dates (else the cadence) unless you give it. Returns {updated: true, planId, startedFrom?: 'general' (the plan was just copied from the general one: say so)}.`,
  paramsSchema: ConfigPatch,
  handler: async ({ sprintId, ...patch }) => {
    const { plan, startedFrom } = planToEdit(sprintId);
    ws().upsertCapacityPlan({ ...plan, config: { ...plan.config, ...patch } });
    return { updated: true, planId: plan.id, ...(startedFrom && { startedFrom }) };
  },
  mcpHandler: async ({ sprintId, ...patch }, ctx) => {
    const { plan, startedFrom } = await serverPlanToEdit(ctx.userId, sprintId);
    await serverUpsertEntity<CapacityPlan>(ctx.userId, KIND_CP, {
      ...plan,
      config: { ...plan.config, ...patch },
    });
    return { updated: true, planId: plan.id, ...(startedFrom && { startedFrom }) };
  },
});
