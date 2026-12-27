import type { AbTest, Hypothesis, ProductMetric } from "@/lib/stores/workspace-types";
import {
  HOW_TO_READ,
  analysisPText,
  directionSign,
  liftDigits,
  liftText,
  percentText,
  planDigits,
  pointsText,
  rateText,
  resultDigits,
  splitPText,
} from "@/lib/experiments/ab";
import {
  DECISION_LABEL,
  STATUS_LABEL,
  countOf,
  countText,
  isUneven,
  needText,
  splitText,
  testSummary,
} from "@/lib/experiments/model";
import { hypothesisLine, metricLine } from "./view";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, its pipes escaped. */
const cell = (s: string) => oneLine(s).replace(/\|/g, "\\|");

/** "+20% of the baseline" or "+2.0 points", with a minus for a rate that should fall. */
export function changeText(t: Pick<AbTest, "plan">): string {
  const change = directionSign(t.plan.direction) * t.plan.mde;
  return t.plan.mdeMode === "relative"
    ? `${liftText(change)} of the current rate`
    : `${pointsText(change, planDigits(t.plan))} points`;
}

/** "95% confidence, 80% power, two-sided", and an uneven split: "…, split 80/20". */
export const planSettingsText = (t: Pick<AbTest, "plan">) =>
  `${percentText(t.plan.confidence)} confidence, ${percentText(t.plan.power)} power, ${t.plan.sided === "two" ? "two-sided" : "one-sided"}${isUneven(t.plan) ? `, split ${splitText(t.plan.shareA)}` : ""}`;

/** Where the product metric and the hypothesis picked for a test are read from. */
export interface TestLinks {
  metrics: readonly ProductMetric[];
  hypotheses: readonly Hypothesis[];
}
const NO_LINKS: TestLinks = { metrics: [], hypotheses: [] };

/**
 * The saved tests as Markdown, one section per test: the product metric and
 * the hypothesis picked for it, as its card names them; its plan (inputs, the
 * people each version needs and how long), each version's counts and rate
 * with its interval, B against A with the intervals and p, the verdict
 * ("Don't read this result yet" on a broken split, "Too early to call"
 * below the plan) and how it stands against the change the plan looks for,
 * the split check, guardrails, the decision and its note, then the two
 * lines of "How to read this".
 */
export function testsToMarkdown(tests: readonly AbTest[], links: TestLinks = NO_LINKS): string {
  const lines = ["# A/B tests", ""];
  if (tests.length === 0) {
    lines.push("No saved tests yet.");
    return `${lines.join("\n")}\n`;
  }
  for (const t of tests) lines.push(...testLines(t, links), "");
  lines.push("## How to read this", "", ...HOW_TO_READ.map((l) => `- ${l}`));
  return `${lines.join("\n").trimEnd()}\n`;
}

function testLines(t: AbTest, links: TestLinks): string[] {
  const s = testSummary(t);
  const out = [`## ${oneLine(t.name) || "Untitled test"}`, ""];
  const item = (term: string, value: string | undefined) => {
    const text = oneLine(value ?? "");
    if (text) out.push(`- **${term}:** ${text}`);
  };
  item("Status", STATUS_LABEL[t.status] ?? t.status);
  item("Question", t.question);
  item("Metric", t.metricName);
  if (t.metricId) {
    item("Product metric", metricLine(t.metricId, undefined, links.metrics) ?? undefined);
  }
  item("Hypothesis", hypothesisLine(t.hypothesisId, links.hypotheses)?.text);
  item(
    "Plan",
    `${rateText(t.plan.baseline, planDigits(t.plan))} today, smallest change worth finding ${changeText(t)}; ${planSettingsText(t)}`
  );
  if (s.plan) {
    const run = s.plan.run
      ? `, ${countOf(s.plan.run.days, "day")} at ${countOf(t.plan.dailyTraffic ?? 0, "visitor")} a day (${countOf(s.plan.run.weeks, "week")})`
      : "";
    item("Sample", `${needText(s.plan, true)}, ${countText(s.plan.total)} in all${run}`);
  }
  const days = [
    t.startedOn ? `started ${t.startedOn}` : null,
    t.endedOn ? `ended ${t.endedOn}` : null,
  ].filter(Boolean);
  if (days.length > 0) item("Days", days.join(" · "));
  const r = s.result;
  if (r) {
    const level = percentText(r.analysis.level);
    const digits = resultDigits(r.analysis);
    out.push(
      "",
      `| Variant | Visitors | Conversions | Rate (${level} interval) |`,
      "| --- | ---: | ---: | --- |"
    );
    const [a, b] = t.variants;
    for (const [v, reading] of [
      [a, r.analysis.a],
      [b, r.analysis.b],
    ] as const) {
      out.push(
        `| ${cell(v.name || v.id)} | ${countText(reading.visitors)} | ${countText(reading.conversions)} | ${rateText(reading.rate, digits)} (${rateText(reading.interval[0], digits)} to ${rateText(reading.interval[1], digits)}) |`
      );
    }
    out.push("");
    const [dl, dh] = r.analysis.differenceInterval;
    item(
      "Difference",
      `${pointsText(r.analysis.difference, digits)} points (${level} interval ${pointsText(dl, digits)} to ${pointsText(dh, digits)})`
    );
    if (r.analysis.lift !== null && r.analysis.liftInterval) {
      const [ll, lh] = r.analysis.liftInterval;
      const ld = liftDigits(r.analysis.lift);
      item(
        "Lift",
        `${liftText(r.analysis.lift, ld)} (${level} interval ${liftText(ll, ld)} to ${liftText(lh, ld)})`
      );
    }
    item("p", `${analysisPText(r.analysis)}${r.analysis.sided === "one" ? " (one-sided)" : ""}`);
    item("Verdict", r.verdict);
    if (r.againstPlan) item("Against the plan", r.againstPlan);
    if (r.note) item("Note", r.note);
    const split = r.splitWarning
      ? "the split is further from the planned one than chance would make it"
      : r.unevenPlan
        ? `the split is as planned (${r.unevenPlan})`
        : "the split is as even as planned";
    item("Split check", `p ${splitPText(r.analysis.split)}: ${split}.`);
  } else {
    item("Result", "No counts yet.");
  }
  if (t.guardrails && t.guardrails.length > 0) {
    item(
      "Guardrails",
      t.guardrails.map((g) => (g.why ? `${g.name} (${g.why})` : g.name)).join("; ")
    );
  }
  item("Decision", t.decision ? DECISION_LABEL[t.decision] : undefined);
  item("Note", t.note);
  return out;
}
