/**
 * Scrum Master Growth as Markdown, for the Export button: the latest check
 * (the engine's `assessmentMarkdown`, compared with the check before it),
 * the latest Scrum audit (each section's score, then the lines that need
 * work with their answers, and how many were Not sure), and the growth
 * plan (steps by status, with due days, and evidence as dated bullets).
 * Every typed cell goes through `mdCell`. Pure.
 */

import { assessmentMarkdown } from "@/lib/assessments/markdown";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { mdCell } from "@/lib/realtime/vote-room/wire";
import {
  SM_ANSWER_LABELS,
  SM_STATUS_LABELS,
  auditScore,
  dayText,
  sectionScoreText,
  type SmAuditContent,
} from "@/lib/sm-growth/model";
import type {
  AssessmentRound,
  SmAudit,
  SmGrowthStep,
  SmGrowthStepStatus,
} from "@/lib/stores/workspace-types";

/** The export's file name. */
export const SM_GROWTH_FILENAME = "scrum-master-growth";

/** What the export reads: every list already through the tool's readers, oldest first. */
export interface SmGrowthMarkdownData {
  instrument: AssessmentInstrument;
  checks: readonly AssessmentRound[];
  content: SmAuditContent | null;
  audits: readonly SmAudit[];
  steps: readonly SmGrowthStep[];
}

const STATUS_ORDER: readonly SmGrowthStepStatus[] = ["todo", "doing", "done", "dropped"];

/** `md` with every heading moved down `by` levels, so it sits under one of ours. */
function demote(md: string, by: number): string {
  const extra = "#".repeat(by);
  return md.replace(/^(#{1,6}) /gm, (_, h: string) => `${extra}${h} `);
}

export function smGrowthToMarkdown(data: SmGrowthMarkdownData, opts: { today: string }): string {
  const { instrument, checks, content, audits, steps } = data;
  const lines: string[] = ["# Scrum Master Growth", ""];
  const area = (id: string) => instrument.dimensions.find((d) => d.id === id)?.label ?? id;

  lines.push("## My check", "");
  const latest = checks[checks.length - 1];
  if (!latest) {
    lines.push("No check yet.", "");
  } else {
    const before = checks[checks.length - 2];
    const md = assessmentMarkdown(instrument, scoreRound(instrument, latest), {
      name: latest.name,
      date: latest.date,
      ...(before ? { compare: scoreRound(instrument, before) } : {}),
      ...(latest.summary ? { summary: latest.summary } : {}),
    });
    lines.push(demote(md, 2).trimEnd(), "");
    if (before) lines.push(`Compared with ${mdCell(before.name)}, ${dayText(before.date)}.`, "");
  }

  lines.push("## Scrum audit", "");
  const audit = audits[audits.length - 1];
  if (!audit || !content) {
    lines.push("No audit yet.", "");
  } else {
    const scored = auditScore(audit, content);
    lines.push(`Answered on ${dayText(audit.day)}.`, "");
    lines.push("| Section | Score | Not sure |", "|---|---|---|");
    for (const s of scored.sections) {
      lines.push(`| ${mdCell(s.label)} | ${sectionScoreText(s)} | ${s.notSure} |`);
    }
    lines.push("", "### Needs work", "");
    if (scored.open.length === 0) lines.push("Nothing was answered No or Partly.");
    for (const { item, line } of scored.open) {
      lines.push(`- ${SM_ANSWER_LABELS[line.answer]}: ${mdCell(item.text)}`);
    }
    lines.push(
      "",
      scored.notSure === 1 ? "1 line was Not sure." : `${scored.notSure} lines were Not sure.`,
      ""
    );
  }

  lines.push("## Growth plan", "");
  if (steps.length === 0) lines.push("No steps yet.", "");
  for (const status of STATUS_ORDER) {
    const group = steps.filter((s) => s.status === status);
    if (group.length === 0) continue;
    lines.push(`### ${SM_STATUS_LABELS[status]}`, "");
    for (const s of group) {
      const late =
        s.due && opts.today && s.due < opts.today && (status === "todo" || status === "doing");
      const due = s.due ? `, due ${dayText(s.due)}${late ? " (overdue)" : ""}` : "";
      const done = s.doneAt && status === "done" ? `, done ${dayText(s.doneAt)}` : "";
      lines.push(`- ${mdCell(s.text)} (${mdCell(area(s.area))}${due}${done})`);
      if (s.why) lines.push(`  - Why: ${mdCell(s.why)}`);
      for (const e of s.evidence ?? []) lines.push(`  - ${dayText(e.day)}: ${mdCell(e.text)}`);
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
