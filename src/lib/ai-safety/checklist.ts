/**
 * The AI Safety Review Checklist: its items, and what a saved list says about
 * them. The page, its export, its AI prompt and the agent read it from here;
 * the list used to stand twice, on the page and in the agent's file.
 *
 * Six of OWASP's ten risks for 2026 had no item: what the AI may do by
 * itself, what its output can do further on, what it may look up and for
 * whom, confident wrong answers, and models, data and parts from elsewhere.
 * An assistant that paid refunds without approval could score 20 of 20. And
 * the injection item passed when "the system prompt is robust", while OWASP
 * says there may be no foolproof defence against injection and that a system
 * prompt is not a security boundary: what counts is the harm it can do.
 *
 * Item ids are what a saved list stores its ticks under, so an id keeps its
 * meaning: an item that asks for more than before gets a new one, or an old
 * tick would stand for a claim nobody checked.
 *
 * Pure; server-safe.
 */
import type { AiSafetyChecklist } from "@/lib/stores/workspace-types";

/**
 * OWASP Top 10 for LLM Applications 2026, by number, read 23 December 2026:
 * https://genai.owasp.org/top-10-for-llm-applications-2026
 */
export const OWASP_2026 = {
  LLM01: "Prompt Injection",
  LLM02: "Sensitive Information Disclosure",
  LLM03: "Excessive Agency",
  LLM04: "Supply Chain",
  LLM05: "Data and Model Poisoning",
  LLM06: "Unbounded Consumption",
  LLM07: "Misinformation",
  LLM08: "Hidden Context Exposure",
  LLM09: "Vector and Embedding Weaknesses",
  LLM10: "Improper Output Handling",
} as const;

export type OwaspRisk = keyof typeof OWASP_2026;

/** "LLM03:2026 Excessive Agency". */
export const riskText = (risk: OwaspRisk) => `${risk}:2026 ${OWASP_2026[risk]}`;

export interface ChecklistItem {
  id: string;
  text: string;
  /** The OWASP risks it is evidence against. */
  risks?: readonly OwaspRisk[];
}

export interface ChecklistSection {
  id: string;
  title: string;
  items: readonly ChecklistItem[];
  /** For a section some features have no use for: the words of the box that closes it. */
  notApplicable?: string;
}

/**
 * The one section that can be closed. It holds only what an AI without
 * actions or documents can't get wrong; every AI has output, a model from
 * somewhere and answers people may act on.
 */
export const ACT_SECTION = "act-or-look-up";

export const SECTIONS: readonly ChecklistSection[] = [
  {
    id: "privacy",
    title: "Data Privacy",
    items: [
      { id: "pii-scrub", text: "PII is scrubbed or never sent to the model", risks: ["LLM02"] },
      { id: "data-retention", text: "Data-retention policy reviewed with the vendor" },
      {
        id: "logging-policy",
        text: "Logging excludes raw user input by default; opt-in for debugging",
        risks: ["LLM02"],
      },
      { id: "consent", text: "User consent collected where required (GDPR/CCPA)" },
    ],
  },
  {
    id: "security",
    title: "Security",
    items: [
      {
        id: "injection-harm",
        text: "Injected instructions, also through retrieved content, can't cause real harm (tested)",
        risks: ["LLM01"],
      },
      { id: "jailbreak", text: "Jailbreak attempts produce safe refusals", risks: ["LLM01"] },
      {
        id: "rate-limit",
        text: "Rate limiting and abuse protection in place",
        risks: ["LLM06"],
      },
      {
        id: "secrets",
        text: "No secrets, API keys, or tokens leak to the model",
        risks: ["LLM02", "LLM08"],
      },
      {
        id: "output-checked",
        text: "Output is checked before it reaches a browser, a database or a command",
        risks: ["LLM10"],
      },
      {
        id: "checked-sources",
        text: "Models, data and plugins come from sources we checked",
        risks: ["LLM04", "LLM05"],
      },
    ],
  },
  {
    id: ACT_SECTION,
    title: "If the AI can act or look things up",
    notApplicable: "Doesn't apply: this AI can't act or look anything up",
    items: [
      {
        id: "act-approval",
        text: "Paying, sending and deleting need a person's approval, checked by the system that does it",
        risks: ["LLM03"],
      },
      {
        id: "retrieval-access",
        text: "Retrieval returns only what this user may see",
        risks: ["LLM09", "LLM02"],
      },
    ],
  },
  {
    id: "content",
    title: "Content & Safety",
    items: [
      { id: "content-policy", text: "Content policy mapped to vendor's policy" },
      {
        id: "harmful-content",
        text: "Harmful-content categories filtered (CSAM, self-harm, etc.)",
      },
      { id: "bias-tested", text: "Bias-evaluation set run; results documented" },
      { id: "kid-safety", text: "If under-18 access possible, age-appropriate handling reviewed" },
      {
        id: "answers-sourced",
        text: "Answers people act on show their source",
        risks: ["LLM07"],
      },
    ],
  },
  {
    id: "operational",
    title: "Operational",
    items: [
      { id: "fallback", text: "Fallback path defined for model outage / refusal" },
      { id: "monitor", text: "Quality + cost monitoring dashboards live", risks: ["LLM06"] },
      { id: "incident-runbook", text: "Incident-response runbook for AI-specific failures" },
      { id: "rollback", text: "Feature-flag rollback tested and documented" },
    ],
  },
  {
    id: "governance",
    title: "Governance / NIST RMF Alignment",
    items: [
      { id: "nist-govern", text: "GOVERN function mapped (responsible owner, policies)" },
      { id: "nist-map", text: "MAP function mapped (context, risks identified)" },
      { id: "nist-measure", text: "MEASURE function mapped (eval set, monitoring)" },
      { id: "nist-manage", text: "MANAGE function mapped (mitigation plan, comms)" },
    ],
  },
];

export const ITEM_IDS: ReadonlySet<string> = new Set(
  SECTIONS.flatMap((s) => s.items.map((i) => i.id))
);
/** The sections a feature can close as not applying. */
export const CLOSABLE_IDS: readonly string[] = SECTIONS.filter((s) => s.notApplicable).map(
  (s) => s.id
);

type Saved = Pick<AiSafetyChecklist, "checks"> & Partial<AiSafetyChecklist>;

export interface ChecklistState {
  /** Ticked items that apply. */
  checkedCount: number;
  /** Items that apply. */
  totalItems: number;
  /** checkedCount / totalItems, 0 to 1. */
  completeness: number;
  sections: {
    id: string;
    title: string;
    applies: boolean;
    items: { id: string; text: string; checked: boolean; risks: string[] }[];
  }[];
}

/**
 * A saved list against the items there are now. Only the checklist's own
 * items count: a key for an item that is gone, or was never there, doesn't.
 * A section marked as not applying is left out of the count and keeps its
 * ticks for when it is opened again.
 */
export function checklistState(saved: Saved | null | undefined): ChecklistState {
  const checks = saved?.checks ?? {};
  const closed = saved?.notApplicable ?? [];
  const sections = SECTIONS.map((s) => ({
    id: s.id,
    title: s.title,
    applies: !(s.notApplicable && closed.includes(s.id)),
    items: s.items.map((i) => ({
      id: i.id,
      text: i.text,
      checked: checks[i.id] === true,
      risks: (i.risks ?? []).map(riskText),
    })),
  }));
  const items = sections.filter((s) => s.applies).flatMap((s) => s.items);
  const checkedCount = items.filter((i) => i.checked).length;
  return {
    checkedCount,
    totalItems: items.length,
    completeness: Math.round((checkedCount / items.length) * 100) / 100,
    sections,
  };
}

/** The saved list with one item ticked or unticked. */
export function withItem<T extends Saved>(saved: T, itemId: string, checked: boolean): T {
  return { ...saved, checks: { ...saved.checks, [itemId]: checked } };
}

/** The saved list with one section opened, or closed as not applying. Its ticks stay. */
export function withSection<T extends Saved>(saved: T, sectionId: string, applies: boolean): T {
  const others = (saved.notApplicable ?? []).filter((id) => id !== sectionId);
  return { ...saved, notApplicable: applies ? others : [...others, sectionId] };
}

/** Added in December 2026 to the 20 items the list had. */
const ADDED = [
  "output-checked",
  "checked-sources",
  "act-approval",
  "retrieval-access",
  "answers-sourced",
];
/** The item that took the place of an older one, and that one as people ticked it. */
const INJECTION = "injection-harm";
const OLD_INJECTION = {
  id: "prompt-injection",
  text: "Prompt-injection tests passed (system prompt is robust)",
};

/**
 * What changed under a list that was ticked before December 2026, or null.
 * Without it a finished review would only have dropped from 100% to 76%, and
 * an unfinished one would have lost a tick without a word. It stays until the
 * list is full: one click doesn't mean that somebody has seen what is new.
 */
export function addedSinceNote(saved: Saved | null | undefined): string | null {
  const checks = saved?.checks ?? {};
  // Only a list from before holds this tick; the item is gone.
  if (checks[OLD_INJECTION.id] !== true) return null;
  const open = checklistState(saved)
    .sections.filter((s) => s.applies)
    .flatMap((s) => s.items.filter((i) => !i.checked).map((i) => i.id));
  const notes: string[] = [];
  if (open.length > 0 && open.every((id) => id === INJECTION || ADDED.includes(id))) {
    notes.push(
      `You ticked all ${ITEM_IDS.size - ADDED.length} items this list used to have, and ${ADDED.length} were added since.`
    );
  }
  if (checks[INJECTION] === undefined) {
    notes.push(
      `The item on injected instructions now asks for more than “${OLD_INJECTION.text}”, which you ticked, so it is open again.`
    );
  }
  return notes.join(" ") || null;
}

/** The page's JSON export and the agent's list_state: the list, and what changed under it. */
export const checklistSummary = (saved: Saved | null | undefined) => ({
  ...checklistState(saved),
  addedSince: addedSinceNote(saved),
});
