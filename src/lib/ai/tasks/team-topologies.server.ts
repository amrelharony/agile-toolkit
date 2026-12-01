/**
 * Team Types' AI prompts (the server half of tasks/team-topologies.ts). The
 * runner adds the scope rule, the guardrail and the JSON shape, and wraps
 * `user()` in <user_content> tags. The load summary is the engine's prompt,
 * told that a higher score means more load; the review reads the map only.
 */

import "server-only";
import { serverInstrument } from "@/lib/assessments/catalog.server";
import { TEAM_MODE_INFO, TEAM_TYPE_INFO } from "@/lib/team-topologies/labels";
import { TEAM_LOAD_INSTRUMENT_ID } from "@/lib/org/teams";
import { defineAiPrompt } from "../define-task";
import { assessmentSummaryPrompt } from "./_assessment.server";
import { teamTopologiesLoadTask, teamTopologiesReviewTask } from "./team-topologies";

export const teamTopologiesLoadPrompt = assessmentSummaryPrompt(teamTopologiesLoadTask, {
  who: "a team, about how much it carries; a higher score means more load, so the highest dimensions are the ones to work on",
});

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** A dimension's label from the load check, by id; the id when it isn't one. */
function dimensionLabel(id: string): string {
  const inst = serverInstrument(TEAM_LOAD_INSTRUMENT_ID);
  return inst?.dimensions.find((d) => d.id === id)?.label ?? id;
}

export const teamTopologiesReviewPrompt = defineAiPrompt(teamTopologiesReviewTask, {
  system: [
    "You help a Scrum Master or an engineering lead look over how their teams are set up: each team's type, size, the parts of the product it owns, how loaded it is, and how pairs of teams work together.",
    "Teams are one of four types: stream-aligned (delivers one part of the product end to end), platform (offers services other teams use on their own), enabling (helps other teams learn, for a while) and complicated subsystem (looks after a part that needs specialist know-how).",
    "Pairs of teams work together by collaborating (close work for a while, meant to end), as a service (one uses what another offers) or facilitating (one helps another learn, meant to end).",
    "Give at most 10 short notes, each about one team by its ref exactly as given (t1, t2 …), saying what is worth a look and one small thing to try. Each note is at most 240 characters.",
    "Look for: a team with no type, too many hard areas or people for one team, a load check reading Too much, close work with no end day or past it, a team in many collaborations, a platform nobody uses, an enabling team helping nobody, and teams with no links.",
    "Give each note a kind: load, interaction, type, size, areas or other. Only write about what the data shows; never invent people, numbers or teams, and don't name anyone.",
    "Plain words, sentence case, no emoji, no Markdown.",
  ].join(" "),
  user: ({ teams, links }) => {
    const name = new Map(teams.map((t) => [t.ref, t.name]));
    const lines: string[] = ["Teams:"];
    for (const t of teams) {
      const parts = [
        `${t.ref}: ${oneLine(t.name)}`,
        t.type ? `type ${TEAM_TYPE_INFO[t.type].label}` : "no type yet",
        t.size !== undefined ? `${t.size} ${t.size === 1 ? "person" : "people"}` : "",
        t.areas.length > 0
          ? `areas ${t.areas.map((a) => `${oneLine(a.name)}${a.complexity ? ` (${a.complexity})` : ""}`).join(", ")}`
          : "no areas",
        t.load
          ? `latest load check ${t.load.date}: ${t.load.overall} of 5, ${oneLine(t.load.band)}${
              t.load.high.length > 0
                ? `, heaviest in ${t.load.high.map(dimensionLabel).join(", ")}`
                : ""
            }`
          : "no load check",
      ].filter(Boolean);
      lines.push(`- ${parts.join("; ")}`);
      if (t.purpose) lines.push(`  Purpose: ${oneLine(t.purpose)}`);
    }
    lines.push("", "How teams work together:");
    if (links.length === 0) lines.push("- none yet");
    for (const l of links) {
      const mode = TEAM_MODE_INFO[l.mode].label.toLowerCase();
      lines.push(
        `- ${l.from} (${name.get(l.from) ?? ""}) → ${l.to} (${name.get(l.to) ?? ""}): ${mode}, ${l.status}${
          l.until ? `, until ${l.until}` : TEAM_MODE_INFO[l.mode].ends ? ", no end day" : ""
        }${l.overdue ? ", past its end day" : ""}`
      );
    }
    return lines.join("\n");
  },
});
