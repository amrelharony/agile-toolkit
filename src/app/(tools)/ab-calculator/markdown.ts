import type { AbTest } from "@/lib/stores/workspace-types";
import {
  HOW_TO_READ,
  analysisPText,
  directionSign,
  liftText,
  percentText,
  pointsText,
  rateText,
  splitPText,
} from "@/lib/experiments/ab";
import {
  DECISION_LABEL,
  STATUS_LABEL,
  countText,
  isUneven,
  needText,
  splitText,
  testSummary,
} from "@/lib/experiments/model";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, its pipes escaped. */
const cell = (s: string) => oneLine(s).replace(/\|/g, "\\|");

/** "+20% of the baseline" or "+2.0 points", with a minus for a rate that should fall. */
export function changeText(t: Pick<AbTest, "plan">): string {
  const change = directionSign(t.plan.direction) * t.plan.mde;
  return t.plan.mdeMode === "relative"
    ? `${liftText(change)} of the current rate`
    : `${pointsText(change)} points`;
}

/** "95% confidence, 80% power, two-sided", and an uneven split: "…, split 80/20". */
export const planSettingsText = (t: Pick<AbTest, "plan">) =>
  `${percentText(t.plan.confidence)} confidence, ${percentText(t.plan.power)} power, ${t.plan.sided === "two" ? "two-sided" : "one-sided"}${isUneven(t.plan) ? `, split ${splitText(t.plan.shareA)}` : ""}`;

/**
 * The saved tests as Markdown, one section per test: its plan (inputs, the
 * people each version needs and how long), each version's counts and rate
 * with its interval, B against A with the intervals and p, the verdict
 * ("Don't read this result yet" on a broken split, "Too early to call"
 * below the plan) and how it stands against the change the plan looks for,
 * the split check, guardrails, the decision and its note, then the two
 * lines of "How to read this".
 */
export function testsToMarkdown(tests: readonly AbTest[]): string {
  const lines = ["# A/B tests", ""];
  if (tests.length === 0) {
    lines.push("No saved tests yet.");
    return `${lines.join("\n")}\n`;
  }
  for (const t of tests) lines.push(...testLines(t), "");
  lines.push("## How to read this", "", ...HOW_TO_READ.map((l) => `- ${l}`));
  return `${lines.join("\n").trimEnd()}\n`;
}

function testLines(t: AbTest): string[] {
  const s = testSummary(t);
  const out = [`## ${oneLine(t.name) || "Untitled test"}`, ""];
  const item = (term: string, value: string | undefined) => {
    const text = oneLine(value ?? "");
    if (text) out.push(`- **${term}:** ${text}`);
  };
  item("Status", STATUS_LABEL[t.status] ?? t.status);
  item("Question", t.question);
  item("Metric", t.metricName);
  item(
    "Plan",
    `${rateText(t.plan.baseline)} today, smallest change worth finding ${changeText(t)}; ${planSettingsText(t)}`
  );
  if (s.plan) {
    const run = s.plan.run
      ? `, ${s.plan.run.days} days at ${countText(t.plan.dailyTraffic ?? 0)} visitors a day (${s.plan.run.weeks} ${s.plan.run.weeks === 1 ? "week" : "weeks"})`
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
        `| ${cell(v.name || v.id)} | ${countText(reading.visitors)} | ${countText(reading.conversions)} | ${rateText(reading.rate)} (${rateText(reading.interval[0])} to ${rateText(reading.interval[1])}) |`
      );
    }
    out.push("");
    const [dl, dh] = r.analysis.differenceInterval;
    item(
      "Difference",
      `${pointsText(r.analysis.difference)} points (${level} interval ${pointsText(dl)} to ${pointsText(dh)})`
    );
    if (r.analysis.lift !== null && r.analysis.liftInterval) {
      const [ll, lh] = r.analysis.liftInterval;
      item(
        "Lift",
        `${liftText(r.analysis.lift)} (${level} interval ${liftText(ll)} to ${liftText(lh)})`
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
