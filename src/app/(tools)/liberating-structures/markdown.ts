import {
  LS_FAMILY_LABEL,
  LS_PURPOSE_LABEL,
  lsPeopleLabel,
  stepsMinutes,
  type LsStructure,
} from "@/lib/liberating-structures/catalog";
import { creditLine, creditUrl } from "@/lib/sectioned/model";
import { CEREMONY_LABEL } from "@/lib/sprints/cadence";
import { durationText, shortClock } from "@/app/(tools)/ceremony-timer/agenda";
import { TIMING_LABEL, isFiltered, type LsFilters } from "./filters";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

/**
 * "12 people, Ideas, Sprint Retrospective, Under 15 min, Other formats" (the
 * filters that are set).
 */
function filtersText(f: LsFilters): string {
  return [
    f.people !== null ? `${f.people} people` : "",
    f.purpose ? LS_PURPOSE_LABEL[f.purpose] : "",
    f.ceremony ? CEREMONY_LABEL[f.ceremony] : "",
    f.timing ? TIMING_LABEL[f.timing] : "",
    f.family ? LS_FAMILY_LABEL[f.family] : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The credit as a plain line, with its link when it has one. */
function credit(s: LsStructure): string {
  const url = creditUrl(s.credit);
  return url ? `${md(creditLine(s.credit))} · ${url}` : md(creditLine(s.credit));
}

/**
 * One structure as a facilitation plan: what it's for, who, the question to
 * ask (as its card shows it when given, else the card's own with its
 * [bracket]), what to bring, each step's start and length, and its credit.
 */
function plan(s: LsStructure, question: string | null): string[] {
  const lines = [
    `## ${md(s.name)}`,
    "",
    md(s.purpose),
    "",
    `- **People:** ${lsPeopleLabel(s)}`,
    `- **Timing:** ${md(s.timing)}`,
    `- **Purpose:** ${s.purposes.map((p) => LS_PURPOSE_LABEL[p]).join(", ")}`,
  ];
  if (s.ceremonies.length > 0) {
    lines.push(`- **Fits:** ${s.ceremonies.map((c) => CEREMONY_LABEL[c]).join(", ")}`);
  }
  lines.push(`- **Question to ask:** ${md(question?.trim() ? question : s.invite)}`);
  if (s.materials && s.materials.length > 0) {
    lines.push(`- **Bring:** ${s.materials.map(md).join("; ")}`);
  }
  if (s.setup) lines.push(`- **Room:** ${md(s.setup)}`);
  lines.push("", md(s.description), "");
  if (!s.steps) {
    lines.push("It runs as one open session, at the group's pace.", "", credit(s), "");
    return lines;
  }
  let start = 0;
  lines.push("| Starts | Step | Length | What happens |", "|---:|---|---:|---|");
  for (const step of s.steps) {
    const seconds = step.minutes * 60;
    lines.push(
      `| ${shortClock(start)} | ${md(step.label)} | ${durationText(seconds)} | ${md(step.hint)} |`
    );
    start += seconds;
  }
  lines.push("", `Total: ${durationText((stepsMinutes(s) ?? 0) * 60)}.`, "", credit(s), "");
  return lines;
}

/**
 * The structure on screen as a plan with its question and timed steps, then
 * the saved favourites: something to paste into the workshop invite or the
 * retro notes. CSV and JSON stay for the favourites list.
 */
export function toMarkdown(
  {
    selected,
    favorites,
    filters,
    question = null,
  }: {
    selected: LsStructure | null;
    favorites: readonly LsStructure[];
    filters: LsFilters;
    /**
     * The question `selected`'s open card shows and copies (its [bracket]
     * filled with what it's for, or a picked wording); without it, the
     * card's own question.
     */
    question?: string | null;
  },
  now: Date = new Date()
): string {
  const lines = [`# Liberating Structures — ${mdDate(now)}`, ""];
  if (isFiltered(filters)) lines.push(`Filtered for: ${filtersText(filters)}.`, "");
  if (selected) lines.push(...plan(selected, question));

  lines.push("## Favorites", "");
  if (favorites.length === 0) lines.push("No favorites saved yet.");
  else {
    lines.push(
      ...favorites.map(
        (s) => `- **${md(s.name)}** (${md(s.timing)}, ${lsPeopleLabel(s)}): ${md(s.purpose)}`
      )
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
