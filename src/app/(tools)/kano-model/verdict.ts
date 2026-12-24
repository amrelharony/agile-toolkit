import { listAnd, plural } from "@/lib/charts/chart-text";
import {
  KANO_CATEGORIES,
  KANO_CATEGORY_LABEL,
  KANO_FEW_RESPONSES,
  KANO_MIN_RESPONSES,
  kanoLead,
  kanoStanding,
  type KanoStanding,
} from "@/lib/prioritization/methods/kano";
import type { RankedRow } from "@/lib/prioritization/rank";
import { coefText, compareFeatures, kanoGroups, shortName, type FeatureView } from "./model";

/** Features named in one clause; the rest are counted. */
const NAMED = 2;

const quoted = (f: FeatureView) => `“${shortName(f.ranked.row.title)}”`;

/** "“A” and “B”", or "“A”, “B” and 3 more". */
function names(features: readonly FeatureView[]): string {
  const shown = features.slice(0, NAMED).map(quoted);
  const more = features.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : listAnd(shown);
}

/** How far to rely on a feature's category; one picked by hand is the team's own call. */
const standing = (f: FeatureView): KanoStanding => kanoStanding(f.reading) ?? "clear";

/** A lead of this many answers or fewer is "only just": one or two more people could turn it. */
const NARROW_LEAD = 2;

/**
 * A category whose lead could be chance: "“C” is only just Must-be (7 of 20
 * answers; Performance has 6)", or, with a wider lead that few answers still
 * can't settle, "“C” is probably Must-be (10 of 15 answers; Performance has
 * 4): ask more customers to be sure".
 */
function notClear(f: FeatureView): string {
  const lead = kanoLead(f.reading.counts!)!;
  const label = KANO_CATEGORY_LABEL[f.category!];
  const next = lead.next
    ? `; ${KANO_CATEGORY_LABEL[lead.next.category]} has ${lead.next.count}`
    : "";
  const answers = `(${lead.count} of ${lead.n} answers${next})`;
  return lead.count - (lead.next?.count ?? 0) <= NARROW_LEAD
    ? `${quoted(f)} is only just ${label} ${answers}`
    : `${quoted(f)} is probably ${label} ${answers}: ask more customers to be sure`;
}

/** What to do about a category's features, as firmly as their answers allow. */
function advice(features: readonly FeatureView[], act: (names: string) => string): string[] {
  const of = (s: KanoStanding) => features.filter((f) => standing(f) === s);
  const [clear, close, early] = [of("clear"), of("close"), of("early")];
  const label = features[0] ? KANO_CATEGORY_LABEL[features[0].category!] : "";
  const parts: string[] = [];
  if (clear.length > 0) parts.push(act(names(clear)));
  if (close.length > 0) {
    const more = close.length - 1;
    const rest = more > 0 ? `; ${more} more ${more === 1 ? "isn't" : "aren't"} clear yet` : "";
    parts.push(`${notClear(close[0])}${rest}`);
  }
  if (early.length > 0) {
    parts.push(`${names(early)} ${early.length === 1 ? "looks" : "look"} like ${label} so far`);
  }
  return parts;
}

/**
 * The answer over the list: what customers expect (cover it first), what
 * delights them, what got contradictory answers, and what still needs
 * answers. Features are named in list order (the most missed first).
 * Only a category with enough answers and a real lead says what to do
 * first; three answers used to say it as firmly as forty. Categories from
 * few answers, or from one person's, are counted at the end.
 *
 *   "Cover “SSO” and “Export” first (Must-be); “Dark mode” delights
 *    (Better 0.71); “Sounds” got contradictory answers: check the
 *    question; 1 category comes from one person's answers: survey
 *    customers to confirm it; 2 need more answers."
 */
export function kanoVerdict(rows: readonly RankedRow[]): string {
  if (rows.length === 0) return "No features yet.";
  const g = Object.fromEntries(
    kanoGroups([...rows].sort(compareFeatures)).map((x) => [x.id, x.features])
  ) as Record<string, FeatureView[]>;
  const sorted = rows.length - g["needs-more"].length - g.unanswered.length;
  if (sorted === 0) {
    const few = g["needs-more"];
    if (few.length > 0) {
      const lead =
        few.length === 1
          ? `${quoted(few[0])} needs ${plural(Math.max(1, KANO_MIN_RESPONSES - few[0].n), "more answer")} for a category`
          : `${names(few)} need more answers: a category shows from ${KANO_MIN_RESPONSES}`;
      const none = g.unanswered.length;
      return none > 0 ? `${lead}; ${none} not answered yet.` : `${lead}.`;
    }
    return rows.length === 1
      ? "Answer both questions about the feature, or run a survey, to find its category."
      : `Answer both questions about the ${rows.length} features, or run a survey, to find their categories.`;
  }

  const parts: string[] = [];
  const invest = (them: string) => `Invest in ${them} (Performance)`;
  const mustBe = g["must-be"];
  if (mustBe.length === 0) {
    parts.push(...advice(g.performance, invest));
  } else {
    // No Must-be stands clear: what the answers do say goes first.
    if (!mustBe.some((f) => standing(f) === "clear")) {
      const sure = g.performance.filter((f) => standing(f) === "clear");
      if (sure.length > 0) parts.push(invest(names(sure)));
    }
    parts.push(...advice(mustBe, (them) => `Cover ${them} first (Must-be)`));
  }
  const delight = g.attractive.find((f) => standing(f) === "clear") ?? g.attractive[0];
  if (delight) {
    const better = delight.coefficients ? ` (Better ${coefText(delight.coefficients.better)})` : "";
    parts.push(
      `${quoted(delight)} ${standing(delight) === "clear" ? "delights" : "may delight"}${better}`
    );
  }
  if (g.questionable.length > 0) {
    parts.push(
      `${names(g.questionable)} got contradictory answers: check the question${g.questionable.length === 1 ? "" : "s"}`
    );
  }
  if (g.reverse.length > 0) {
    parts.push(`${names(g.reverse)} ${g.reverse.length === 1 ? "puts" : "put"} some customers off`);
  }
  if (parts.length === 0 && g.indifferent.length > 0) {
    parts.push(...advice(g.indifferent, (them) => `Customers don't mind ${them} either way`));
  }
  const fromPair = KANO_CATEGORIES.reduce((n, c) => n + g[c].filter((f) => f.fromPair).length, 0);
  if (fromPair > 0) {
    parts.push(
      fromPair === 1
        ? "1 category comes from one person's answers: survey customers to confirm it"
        : `${fromPair} categories come from one person's answers: survey customers to confirm them`
    );
  }
  // Contradictory answers need another question, not more answers to this one.
  const few = KANO_CATEGORIES.filter((c) => c !== "questionable").reduce(
    (n, c) => n + g[c].filter((f) => !f.fromPair && standing(f) === "early").length,
    0
  );
  if (few > 0) {
    parts.push(
      `${few === 1 ? "1 category comes" : `${few} categories come`} from under ${KANO_FEW_RESPONSES} answers: ask at least ${KANO_FEW_RESPONSES} customers before relying on ${few === 1 ? "it" : "them"}`
    );
  }
  const more = g["needs-more"].length;
  if (more > 0) parts.push(`${more} ${more === 1 ? "needs" : "need"} more answers`);
  const none = g.unanswered.length;
  if (none > 0) parts.push(`${none} not answered yet`);
  return `${parts.join("; ")}.`;
}
