/**
 * A scored round as Markdown, for the Export button: the title, the date,
 * how many answered ("totals only, nothing per person"), a dimension table,
 * a statement table where a withheld statement says so, the summary when
 * one was kept, and the instrument's credit. Every cell goes through
 * `mdCell`. Pure.
 */

import { mdCell } from "@/lib/realtime/vote-room/wire";
import { creditLine, creditUrl } from "@/lib/sectioned/model";
import type { AssessmentSummary } from "@/lib/stores/workspace-types";
import { compareScores, type RoundScore } from "./score";
import type { AssessmentInstrument } from "./types";

/** A score for display: at most 2 decimal places, no trailing zeros. */
export function scoreText(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** "up 0.4", "down 0.6", "no change". */
export function changeText(delta: number): string {
  const r = Math.round(delta * 100) / 100;
  if (r === 0) return "no change";
  return `${r > 0 ? "up" : "down"} ${scoreText(Math.abs(r))}`;
}

/** "3 November 2026" (British style; a day is read in UTC so it never shifts). */
function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "4 people answered" / "1 person answered". */
function answeredText(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"} answered`;
}

export function assessmentMarkdown(
  inst: AssessmentInstrument,
  score: RoundScore,
  opts: { name?: string; date?: string; compare?: RoundScore; summary?: AssessmentSummary } = {}
): string {
  const lines: string[] = [];
  const of = `of ${scoreText(score.range.max)}`;
  lines.push(`# ${mdCell(opts.name?.trim() || inst.name)}`, "");
  if (opts.name?.trim() && opts.name.trim() !== inst.name)
    lines.push(`Check: ${mdCell(inst.name)}`);
  if (opts.date) lines.push(`Date: ${dayText(opts.date)}`);
  lines.push(`${answeredText(score.responses)}; totals only, nothing per person.`);
  if (score.versionDiffers) lines.push("Some questions changed since this round.");
  if (!score.shown) {
    lines.push(`Fewer than ${score.minN} answered, so no results show.`);
  }
  lines.push("");

  const changes = opts.compare ? compareScores(opts.compare, score) : null;
  lines.push("## Dimensions", "");
  lines.push(changes ? "| Dimension | Score | Band | Change |" : "| Dimension | Score | Band |");
  lines.push(changes ? "|---|---|---|---|" : "|---|---|---|");
  for (const d of score.dimensions) {
    const cells = [
      mdCell(d.label),
      d.score === null ? "Too few answers" : `${scoreText(d.score)} ${of}`,
      d.band ? mdCell(d.band.label) : "",
    ];
    if (changes) {
      const c = changes.find((x) => x.id === d.id);
      cells.push(
        c && c.delta !== null
          ? `${changeText(c.delta)}${c.notable ? ", a notable change" : ""}`
          : ""
      );
    }
    lines.push(`| ${cells.join(" | ")} |`);
  }
  if (score.overall) {
    lines.push(
      "",
      `Overall: ${scoreText(score.overall.score)} ${of}${score.overall.band ? ` (${mdCell(score.overall.band.label)})` : ""}`
    );
  }
  if (score.leading.length > 0) {
    const label = (id: string) => score.dimensions.find((d) => d.id === id);
    const lead = score.leading
      .map(label)
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => `${mdCell(d.label)} (${scoreText(d.score as number)})`);
    lines.push("", `Most like: ${lead.join(", then ")}`);
  }
  lines.push("");

  lines.push("## Statements", "");
  lines.push("| Statement | Dimension | Mean | Answers |", "|---|---|---|---|");
  for (const item of inst.items) {
    const s = score.items.find((i) => i.id === item.id);
    const dim = inst.dimensions.find((d) => d.id === item.dimension);
    const text = `${mdCell(item.text)}${item.reversed ? " (scored the other way)" : ""}`;
    const mean =
      s && s.mean !== null ? `${scoreText(s.mean)} ${of}` : `Fewer than ${score.minN} answered`;
    lines.push(`| ${text} | ${mdCell(dim?.label ?? "")} | ${mean} | ${s?.responses ?? 0} |`);
  }

  const summary = opts.summary;
  if (summary) {
    lines.push("", "## Summary", "", mdCell(summary.text));
    if (summary.focus.length > 0) {
      lines.push("", "Focus:");
      for (const f of summary.focus) {
        const dim = inst.dimensions.find((d) => d.id === f.dimensionId);
        lines.push(`- ${dim ? `${mdCell(dim.label)}: ` : ""}${mdCell(f.text)}`);
      }
    }
    if (summary.questions && summary.questions.length > 0) {
      lines.push("", "To talk about:");
      for (const q of summary.questions) lines.push(`- ${mdCell(q)}`);
    }
  }

  if (inst.credit) {
    const url = creditUrl(inst.credit);
    lines.push("", `${mdCell(creditLine(inst.credit))}${url ? ` (${url})` : ""}`);
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
