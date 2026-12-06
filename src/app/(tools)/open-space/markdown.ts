/**
 * An open space as Markdown: its title, the theme as a quote, the date and
 * status; the agenda as a table per time slot (Space, Session, Convener,
 * Going); the sessions not placed; the proceedings (each session's notes,
 * and its actions with their owner and where they were sent); the accepted
 * summary; the method's credit. Lines are collapsed and cells escaped.
 */

import {
  OPEN_SPACE_CREDIT,
  dayLabel,
  goingOf,
  oneLine,
  sessionsInSlot,
  slotTimes,
  unplacedSessions,
} from "@/lib/open-space/model";
import type { HandoffRouteId, OpenSpaceEvent } from "@/lib/stores/workspace-types";

/** A table cell: one line, its pipes escaped. */
const cell = (s: string) => oneLine(s).replace(/\|/g, "\\|");

/** Where an action went, in the page's words. */
const ROUTE_NAME: Partial<Record<HandoffRouteId, string>> = {
  "retro-action": "Retro Actions",
  "backlog-story": "the backlog",
};

export function openSpaceToMarkdown(
  e: OpenSpaceEvent | null,
  { today }: { today: string }
): string {
  if (!e) return "# Open Space\n\nNo open space yet.\n";
  const meta = [
    e.date ? dayLabel(e.date) : "",
    e.status === "closed" ? `Closed${e.closedAt ? ` ${dayLabel(e.closedAt)}` : ""}` : "Open",
  ].filter(Boolean);
  const blocks: string[] = [`# ${oneLine(e.title)}`];
  if (e.theme) blocks.push(`> ${oneLine(e.theme)}`);
  blocks.push(meta.join(" · "));

  for (const slot of e.slots) {
    const placed = sessionsInSlot(e, slot.id);
    if (placed.length === 0) continue;
    const times = slotTimes(slot);
    const heading = times && times !== slot.label ? `${slot.label} (${times})` : slot.label;
    const rows = placed.map((s) => {
      const space = e.spaces.find((sp) => sp.id === s.col)?.name ?? "";
      return `| ${cell(space)} | ${cell(s.text)} | ${cell(s.owner ?? "")} | ${goingOf(s)} |`;
    });
    blocks.push(
      `## ${oneLine(heading)}`,
      ["| Space | Session | Convener | Going |", "| --- | --- | --- | ---: |", ...rows].join("\n")
    );
  }

  const waiting = unplacedSessions(e);
  if (waiting.length > 0) {
    blocks.push(
      "## Not placed",
      waiting
        .map((s) => {
          const owner = s.owner ? ` (${oneLine(s.owner)})` : "";
          return `- ${oneLine(s.text)}${owner} · ${goingOf(s)} going`;
        })
        .join("\n")
    );
  }

  const kept = e.sessions.filter((s) => (s.notes?.length ?? 0) + (s.actions?.length ?? 0) > 0);
  if (kept.length > 0 || e.proceedings) blocks.push("## Proceedings");
  if (e.proceedings) blocks.push(e.proceedings.trim());
  for (const s of kept) {
    const lines = [
      ...(s.notes ?? []).map((n) => `- ${oneLine(n)}`),
      ...(s.actions ?? []).map((a) => {
        const owner = a.owner ? ` (${oneLine(a.owner)})` : "";
        const sent = (a.sentTo ?? [])
          .map((l) => ROUTE_NAME[l.route])
          .filter((x): x is string => Boolean(x));
        return `- Action: ${oneLine(a.text)}${owner}${sent.length > 0 ? ` (sent to ${sent.join(" and ")})` : ""}`;
      }),
    ];
    blocks.push(`### ${oneLine(s.text)}`, lines.join("\n"));
  }

  blocks.push(OPEN_SPACE_CREDIT);
  const exported = dayLabel(today);
  if (exported) blocks.push(`Exported ${exported}.`);
  return `${blocks.join("\n\n")}\n`;
}
