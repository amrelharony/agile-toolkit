/**
 * The team map as Markdown, for the Export button: the teams (type, people,
 * areas, latest load, then what each is for, offers and how to reach it), how
 * they work together and what for, each team's load checks
 * through the engine's own export ("N people answered; totals only,
 * nothing per person"), what to look at (the map's checks and the notes
 * kept), and the credits. Every cell goes through `mdCell`. Pure.
 */

import { assessmentMarkdown } from "@/lib/assessments/markdown";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { mdCell } from "@/lib/realtime/vote-room/wire";
import type { AssessmentRound, OrgTeam, TeamInteraction } from "@/lib/stores/workspace-types";
import {
  AREA_COMPLEXITY_LABEL,
  TEAM_MODE_INFO,
  TEAM_STATUS_LABEL,
  TEAM_TYPES_CREDIT,
} from "@/lib/team-topologies/labels";
import {
  dayText,
  loadReading,
  scoreText,
  teamSize,
  typeLabel,
  type TopologyGap,
} from "@/lib/team-topologies/model";

export interface TopologyMarkdownInput {
  teams: readonly OrgTeam[];
  links: readonly TeamInteraction[];
  /** Every load check, read (`loadRounds`), oldest first. */
  rounds: readonly AssessmentRound[];
  /** Local YYYY-MM-DD. */
  today: string;
  /** The load check, once loaded; without it the load checks are left out. */
  inst: AssessmentInstrument | null;
  gaps: readonly TopologyGap[];
}

/** The export's file name: "team-topologies-2026-12-01". */
export const markdownFilename = (today: string) => `team-topologies-${today || "map"}`;

/** "3 November 2026". */
function longDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function topologyToMarkdown(o: TopologyMarkdownInput): string {
  const lines: string[] = ["# Team Types", ""];
  if (o.today) lines.push(`Date: ${longDay(o.today)}`, "");
  const nameOf = (id: string) => o.teams.find((t) => t.id === id)?.name ?? "";
  const latest = (teamId: string) => {
    const own = o.rounds.filter((r) => r.subject === teamId);
    return own[own.length - 1] ?? null;
  };

  lines.push("## Teams", "");
  if (o.teams.length === 0) lines.push("No teams yet.");
  else {
    lines.push("| Team | Type | People | Areas | Latest load |", "|---|---|---|---|---|");
    for (const t of o.teams) {
      const size = teamSize(t);
      const areas = (t.areas ?? [])
        .map(
          (a) =>
            `${a.name}${a.complexity ? ` (${AREA_COMPLEXITY_LABEL[a.complexity].toLowerCase()})` : ""}`
        )
        .join(", ");
      const r = latest(t.id);
      const read = r && o.inst ? loadReading(o.inst, r) : null;
      const load =
        r && read && read.overall !== null
          ? `${scoreText(read.overall)} of 5${read.band ? `, ${read.band.label}` : ""} (${dayText(r.date)})`
          : "";
      lines.push(
        `| ${mdCell(t.name)}${t.ours ? " (ours)" : ""} | ${mdCell(typeLabel(t.type))} | ${size ?? ""} | ${mdCell(areas)} | ${mdCell(load)} |`
      );
    }
    for (const t of o.teams) {
      const about = [
        t.purpose ? `Purpose: ${mdCell(t.purpose)}` : "",
        t.offers ? `Offers other teams: ${mdCell(t.offers)}` : "",
        t.contact ? `How to reach them: ${mdCell(t.contact)}` : "",
      ].filter(Boolean);
      if (about.length > 0) lines.push("", `${mdCell(t.name)}:`, "", ...about.map((x) => `- ${x}`));
    }
  }
  lines.push("");

  lines.push("## How teams work together", "");
  if (o.links.length === 0) lines.push("No links between teams yet.");
  else {
    lines.push(
      "| From | Mode | To | Until | Status | What it's for |",
      "|---|---|---|---|---|---|"
    );
    for (const l of o.links) {
      const until = l.until && TEAM_MODE_INFO[l.mode].ends ? dayText(l.until) : "";
      lines.push(
        `| ${mdCell(nameOf(l.from))} | ${TEAM_MODE_INFO[l.mode].label} | ${mdCell(nameOf(l.to))} | ${until} | ${TEAM_STATUS_LABEL[l.status]} | ${mdCell(l.purpose ?? "")} |`
      );
    }
  }
  lines.push("");

  const checked = o.inst ? o.teams.filter((t) => o.rounds.some((r) => r.subject === t.id)) : [];
  if (o.inst && checked.length > 0) {
    lines.push("## Load checks", "");
    for (const t of checked) {
      lines.push(`### ${mdCell(t.name)}`, "");
      for (const r of o.rounds.filter((x) => x.subject === t.id)) {
        const md = assessmentMarkdown(o.inst, loadReading(o.inst, r).score, {
          name: r.name,
          date: r.date,
          ...(r.summary ? { summary: r.summary } : {}),
        });
        // One level down under the team's heading.
        lines.push(md.replace(/^#/gm, "###").trimEnd(), "");
      }
    }
  }

  const kept = o.teams.flatMap((t) => (t.watch ?? []).map((w) => `${t.name}: ${w.text}`));
  if (o.gaps.length > 0 || kept.length > 0) {
    lines.push("## To look at", "");
    for (const g of o.gaps) lines.push(`- ${mdCell(g.text)}`);
    for (const k of kept) lines.push(`- ${mdCell(k)}`);
    lines.push("");
  }

  lines.push(`${TEAM_TYPES_CREDIT.text} (${TEAM_TYPES_CREDIT.url})`);
  return `${lines.join("\n").trimEnd()}\n`;
}
