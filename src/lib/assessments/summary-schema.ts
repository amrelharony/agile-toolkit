/**
 * The AI summary task's zod schemas, shared by the three summary tasks
 * (`team-assessments.summary`, `feedback-studio.summary`,
 * `sm-growth.summary`). Only the task defs import it
 * (`src/lib/ai/tasks/<tool>.ts`): no page or component may, so zod stays
 * off the tool pages (test/assessments/summary-schema.test.ts).
 *
 * Every string and list is capped (ASSESSMENT_SUMMARY_MAX); `toolId` is one
 * of ASSESSMENT_NEXT_TOOLS; every dimension id the input names (a
 * statement's, the result's) is one of its own dimensions, and at least one
 * dimension scores.
 */

import { z } from "zod";
import { ASSESSMENT_AUDIENCES } from "@/lib/stores/workspace-types";
import { ASSESSMENT_NEXT_TOOLS } from "./next-tools";
import {
  ASSESSMENT_NOTHING_TO_READ,
  ASSESSMENT_SUMMARY_COMPARES,
  ASSESSMENT_SUMMARY_MAX as MAX,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "./summary";

/** The model and budget each summary task asks for. */
export const ASSESSMENT_SUMMARY_TASK = { tier: "flash", effort: "low", maxTokens: 4096 } as const;

const id = () => z.string().trim().min(1).max(MAX.id);
const value = (abs: number) => z.number().min(-abs).max(abs);

const input: z.ZodType<AssessmentSummaryInput> = z
  .object({
    instrumentId: id(),
    version: z.number().int().min(1).max(MAX.version),
    audience: z.enum(ASSESSMENT_AUDIENCES),
    responses: z.number().int().min(1).max(MAX.responses),
    scale: z
      .object({ min: value(MAX.scaleAbs), max: value(MAX.scaleAbs) })
      .refine((s) => s.min < s.max, "The scale's lowest value must be below its highest."),
    dimensions: z
      .array(
        z.object({
          id: id(),
          label: z.string().trim().min(1).max(MAX.label),
          score: value(MAX.scaleAbs).nullable(),
          band: z.string().trim().max(MAX.band).optional(),
          level: z.number().int().min(0).max(MAX.level).optional(),
          heldBy: z.array(id()).max(MAX.heldBy).optional(),
          next: z.string().trim().max(MAX.next).optional(),
          toolId: z.enum(ASSESSMENT_NEXT_TOOLS).optional(),
          delta: value(2 * MAX.scaleAbs).optional(),
        })
      )
      .min(1)
      .max(MAX.dimensions),
    items: z
      .array(z.object({ id: id(), dimensionId: id(), mean: value(MAX.scaleAbs) }))
      .max(MAX.items),
    leading: z.array(id()).max(MAX.dimensions).optional(),
    compare: z.enum(ASSESSMENT_SUMMARY_COMPARES).optional(),
  })
  .superRefine((i, ctx) => {
    const dims = new Set<string>();
    i.dimensions.forEach((d, n) => {
      if (dims.has(d.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["dimensions", n, "id"],
          message: "Each dimension needs its own id.",
        });
      }
      dims.add(d.id);
      if (d.score !== null && (d.score < i.scale.min || d.score > i.scale.max)) {
        ctx.addIssue({
          code: "custom",
          path: ["dimensions", n, "score"],
          message: "The score is off the scale.",
        });
      }
    });
    if (!i.dimensions.some((d) => d.score !== null)) {
      ctx.addIssue({ code: "custom", path: ["dimensions"], message: ASSESSMENT_NOTHING_TO_READ });
    }
    i.items.forEach((it, n) => {
      if (!dims.has(it.dimensionId)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", n, "dimensionId"],
          message: "Not a dimension of this input.",
        });
      }
    });
    (i.leading ?? []).forEach((d, n) => {
      if (!dims.has(d)) {
        ctx.addIssue({
          code: "custom",
          path: ["leading", n],
          message: "Not a dimension of this input.",
        });
      }
    });
  });

const output: z.ZodType<AssessmentSummaryOutput> = z.object({
  summary: z.string().trim().min(1).max(MAX.summaryOut),
  focus: z
    .array(
      z.object({
        dimensionId: id(),
        text: z.string().trim().min(1).max(MAX.focusText),
        toolId: z.enum(ASSESSMENT_NEXT_TOOLS).optional(),
      })
    )
    .max(MAX.focusOut),
  questions: z.array(z.string().trim().min(1).max(MAX.questionText)).max(MAX.questionsOut),
});

/**
 * The summary task's input and output schemas (the same objects on every
 * call, so the three tasks share them).
 */
export function assessmentSummarySchemas(): {
  input: z.ZodType<AssessmentSummaryInput>;
  output: z.ZodType<AssessmentSummaryOutput>;
} {
  return { input, output };
}
