import type { PromptDefinition } from "./types";
import { buildPreamble, newestFirst, sanitizePromptCell } from "./prompt-utils";
import { buildWorkspaceContext } from "./cross-tool-context";
import type { Workspace } from "../stores/workspace-types";
import { selectActiveSprint } from "../stores/sprint-selectors";
import { allDecisions } from "../decisions/model";
import { krProgress, krProgressText, lastCheckIn, quarterPace } from "../okrs/progress";
import { isoDayNumber } from "../sprints/calendar";
import { localDay } from "../sprints/series";
import { isExampleId } from "../utils/example-id";
import { todayLocalISO } from "../utils/formatters";

/** How many calendar days ago a stored date was, on the reader's clock (below 0: still ahead). */
function daysAgo(value: string | undefined, today: string): number {
  const day = isoDayNumber(localDay(value));
  const now = isoDayNumber(today);
  return day === null || now === null ? Infinity : now - day;
}

/** A heading with its lines, or "" when there are none. */
const section = (heading: string, lines: string[]) =>
  lines.length > 0 ? `\n## ${heading}\n${lines.map((l) => `- ${l}`).join("\n")}\n` : "";

/** The impediments resolved in the last `days`, the latest first; the example's aren't the team's. */
function resolvedImpediments(w: Workspace, today: string, days: number): string[] {
  return newestFirst(
    w.impediments.filter(
      (i) => i.resolvedAt && !isExampleId(i.id) && daysAgo(i.resolvedAt, today) <= days
    ),
    (i) => i.resolvedAt
  )
    .slice(0, 5)
    .map((i) => sanitizePromptCell(i.title, 120));
}

/**
 * The key results of the quarter running now, and of one that ended in the
 * last 30 days: the ones that reached their target first, then the latest
 * checked in.
 */
function currentKeyResults(w: Workspace, today: string): string[] {
  const krs = w.okrs
    .filter((o) => {
      if (isExampleId(o.id)) return false;
      const pace = quarterPace(o.quarter, today);
      return pace === null || (pace.phase !== "before" && daysAgo(pace.end, today) <= 30);
    })
    .flatMap((o) => (o.keyResults ?? []).filter((kr) => kr.title?.trim()));
  const latest = newestFirst(krs, (kr) => lastCheckIn(kr)?.date);
  // From the progress itself, not a rounded percentage: 499 of 500 isn't reached.
  const reached = latest.filter((kr) => krProgress(kr) >= 1);
  return [...reached, ...latest.filter((kr) => krProgress(kr) < 1)]
    .slice(0, 8)
    .map(
      (kr) =>
        `${sanitizePromptCell(kr.title, 120)}: ${sanitizePromptCell(krProgressText(kr), 100)}${krProgress(kr) >= 1 ? ", target reached" : ""}`
    );
}

/**
 * Suggested kudos message templates.
 *
 * Owner-mode prompts pull from workspace context — recent impediments
 * resolved, key results hit, sprint goals committed — so the
 * suggestions reference real events ("Thanks for closing impediment X")
 * rather than generic platitudes. Guest-mode (when no workspace is
 * available) gets only the generic templates.
 *
 * `underRecognized`: the names of the people the page's fairness check
 * found. The check answers with squad profile ids, which say nothing to the
 * AI or to the reader, so the page looks the names up.
 */
export function generateKudosPrompts(
  workspace?: Workspace | null,
  underRecognized: readonly string[] = []
): PromptDefinition[] {
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  const today = todayLocalISO();

  // The rows the prompts below tell the AI to name. With none recorded it is
  // told to leave a placeholder: asked for a title it wasn't given, it makes one up.
  const impediments = workspace ? resolvedImpediments(workspace, today, 30) : [];
  const keyResults = workspace ? currentKeyResults(workspace, today) : [];
  const goal = sanitizePromptCell(
    (workspace && selectActiveSprint(workspace)?.goal?.trim()) || "",
    300
  );

  // Workspace-grounded suggestions when we have context to mine.
  const grounded: PromptDefinition[] = workspace
    ? [
        {
          id: "kudos-impediment-clear",
          title: "Thank a teammate for clearing an impediment",
          description:
            "Suggest 3 short kudos messages that thank a teammate for resolving a recent impediment, referencing it by title.",
          prompt:
            buildPreamble(
              "Kudos",
              "Help the user write a short, specific thank-you for a teammate who recently resolved an impediment."
            ) +
            `${context}${section("Impediments resolved in the last 30 days", impediments)}\n\n## What I want\n\nWrite 3 short kudos messages (each 1–2 sentences, 25–50 words). Each should:\n  • Mention ${impediments.length > 0 ? "one of the impediments above by title or topic" : "the impediment (none is recorded, so leave a [placeholder] for its title)"}\n  • Acknowledge the specific contribution\n  • End with a forward-looking note (e.g. "this unblocks the team for next sprint")\n\nReturn just the three messages, separated by a blank line.`,
        },
        {
          id: "kudos-okr-progress",
          title: "Celebrate hitting a Key Result",
          description:
            "Generate 3 congratulatory kudos messages referencing a recently completed Key Result.",
          prompt:
            buildPreamble(
              "Kudos",
              "Help the user celebrate a teammate's contribution to hitting a Key Result."
            ) +
            `${context}${section("Recent key results", keyResults)}\n\n## What I want\n\nWrite 3 short congratulatory kudos messages (1–2 sentences each, 25–50 words). ${keyResults.length > 0 ? "Pick a KR from the list above, one that reached its target if there is one." : "No KR is recorded, so leave a [placeholder] for it."} Each should:\n  • Reference the specific KR\n  • Name the impact (numbers if you have them)\n  • Sound warm, not corporate\n\nReturn just the three messages.`,
        },
        {
          id: "kudos-sprint-goal",
          title: "Recognize a sprint goal landing",
          description:
            "Write a kudos for a teammate who pushed the active sprint goal across the line.",
          prompt:
            buildPreamble(
              "Kudos",
              "Help the user recognize a teammate's contribution to the active sprint goal."
            ) +
            `${context}${section("Active sprint goal", goal ? [goal] : [])}\n\n## What I want\n\nWrite 3 short kudos messages (25–50 words each). Reference ${goal ? "the active sprint goal above" : "the sprint goal (none is recorded, so leave a [placeholder] for it)"} and the teammate's specific role. Keep it warm and specific — avoid "great job overall".`,
        },
      ]
    : [];

  // Phase 3 — LLM intelligence templates. Both lean on data the fairness
  // check and the workspace hold; with none (no AI configured, no recent
  // activity) they ask for a placeholder.
  const flagged = underRecognized.slice(0, 3).map((name) => sanitizePromptCell(name, 64));
  const fairnessRefs = section("Under-recognized teammates", flagged);

  const winsRefs = workspace
    ? [
        section("Impediments resolved (last 7 days)", resolvedImpediments(workspace, today, 7)),
        section(
          "Sprints completed (last 7 days)",
          // By the sprint's last day, the only date it has. One completed early ends ahead of today.
          workspace.sprints
            .filter((s) => s.status === "completed" && daysAgo(s.endDate, today) <= 7)
            .slice(-3)
            .map((s) => {
              // A sprint without a commitment (brought in from a tracker) didn't promise 0.
              const of = s.pointsPlanned > 0 ? ` of ${s.pointsPlanned}` : "";
              return `${sanitizePromptCell(s.name || "Unnamed sprint", 60)}: ${s.pointsCompleted ?? 0}${of} pts`;
            })
        ),
        section(
          "Decisions accepted (last 7 days)",
          newestFirst(
            allDecisions(
              workspace.decisions,
              workspace.daciDecisions,
              workspace.rapidDecisions
            ).filter(
              (d) =>
                d.status === "accepted" &&
                !isExampleId(d.id) &&
                daysAgo(d.decidedAt ?? d.date, today) <= 7
            ),
            (d) => d.decidedAt ?? d.date
          )
            .slice(0, 5)
            .map((d) => sanitizePromptCell(d.title, 120))
        ),
      ].join("")
    : "";
  const hasWins = winsRefs !== "";

  const intelligence: PromptDefinition[] = [
    {
      id: "kudos-under-recognised",
      title: "Recognize the under-recognized",
      description:
        "Draft kudos for teammates who've been shipping work but haven't received many cards lately.",
      prompt:
        buildPreamble(
          "Kudos",
          "Help the user write kudos for teammates flagged as under-recognized by the fairness analyzer."
        ) +
        `${context}${fairnessRefs}\n\n## What I want\n\n${flagged.length > 0 ? "Write 3 short kudos messages (25-50 words each) for the under-recognized teammates above, each to one of them by name." : "Write 3 short kudos messages (25-50 words each) the user can adapt (nobody is flagged right now, so leave a [placeholder] for the name)."} Each should:\n  • Reference a specific recent contribution if context allows\n  • Sound warm and personal, not corporate\n  • Avoid generic praise ("great job") in favor of named impact\n\nReturn just the messages, separated by a blank line.`,
    },
    {
      id: "kudos-this-weeks-wins",
      title: "Celebrate this week's wins",
      description:
        "Draft kudos that reference impediments resolved, sprints completed or decisions made in the last 7 days.",
      prompt:
        buildPreamble(
          "Kudos",
          "Help the user celebrate concrete wins from the last 7 days — impediments cleared, sprints landed, decisions made."
        ) +
        `${context}${winsRefs}\n\n## What I want\n\nWrite 3 short kudos messages (25-50 words each). Each should:\n  • ${hasWins ? "Pull from a real win above (impediment title, sprint completion, etc.)" : "Name one win (none is recorded for the last 7 days, so leave a [placeholder] for it)"}\n  • Name the impact ("this unblocked the team", "shipped on time")\n  • Sound like one human writing to another\n\nReturn just the messages, separated by a blank line.`,
    },
  ];

  // Generic templates — always available, used as guest-mode fallback.
  const generic: PromptDefinition[] = [
    {
      id: "kudos-pr-review",
      title: "Thanks for a great PR review",
      description:
        "Short, warm kudos thanking a reviewer who caught a subtle bug or improved a design.",
      prompt:
        buildPreamble("Kudos", "Help me write a thank-you for a great pull-request review.") +
        `\n## What I want\n\nWrite 3 short kudos messages (1–2 sentences, 25–50 words). Each should:\n  • Name the bug or design issue they caught (use a placeholder if I haven't given specifics)\n  • Acknowledge the time + care\n  • Avoid clichés ("legend!", "you rock!" outside the card's theme are fine for the message body but don't lean on them)\n\nReturn just the messages.`,
    },
    {
      id: "kudos-handoff",
      title: "Smooth handoff thanks",
      description:
        "Recognize a teammate who set you up for success by leaving great docs / context.",
      prompt:
        buildPreamble("Kudos", "Help me thank a teammate for an unusually clean handoff.") +
        `\n## What I want\n\nWrite 3 short kudos (25–50 words each) thanking someone for clear docs / a well-structured handoff. Specifically reference: notes left, runbook quality, or anticipating an edge case. Keep it conversational.`,
    },
    {
      id: "kudos-unblocked",
      title: "Unblocked me — thank you",
      description:
        "Recognize a teammate who paused their own work to help you past a wall (debugging, an env issue, a quirky tool).",
      prompt:
        buildPreamble("Kudos", "Help me thank a teammate who stopped to help me past a blocker.") +
        `\n## What I want\n\n3 short kudos (25–50 words each). Each:\n  • Names the kind of blocker (debugging, env, dependency, etc.)\n  • Says what their help unlocked (e.g. "shipped my PR by EOD")\n  • Reads like one human writing to another, not a performance review.`,
    },
  ];

  return [...grounded, ...intelligence, ...generic];
}
