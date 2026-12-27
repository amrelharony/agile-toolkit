import type { PromptDefinition } from "./types";
import {
  buildPreamble,
  latestNote,
  newestFirst,
  sanitizePromptCell,
  wrapUserContent,
} from "./prompt-utils";
import type { HitlReview, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import {
  DEFAULT_BAR,
  MIN_REVIEWS,
  RECENT_DAYS,
  agreementBy,
  countText,
  rangeText,
  reviewsWithin,
  verdictText,
} from "../hitl/agreement";

/** The most features the prompt lists; the lowest shares come first. */
const MAX_FEATURES = 20;

export function generateHitlPrompts(
  data: {
    items: HitlReview[];
    /** The team's agreement bar, in percent, and the period, as on the page (null: all time). */
    bar?: number;
    days?: number | null;
  },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.items.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // Guard against div-by-zero — `data.items.length === 0` is handled
  // above but be explicit for clarity.
  const meanRating = data.items.reduce((s, x) => s + x.rating, 0) / Math.max(1, data.items.length);
  // As on the page: only the reviews that say whether the reviewer agreed.
  const answered = data.items.filter((x) => typeof x.agreedWithModel === "boolean");
  const agreementRate =
    answered.filter((x) => x.agreedWithModel).length / Math.max(1, answered.length);
  // The page's split: one share over every feature hides one that fails.
  const bar = data.bar ?? DEFAULT_BAR;
  const days = data.days === undefined ? RECENT_DAYS : data.days;
  const features = agreementBy(reviewsWithin(data.items, days), "feature", bar);
  const byFeature = wrapUserContent(
    [
      ...features
        .slice(0, MAX_FEATURES)
        .map(
          (f) =>
            `- ${sanitizePromptCell(f.name, 60)}: ${countText(f)} (${rangeText(f, bar)}). ${verdictText(f.verdict, bar)}.`
        ),
      ...(features.length > MAX_FEATURES ? [`- and ${features.length - MAX_FEATURES} more`] : []),
    ].join("\n") || "_no reviews in this period_"
  );
  // Reviewer-typed reason text is the injection surface here — sanitize
  // each cell, wrap the joined block.
  const disagreed = newestFirst(
    answered.filter((x) => !x.agreedWithModel),
    (x) => x.loggedAt
  );
  const recent = disagreed.slice(0, 10);
  const disagreements = wrapUserContent(
    recent
      .map(
        (x) =>
          `- ${sanitizePromptCell(x.feature ?? "—", 60)}: ${sanitizePromptCell(x.reason ?? "no reason given", 300)}`
      )
      .join("\n") || "_none_"
  );
  return [
    {
      id: "hitl-insights",
      title: "HITL Quality Insights",
      description: "Find systematic issues in human-vs-model disagreement.",
      prompt:
        buildPreamble(
          "HITL Quality Tracker",
          "It tracks human reviewer ratings and agreement with model outputs."
        ) +
        `Mean rating, all time: ${meanRating.toFixed(2)}/5 · Reviewer–model agreement, all time and every feature: ${(agreementRate * 100).toFixed(0)}%\n\n` +
        `## Agreement by feature, ${days === null ? "all time" : `last ${days} days`}, lowest first\n\n` +
        `The team's bar for less human review is ${bar}% agreement. "Too few to judge" means fewer than ${MIN_REVIEWS} reviews, or a likely range that still holds the bar.\n\n${byFeature}\n\n` +
        `## Recent disagreements\n\n${disagreements}\n${latestNote(recent.length, disagreed.length, "disagreements")}` +
        context +
        `\n## Questions\n\n` +
        `1. Which features could take less human review, which need more, and which have too few reviews to tell?\n` +
        `2. What pattern do disagreements share? Single root cause or scattered?\n` +
        `3. Are reviewers calibrated with each other? How would you check?\n` +
        `4. Recommend prompt or model changes to address the most common disagreement type.\n` +
        `5. What threshold should trigger a feature pause for re-review?\n` +
        `6. Suggest a sampling strategy to reduce reviewer load while keeping coverage.`,
    },
  ];
}
