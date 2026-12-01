/**
 * The Community of Practice Kit's charter, as a sectioned format (lib/sectioned):
 * what the community cares about, why now, who it's for, what it shares,
 * how it runs and how it will know it helps. Every label, prompt and starter
 * line is our own wording. Domain, community and practice are the three
 * parts of Etienne Wenger-Trayner's description of a community of practice;
 * the credit says so, with a link.
 *
 * `communityCatalogProblem` checks a community's stored charter against the
 * format (a section it doesn't have, a list over its size), for the CRUD's
 * `prepare` and for the page before a write.
 *
 * Pure and server-safe: the page, the AI task's server half and Amr's verbs
 * read it alike.
 */

import {
  COMMUNITY_ITEM_MAX,
  TOOL_LIST_MAX,
  type PracticeCommunity,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import {
  cleanSections,
  sectionGaps,
  type SectionCredit,
  type SectionDef,
  type SectionFormat,
  type Sections,
} from "@/lib/sectioned/model";

/** Where the charter's three parts come from: shown under the charter and in the Markdown. */
export const CHARTER_CREDIT: SectionCredit = {
  text: "Domain, community and practice come from Etienne Wenger-Trayner's work on communities of practice. The wording here is our own.",
  url: "https://www.wenger-trayner.com/",
};

/** The section a charter starts from. */
export const CHARTER_LEAD = "domain";

const SECTIONS: readonly SectionDef[] = [
  {
    id: "domain",
    label: "What we care about",
    prompt: "The shared craft or topic, in one sentence.",
    kind: "single",
    max: 1,
    required: true,
    starter: "[The craft or topic] across [which teams or products]",
  },
  {
    id: "why",
    label: "Why it matters now",
    prompt: "What's hard today that this would help.",
    kind: "list",
    max: 6,
    required: true,
    starter: "Today [what's hard], and it costs us [what]",
  },
  {
    id: "who",
    label: "Who it's for",
    prompt: "Roles and teams who'd get something from it (not names).",
    kind: "list",
    max: 8,
    required: true,
    starter: "[Role or team] who want to [what they need]",
  },
  {
    id: "practice",
    label: "What we'll share or build",
    prompt: "Ways of working, guides, examples, tools.",
    kind: "list",
    max: 12,
    required: true,
    starter: "A shared [guide, checklist or example] for [what]",
  },
  {
    id: "aims",
    label: "Good in six months",
    prompt: "What would be different.",
    kind: "list",
    max: 6,
    required: false,
    starter: "In six months, [what has changed for the teams]",
  },
  {
    id: "ways",
    label: "How we'll run it",
    prompt: "How you meet, pick topics and share what you make.",
    hint: "e.g. Anyone can bring a topic.",
    kind: "list",
    max: 10,
    required: true,
    starter: "We meet [how often] and pick topics by [how]",
  },
  {
    id: "not",
    label: "What we won't do",
    prompt: "Where it stops.",
    kind: "list",
    max: 6,
    required: false,
    starter: "We won't [what stays with the teams or elsewhere]",
  },
  {
    id: "support",
    label: "What we need from leaders",
    prompt: "Time, a budget, a sponsor.",
    kind: "list",
    max: 6,
    required: false,
    starter: "[How many hours a month] for members to take part",
  },
  {
    id: "measures",
    label: "How we'll know it helps",
    prompt: "Signs you'd see in the teams.",
    kind: "list",
    max: 6,
    required: false,
    starter: "Teams [do what] more often than they do today",
  },
];

/** The charter's format: nine sections, five of them required. */
export const CHARTER_FORMAT: SectionFormat = {
  id: "community-charter",
  name: "Community charter",
  useWhen: "Starting a community of practice, guild or chapter, or giving one a clear purpose.",
  time: "About an hour",
  lead: CHARTER_LEAD,
  credit: CHARTER_CREDIT,
  sections: SECTIONS,
};

/** A charter section by id, or undefined. */
export function charterSection(id: string): SectionDef | undefined {
  return SECTIONS.find((d) => d.id === id);
}

/**
 * The charter's format for drafted lines: a single answer reads as a list of
 * one, so a draft can fill an empty one (lib/sectioned's `draftLinesFor` and
 * `addDraftLines` take list sections only).
 */
export const CHARTER_DRAFT_FORMAT: SectionFormat = {
  ...CHARTER_FORMAT,
  sections: SECTIONS.map((d) => (d.kind === "list" ? d : { ...d, kind: "list" as const, max: 1 })),
};

/**
 * A community's charter read against the format (lib/sectioned's
 * `cleanSections`): sections it doesn't have are dropped, a list keeps its
 * first `max` lines, a single answer its first, each text cut to
 * COMMUNITY_ITEM_MAX. Every reader of the charter goes through this.
 */
export function charterOf(c: Pick<PracticeCommunity, "sections">): Sections<SectionItem> {
  return cleanSections<SectionItem>(c.sections, CHARTER_FORMAT, {
    itemMax: COMMUNITY_ITEM_MAX,
    longMax: COMMUNITY_ITEM_MAX,
  });
}

/** What the charter still lacks, as sentences: an empty required section, a line still holding [brackets]. */
export function charterGapLines(sections: Sections<SectionItem>): string[] {
  return sectionGaps(CHARTER_FORMAT, sections).map((g) => {
    const label = charterSection(g.sectionId)?.label ?? g.sectionId;
    return g.kind === "empty"
      ? `“${label}” is empty.`
      : `A line in “${label}” still has [brackets] to fill in.`;
  });
}

/**
 * What is wrong with a community's charter against the format, as one
 * sentence, or null: a section the charter doesn't have, a list longer than
 * its section takes, more sections than a document holds. The CRUD's schema
 * already caps each item's text and the item count.
 */
export function communityCatalogProblem(c: Pick<PracticeCommunity, "sections">): string | null {
  const sections = c.sections ?? {};
  const keys = Object.keys(sections);
  if (keys.length > TOOL_LIST_MAX.sections) {
    return `A charter has ${SECTIONS.length} sections, and this one names ${keys.length}.`;
  }
  for (const key of keys) {
    const def = charterSection(key);
    if (!def) return `The charter has no section "${key}".`;
    const items = sections[key];
    const max = def.kind === "list" ? def.max : 1;
    if (Array.isArray(items) && items.length > max) {
      return max === 1
        ? `"${def.label}" holds one answer.`
        : `"${def.label}" holds ${max} lines at most.`;
    }
  }
  return null;
}
