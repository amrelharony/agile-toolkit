import type { PromptDefinition } from "./types";
import { guideSection, type GuideSectionId } from "../scrum-guide/ids";
import { patternCard } from "../scrum-patterns/catalog";
import { SCRUM_PATTERNS_INDEX, type PatternId } from "../scrum-patterns/ids";

/**
 * Copyable prompts for Scrum Guide & Patterns, to paste into your own AI:
 * explain a part of the 2020 Scrum Guide, compare two Scrum patterns, and
 * plan a two-sprint trial of one. They hold no workspace data: only the
 * part's heading, the patterns' names and the toolkit's own summaries of
 * them (no Guide text, no marks, no notes), so nothing typed on the page
 * leaves with them.
 */

export interface ScrumGuidePromptInput {
  /** The part of the Guide to explain. */
  partId: GuideSectionId;
  /** Two patterns to compare; the first is also the one to try. */
  patternIds: readonly [PatternId, PatternId];
}

const nameOf = (id: PatternId) => SCRUM_PATTERNS_INDEX.find((p) => p.id === id)?.name ?? id;
const about = (id: PatternId) => {
  const card = patternCard(id);
  return `${nameOf(id)}: ${card?.summary ?? ""}`.trim();
};

const INTRO =
  "You are an experienced Scrum Master and coach. Answer in plain words for a Scrum Team, with no jargon you don't explain.";

export function generateScrumGuidePrompts({
  partId,
  patternIds,
}: ScrumGuidePromptInput): PromptDefinition[] {
  const part = guideSection(partId);
  const [a, b] = patternIds;
  const prompts: PromptDefinition[] = [];
  if (part) {
    prompts.push({
      id: "scrum-guide-explain",
      title: "Explain a part of the Guide",
      description: `What "${part.title}" asks of a team, and a common misreading.`,
      prompt: `${INTRO}

## The part

"${part.title}", from the 2020 Scrum Guide by Ken Schwaber and Jeff Sutherland (scrumguides.org).

## Questions

1. In three or four sentences, what does this part ask of a Scrum Team?
2. What changed here from the 2017 edition, if anything?
3. What is one common misreading of it, and what does that look like in a team?
4. Suggest two questions a team can ask itself at its next Sprint Retrospective to check it follows this part.`,
    });
  }
  prompts.push(
    {
      id: "scrum-guide-compare",
      title: "Compare two patterns",
      description: `When ${nameOf(a)} or ${nameOf(b)} helps, and how they fit together.`,
      prompt: `${INTRO}

## The patterns

Both come from A Scrum Book: The Spirit of the Game (scrumbook.org). The summaries are a toolkit's own:

- ${about(a)}
- ${about(b)}

## Questions

1. For each pattern, what problem does it solve, and what signs tell a team it needs it?
2. Where do the two overlap, and where do they pull in different directions?
3. Would you start with one before the other? Why?
4. What would a team see after two Sprints if each was working?`,
    },
    {
      id: "scrum-guide-trial",
      title: "Plan a two-sprint trial",
      description: `How to try ${nameOf(a)} for two Sprints and judge it.`,
      prompt: `${INTRO}

## The pattern

${about(a)} (from A Scrum Book: The Spirit of the Game, scrumbook.org; the summary is a toolkit's own)

## Questions

1. Suggest the smallest way to start this pattern in the next Sprint.
2. What should the team agree before it starts, and who usually takes the first step?
3. What one or two signs will show after two Sprints whether to keep it?
4. What tends to go wrong in the first weeks, and how can the team spot it early?`,
    }
  );
  return prompts;
}
