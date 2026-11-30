/**
 * Starters for a session about your own situation, and the tools that may
 * help with each. A starter only sets the session's `kind`;
 * `situationFor(about)` finds the nearest one from the words of "What's
 * going on" (lower case), for the no-AI sum-up. `HELP_TOOLS` lists every
 * tool a talk may point to, each checked against the registry by a test.
 *
 * Pure and server-safe: the session form and the talk tasks read it.
 */

export interface Situation {
  id: string;
  label: string;
  /** Words that point to it, lower case. */
  words: readonly string[];
  /** Tools that may help, by id (each in HELP_TOOLS). */
  tools: readonly string[];
}

export const SITUATIONS: readonly Situation[] = [
  {
    id: "status-daily",
    label: "The Daily Scrum has turned into a status report",
    words: ["daily", "standup", "status", "report"],
    tools: ["standup", "facilitator-timers"],
  },
  {
    id: "team-waits",
    label: "The team waits for me to decide",
    words: ["decide", "wait", "permission"],
    tools: ["working-agreement", "raci"],
  },
  {
    id: "po-pressure",
    label: "Pressure from the PO or stakeholders",
    words: ["pressure", "stakeholder", "deadline"],
    tools: ["stakeholder-map", "sprint-goal"],
  },
  {
    id: "tension",
    label: "Tension between two teammates",
    words: ["conflict", "tension", "argue", "friction"],
    tools: ["working-agreement", "one-on-one"],
  },
  {
    id: "flat-retros",
    label: "Retros feel flat",
    words: ["retro", "retrospective", "boring", "flat"],
    tools: ["retro", "card-decks"],
  },
  {
    id: "mid-sprint-work",
    label: "Work keeps arriving mid-sprint",
    words: ["mid-sprint", "urgent", "scope", "interrupt"],
    tools: ["interrupt-buffer", "sprint-goal"],
  },
  {
    id: "stuck-blockers",
    label: "Blockers nobody clears",
    words: ["blocker", "impediment", "stuck", "waiting"],
    tools: ["impediments", "root-cause"],
  },
  {
    id: "new-team",
    label: "Starting with a new team",
    words: ["new team", "onboarding", "forming"],
    tools: ["kickoff", "working-agreement"],
  },
  {
    id: "my-time",
    label: "Unsure where my time should go",
    words: ["time", "busy", "role", "admin"],
    tools: ["sm-notebook", "picker"],
  },
  {
    id: "my-growth",
    label: "Growing as a Scrum Master",
    words: ["learn", "grow", "career", "skills"],
    tools: ["sm-notebook", "skills-matrix"],
  },
];

/** Every tool a coaching talk may point to. */
export const HELP_TOOLS: readonly string[] = [
  "card-decks",
  "decision-log",
  "facilitator-timers",
  "health-check",
  "impediments",
  "improve",
  "interrupt-buffer",
  "kickoff",
  "kudos",
  "one-on-one",
  "picker",
  "psych-safety",
  "raci",
  "retro",
  "retro-actions",
  "root-cause",
  "skills-matrix",
  "sm-notebook",
  "sprint-goal",
  "stakeholder-map",
  "standup",
  "working-agreement",
];

const BY_ID = new Map(SITUATIONS.map((s) => [s.id, s]));

/** A starter by id, or undefined. */
export const situationById = (id: string | undefined): Situation | undefined =>
  id ? BY_ID.get(id) : undefined;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How many of a situation's words a text holds, each counted once, as whole words. */
function hits(text: string, s: Situation): number {
  return s.words.filter((w) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escape(w)}(?![\\p{L}\\p{N}])`, "u").test(text)
  ).length;
}

/**
 * The starter whose words a text holds most (lower case, whole words; the
 * first in the list on a tie), or undefined when none of them shows up.
 */
export function situationFor(about: string): Situation | undefined {
  const text = about.toLowerCase();
  let best: Situation | undefined;
  let most = 0;
  for (const s of SITUATIONS) {
    const n = hits(text, s);
    if (n > most) {
      best = s;
      most = n;
    }
  }
  return best;
}
