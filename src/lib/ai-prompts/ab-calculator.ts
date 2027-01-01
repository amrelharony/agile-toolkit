import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, truncateData, wrapUserContent } from "./prompt-utils";
import type { AbTest } from "../stores/workspace-types";
import {
  DECISION_LABEL,
  STATUS_LABEL,
  countText,
  needText,
  testSummary,
} from "../experiments/model";
import {
  HOW_TO_READ,
  analysisPText,
  directionSign,
  percentText,
  planDigits,
  pointsText,
  rateText,
  resultDigits,
} from "../experiments/ab";

/**
 * Copyable prompts over the A/B tests as the page reads them: each test's
 * plan (the current rate, the smallest change worth finding, the people
 * each version needs), its counts and rates, B against A with its interval
 * and p, whether it can be read (its sample in, its split as planned) and
 * how it stands against the planned change, and the decision. Names,
 * questions and notes are typed by people, so the table is wrapped as
 * untrusted content. The numbers are the page's own; the prompts ask for
 * reading and planning, never for new sums.
 */
export function generateAbCalculatorPrompts(tests: readonly AbTest[]): PromptDefinition[] {
  if (tests.length === 0) return [];
  const {
    data: shown,
    truncated,
    totalCount,
  } = truncateData(
    [...tests].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    20
  );
  const table = formatTable(
    [
      "Test",
      "Status",
      "Current rate",
      "Smallest change",
      "People a version",
      "A",
      "B",
      "B − A",
      "p",
      "Can it be read",
      "Decision",
      "Question",
    ],
    shown.map((t) => {
      const s = testSummary(t);
      const r = s.result;
      const pd = planDigits(t.plan);
      const rd = r ? resultDigits(r.analysis) : 1;
      const size = directionSign(t.plan.direction) * t.plan.mde;
      const change =
        (t.plan.mdeMode === "relative"
          ? `${pointsText(size)}%`
          : `${pointsText(size, pd)} points`) +
        (t.plan.direction === "decrease" ? " (it should fall)" : "");
      return [
        t.name,
        STATUS_LABEL[t.status] ?? t.status,
        rateText(t.plan.baseline, pd),
        change,
        s.plan ? (s.plan.needs ? needText(s.plan) : countText(s.plan.perVariant)) : "-",
        s.counts
          ? `${countText(s.counts.a.conversions)} of ${countText(s.counts.a.visitors)}`
          : "-",
        s.counts
          ? `${countText(s.counts.b.conversions)} of ${countText(s.counts.b.visitors)}`
          : "-",
        r
          ? `${pointsText(r.analysis.difference, rd)} points (${percentText(r.analysis.level)} interval ${pointsText(r.analysis.differenceInterval[0], rd)} to ${pointsText(r.analysis.differenceInterval[1], rd)})`
          : "-",
        r ? analysisPText(r.analysis) : "-",
        r
          ? r.held === "split"
            ? "don't read: the visitors didn't split as planned"
            : r.analysis.sparse
              ? "withheld, sparse counts need an exact test"
              : r.early.met
                ? `yes${r.againstPlan ? `. ${r.againstPlan}` : ""}`
                : "not yet"
          : "-",
        t.decision ? DECISION_LABEL[t.decision] : "-",
        t.question || "-",
      ];
    })
  );
  const note = truncated ? `\n(Showing ${shown.length} of ${totalCount} tests)\n` : "";
  const data = wrapUserContent(`${table}${note}`);
  const reading = HOW_TO_READ.join(" ");
  return [
    {
      id: "ab-calculator-read",
      title: "Read the results",
      description: "What each finished test shows, and what to decide.",
      prompt:
        buildPreamble(
          "A/B Calculator",
          "It lists conversion A/B tests with their plans, counts, the difference between B and A, its interval and p value, and whether it can be read: the planned sample is in and the visitors split as planned."
        ) +
        `## Tests\n\n${data}\n\n${reading}\n\n## Questions\n\n1. For each test that can be read, what does the result say, in plain words a stakeholder would follow? Don't read p as the chance that B is better, and name no winner in a test that can't be read yet.\n2. Which decisions (ship B, keep A, run it again) do the numbers support, and which tests are too early to call?\n3. What could make a result misleading here: a split that isn't the planned one, a test stopped early, part of a week?`,
    },
    {
      id: "ab-calculator-next",
      title: "Plan the next test",
      description: "Ideas for the next experiment and what to watch.",
      prompt:
        buildPreamble("A/B Calculator", "Help the team plan its next conversion test.") +
        `## Tests so far\n\n${data}\n\n## Questions\n\n1. What should the next test try, given what these showed?\n2. Which guardrail metrics should it watch, and why?\n3. What is the smallest change worth finding, and is the traffic enough to find it in a few weeks?`,
    },
  ];
}
