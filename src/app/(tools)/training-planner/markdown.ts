/**
 * Training Planner's export: one plan as Markdown. Its title, who it's for,
 * its length and date, the objectives; per module a table of its four parts
 * (minutes, what happens, the tool), its materials and any break; the
 * schedule when there is a start time; open questions; the sessions logged
 * (date, how many came, the ROTI average to one decimal, or "not enough
 * answers" under 3); then the 4Cs credit line. Cells are escaped and lines
 * collapsed, as Root Cause's export does.
 */

import type { TrainingPlan } from "@/lib/stores/workspace-types";
import {
  ROTI_MIN_ANSWERS,
  dayLabel,
  durationWords,
  moduleMinutes,
  planTotals,
  rotiAverage,
  rotiResponses,
  schedule,
} from "@/lib/training/model";
import { FOUR_C_LABEL, TRAINING_CREDIT } from "@/lib/training/parts";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");

export interface TrainingMarkdownOptions {
  /** Today (YYYY-MM-DD), for the "Exported" line; "" leaves it out. */
  today: string;
  /** A tool's name by id ("Card Decks"); an unknown id leaves the cell empty. */
  toolName?: (id: string) => string | undefined;
  /** A community's name by id. */
  communityName?: (id: string) => string | undefined;
}

export function trainingToMarkdown(
  plan: TrainingPlan | null,
  opts: TrainingMarkdownOptions
): string {
  if (!plan) return "";
  const lines: string[] = [`# ${oneLine(plan.title)}`, ""];
  const totals = planTotals(plan);
  const facts = [
    plan.audience ? `For: ${oneLine(plan.audience)}` : "",
    plan.minutes !== undefined
      ? `Time you have: ${durationWords(plan.minutes)}; planned: ${durationWords(totals.total)}`
      : `Planned: ${durationWords(totals.total)}`,
    plan.date
      ? `Next session: ${dayLabel(plan.date)}${plan.startTime ? ` at ${plan.startTime}` : ""}`
      : "",
    plan.communityId && opts.communityName?.(plan.communityId)
      ? `Community: ${oneLine(opts.communityName(plan.communityId) ?? "")}`
      : "",
    opts.today ? `Exported: ${dayLabel(opts.today)}` : "",
  ].filter(Boolean);
  for (const f of facts) lines.push(`- ${f}`);
  lines.push("");

  if (plan.objectives.length > 0) {
    lines.push("## Objectives", "");
    plan.objectives.forEach((o, i) => lines.push(`${i + 1}. ${oneLine(o.text)}`));
    lines.push("");
  }

  plan.modules.forEach((m, i) => {
    lines.push(`## ${i + 1}. ${oneLine(m.title)} (${moduleMinutes(m)} min)`, "");
    lines.push("| Part | Minutes | What happens | Tool |", "| --- | --- | --- | --- |");
    for (const p of m.parts) {
      const tool = p.tool ? (opts.toolName?.(p.tool) ?? "") : "";
      lines.push(`| ${FOUR_C_LABEL[p.c]} | ${p.minutes} | ${cell(p.activity)} | ${cell(tool)} |`);
    }
    lines.push("");
    const materials = m.parts.flatMap((p) => p.materials ?? []);
    if (materials.length > 0) {
      lines.push(`Materials: ${materials.map(oneLine).join("; ")}`, "");
    }
    if ((m.breakAfter ?? 0) > 0 && i < plan.modules.length - 1) {
      lines.push(`Break: ${m.breakAfter} min`, "");
    }
  });

  const times = schedule(plan);
  if (times.length > 0) {
    lines.push("## Schedule", "");
    times.forEach((t, i) => {
      const m = plan.modules[i];
      lines.push(`- ${t.start}–${t.end} ${oneLine(m.title)}`);
    });
    lines.push("");
  }

  const questions = plan.questions ?? [];
  if (questions.length > 0) {
    lines.push("## Open questions", "");
    for (const q of questions) lines.push(`- ${oneLine(q.text)}`);
    lines.push("");
  }

  const delivered = [...(plan.deliveries ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  if (delivered.length > 0) {
    lines.push("## Delivered", "");
    for (const d of delivered) {
      const roti = d.roti
        ? d.people !== undefined && rotiResponses(d.roti) > d.people
          ? "ROTI answers exceed attendance. Check this session."
          : rotiResponses(d.roti) >= ROTI_MIN_ANSWERS
            ? `ROTI ${rotiAverage(d.roti, d.people)?.toFixed(1)} of 4 (${rotiResponses(d.roti)} answers)`
            : "ROTI: not enough answers"
        : "";
      const parts = [
        dayLabel(d.date),
        d.people !== undefined ? `${d.people} ${d.people === 1 ? "person" : "people"}` : "",
        roti,
      ].filter(Boolean);
      lines.push(`- ${parts.join(", ")}${d.change ? `. To change: ${oneLine(d.change)}` : ""}`);
    }
    lines.push("");
  }

  lines.push(`_${TRAINING_CREDIT.text} (${TRAINING_CREDIT.url})_`, "");
  return lines.join("\n");
}
