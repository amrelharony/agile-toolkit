/**
 * Know Each Other as Markdown, read through `readKnowProfiles`: a heading
 * (the tool, or one person), the day, then per person their user manual
 * (each answer under its prompt's current label, or the label it was
 * answered under), their personal map (branches with their items) and each
 * Johari window (its four panes, "(3 of 5)" on the words others picked).
 *
 * Game facts are never exported. The footer gives the credit lines and
 * says what the file holds. Lines are collapsed and pipes escaped.
 */

import { readKnowProfiles, headItems } from "@/lib/know-each-other/model";
import {
  JOHARI_CREDIT,
  KNOW_PART_HEADINGS,
  PERSONAL_MAPS_CREDIT,
} from "@/lib/know-each-other/credit";
import {
  JOHARI_PANES,
  JOHARI_PANE_NAMES,
  johariPanes,
  ownWords,
} from "@/lib/know-each-other/johari";
import type { KnowPromptLine } from "@/lib/know-each-other/prompts";
import { wordSet } from "@/lib/know-each-other/words";
import { creditLine, creditUrl, type SectionCredit } from "@/lib/sectioned/model";
import type { KnowProfile } from "@/lib/stores/workspace-types";

/** One line, its pipes escaped so a table or a reader never splits it. */
const oneLine = (s: string) =>
  s
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();

/** "30 Nov 2026" from "2026-11-30"; anything else as it is. */
function dayText(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What the file holds, under the credits. */
export const KNOW_MARKDOWN_FOOTER =
  "What people wrote about themselves, and the words the team picked for them. Share it only with your team.";

export interface KnowMarkdownOptions {
  /** Today, YYYY-MM-DD ("" while prerendering: no date line). */
  today: string;
  /** One person only, by profile id. */
  person?: string;
  /** The current prompt list: an answer reads under its prompt's label now. */
  manualPrompts?: readonly KnowPromptLine[];
}

function manualLines(p: KnowProfile, prompts: readonly KnowPromptLine[]): string[] {
  const labels = new Map(prompts.map((q) => [q.id, q.label]));
  const lines: string[] = [];
  for (const head of p.manual?.heads ?? []) {
    const text = headItems(p, "manual", head.id)[0]?.text ?? "";
    if (!text.trim()) continue;
    lines.push(`- **${oneLine(labels.get(head.id) ?? head.label)}:** ${oneLine(text)}`);
  }
  return lines;
}

function mapLines(p: KnowProfile): string[] {
  const lines: string[] = [];
  for (const head of p.map?.heads ?? []) {
    const items = headItems(p, "map", head.id).filter((i) => i.text.trim());
    if (items.length === 0) continue;
    lines.push(`- ${oneLine(head.label)}`, ...items.map((i) => `  - ${oneLine(i.text)}`));
  }
  return lines;
}

function johariBlocks(p: KnowProfile): string[] {
  const blocks: string[] = [];
  for (const w of p.windows ?? []) {
    const set = wordSet(w.setId);
    const panes = johariPanes(w);
    const lines: string[] = [];
    if (panes) {
      for (const pane of JOHARI_PANES) {
        const words = panes[pane].map((x) =>
          x.count > 0 ? `${x.label} (${x.count} of ${panes.people})` : x.label
        );
        lines.push(`- ${JOHARI_PANE_NAMES[pane]}: ${words.length > 0 ? words.join(", ") : "none"}`);
      }
    } else {
      const own = ownWords(w);
      if (own.length > 0) lines.push(`- Their own words: ${own.join(", ")}`);
      lines.push("- The team's words aren't in yet.");
    }
    blocks.push(`### ${KNOW_PART_HEADINGS.words} (${set.name})`, lines.join("\n"));
  }
  return blocks;
}

const credit = (c: SectionCredit) => {
  const url = creditUrl(c);
  return url ? `${creditLine(c)} · ${url}` : creditLine(c);
};

/** The people (or one person) as Markdown. Game facts never go in. */
export function knowToMarkdown(rows: unknown, opts: KnowMarkdownOptions): string {
  const all = readKnowProfiles(rows);
  const one = opts.person ? all.find((p) => p.id === opts.person) : undefined;
  const people = one ? [one] : all;
  const blocks: string[] = [one ? `# ${oneLine(one.name)}` : "# Know each other"];
  if (opts.today) blocks.push(dayText(opts.today));
  if (people.length === 0) blocks.push("Nobody here yet.");
  for (const p of people) {
    if (!one) blocks.push(`## ${oneLine(p.name)}`);
    const manual = manualLines(p, opts.manualPrompts ?? []);
    if (manual.length > 0) blocks.push(`### ${KNOW_PART_HEADINGS.manual}`, manual.join("\n"));
    const map = mapLines(p);
    if (map.length > 0) blocks.push(`### ${KNOW_PART_HEADINGS.map}`, map.join("\n"));
    blocks.push(...johariBlocks(p));
    if (manual.length === 0 && map.length === 0 && (p.windows ?? []).length === 0) {
      blocks.push("Nothing filled in yet.");
    }
  }
  blocks.push("---", credit(PERSONAL_MAPS_CREDIT), credit(JOHARI_CREDIT), KNOW_MARKDOWN_FOOTER);
  return `${blocks.join("\n\n")}\n`;
}
