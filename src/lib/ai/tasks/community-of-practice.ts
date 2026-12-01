/**
 * The Community of Practice Kit's AI tasks, the defs (the prompts are in
 * `community-of-practice.server.ts`; pages import
 * `community-of-practice.lite.ts`, which holds the caps, the input builders
 * and the fallbacks):
 *
 *   community-of-practice.draft_charter   the name, kind, brief and the
 *                                         charter lines already there →
 *                                         lines for its sections.
 *   community-of-practice.suggest_topics  the name and kind, what it cares
 *                                         about and shares, its topic and
 *                                         session titles → topic ideas.
 *
 * Nothing here writes: the page shows the answer, and the person adds one,
 * all or none of the suggestions through the tool's store, with Undo. No
 * input holds a name or a pulse answer.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { COMMUNITY_KINDS } from "@/lib/stores/workspace-types";
import {
  COP_BRIEF_MAX,
  COP_DOMAIN_MAX,
  COP_DRAFT_ITEMS_MAX,
  COP_EXISTING_MAX,
  COP_IDEAS_MAX,
  COP_IDEA_TITLE_MAX,
  COP_IDEA_WHY_MAX,
  COP_LINE_MAX,
  COP_NAME_MAX,
  COP_PRACTICE_LINE_MAX,
  COP_PRACTICE_MAX,
  COP_SESSIONS_IN_MAX,
  COP_SECTION_ID_MAX,
  COP_TITLE_MAX,
  COP_TOPICS_IN_MAX,
  charterDraftFallback,
  topicIdeasFallback,
} from "./community-of-practice.lite";

export {
  charterDraftFallback,
  charterDraftInputFor,
  topicIdeasFallback,
  topicIdeasInputFor,
} from "./community-of-practice.lite";

const name = z.string().trim().min(1).max(COP_NAME_MAX);
const kind = z.enum(COMMUNITY_KINDS);

// ── community-of-practice.draft_charter ─────────────────────────────

const charterInput = z.object({
  name,
  kind,
  /** May be empty: the draft then starts from the charter's own lines. */
  brief: z.string().trim().max(COP_BRIEF_MAX),
  /** What the charter already holds, by section, so the draft doesn't repeat it. */
  existing: z
    .array(
      z.object({
        section: z.string().trim().min(1).max(COP_SECTION_ID_MAX),
        text: z.string().trim().min(1).max(COP_LINE_MAX),
      })
    )
    .max(COP_EXISTING_MAX),
});

const charterOutput = z.object({
  items: z
    .array(
      z.object({
        section: z.string().trim().min(1).max(COP_SECTION_ID_MAX),
        text: z.string().trim().min(1).max(COP_LINE_MAX),
      })
    )
    .max(COP_DRAFT_ITEMS_MAX),
});

export type CharterDraftInput = z.infer<typeof charterInput>;
export type CharterDraftOutput = z.infer<typeof charterOutput>;

export const communityCharterTask = defineAiTask({
  id: "community-of-practice.draft_charter",
  toolId: "community-of-practice",
  tier: "full",
  effort: "low",
  maxTokens: 6144,
  input: charterInput,
  output: charterOutput,
  fallback: charterDraftFallback,
  sample: {
    name: "Testing guild",
    kind: "guild",
    brief:
      "Testers and developers across our four product teams who want to test earlier and share what works. Each team tests its own way today.",
    existing: [],
  },
});

// ── community-of-practice.suggest_topics ────────────────────────────

const topicsInput = z.object({
  name,
  kind,
  /** What the community cares about: the charter's first line ("" when not written yet). */
  domain: z.string().trim().max(COP_DOMAIN_MAX),
  /** What it shares or builds. */
  practice: z.array(z.string().trim().min(1).max(COP_PRACTICE_LINE_MAX)).max(COP_PRACTICE_MAX),
  /** Its newest topic titles, open or done: never who proposed them. */
  topics: z.array(z.string().trim().min(1).max(COP_TITLE_MAX)).max(COP_TOPICS_IN_MAX),
  /** Its newest session titles. */
  sessions: z.array(z.string().trim().min(1).max(COP_TITLE_MAX)).max(COP_SESSIONS_IN_MAX),
});

const topicsOutput = z.object({
  topics: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(COP_IDEA_TITLE_MAX),
        why: z.string().trim().max(COP_IDEA_WHY_MAX),
      })
    )
    .max(COP_IDEAS_MAX),
});

export type TopicIdeasInput = z.infer<typeof topicsInput>;
export type TopicIdeasOutput = z.infer<typeof topicsOutput>;

export const communityTopicsTask = defineAiTask({
  id: "community-of-practice.suggest_topics",
  toolId: "community-of-practice",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: topicsInput,
  output: topicsOutput,
  fallback: topicIdeasFallback,
  sample: {
    name: "Testing guild",
    kind: "guild",
    domain: "Testing that starts early, across our four product teams",
    practice: ["A shared checklist for exploratory testing"],
    topics: ["Contract tests between the mobile app and the payments service"],
    sessions: ["Pairing on flaky tests"],
  },
});
