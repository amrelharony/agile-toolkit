/**
 * Team Types' AI tasks, the defs (prompts in team-topologies.server.ts;
 * pages import `team-topologies.lite.ts`, which holds the fallbacks and the
 * review's input builder):
 *
 *   team-topologies.load    a saved load check's scores → the engine's
 *                           summary, focus lines and questions (the
 *                           assessment engine's summary shape)
 *   team-topologies.review  the team map → up to ten notes to look at, each
 *                           on one team, which the person accepts one by one
 *                           or all at once onto that team's "To look at"
 *
 * Fallbacks: the load summary read the load way (heaviest first), and the
 * map's own rules (`topologyGaps`) as notes.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import {
  ASSESSMENT_SUMMARY_TASK,
  assessmentSummarySchemas,
} from "@/lib/assessments/summary-schema";
import {
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_TYPES,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
} from "@/lib/stores/workspace-types";
import {
  REVIEW_NOTE_KINDS,
  TEAM_REF_RE,
  TEAM_REVIEW_MAX as MAX,
  teamTopologiesLoadFallback,
  teamTopologiesReviewFallback,
  type AssessmentSummaryInput,
  type TeamReviewInput,
  type TeamReviewOutput,
} from "./team-topologies.lite";

export {
  REVIEW_NOTE_KINDS,
  TEAM_REVIEW_MAX,
  teamTopologiesLoadFallback,
  teamTopologiesReviewFallback,
} from "./team-topologies.lite";
export type {
  AssessmentSummaryInput,
  AssessmentSummaryOutput,
  TeamReviewInput,
  TeamReviewOutput,
} from "./team-topologies.lite";

/* ── team-topologies.load ───────────────────────────────────────────── */

const summary = assessmentSummarySchemas();

/** A realistic load check (the team-load check, six people, against the round before). */
export const LOAD_SUMMARY_SAMPLE: AssessmentSummaryInput = {
  instrumentId: "team-load",
  version: 1,
  audience: "team",
  responses: 6,
  scale: { min: 1, max: 5 },
  dimensions: [
    {
      id: "scope",
      label: "What we own",
      score: 3.75,
      band: "Too much",
      next: "Take one area or one kind of work off the team, or get help for it.",
      toolId: "reteaming",
      delta: 0.5,
    },
    {
      id: "waiting",
      label: "Waiting on others",
      score: 2.92,
      band: "Stretched",
      next: "Pick the heaviest item and agree one change this sprint.",
      toolId: "retro",
      delta: 0,
    },
    {
      id: "focus",
      label: "Focus",
      score: 3.58,
      band: "Too much",
      next: "Take one area or one kind of work off the team, or get help for it.",
      toolId: "reteaming",
      delta: 0.33,
    },
    {
      id: "friction",
      label: "Friction",
      score: 2.17,
      band: "Manageable",
      next: "Keep it this way: check again in a quarter.",
      delta: -0.25,
    },
  ],
  items: [
    { id: "toil", dimensionId: "friction", mean: 2 },
    { id: "incidents", dimensionId: "friction", mean: 2.33 },
    { id: "experts", dimensionId: "waiting", mean: 2.67 },
    { id: "waiting", dimensionId: "waiting", mean: 3.17 },
    { id: "learning", dimensionId: "scope", mean: 3.5 },
    { id: "switching", dimensionId: "focus", mean: 3.5 },
    { id: "interruptions", dimensionId: "focus", mean: 3.67 },
    { id: "areas", dimensionId: "scope", mean: 4 },
  ],
  compare: "previous",
};

export const teamTopologiesLoadTask = defineAiTask({
  id: "team-topologies.load",
  toolId: "team-topologies",
  ...ASSESSMENT_SUMMARY_TASK,
  input: summary.input,
  output: summary.output,
  fallback: teamTopologiesLoadFallback,
  sample: LOAD_SUMMARY_SAMPLE,
});

/* ── team-topologies.review ─────────────────────────────────────────── */

const Text = (max: number) => z.string().trim().min(1).max(max);
const Day = z
  .string()
  .max(10)
  .regex(/^\d{4}-\d{2}-\d{2}$/);
const Ref = z.string().regex(TEAM_REF_RE).max(3);

const reviewInput: z.ZodType<TeamReviewInput> = z
  .object({
    teams: z
      .array(
        z.object({
          ref: Ref,
          name: Text(MAX.name),
          type: z.enum(ORG_TEAM_TYPES).optional(),
          purpose: z.string().trim().max(MAX.purpose).optional(),
          size: z.number().int().min(1).max(99).optional(),
          areas: z
            .array(
              z.object({
                name: Text(MAX.area),
                complexity: z.enum(ORG_AREA_COMPLEXITY).optional(),
              })
            )
            .max(MAX.areas),
          load: z
            .object({
              overall: z.number().min(1).max(5),
              date: Day,
              band: Text(MAX.band),
              high: z.array(Text(MAX.dimension)).max(MAX.high),
            })
            .optional(),
        })
      )
      .min(1)
      .max(MAX.teams),
    links: z
      .array(
        z.object({
          from: Ref,
          to: Ref,
          mode: z.enum(TEAM_INTERACTION_MODES),
          status: z.enum(TEAM_INTERACTION_STATUSES),
          until: Day.optional(),
          overdue: z.boolean().optional(),
        })
      )
      .max(MAX.links),
  })
  .superRefine((i, ctx) => {
    const refs = new Set<string>();
    i.teams.forEach((t, n) => {
      if (refs.has(t.ref)) {
        ctx.addIssue({
          code: "custom",
          path: ["teams", n, "ref"],
          message: "Each team needs its own ref.",
        });
      }
      refs.add(t.ref);
    });
    i.links.forEach((l, n) => {
      if (!refs.has(l.from) || !refs.has(l.to) || l.from === l.to) {
        ctx.addIssue({
          code: "custom",
          path: ["links", n],
          message: "A link joins two different teams that are sent.",
        });
      }
    });
  }) as unknown as z.ZodType<TeamReviewInput>;

const reviewOutput: z.ZodType<TeamReviewOutput> = z.object({
  notes: z
    .array(
      z.object({
        team: Ref,
        text: Text(MAX.noteText),
        kind: z.enum(REVIEW_NOTE_KINDS),
      })
    )
    .max(MAX.notes),
});

export const teamTopologiesReviewTask = defineAiTask({
  id: "team-topologies.review",
  toolId: "team-topologies",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: reviewInput,
  output: reviewOutput,
  fallback: teamTopologiesReviewFallback,
  sample: {
    teams: [
      {
        ref: "t1",
        name: "Checkout",
        type: "stream-aligned",
        purpose: "Turns a full basket into a paid order on web and app.",
        size: 7,
        areas: [
          { name: "Basket", complexity: "complicated" },
          { name: "Checkout pages", complexity: "simple" },
          { name: "Promotions", complexity: "complicated" },
        ],
        load: { overall: 3.1, date: "2026-11-24", band: "Stretched", high: ["focus", "waiting"] },
      },
      {
        ref: "t2",
        name: "Payments",
        type: "stream-aligned",
        purpose: "Takes card payments, refunds and disputes.",
        size: 6,
        areas: [
          { name: "Card payments", complexity: "complex" },
          { name: "Refunds", complexity: "complicated" },
          { name: "Disputes", complexity: "complex" },
        ],
        load: {
          overall: 3.8,
          date: "2026-11-20",
          band: "Too much",
          high: ["scope", "focus", "waiting"],
        },
      },
      { ref: "t3", name: "Cloud Platform", type: "platform", size: 5, areas: [] },
      { ref: "t4", name: "Engineering Enablement", type: "enabling", size: 3, areas: [] },
    ],
    links: [
      { from: "t3", to: "t1", mode: "x-as-a-service", status: "active" },
      { from: "t3", to: "t2", mode: "x-as-a-service", status: "active" },
      { from: "t4", to: "t1", mode: "facilitating", status: "active" },
    ],
  },
});
