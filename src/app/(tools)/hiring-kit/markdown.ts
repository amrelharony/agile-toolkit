import type { HiringPlan } from "@/lib/stores/workspace-types";
import {
  HIRING_DEBRIEF_REMINDERS,
  HIRING_KIND_LABEL,
  HIRING_SCORE_LABELS,
  HIRING_STATUS_LABEL,
  HIRING_TEMPLATE_LABEL,
  questionsOf,
} from "@/lib/hiring/model";

/** One line of Markdown text: no line breaks, and a leading "#" or "-" can't start a heading or list. */
const md = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^([#>*-])/, "\\$1");

/**
 * The interview guide for one plan, for the panel: the role and summary,
 * the scoring guide, each competency with its weight and anchors, each
 * stage with its minutes, interviewers and questions (with what to listen
 * for and the follow-ups), any question no stage asks yet, and the debrief
 * reminders. It holds nothing about a candidate: the plan has none.
 */
export function interviewGuideMarkdown(plan: HiringPlan): string {
  const lines: string[] = [`# Interview guide: ${md(plan.role)}`, ""];
  lines.push(
    `${HIRING_TEMPLATE_LABEL[plan.template]} · ${HIRING_STATUS_LABEL[plan.status]}${
      plan.lockedAt ? " · locked for scoring" : ""
    }`,
    ""
  );
  if (plan.summary) lines.push(md(plan.summary), "");

  lines.push("## Scoring guide", "");
  for (const s of HIRING_SCORE_LABELS) lines.push(`- **${s.value}**: ${s.label}`);
  lines.push("- **Not asked**: no score, and no evidence needed", "");

  lines.push("## Competencies", "");
  if (plan.competencies.length === 0) lines.push("None yet.", "");
  for (const c of plan.competencies) {
    lines.push(`### ${md(c.name)} (weight ${c.weight} of 3)`, "");
    if (c.why) lines.push(md(c.why), "");
    if (c.low) lines.push(`- Weak answer: ${md(c.low)}`);
    if (c.high) lines.push(`- Strong answer: ${md(c.high)}`);
    if (c.low || c.high) lines.push("");
  }

  const byId = new Map(plan.questions.map((q) => [q.id, q]));
  const competency = new Map(plan.competencies.map((c) => [c.id, c.name]));
  const question = (id: string, n: number) => {
    const q = byId.get(id);
    if (!q) return [];
    return [
      `${n}. ${md(q.text)} (${HIRING_KIND_LABEL[q.kind]}, ${md(competency.get(q.competencyId) ?? "")})`,
      ...q.lookFor.map((l) => `   - Listen for: ${md(l)}`),
      ...(q.followUps ?? []).map((f) => `   - Follow-up: ${md(f)}`),
    ];
  };

  lines.push("## Stages", "");
  if (plan.stages.length === 0) lines.push("None yet.", "");
  for (const s of plan.stages) {
    lines.push(`### ${md(s.name)} · ${s.minutes} minutes`, "");
    lines.push(
      `Interviewers: ${s.interviewers.length > 0 ? s.interviewers.map(md).join(", ") : "none yet"}`,
      ""
    );
    if (s.questionIds.length === 0) lines.push("No questions yet.", "");
    else lines.push(...s.questionIds.flatMap((id, i) => question(id, i + 1)), "");
  }

  const asked = new Set(plan.stages.flatMap((s) => s.questionIds));
  const unasked = plan.competencies.flatMap((c) =>
    questionsOf(plan, c.id).filter((q) => !asked.has(q.id))
  );
  if (unasked.length > 0) {
    lines.push("## Questions in no stage yet", "");
    lines.push(...unasked.flatMap((q, i) => question(q.id, i + 1)), "");
  }

  lines.push("## In the debrief", "");
  for (const r of HIRING_DEBRIEF_REMINDERS) lines.push(`- ${r}`);
  lines.push("");
  return lines.join("\n");
}
