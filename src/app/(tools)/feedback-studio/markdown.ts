import { composeFeedback } from "@/lib/feedback-studio/checks";
import {
  FEEDBACK_KIND_LABELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_WRAP_INDEPENDENT,
  type FeedbackModel,
} from "@/lib/feedback-studio/models";
import type { FeedbackNote } from "@/lib/feedback-studio/state";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * The Write tab's export: every note as a heading (who it is for, the
 * model, the kind and whether it was given) and its composed text, then
 * the credit lines of the models used. The file is the person's own, so it
 * names who each note is for, as the page does. (The Ask tab's export is
 * `rounds-markdown.ts`, which loads with that tab.)
 */

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** "12 Nov 2026" (British style; a day is read in UTC so it never shifts). */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The local day (YYYY-MM-DD) of an ISO time, or "" when it doesn't parse. */
export function localDay(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : todayLocalISO(new Date(t));
}

/** A note's heading words: "For Lee · Situation, behaviour, impact · Something to keep doing · Given 12 Nov 2026". */
export function noteHeading(n: FeedbackNote): string {
  const parts = [
    n.for ? `For ${oneLine(n.for)}` : "No one named",
    FEEDBACK_MODEL_DEFS[n.model].name,
    FEEDBACK_KIND_LABELS[n.kind],
    n.status === "given" ? (n.givenOn ? `Given ${dayLabel(n.givenOn)}` : "Given") : "Draft",
  ];
  return parts.join(" · ");
}

/** The credit lines of the models `notes` use, in the models' order. */
export function creditLines(models: readonly FeedbackModel[]): string[] {
  const used = new Set(models);
  const out: string[] = [];
  for (const def of Object.values(FEEDBACK_MODEL_DEFS)) {
    if (!used.has(def.id) || !def.credit) continue;
    out.push(def.credit.url ? `${def.credit.text} (${def.credit.url})` : def.credit.text);
    if (def.id === "wrap") out.push(FEEDBACK_WRAP_INDEPENDENT);
  }
  return out;
}

export function feedbackNotesMarkdown(notes: readonly FeedbackNote[]): string {
  const lines = ["# Feedback notes", ""];
  if (notes.length === 0) lines.push("No notes yet.", "");
  for (const n of notes) {
    lines.push(
      `## ${noteHeading(n)}`,
      "",
      oneLine(composeFeedback(n)) || "(Nothing written yet.)",
      ""
    );
  }
  const credits = creditLines(notes.map((n) => n.model));
  if (credits.length > 0) lines.push(...credits, "");
  return `${lines.join("\n").trimEnd()}\n`;
}
