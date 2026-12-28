import "server-only";

/**
 * The assessment summary's prompt, the server half shared by the three
 * summary tasks (`team-assessments.summary`, `feedback-studio.summary`,
 * `sm-growth.summary`): each tool's `.server.ts` builds its prompt with
 * `assessmentSummaryPrompt(task, { who })`. The check's name, description
 * and statement texts come from `catalog.server.ts` by id, never from the
 * browser, which sends scores only (lib/assessments/summary).
 */

import { serverInstrument } from "@/lib/assessments/catalog.server";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import {
  ASSESSMENT_SUMMARY_MAX as MAX,
  type AssessmentSummaryCompare,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";
import { getToolById } from "@/lib/constants/tools";
import { defineAiPrompt } from "../define-task";
import type { AiTaskDef, AiTaskPrompt } from "../task-types";

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const COMPARED: Record<AssessmentSummaryCompare, string> = {
  previous: "the round before this one",
  stakeholders: "the stakeholders' round paired with it",
  others: "the other view of the same person",
};

/** The tools a focus line may point to: "retro (Retrospective)". */
function toolList(): string {
  return ASSESSMENT_NEXT_TOOLS.map((id) => {
    const name = getToolById(id)?.name;
    return name ? `${id} (${name})` : id;
  }).join(", ");
}

/** The system text: what to write, and what never to do. */
function systemFor(who: string): string {
  return [
    "You read the totals of a short check on how people work and write a summary they can talk about.",
    `Who answered: ${who}.`,
    "Read only the scores given. Never guess who answered or what any one person said, and never name anyone.",
    `Write the summary in 1 to 3 plain, short sentences, at most ${MAX.summaryOut} characters.`,
    `Give at most ${MAX.focusOut} focus areas. Each names a dimension by its id from the list given and one small thing to try next sprint, at most ${MAX.focusText} characters.`,
    "Add a toolId to a focus area only when one of the tools listed fits it, and only an id from that list.",
    `Give up to ${MAX.questionsOut} open questions to talk about, each at most ${MAX.questionText} characters.`,
    "Read each score through its band: a band says what the score means for that dimension. Where a dimension is held back by a statement, its band is lower than its score alone: start with that statement.",
    "Plain words, sentence case, no emoji, no Markdown.",
  ].join(" ");
}

/** "Held back by: “…”; “…”.": the statements that keep a dimension out of a band its score reaches. */
function heldText(ids: readonly string[] | undefined, text: Map<string, { text: string }>): string {
  const held = (ids ?? []).flatMap((id) => {
    const item = text.get(id);
    return item ? [`“${oneLine(item.text)}”`] : [];
  });
  return held.length > 0 ? `Held back by: ${held.join("; ")}.` : "";
}

/** The user text: the check, then its scores, statements and changes. */
function userFor(i: AssessmentSummaryInput): string {
  const inst = serverInstrument(i.instrumentId);
  const text = new Map(inst?.items.map((it) => [it.id, it]) ?? []);
  // The server's own words for a dimension it knows; the input's label otherwise.
  const known = new Map(inst?.dimensions.map((d) => [d.id, d]) ?? []);
  const label = new Map(i.dimensions.map((d) => [d.id, known.get(d.id)?.label ?? d.label]));
  const of = `of ${fmt(i.scale.max)}`;
  const head = [
    `Check: ${inst ? oneLine(inst.name) : i.instrumentId}`,
    inst ? `About it: ${oneLine(inst.about)}` : "",
    `Scale: from ${fmt(i.scale.min)} to ${fmt(i.scale.max)}.`,
    i.audience === "self" || i.responses === 1
      ? "Answered by one person, about themselves."
      : `Answered by ${i.responses} people; only the totals are known.`,
    i.compare ? `Changes are against ${COMPARED[i.compare]}.` : "",
  ].filter(Boolean);
  const lines: string[] = [
    ...head,
    "",
    "Dimensions:",
    ...i.dimensions.map((d) => {
      const about = known.get(d.id)?.about;
      const parts = [
        `- ${d.id}: ${oneLine(label.get(d.id) ?? d.label)}${about ? ` (${oneLine(about)})` : ""}:`,
        d.score === null ? "too few answers to read." : `${fmt(d.score)} ${of}.`,
        d.band ? `Band: ${oneLine(d.band)}.` : "",
        heldText(d.heldBy, text),
        typeof d.delta === "number"
          ? `Change: ${d.delta === 0 ? "none" : `${d.delta > 0 ? "up" : "down"} ${fmt(Math.abs(d.delta))}`}.`
          : "",
        d.next ? `A small thing to try: ${oneLine(d.next)}` : "",
        d.toolId ? `Tool: ${d.toolId}.` : "",
      ];
      return parts.filter(Boolean).join(" ");
    }),
  ];
  const statements = i.items
    .map((it) => {
      const item = text.get(it.id);
      if (!item) return "";
      const dim = label.get(it.dimensionId) ?? it.dimensionId;
      const turned = item.reversed ? " (worded the other way; the score is turned round)" : "";
      return `- ${oneLine(item.text)} (${oneLine(dim)}): ${fmt(it.mean)} ${of}${turned}`;
    })
    .filter(Boolean);
  if (statements.length > 0) {
    lines.push("", "The lowest and highest statements:", ...statements);
  }
  if (i.leading && i.leading.length > 0) {
    lines.push(
      "",
      `The result reads as most like: ${i.leading.map((id) => label.get(id) ?? id).join(", ")}.`
    );
  }
  lines.push("", `Tool ids you may use: ${toolList()}`);
  return lines.join("\n");
}

/** A summary task's prompt, for checks answered by `who` ("a team"). */
export function assessmentSummaryPrompt(
  task: AiTaskDef<AssessmentSummaryInput, AssessmentSummaryOutput>,
  opts: { who: string }
): AiTaskPrompt<AssessmentSummaryInput> & { taskId: typeof task.id } {
  return defineAiPrompt(task, { system: systemFor(opts.who), user: userFor });
}
