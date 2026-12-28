import type { DecisionTemplate, Workspace } from "../stores/workspace-types";
import { allDecisions, templateOf } from "../decisions/model";
import {
  selectActiveSprint,
  selectActiveImpediments,
  selectOpenRisks,
} from "../stores/workspace-store";
import { runAntiPatternRules, sortBySeverity } from "../analytics/anti-patterns";
import { lastOf } from "../charts/chart-text";
import { velocity } from "../sprints/metrics";
import { sanitizePromptCell } from "./prompt-utils";
import { isExampleId } from "../utils/example-id";

export function buildWorkspaceContext(w: Workspace | undefined | null): string {
  if (!w) return "";
  const parts: string[] = [];

  // Sanitize every user-typed string surface (team name, sprint name,
  // signal title) before interpolating into a markdown block. These
  // are short labels, so the 80-char cap is plenty.
  if (w.teamName) parts.push(`Team: ${sanitizePromptCell(w.teamName, 80)}`);
  if (w.teamMembers.length > 0) parts.push(`Team size: ${w.teamMembers.length}`);

  // The one velocity every page shows (lib/sprints/metrics), and how many
  // sprints it averages: a mean over every sprint the team ever finished told
  // the AI 20 about a team that has been doing 30.
  const { average, count } = velocity(w.sprints);
  if (average !== null) {
    parts.push(
      `Velocity: ${Math.round(average)} pts (average of the ${lastOf(count, "finished sprint")})`
    );
  }

  const active = selectActiveSprint(w);
  if (active) {
    const safeName = sanitizePromptCell(active.name ?? "(unnamed)", 80);
    // 0 is "nobody said", as in a sprint brought in from a tracker.
    const planned = active.pointsPlanned > 0 ? ` (${active.pointsPlanned} pts planned)` : "";
    parts.push(`Active sprint: "${safeName}"${planned}`);
  }

  const activeImpediments = selectActiveImpediments(w).filter((i) => !isExampleId(i.id));
  if (activeImpediments.length > 0) {
    const critical = activeImpediments.filter(
      (i) => i.severity === "critical" || i.severity === "high"
    );
    parts.push(
      `Active impediments: ${activeImpediments.length}${critical.length > 0 ? ` (${critical.length} high/critical)` : ""}`
    );
  }

  // Example rows ("Load an example" on a page) aren't the team's, here and below.
  const openRisks = selectOpenRisks(w).filter((r) => !isExampleId(r.id));
  if (openRisks.length > 0) {
    parts.push(`Open risks: ${openRisks.length}`);
  }

  if (w.maturityLevel) {
    parts.push(`Team maturity: Level ${w.maturityLevel}/5`);
  }

  // Decision activity across the one decision record (ADR, DACI, RAPID).
  // The old DACI and RAPID rows stay behind as backups once their record
  // is saved, so they're read through allDecisions (a record with the same
  // id wins) rather than added on top, which counted them twice. The Decision
  // Log's example isn't the team's.
  const records = allDecisions(w.decisions, w.daciDecisions, w.rapidDecisions).filter(
    (d) => !isExampleId(d.id)
  );
  if (records.length > 0) {
    const byTemplate: Record<DecisionTemplate, number> = { adr: 0, daci: 0, rapid: 0 };
    for (const d of records) byTemplate[templateOf(d)] += 1;
    const breakdown = (["adr", "daci", "rapid"] as const)
      .filter((t) => byTemplate[t] > 0)
      .map((t) => `${byTemplate[t]} ${t.toUpperCase()}`);
    parts.push(`Decisions captured: ${records.length} (${breakdown.join(", ")})`);
  }

  // Canvas / whiteboard surface — counts only. The AI doesn't need every
  // sticky's content here (that gets included by canvas-specific prompts
  // via generateCanvasPrompts); this is a higher-level hint that "the
  // team has 12 boards in active use" or "there's a single 200-sticky
  // brainstorm board pending action." Cross-tool prompts (e.g. retro,
  // story-mapper) can reference this to suggest "import to a board" or
  // "this looks like a brainstorm that could become stories."
  const boards = w.whiteboards ?? [];
  const objects = w.whiteboardObjects ?? [];
  if (boards.length > 0) {
    const totalObjects = objects.length;
    const stickies = objects.filter((o) => o.type === "sticky").length;
    parts.push(
      `Whiteboards: ${boards.length} board${boards.length === 1 ? "" : "s"} ` +
        `(${totalObjects} object${totalObjects === 1 ? "" : "s"}, ${stickies} sticky note${stickies === 1 ? "" : "s"})`
    );
  }

  try {
    const signals = sortBySeverity(runAntiPatternRules(w));
    if (signals.length > 0 && signals[0]?.title) {
      parts.push(`Top signal: ${sanitizePromptCell(signals[0].title, 120)}`);
    }
  } catch {
    // Anti-pattern rules can throw on malformed workspace data (e.g.
    // a story with no id from a corrupt import). Don't let that abort
    // the entire context — the rest of the parts are still useful.
  }

  if (parts.length === 0) return "";
  return `\n\n## Team Workspace Context\n\n${parts.map((p) => `- ${p}`).join("\n")}\n`;
}

export function maturityAdvice(level: number | undefined): string {
  if (!level) return "";
  const tone = {
    1: "This is a new team. Keep advice simple, focus on basic Scrum mechanics, and avoid advanced metrics.",
    2: "Team is learning the basics. Introduce one new practice at a time. Be concrete.",
    3: "Team is applying practices consistently. Focus on optimization and flow.",
    4: "Team operates autonomously. Focus on business outcomes, not process.",
    5: "Team is self-optimizing. Push for strategic impact and coaching other teams.",
  }[level];
  return tone ? `\n\n> Coaching tone: ${tone}\n` : "";
}
