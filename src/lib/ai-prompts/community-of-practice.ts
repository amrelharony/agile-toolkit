import type { PromptDefinition } from "./types";
import {
  buildPreamble,
  sanitizePromptBlock,
  sanitizePromptCell,
  wrapUserContent,
} from "./prompt-utils";
import type { CommunitySession, PracticeCommunity } from "../stores/workspace-types";
import { CHARTER_FORMAT } from "../community/charter";
import { KIND_LABELS, STATUS_LABELS, FORMAT_LABELS, orderedTopics } from "../community/model";

/** Lines listed per charter section at most. */
const MAX_LINES = 12;
/** Topics and sessions listed at most. */
const MAX_TOPICS = 20;
const MAX_SESSIONS = 8;

/**
 * Copyable prompts for one community (the one open on the page): a
 * challenge of its charter, and ideas for its next three sessions. Its words
 * are user content, so they're wrapped as data. Names never go: no member,
 * coordinator, session host or topic proposer, and no pulse.
 */
export function generateCommunityPrompts(
  c: PracticeCommunity | null,
  sessions: readonly CommunitySession[] = []
): PromptDefinition[] {
  if (!c) return [];
  const charter = CHARTER_FORMAT.sections.flatMap((def) => {
    const lines = (c.sections[def.id] ?? [])
      .map((i) => i.text.trim())
      .filter(Boolean)
      .slice(0, MAX_LINES);
    if (lines.length === 0) return [];
    return [`${def.label}:\n${lines.map((l) => `- ${sanitizePromptCell(l, 300)}`).join("\n")}`];
  });
  const topics = orderedTopics(c)
    .filter((t) => t.status !== "dropped")
    .slice(0, MAX_TOPICS)
    .map(
      (t) =>
        `- ${sanitizePromptCell(t.title, 200)} (${t.votes} ${t.votes === 1 ? "vote" : "votes"}, ${t.status})`
    );
  const recent = sessions
    .slice(0, MAX_SESSIONS)
    .map((s) => `- ${sanitizePromptCell(s.title, 200)} (${FORMAT_LABELS[s.format]})`);
  const block = [
    `Community: ${sanitizePromptCell(c.name, 200)} (${KIND_LABELS[c.kind]}, ${STATUS_LABELS[c.status].toLowerCase()})`,
    c.brief?.trim() ? `Brief: ${sanitizePromptBlock(c.brief, 2000)}` : "",
    ...charter,
    topics.length > 0 ? `Topics:\n${topics.join("\n")}` : "",
    recent.length > 0 ? `Recent sessions:\n${recent.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const context = `A community of practice across teams, with ${charter.length} charter sections filled in, ${topics.length} topics and ${recent.length} recent sessions listed.`;
  const data = `## The community\n\n${wrapUserContent(block)}\n\n`;
  return [
    {
      id: "challenge-charter",
      title: "Challenge our charter",
      description: "Find vague lines, gaps and promises the community can't keep.",
      prompt:
        buildPreamble("Community of Practice Kit", context) +
        data +
        "## Questions\n\n1. Which charter lines are vague enough that two members would read them differently? Suggest sharper wording.\n2. Is what the community cares about narrow enough to build real practice around, and wide enough to keep people coming? Say which way it leans.\n3. What is missing that communities like this usually regret not agreeing early?\n4. Which aims or measures could the community not check in six months, and what would it check instead?",
    },
    {
      id: "next-sessions",
      title: "Ideas for the next three sessions",
      description: "Three sessions that build on the topics and what the community shares.",
      prompt:
        buildPreamble("Community of Practice Kit", context) +
        data +
        "## Questions\n\n1. Suggest three sessions for the next three meetings, each with a title, a format (a talk, a hands-on session, a problem clinic, a reading or something else) and what people leave with.\n2. Which of the listed topics should come first, and why?\n3. For each session, what one thing could someone prepare beforehand to make it better?",
    },
  ];
}
