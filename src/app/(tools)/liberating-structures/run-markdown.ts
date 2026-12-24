/**
 * A workshop run as Markdown (P3.8 a2): its title, the format, the day it
 * ran and whether it is done; the question it worked on, as a quote; then
 * each section (lib/sectioned's `sectionsMarkdown`), with a line's owner in
 * brackets, its marks ("3 votes", "strength 4/5", "Now (5 · 1 · 0)",
 * "effort 2/5 · impact 5/5") and the line it answers; Force Field's totals;
 * and the format's credit line. Lines are collapsed.
 *
 * Loaded with the run panel (it reads the capture formats), never with the
 * page's first load: the catalog's own export stays in ./markdown.
 */

import { creditLine, creditUrl, sectionsMarkdown } from "@/lib/sectioned/model";
import type { WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";
import { FORCE_FIELD_ID, type LsCaptureSectionDef } from "@/lib/liberating-structures/capture";
import {
  balanceText,
  forceBalance,
  formatOfRun,
  itemsOf,
  marksText,
  oneLine,
  shortText,
} from "@/lib/liberating-structures/runs";
import { savedDay } from "@/lib/utils/formatters";

/** "16 Nov 2026" for a YYYY-MM-DD day (or an ISO time's day), as written; anything else as it is. */
export function runDayText(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}

/** One line of a section: its words, owner, marks and what it answers. */
function itemLine(run: WorkshopRun, item: WorkshopRunItem, def: LsCaptureSectionDef): string {
  const text = oneLine(item.text);
  if (!text) return "";
  const owner = item.owner ? oneLine(item.owner) : "";
  let line = owner ? `${text} (${owner})` : text;
  const marks = marksText(def, item);
  if (marks) line += ` · ${marks}`;
  if (def.covers && item.covers) {
    const answered = itemsOf(run, def.covers).find((i) => i.id === item.covers);
    if (answered)
      line += ` (${(def.coversLabel ?? "answers").toLowerCase()}: ${shortText(answered.text, 80)})`;
  }
  return line;
}

export function runToMarkdown(run: WorkshopRun, { today }: { today: string }): string {
  const format = formatOfRun(run);
  const meta = [
    format.name,
    run.date ? runDayText(run.date) : "",
    run.status === "done"
      ? run.doneAt
        ? `Done ${runDayText(savedDay(run.doneAt))}`
        : "Done"
      : "Open",
    run.people ? `${run.people} people` : "",
  ].filter(Boolean);
  const blocks: string[] = [`# ${oneLine(run.title) || format.name}`, meta.join(" · ")];
  if (run.invite?.trim()) blocks.push(`> ${oneLine(run.invite)}`);
  if (format.note) blocks.push(format.note);
  const body = sectionsMarkdown({ ...format, credit: undefined }, run.sections, {
    itemLine: (item, def) => itemLine(run, item, def),
  });
  if (body) blocks.push(body);
  if (run.structureId === FORCE_FIELD_ID) blocks.push(balanceText(forceBalance(run)));
  if (format.credit) {
    const url = creditUrl(format.credit);
    blocks.push(url ? `${creditLine(format.credit)} · ${url}` : creditLine(format.credit));
  }
  blocks.push(`Exported ${runDayText(savedDay(today))}.`);
  return `${blocks.join("\n\n")}\n`;
}
