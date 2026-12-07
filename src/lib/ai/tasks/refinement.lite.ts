/**
 * Refinement's AI task, the lite half pages import (no zod; the def, with
 * its schemas, is `refinement.ts` and loads on first AI use): the caps, the
 * input builder, the mapping back to stories, the fallback and the ref.
 *
 *   refinement.suggest_teams  a multi-team session's teams (name, purpose
 *                             and areas from the team map) and up to 30 of
 *                             its stories with no likely team (title and
 *                             tags, under refs "s1" … "s30") → a likely
 *                             team for each, up to two others it also
 *                             needs, and why
 *
 * Never sent: a story's owner, notes or acceptance criteria. The page maps
 * the refs back to its stories and drops a story or team it doesn't know;
 * the person accepts what fits, with Undo.
 */

import { lazyAiTask } from "../task-ref";
import { cardWords, stem } from "@/app/(tools)/retro/themes";
import { teamProfile } from "@/lib/org/team-names";
import { sessionTeam, type SuggestedPick } from "@/lib/refinement/multi-team";
import type { OrgTeam } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { SuggestTeamsInput, SuggestTeamsOutput } from "./refinement";
export type { SuggestTeamsInput, SuggestTeamsOutput } from "./refinement";

/** The caps both halves share. */
export const SUGGEST_TEAMS_AI = {
  /** Teams in a session (MULTI_TEAM_REFINEMENT_MAX.teams), and the fewest. */
  teams: 8,
  minTeams: 2,
  /** A team's name (MULTI_TEAM_REFINEMENT_MAX.team). */
  team: 60,
  /** A team's purpose from the team map. */
  purpose: 200,
  /** A team's areas from the team map, and one area's name. */
  areas: 8,
  area: 60,
  /** Stories one ask sends, and one story's title. */
  stories: 30,
  title: 200,
  /** A story's tags sent, and one tag. */
  tags: 3,
  tag: 30,
  /** Other teams one suggestion may add. */
  also: 2,
  /** Why a team was suggested. */
  why: 160,
} as const;

const CAP = SUGGEST_TEAMS_AI;

/** A story's ref in the input: "s1" … "s30", never its stored id. */
export const STORY_REF_RE = /^s\d{1,2}$/;

/** A story as the input builder reads it. */
export interface TeamsInputStory {
  id: string;
  title: string;
  tags?: readonly string[];
}

const line = (v: string, max: number) => cutText(v.replace(/\s+/g, " ").trim(), max).trimEnd();

/**
 * The task's input: the session's teams with what the team map says about
 * them (`orgTeams` already read through readOrgTeams), and the first 30 of
 * `stories` (the ones with no likely team yet, in the walk's order), each
 * under a ref; `refs` maps each ref back to its story. A team map row from
 * an example (Team Types' example teams) never lends a team its purpose or
 * areas: example data is never sent.
 */
export function suggestTeamsInput(
  teams: readonly string[],
  orgTeams: readonly OrgTeam[],
  stories: readonly TeamsInputStory[]
): { input: SuggestTeamsInput; refs: Record<string, string> } {
  const refs: Record<string, string> = {};
  const mapped = orgTeams.filter((t) => !isExampleId(t?.id));
  const sent: SuggestTeamsInput["stories"] = [];
  for (const s of stories) {
    if (sent.length >= CAP.stories) break;
    const title = line(s.title, CAP.title);
    if (!title) continue;
    const ref = `s${sent.length + 1}`;
    refs[ref] = s.id;
    const tags = (s.tags ?? [])
      .map((t) => line(t, CAP.tag))
      .filter(Boolean)
      .slice(0, CAP.tags);
    sent.push({ ref, title, ...(tags.length > 0 ? { tags } : {}) });
  }
  return {
    input: {
      teams: teams.slice(0, CAP.teams).map((name) => {
        const profile = teamProfile(name, mapped);
        const purpose = profile?.purpose ? line(profile.purpose, CAP.purpose) : "";
        const areas = (profile?.areas ?? [])
          .map((a) => line(a, CAP.area))
          .filter(Boolean)
          .slice(0, CAP.areas);
        return {
          name: line(name, CAP.team),
          ...(purpose ? { purpose } : {}),
          ...(areas.length > 0 ? { areas } : {}),
        };
      }),
      stories: sent,
    },
    refs,
  };
}

/** A suggestion as the page offers it: its story, the team, others it also needs, and why. */
export interface TeamSuggestion extends SuggestedPick {
  also: string[];
  why?: string;
}

/**
 * The answer mapped back: each ref to its story, each team to the session's
 * own spelling (matched ignoring case). A ref or a likely team it doesn't
 * know is dropped, and so is an "also" team it doesn't know; one
 * suggestion per story.
 */
export function teamSuggestions(
  output: SuggestTeamsOutput,
  refs: Readonly<Record<string, string>>,
  teams: readonly string[]
): TeamSuggestion[] {
  const out: TeamSuggestion[] = [];
  for (const p of output.picks) {
    const storyId = Object.prototype.hasOwnProperty.call(refs, p.story) ? refs[p.story] : undefined;
    const team = sessionTeam(teams, p.team);
    if (!storyId || !team || out.some((s) => s.storyId === storyId)) continue;
    const also: string[] = [];
    for (const name of p.also ?? []) {
      const t = sessionTeam(teams, name);
      if (t && t !== team && !also.includes(t)) also.push(t);
    }
    out.push({
      storyId,
      team,
      also: also.slice(0, CAP.also),
      ...(p.why?.trim() ? { why: p.why.trim() } : {}),
    });
  }
  return out;
}

/** A text's words as stems, each with the first spelling it had. */
function stemsOf(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const word of cardWords(text)) {
    const s = stem(word);
    if (!out.has(s)) out.set(s, word);
  }
  return out;
}

/**
 * Likely teams without AI: the words a story's title and tags share with
 * each team's name, purpose and areas (stop words dropped, light stemming,
 * as Retro's common words). The team with the most shared words takes it,
 * the first in the session's order on a tie; a story that shares no word
 * with any team gets no suggestion.
 */
export function suggestTeamsFallback(input: SuggestTeamsInput): SuggestTeamsOutput {
  if (input.teams.length < CAP.minTeams || input.teams.length > CAP.teams) {
    throw new Error("A session needs two to eight teams.");
  }
  if (input.stories.length === 0 || input.stories.length > CAP.stories) {
    throw new Error("Every story has a likely team.");
  }
  const teams = input.teams.map((t) => {
    const name = t.name.trim();
    if (!name || name.length > CAP.team) throw new Error("Name each team first.");
    return { name, words: stemsOf([name, t.purpose ?? "", ...(t.areas ?? [])].join(" ")) };
  });
  const picks: SuggestTeamsOutput["picks"] = [];
  for (const s of input.stories) {
    if (!STORY_REF_RE.test(s.ref)) throw new Error("Each story needs its ref.");
    const words = stemsOf([s.title, ...(s.tags ?? [])].join(" "));
    let best: { name: string; shared: string[] } | null = null;
    for (const t of teams) {
      const shared = Array.from(words.entries())
        .filter(([key]) => t.words.has(key))
        .map(([, word]) => word);
      if (shared.length > (best?.shared.length ?? 0)) best = { name: t.name, shared };
    }
    if (!best) continue;
    picks.push({
      story: s.ref,
      team: best.name,
      why: cutText(
        `Words it shares with ${best.name}: ${best.shared.slice(0, 3).join(", ")}.`,
        CAP.why
      ),
    });
  }
  return { picks };
}

export const refinementSuggestTeamsTask = lazyAiTask<SuggestTeamsInput, SuggestTeamsOutput>(
  { id: "refinement.suggest_teams", toolId: "refinement", fallback: suggestTeamsFallback },
  () => import("./refinement").then((m) => m.refinementSuggestTeamsTask)
);
