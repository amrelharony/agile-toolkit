/**
 * The Community of Practice Kit's AI prompts (server half). The charter's
 * sections (their ids, labels and prompts) come from the catalog here,
 * through the sectioned kit's `sectionListText`, so the browser sends only
 * the community's words and never a prompt. The runner adds the scope rule,
 * the guardrail and the JSON shape, and wraps `user()` in `<user_content>`:
 * everything typed is the community's own, so it is data.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { SECTIONED_RULES, sectionListText } from "./_sectioned.server";
import { CHARTER_DRAFT_FORMAT, charterSection } from "@/lib/community/charter";
import { communityCharterTask, communityTopicsTask } from "./community-of-practice";
import {
  COP_DRAFT_ITEMS_MAX,
  COP_IDEAS_MAX,
  COP_IDEA_TITLE_MAX,
  COP_IDEA_WHY_MAX,
} from "./community-of-practice.lite";

const KIND_WORDS = {
  community: "a community of practice",
  guild: "a guild",
  chapter: "a chapter",
} as const;

const listed = (label: string, items: readonly string[], none = "(none yet)") => [
  `${label}:`,
  ...(items.length > 0 ? items.map((t) => `- ${t}`) : [none]),
];

export const communityCharterPrompt = defineAiPrompt(communityCharterTask, {
  system: [
    "You help people who run a community of practice, a guild or a chapter across teams write its charter: what it cares about, why it matters, who it's for, what it shares, how it runs and how it will know it helps.",
    "From the community's name, kind and short brief, suggest lines for the charter's sections.",
    `Put each line in items, with section set to the section id, up to ${COP_DRAFT_ITEMS_MAX} lines in all and never more than a section holds.`,
    "Suggest only lines the charter doesn't hold yet.",
    "Who it's for is roles and teams, never people's names.",
    "Where a line is a guess, say so with the word maybe.",
    ...SECTIONED_RULES,
  ].join(" "),
  user: ({ name, kind, brief, existing }) =>
    [
      `Charter sections (id: label (what it holds). what to write):`,
      sectionListText(CHARTER_DRAFT_FORMAT),
      "",
      `Name: ${name}`,
      `Kind: ${KIND_WORDS[kind]}`,
      `Brief: ${brief || "(none)"}`,
      "",
      ...listed(
        "What the charter holds now",
        existing.map((e) => `${charterSection(e.section)?.label ?? e.section}: ${e.text}`),
        "(nothing yet)"
      ),
    ].join("\n"),
});

export const communityTopicsPrompt = defineAiPrompt(communityTopicsTask, {
  system: [
    "You suggest session topics for a community of practice, a guild or a chapter whose members come from several teams.",
    `Suggest up to ${COP_IDEAS_MAX} topics it hasn't had, each a title of at most ${COP_IDEA_TITLE_MAX} characters and why it would make a good session in at most ${COP_IDEA_WHY_MAX} characters.`,
    "Fit the topics to what the community cares about and shares; mix formats, such as a talk, a hands-on session, a problem clinic or a reading.",
    "Never repeat or reword a topic or session already listed.",
    "Plain words, sentence case, no emoji, no Markdown, and never names of people.",
  ].join(" "),
  user: ({ name, kind, domain, practice, topics, sessions }) =>
    [
      `Name: ${name}`,
      `Kind: ${KIND_WORDS[kind]}`,
      `What it cares about: ${domain || "(not written yet)"}`,
      "",
      ...listed("What it shares or builds", practice),
      "",
      ...listed("Topics it already has", topics),
      "",
      ...listed("Recent sessions", sessions),
    ].join("\n"),
});
