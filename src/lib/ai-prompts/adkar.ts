import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, latestNote, sanitizePromptCell } from "./prompt-utils";
import type { AdkarGroup, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
// The tracker's own words (pure, server-safe): a group's barrier reads here
// exactly as on its card.
import {
  ADKAR_ELEMENTS,
  BARRIER_MAX,
  ELEMENT_LABEL,
  barrierPoint,
  barrierText,
  isScored,
  scoreOf,
} from "../adkar/model";

interface AdkarInitiativeData {
  name: string;
  currentStage: "awareness" | "desire" | "knowledge" | "ability" | "reinforcement";
  stagesCompleted: string[];
  owner?: string;
  startDate: string;
  description?: string;
  /** Its groups; the scored ones go in, with their five scores and barrier. */
  groups?: readonly AdkarGroup[];
  /** The Kotter check's line ("3 of 8 done. First gap: …"), once a step is checked. */
  kotter?: string;
  /** Its Lean Change experiments: what, the stage's label, what was learned. */
  experiments?: { text: string; stage: string; learned?: string }[];
  /** Each group's latest place on the change curve, by label. */
  curve?: { group: string; stage: string }[];
}

/** Changes that go in, and groups of one change, at most. */
const CHANGES_MAX = 15;
const GROUPS_MAX = 12;

/** A change's scored groups, as many as go in. */
const scoredGroups = (i: AdkarInitiativeData) =>
  (i.groups ?? []).filter(isScored).slice(0, GROUPS_MAX);

/**
 * Each scored group with its five scores and its barrier, the page's own
 * answer to "where is this stuck?", or "" when no group is scored. Without
 * it an assistant could only guess from the stage counts.
 */
function groupSection(initiatives: AdkarInitiativeData[]): string {
  const rows = initiatives
    .slice(0, CHANGES_MAX)
    .flatMap((i) =>
      scoredGroups(i).map((g) => [
        i.name,
        g.name,
        ...ADKAR_ELEMENTS.map((el) => scoreOf(g.scores[el]) ?? "not scored"),
        barrierText(g),
      ])
    );
  if (rows.length === 0) return "";
  const table = formatTable(
    ["Change", "Group", ...ADKAR_ELEMENTS.map((el) => ELEMENT_LABEL[el]), "Barrier"],
    rows
  );
  return `\n\n## Groups and their barriers\n\nEach element is scored 1 to 5. A group's barrier is the first element, in this order, scored ${BARRIER_MAX} or lower: work on it before anything later.\n\n${table}`;
}

/**
 * What to ask about moving on: each barrier in the table, and each change
 * still early that has none there. Its groups are fine so far, or nobody
 * scored them, and it can be stuck all the same.
 */
function moveOnQuestion(initiatives: AdkarInitiativeData[]): string {
  const sent = initiatives.slice(0, CHANGES_MAX);
  const held = (i: AdkarInitiativeData) =>
    scoredGroups(i).some((g) => barrierPoint(g.scores).element !== null);
  if (!sent.some(held)) {
    return "For each initiative still in Awareness or Desire, what specific intervention would unblock it?";
  }
  const early = sent.some(
    (i) => (i.currentStage === "awareness" || i.currentStage === "desire") && !held(i)
  );
  return `For each group's barrier, what specific intervention would raise that element first?${early ? " And for each initiative still in Awareness or Desire with no barrier in the table of groups, what would unblock it?" : ""}`;
}

/** The lenses as Markdown lines, or "" when no initiative has any. */
function lensLines(initiatives: AdkarInitiativeData[]): string {
  const blocks = initiatives.slice(0, 15).flatMap((i) => {
    const lines = [
      i.kotter ? `- Kotter check: ${i.kotter}` : "",
      ...(i.curve ?? []).map((c) => `- ${c.group} on the change curve: ${c.stage}`),
      ...(i.experiments ?? [])
        .slice(0, 12)
        .map(
          (e) => `- Experiment (${e.stage}): ${e.text}${e.learned ? `. Learned: ${e.learned}` : ""}`
        ),
    ].filter(Boolean);
    return lines.length > 0 ? [`### ${i.name}\n\n${lines.join("\n")}`] : [];
  });
  return blocks.join("\n\n");
}

export function generateAdkarPrompts(
  data: {
    initiatives: AdkarInitiativeData[];
    perStage: Record<string, number>;
    pctReinforcement: number;
    /** The median over finished stages; null while there are too few. */
    medianDaysPerStage: number | null;
    /** The page's one sentence: which changes are held up, where and by whom. */
    verdict: string;
  },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.initiatives.length === 0) return [];
  const wsContext = workspace ? buildWorkspaceContext(workspace) : "";

  const initiativeTable = formatTable(
    ["Name", "Current stage", "Owner", "Started", "Stages done", "Description"],
    data.initiatives
      .slice(0, 15)
      .map((i) => [
        i.name,
        i.currentStage,
        i.owner ?? "—",
        i.startDate,
        i.stagesCompleted.length,
        (i.description ?? "—").slice(0, 60),
      ])
  );
  const initiativeNote = latestNote(15, data.initiatives.length, "initiatives");

  const lenses = lensLines(data.initiatives);
  const groups = groupSection(data.initiatives);
  const standing = `## Where things stand\n\n${sanitizePromptCell(data.verdict, 600)}\n\n`;
  const n = data.initiatives.length;

  return [
    {
      id: "adkar-stuck",
      title: "Stage-stuck diagnosis",
      description: "Identify initiatives stuck at a stage and the most likely cause.",
      prompt:
        buildPreamble(
          "ADKAR Change Tracker",
          `${n} ${n === 1 ? "initiative" : "initiatives"}. ${(data.pctReinforcement * 100).toFixed(
            0
          )}% reached Reinforcement. Median days per stage: ${
            data.medianDaysPerStage !== null
              ? data.medianDaysPerStage.toFixed(1)
              : "too few finished stages to tell"
          }.`
        ) +
        `${standing}## Per-stage counts\n\n- Awareness: ${data.perStage.awareness}\n- Desire: ${data.perStage.desire}\n- Knowledge: ${data.perStage.knowledge}\n- Ability: ${data.perStage.ability}\n- Reinforcement: ${data.perStage.reinforcement}\n\n## Initiatives\n\n${initiativeTable}${initiativeNote}${groups}${wsContext}\n\n## Questions\n\n1. Which stage has the largest backlog of initiatives — and what does that imply about org-level change capability?\n2. ${moveOnQuestion(data.initiatives)}\n3. Recommend a 30-day plan for the change-management team based on the distribution.`,
    },
    {
      id: "adkar-reinforcement",
      title: "Reinforcement tactics",
      description: "Suggest reinforcement plays so initiatives don't regress after rollout.",
      prompt:
        buildPreamble(
          "ADKAR Change Tracker",
          `${data.perStage.reinforcement} of ${n} ${n === 1 ? "initiative is" : "initiatives are"} in Reinforcement, the last stage: keeping a change in place after its rollout.`
        ) +
        `## Initiatives\n\n${initiativeTable}${initiativeNote}${groups}${wsContext}\n\n## Questions\n\n1. For each initiative in Ability or Reinforcement, list 3 reinforcement tactics (recognition, metrics, rituals, escalation paths).\n2. Which initiatives are at highest risk of regression and why?\n3. Draft a 1-page reinforcement playbook this team can apply across initiatives.`,
    },
    ...(lenses
      ? [
          {
            id: "adkar-lenses",
            title: "Next experiments for each change",
            description:
              "Read the Kotter check, the change curve and the Lean Change experiments, and suggest what to try next.",
            prompt:
              buildPreamble(
                "ADKAR Change Tracker",
                "Each change has a Kotter check (how it is led), the groups' places on the change curve and Lean Change experiments."
              ) +
              `## Initiatives\n\n${initiativeTable}${initiativeNote}${groups}\n\n## Lenses\n\n${lenses}${wsContext}\n\n## Questions\n\n1. For each change, which group needs attention first, and why?\n2. Which Kotter step not done yet would help most, and what is one small way to start it?\n3. Suggest two small experiments per change, each with what we expect to see and when to look back on it.`,
          },
        ]
      : []),
  ];
}
