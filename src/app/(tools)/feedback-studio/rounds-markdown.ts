import { scoreText } from "@/lib/assessments/format";
import { assessmentMarkdown } from "@/lib/assessments/markdown";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { ASK_STATUS_LABELS, askStatus } from "@/lib/feedback-studio/asks";
import { FEEDBACK_ROLE_LABELS, type FeedbackAsk } from "@/lib/feedback-studio/state";
import type { AssessmentRound } from "@/lib/stores/workspace-types";

/**
 * The Ask tab's export, loaded with that tab (it carries the assessment
 * engine's Markdown): per round, the engine's own export of the others'
 * totals ("N people answered; totals only, nothing per person", the
 * dimension and statement tables, the withheld statements and the kept
 * summary) under "Feedback for {subject}", the own view beside the
 * group's, and what you'll try. The file is the person's own, so it names
 * who each round is about, as the page does.
 */

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
const cell = (s: string) => oneLine(s).replace(/\|/g, "\\|");

/** One ask's saved rows, as the page reads them. */
export interface AskRows {
  others: AssessmentRound | null;
  own: AssessmentRound | null;
}

export function feedbackRoundsMarkdown(
  asks: readonly FeedbackAsk[],
  rowsOf: (ask: FeedbackAsk) => AskRows,
  instruments: ReadonlyMap<string, AssessmentInstrument>
): string {
  const blocks: string[] = ["# Feedback rounds", ""];
  if (asks.length === 0) blocks.push("No rounds yet.", "");
  for (const ask of asks) {
    const { others, own } = rowsOf(ask);
    const inst = instruments.get(ask.instrumentId);
    const name = `Feedback for ${oneLine(ask.subject)}`;
    if (!others || !inst) {
      blocks.push(
        `# ${name}`,
        "",
        `${FEEDBACK_ROLE_LABELS[ask.role]} · ${ASK_STATUS_LABELS[askStatus(ask, false)]} · ${ask.invited} people asked`,
        ""
      );
    } else {
      const score = scoreRound(inst, others);
      blocks.push(
        assessmentMarkdown(inst, score, {
          name,
          date: others.date,
          summary: others.summary,
        }).trimEnd(),
        ""
      );
      if (others.source === "count")
        blocks.push(
          "Separate statement counts cannot show exactly how many people took part. Some people may have skipped statements.",
          ""
        );
      if (others.responses > ask.invited)
        blocks.push(
          `More answers were counted than the ${ask.invited} people invited. Check for duplicate responses.`,
          ""
        );
      if (own) {
        const mine = scoreRound(inst, own);
        blocks.push(
          "## Own view beside the group's",
          "",
          "| Dimension | Own view | Group |",
          "|---|---|---|"
        );
        for (const d of score.dimensions) {
          const o = mine.dimensions.find((x) => x.id === d.id)?.score ?? null;
          blocks.push(
            `| ${cell(d.label)} | ${o === null ? "Not answered" : scoreText(o)} | ${
              d.score === null ? "Too few answers" : scoreText(d.score)
            } |`
          );
        }
        blocks.push("");
      }
    }
    if (ask.plan) {
      const lines = ask.plan.split(/\r?\n/).map(oneLine).filter(Boolean);
      blocks.push("## What I'll try", "", ...lines.map((l) => `- ${l}`), "");
    }
  }
  return `${blocks.join("\n").trimEnd()}\n`;
}
