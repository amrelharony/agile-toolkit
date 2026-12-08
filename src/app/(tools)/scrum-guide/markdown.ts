/**
 * Scrum Guide & Patterns as Markdown:
 *   - `patternsToMarkdown`: the team's marked patterns by status (Using,
 *     Trying, Not now), each with its day, note and link, then the patterns'
 *     credit. Example marks are left out. The page's "Export patterns".
 *   - `sectionToMarkdown` / `partToMarkdown`: a part of the 2020 Scrum Guide
 *     (with its sub-parts), its text exactly as stored (paragraphs, lists,
 *     italics and bold), then the full credit from GUIDE_ATTRIBUTION. "Copy
 *     this part" loads this module and the Guide's text only on the click.
 *
 * Pure. Imports the patterns' names (ids.ts), never the catalog or the
 * Guide's text.
 */

import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import type { GuideBlock, GuideRun, GuideText } from "@/lib/scrum-guide/ids";
import { SCRUM_PATTERNS_CREDIT } from "@/lib/scrum-patterns/credit";
import {
  PATTERN_STATUS_LABEL,
  patternDay,
  patternEntry,
  realMarks,
} from "@/lib/scrum-patterns/model";
import { SCRUM_PATTERN_STATUSES, type ScrumPatternLog } from "@/lib/stores/workspace-types";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** The patterns the team marked, by status, without example marks. */
export function patternsToMarkdown(
  log: ScrumPatternLog | null,
  { today }: { today?: string } = {}
): string {
  const marks = realMarks(log);
  const out = ["# Scrum patterns we use"];
  if (today) out.push(`As of ${patternDay(today)}.`);
  if (marks.length === 0) out.push("No patterns marked yet.");
  for (const status of SCRUM_PATTERN_STATUSES) {
    const rows = marks.filter((m) => m.status === status);
    if (rows.length === 0) continue;
    out.push(
      `## ${PATTERN_STATUS_LABEL[status]}`,
      rows
        .map((m) => {
          const entry = patternEntry(m.patternId);
          const name = entry?.name ?? m.patternId;
          const bits = [`- **${name}**, since ${patternDay(m.since)}`];
          if (m.reviewedAt) bits.push(`, looked back on ${patternDay(m.reviewedAt)}`);
          if (m.note) bits.push(`: ${oneLine(m.note)}`);
          if (entry) bits.push(` (${entry.url})`);
          return bits.join("");
        })
        .join("\n")
    );
  }
  out.push("---", SCRUM_PATTERNS_CREDIT);
  return out.join("\n\n");
}

/** A run as Markdown: emphasis as `*`, bold as `**`, the spaces round it kept outside. */
function runToMarkdown(run: GuideRun): string {
  const marker = run.strong && run.em ? "***" : run.strong ? "**" : run.em ? "*" : "";
  if (!marker) return run.text;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text);
  const [, lead = "", body = "", trail = ""] = m ?? [];
  return body ? `${lead}${marker}${body}${marker}${trail}` : run.text;
}

const runsToMarkdown = (runs: readonly GuideRun[]) => runs.map(runToMarkdown).join("");

function blockToMarkdown(block: GuideBlock): string {
  if ("items" in block) {
    return block.items
      .map((item, i) => `${block.kind === "ol" ? `${i + 1}.` : "-"} ${runsToMarkdown(item)}`)
      .join("\n");
  }
  if (block.kind === "quote") return `> ${runsToMarkdown(block.runs)}`;
  return runsToMarkdown(block.runs);
}

/** The full credit under a copied part. */
export function guideCreditMarkdown(): string {
  const a = GUIDE_ATTRIBUTION;
  return [
    "---",
    `${a.title} by ${a.authors}. ${a.copyright}.`,
    `Offered under the ${a.licence}: ${a.licenceUrl}`,
    `${a.unchanged} Source: ${a.sourceUrl}`,
    `${a.notes} ${a.endorsement}`,
  ].join("\n\n");
}

type GuideSectionText = GuideText["sections"][number];

/**
 * A part of the Guide as Markdown: its heading, its text exactly as stored,
 * then each of its sub-parts (a heading level deeper each), then the credit.
 */
export function sectionToMarkdown(
  section: GuideSectionText,
  children: readonly GuideSectionText[] = []
): string {
  const top = section.level;
  const out: string[] = [];
  for (const s of [section, ...children]) {
    out.push(`${"#".repeat(Math.min(6, s.level - top + 1))} ${s.title}`);
    for (const block of s.blocks) out.push(blockToMarkdown(block));
  }
  out.push(guideCreditMarkdown());
  return out.join("\n\n");
}

/** The part with this id and everything under it, as Markdown; "" for an unknown id. */
export function partToMarkdown(guide: GuideText, id: string): string {
  const at = guide.sections.findIndex((s) => s.id === id);
  if (at < 0) return "";
  const section = guide.sections[at];
  const children: GuideSectionText[] = [];
  for (const s of guide.sections.slice(at + 1)) {
    if (s.level <= section.level) break;
    children.push(s);
  }
  return sectionToMarkdown(section, children);
}
