/**
 * The shown community as Markdown: its name, kind and status, the brief, the
 * charter (lib/sectioned's `sectionsMarkdown`), its people, its rhythm and
 * next meeting days, its topics, its sessions (newest first) with their
 * takeaways, the last pulse's means (or that it had too few answers), and
 * the charter's credit line at the end.
 */

import { CHARTER_FORMAT, charterOf } from "@/lib/community/charter";
import { nextSessionDays } from "@/lib/community/cadence";
import {
  CADENCE_LABELS,
  FORMAT_LABELS,
  KIND_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  TOPIC_STATE_TEXT,
  dayLabel,
  orderedTopics,
  plural,
  sessionsOf,
  topicState,
} from "@/lib/community/model";
import { orderedPulses, pulseLines } from "@/lib/community/pulse";
import { creditLine, creditUrl, sectionsMarkdown } from "@/lib/sectioned/model";
import { sourceLabel } from "@/lib/handoffs/sources";
import type { CommunitySession, PracticeCommunity } from "@/lib/stores/workspace-types";

/** Text in a table cell: one line, its pipes escaped. */
const cell = (text: string) => text.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");

export function communityToMarkdown(
  c: PracticeCommunity | null,
  allSessions: readonly CommunitySession[],
  opts: { today: string }
): string {
  if (!c) return "";
  const blocks: string[] = [`# ${c.name}`, `${KIND_LABELS[c.kind]} · ${STATUS_LABELS[c.status]}`];
  if (c.brief?.trim()) blocks.push(c.brief.trim());

  // The charter, without its credit (that goes last).
  const charter = sectionsMarkdown({ ...CHARTER_FORMAT, credit: undefined }, charterOf(c));
  if (charter) blocks.push(charter);

  const members = c.members ?? [];
  const people: string[] = ["## People"];
  if ((c.coordinators ?? []).length > 0) {
    people.push(`Coordinators: ${(c.coordinators ?? []).join(", ")}`);
  }
  if (members.length > 0) {
    people.push(
      [
        "| Name | Team | Role |",
        "| --- | --- | --- |",
        ...members.map(
          (m) => `| ${cell(m.name)} | ${cell(m.team ?? "")} | ${ROLE_LABELS[m.role]} |`
        ),
      ].join("\n")
    );
  }
  if (people.length > 1) blocks.push(people.join("\n\n"));

  if (c.cadence) {
    const { every, from, time, minutes } = c.cadence;
    const next = nextSessionDays(c.cadence, opts.today, 3).map(dayLabel);
    blocks.push(
      [
        "## Rhythm",
        `Meets ${CADENCE_LABELS[every]} from ${dayLabel(from)}${time ? ` at ${time}` : ""}${
          minutes ? ` for ${plural(minutes, "minute")}` : ""
        }.${next.length > 0 ? ` Next: ${next.join(", ")}.` : ""}`,
      ].join("\n\n")
    );
  }

  const sessions = sessionsOf(allSessions, c.id);
  const sessionIds = new Set(allSessions.map((s) => s.id));
  const topics = orderedTopics(c);
  if (topics.length > 0) {
    blocks.push(
      [
        "## Topics",
        [
          "| Votes | Topic | Status | From |",
          "| --- | --- | --- | --- |",
          ...topics.map(
            (t) =>
              `| ${t.votes} | ${cell(t.title)} | ${TOPIC_STATE_TEXT[topicState(t, sessionIds)]} | ${cell(
                sourceLabel(t.sourceRef) ?? t.proposedBy ?? ""
              )} |`
          ),
        ].join("\n"),
      ].join("\n\n")
    );
  }

  if (sessions.length > 0) {
    const titles = new Map((c.topics ?? []).map((t) => [t.id, t.title]));
    const parts = sessions.map((s) => {
      const lines = [`### ${dayLabel(s.date)}: ${s.title}`];
      const facts = [
        FORMAT_LABELS[s.format],
        s.host ? `hosted by ${s.host}` : "",
        typeof s.attendees === "number" ? `${plural(s.attendees, "person", "people")} came` : "",
      ].filter(Boolean);
      lines.push(facts.join(", "));
      const covered = (s.topicIds ?? []).flatMap((id) => (titles.has(id) ? [titles.get(id)!] : []));
      if (covered.length > 0) lines.push(`Topics: ${covered.join("; ")}`);
      if (s.notes) lines.push(s.notes);
      if ((s.takeaways ?? []).length > 0) {
        lines.push(
          ["Takeaways:", ...(s.takeaways ?? []).map((t) => `- ${cell(t.text)}`)].join("\n")
        );
      }
      return lines.join("\n\n");
    });
    blocks.push(["## Sessions", ...parts].join("\n\n"));
  }

  const [pulse] = orderedPulses(c);
  if (pulse) {
    const lines = pulseLines(pulse);
    blocks.push(
      [
        "## Last pulse",
        `${dayLabel(pulse.at)}, ${plural(pulse.responses, "answer")}.`,
        lines
          .map((q) => `- ${q.text} ${q.mean === null ? "Not enough answers." : `${q.mean} of 5`}`)
          .join("\n"),
      ].join("\n\n")
    );
  }

  const credit = CHARTER_FORMAT.credit;
  if (credit) {
    const url = creditUrl(credit);
    blocks.push(url ? `${creditLine(credit)} · ${url}` : creditLine(credit));
  }
  return blocks.join("\n\n");
}
