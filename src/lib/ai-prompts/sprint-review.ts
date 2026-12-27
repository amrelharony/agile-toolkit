import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, latestNote } from "./prompt-utils";

interface SprintReviewData {
  sprintName: string;
  sprintNumber: number;
  features: { name: string; description: string; timeMinutes: number }[];
  feedbackItems: { stakeholder: string; feedback: string; category: string }[];
  checklistItems: { label: string; checked: boolean }[];
  committed: number;
  completed: number;
}

/** The points done against the commitment: 0 is no commitment, not a promise of 0 that was kept or missed. */
function pointsLine({ committed, completed }: SprintReviewData): string {
  if (committed > 0) {
    return `Committed: ${committed} pts | Completed: ${completed} pts | Completion: ${Math.round((completed / committed) * 100)}%`;
  }
  return completed > 0
    ? `Completed: ${completed} pts; no commitment was recorded.`
    : "No points were recorded.";
}

export function generateSprintReviewPrompts(data: SprintReviewData): PromptDefinition[] {
  // Return prompts as long as ANY review context is present — features,
  // feedback, velocity (committed/completed), or checklist items.
  const hasAnyData =
    data.features.length > 0 ||
    data.feedbackItems.length > 0 ||
    data.committed > 0 ||
    data.completed > 0 ||
    data.checklistItems.length > 0;
  if (!hasAnyData) return [];

  const featureTable = formatTable(
    ["Feature", "Description", "Demo Time (min)"],
    data.features.map((f) => [
      f.name,
      f.description.slice(0, 60) + (f.description.length > 60 ? "..." : ""),
      f.timeMinutes,
    ])
  );

  // Feedback is added at the end as the review goes on.
  const shownFeedback = data.feedbackItems.slice(-15);
  const feedbackText =
    shownFeedback.length > 0
      ? shownFeedback.map((f) => `- [${f.category}] ${f.stakeholder}: ${f.feedback}`).join("\n") +
        latestNote(shownFeedback.length, data.feedbackItems.length, "comments")
      : "(no feedback recorded)";

  const checklistDone = data.checklistItems.filter((c) => c.checked).length;

  return [
    {
      id: "review-summary",
      title: "Sprint Review Summary",
      description: "Generate a stakeholder-ready summary with highlights and next steps.",
      prompt:
        buildPreamble(
          "Sprint Review",
          `Preparing review for "${data.sprintName}" (Sprint #${data.sprintNumber}).`
        ) +
        `## Demo Features\n\n${featureTable}\n\n## Stakeholder Feedback\n\n${feedbackText}\n\n## Velocity\n\n${pointsLine(data)}\n\n## Checklist\n\n${checklistDone}/${data.checklistItems.length} items complete\n\n## Questions\n\n1. Write a 3-paragraph sprint review summary suitable for sending to stakeholders.\n2. What are the key highlights and achievements from this sprint?\n3. What concerns or risks should be communicated to stakeholders?\n4. Based on the feedback, what should be prioritized in the next sprint?\n5. Draft a brief "What's Next" section that sets expectations for the upcoming sprint.`,
    },
    {
      id: "review-feedback",
      title: "Feedback Action Plan",
      description: "Categorize stakeholder feedback and create an actionable response plan.",
      prompt:
        buildPreamble("Sprint Review", "Turn stakeholder feedback into actionable items.") +
        `## Stakeholder Feedback\n\n${feedbackText}\n\n## Demo Features Shown\n\n${featureTable}\n\n## Questions\n\n1. Group the feedback by theme — what patterns emerge?\n2. For each concern or suggestion, propose a concrete next step with an owner.\n3. Which feedback items should become backlog items? Draft brief user stories for them.\n4. How should the team follow up with stakeholders who raised concerns?\n5. What feedback signals that the team should change direction or reprioritize?`,
    },
  ];
}
