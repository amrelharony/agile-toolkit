/**
 * The 2020 Scrum Guide's parts, by our ids, with the Guide's own headings:
 * enough for a contents list, "Pick up at", Quiz's part filter and Amr's
 * list_state without loading the text. The headings are copied character for
 * character from the saved page (tools-harness/sources/
 * scrum-guide-2020-headings.tsv, generated from it with jsdom; nobody typed
 * them). The text itself is the generated `guide-2020.ts`
 * (scripts/import-scrum-guide.mjs), typed by `GuideText` below.
 *
 * A contract module of the tools plan's phase 3 base: no imports, pure, and
 * frozen. Its exports and their shapes never change.
 */

/** Every part of the Guide, in its order (31). */
export const GUIDE_SECTION_IDS = [
  "purpose",
  "definition",
  "theory",
  "transparency",
  "inspection",
  "adaptation",
  "values",
  "team",
  "developers",
  "product-owner",
  "scrum-master",
  "events",
  "sprint",
  "sprint-planning",
  "planning-why",
  "planning-what",
  "planning-how",
  "daily-scrum",
  "sprint-review",
  "sprint-retrospective",
  "artifacts",
  "product-backlog",
  "product-goal",
  "sprint-backlog",
  "sprint-goal",
  "increment",
  "definition-of-done",
  "end-note",
  "acknowledgements",
  "people",
  "history",
] as const;

export type GuideSectionId = (typeof GUIDE_SECTION_IDS)[number];

/** A part of the Guide: its heading level on the page (h2–h4), the part it sits in, and its heading. */
export interface GuideSection {
  id: GuideSectionId;
  level: 2 | 3 | 4;
  /** null for the 8 top-level parts. */
  parent: GuideSectionId | null;
  /** The Guide's own heading, exactly as the page shows it. */
  title: string;
}

/** Every part, in the Guide's order, with its heading. */
export const GUIDE_SECTIONS: readonly GuideSection[] = [
  { id: "purpose", level: 2, parent: null, title: "Purpose of the Scrum Guide" },
  { id: "definition", level: 2, parent: null, title: "Scrum Definition" },
  { id: "theory", level: 2, parent: null, title: "Scrum Theory" },
  { id: "transparency", level: 3, parent: "theory", title: "Transparency" },
  { id: "inspection", level: 3, parent: "theory", title: "Inspection" },
  { id: "adaptation", level: 3, parent: "theory", title: "Adaptation" },
  { id: "values", level: 2, parent: null, title: "Scrum Values" },
  { id: "team", level: 2, parent: null, title: "Scrum Team" },
  { id: "developers", level: 3, parent: "team", title: "Developers" },
  { id: "product-owner", level: 3, parent: "team", title: "Product Owner" },
  { id: "scrum-master", level: 3, parent: "team", title: "Scrum Master" },
  { id: "events", level: 2, parent: null, title: "Scrum Events" },
  { id: "sprint", level: 3, parent: "events", title: "The Sprint" },
  { id: "sprint-planning", level: 3, parent: "events", title: "Sprint Planning" },
  {
    id: "planning-why",
    level: 4,
    parent: "sprint-planning",
    title: "Topic One: Why is this Sprint valuable?",
  },
  {
    id: "planning-what",
    level: 4,
    parent: "sprint-planning",
    title: "Topic Two: What can be Done this Sprint?",
  },
  {
    id: "planning-how",
    level: 4,
    parent: "sprint-planning",
    title: "Topic Three: How will the chosen work get done?",
  },
  { id: "daily-scrum", level: 3, parent: "events", title: "Daily Scrum" },
  { id: "sprint-review", level: 3, parent: "events", title: "Sprint Review" },
  { id: "sprint-retrospective", level: 3, parent: "events", title: "Sprint Retrospective" },
  { id: "artifacts", level: 2, parent: null, title: "Scrum Artifacts" },
  { id: "product-backlog", level: 3, parent: "artifacts", title: "Product Backlog" },
  { id: "product-goal", level: 4, parent: "product-backlog", title: "Commitment: Product Goal" },
  { id: "sprint-backlog", level: 3, parent: "artifacts", title: "Sprint Backlog" },
  { id: "sprint-goal", level: 4, parent: "sprint-backlog", title: "Commitment: Sprint Goal" },
  { id: "increment", level: 3, parent: "artifacts", title: "Increment" },
  {
    id: "definition-of-done",
    level: 4,
    parent: "increment",
    title: "Commitment: Definition of Done",
  },
  { id: "end-note", level: 2, parent: null, title: "End Note" },
  { id: "acknowledgements", level: 3, parent: "end-note", title: "Acknowledgements" },
  { id: "people", level: 4, parent: "acknowledgements", title: "People" },
  { id: "history", level: 4, parent: "acknowledgements", title: "Scrum Guide History" },
];

/**
 * The 8 parts with no parent, in order: purpose, definition, theory, values,
 * team, events, artifacts, end-note. (On the page Acknowledgements is an h3
 * under End Note, and People and Scrum Guide History are h4s under it.)
 */
export const GUIDE_TOP_SECTIONS: readonly GuideSection[] = GUIDE_SECTIONS.filter(
  (s) => s.parent === null
);

const BY_ID = new Map<string, GuideSection>(GUIDE_SECTIONS.map((s) => [s.id, s]));

/** Whether `id` is one of the Guide's parts. */
export function isGuideSectionId(id: unknown): id is GuideSectionId {
  return typeof id === "string" && BY_ID.has(id);
}

/** The part with this id, or undefined when it isn't one. */
export function guideSection(id: string): GuideSection | undefined {
  return BY_ID.get(id);
}

/** Where a part is read in the toolkit: `/scrum-guide#sg-<id>`. */
export function guideHref(id: GuideSectionId): string {
  return `/scrum-guide#sg-${id}`;
}

/* ── The generated text's shape (guide-2020.ts) ──────────────────────── */

/** A run of the Guide's text: plain, in italics, bold, or a link whose text is its own address. */
export interface GuideRun {
  text: string;
  em?: true;
  strong?: true;
  href?: string;
}

/** A block of a part: a paragraph, a list, or the one quoted commitment. */
export type GuideBlock =
  | { kind: "p"; runs: GuideRun[] }
  | { kind: "ul" | "ol"; items: GuideRun[][] }
  | { kind: "quote"; runs: GuideRun[] };

/** The Guide as the importer writes it: its title and its 31 parts in order. */
export interface GuideText {
  /** "The 2020 Scrum Guide™". */
  title: string;
  sections: { id: GuideSectionId; level: 2 | 3 | 4; title: string; blocks: GuideBlock[] }[];
}

const runsText = (runs: readonly GuideRun[]) => runs.map((r) => r.text).join("");

/**
 * The text a checksum and a word count read: the title, then each part's
 * heading and its blocks, one line each (a list item per line). The importer
 * computes GUIDE_SHA256 and GUIDE_WORDS over it, and the generated module's
 * test recomputes them, so a hand edit of the text fails.
 */
export function guidePlainText(guide: GuideText): string {
  const lines: string[] = [guide.title];
  for (const section of guide.sections) {
    lines.push(section.title);
    for (const block of section.blocks) {
      if (block.kind === "ul" || block.kind === "ol") {
        for (const item of block.items) lines.push(runsText(item));
      } else {
        lines.push(runsText(block.runs));
      }
    }
  }
  return lines.join("\n");
}

/** How many words `text` holds, split on whitespace. */
export function guideWordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}
