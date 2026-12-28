import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";
import { NOT_MEASURED, type DoraMetric } from "@/lib/dora/bands";
import type { DoraDerivedFrom } from "@/lib/stores/workspace-types";
import { measuredValue, metricDetail, reworkRateOf, reworkText } from "@/lib/dora/samples";

interface DoraSampleData {
  quarter: string;
  /** null: not measured that quarter. */
  deployFreqPerWeek: number | null;
  leadTimeHours: number | null;
  changeFailRate: number | null;
  mttrHours: number | null;
  reworkRate?: number | null;
  derivedFrom?: DoraDerivedFrom;
  description?: string;
}

/** A metric as the prompt writes it, or "not measured", as the page reads it (never a 0). */
function metricText(s: DoraSampleData, m: DoraMetric, text: (v: number) => string): string {
  const v = measuredValue(s, m);
  if (v === null) return NOT_MEASURED;
  const detail = metricDetail(s, m);
  return detail ? `${text(v)} (${detail})` : text(v);
}

/**
 * AI prompts for the DORA Scorecard tool.
 *
 * The two prompts cover the typical engineering-leader question loop:
 * 1. "Where do we sit on the Accelerate banding?" (assessment)
 * 2. "What should we work on next quarter to climb?" (roadmap)
 */
export function generateDoraPrompts(data: { samples: DoraSampleData[] }): PromptDefinition[] {
  if (data.samples.length === 0) return [];
  const latest = data.samples[data.samples.length - 1];
  const sampleTable = formatTable(
    ["Quarter", "Deploy/wk", "Lead (h)", "CFR", "MTTR (h)", "Rework", "Description"],
    data.samples
      .slice(-12)
      .map((s) => [
        s.quarter,
        metricText(s, "deployFreqPerWeek", (v) => v.toFixed(2)),
        metricText(s, "leadTimeHours", (v) => v.toFixed(1)),
        metricText(s, "changeFailRate", (v) => `${(v * 100).toFixed(1)}%`),
        metricText(s, "mttrHours", (v) => v.toFixed(1)),
        reworkText(reworkRateOf(s)),
        (s.description ?? "—").slice(0, 80),
      ])
  );

  return [
    {
      id: "dora-assessment",
      title: "DORA Performance Assessment",
      description:
        "Rate the team against Accelerate Elite/High/Medium/Low bands and explain the diagnosis.",
      prompt:
        buildPreamble(
          "DORA Scorecard",
          `Latest sample (${latest.quarter}): deploy ${metricText(latest, "deployFreqPerWeek", (v) => `${v.toFixed(2)}/wk`)}, lead ${metricText(latest, "leadTimeHours", (v) => `${v.toFixed(1)}h`)}, change-fail ${metricText(latest, "changeFailRate", (v) => `${(v * 100).toFixed(1)}%`)}, MTTR ${metricText(latest, "mttrHours", (v) => `${v.toFixed(1)}h`)}.`
        ) +
        `## Samples (last ${Math.min(12, data.samples.length)} quarters)\n\n${sampleTable}\n\n## Questions\n\n1. Place each metric in its Accelerate band (Elite / High / Medium / Low) and justify briefly. A metric marked "not measured", "no band" or with too few incidents has no band: say so rather than guess one. A time to restore given as an average doesn't compare with the other quarters' medians.\n2. Which metric is the team's strongest signal? Which is the weakest?\n3. Are the constraints upstream (lead time, deploy frequency) or downstream (CFR, MTTR)?`,
    },
    {
      id: "dora-roadmap",
      title: "Improvement Roadmap",
      description:
        "Suggest a sequenced, 1-quarter improvement plan focused on the weakest DORA dimension.",
      prompt:
        buildPreamble(
          "DORA Scorecard",
          `Trend across ${data.samples.length} quarter(s) — most recent ${latest.quarter}.`
        ) +
        `## Samples\n\n${sampleTable}\n\n## Questions\n\n1. Identify the weakest 1-2 DORA metrics from the trend.\n2. Suggest 3 concrete, sequenced engineering practices to address them next quarter (trunk-based, feature flags, smaller PRs, etc.).\n3. What leading indicators should we track week-over-week to know if the practices are working?`,
    },
  ];
}
