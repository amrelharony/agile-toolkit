/**
 * Quick Vote's page logic that needs the vote kit's own types: a kit
 * result filed as a saved result, a result back as the kit's for its
 * views and Markdown, the hand-off a result sends, and hand counts turned
 * into a choice round's totals.
 *
 * The saved shapes (lib/quick-vote/results.ts) are written out to keep the
 * kit's counting code out of Amr's actions; `asKitResult` and
 * `asStoredResult` below make the compiler check that they still fit the
 * kit's results both ways.
 */

import { nanoid } from "nanoid";
import { voteRoundMarkdown } from "@/lib/realtime/vote-room/aggregate";
import {
  choiceRoundMarkdown,
  toChoiceResult,
  type ChoiceRoundResult,
  type ChoiceSheet,
} from "@/lib/realtime/vote-room/choice";
import { numberRoundMarkdown, type NumberRoundResult } from "@/lib/realtime/vote-room/number";
import type { PairRoundResult } from "@/lib/realtime/vote-room/pair";
import { pairGridMarkdown } from "@/lib/quick-vote/grid";
import { rankRoundMarkdown, type RankRoundResult } from "@/lib/realtime/vote-room/rank";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { RoundResult } from "@/lib/realtime/vote-room/kinds";
import type { HandoffSource } from "@/lib/handoffs/types";
import { readSheetId } from "@/lib/quick-vote/sheets";
import { isPresetId, presetById, type PresetId } from "@/lib/quick-vote/presets";
import { pinnedOnLine } from "@/lib/quick-vote/backdrop-ids";
import {
  blockLine,
  choiceLeaders,
  consentBlockLine,
  gridLayoutOf,
  normalizeRoundResult,
  pairRoundLine,
  presetForKind,
  rankLeaders,
  resultKind,
  resultSummary,
  scaleMean,
  withUnit,
  type SavedResult,
  type StoredChoiceResult,
  type StoredNumberResult,
  type StoredPairResult,
  type StoredRankResult,
  type StoredRoundResult,
  type StoredScaleResult,
} from "@/lib/quick-vote/results";
import { listAnd } from "@/lib/charts/chart-text";
import type { Validation } from "@/lib/utils/form";
import { isExampleId } from "@/lib/utils/example-id";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import type { BacklogItem, RetroBoard, Story } from "@/lib/stores/workspace-types";

/** What the round form can fill its lists from. */
export interface ComposerSources {
  /** Backlog item names (the Prioritizer's backlog, then backlog stories), for dot voting and polls. */
  backlog: string[];
  /** The current retro board's cards, most voted first. */
  retro: string[];
  /** Backlog items value poker can save a value to. */
  items: { id: string; name: string }[];
}

/**
 * The kit's results Quick Vote runs (never allocation rounds). A rank round
 * is Quick Vote's own: the Management Kit runs rank rounds too, under its
 * own id, and never through this page. So is a pair round (its 2×2 and XY
 * plot, and pin on a picture): Kano runs Kano's under its own id.
 */
export type QuickVoteKitResult =
  | VoteRoundResult
  | ChoiceRoundResult
  | (RankRoundResult & { tool: "quick-vote" })
  | NumberRoundResult
  | (PairRoundResult & { tool: "quick-vote" });

/** A saved result as the kit's own, for its views and Markdown. Checked by the compiler. */
export function asKitResult(r: StoredRoundResult): QuickVoteKitResult {
  return r;
}

/** A kit result as stored. Checked by the compiler: the shapes must fit both ways. */
export function asStoredResult(r: QuickVoteKitResult): StoredRoundResult {
  return r;
}

/** The tool id hand-offs name as their source. */
export const QUICK_VOTE_TOOL = "quick-vote";

/**
 * A round the kit handed to `onSave`, filed as a saved result: totals only,
 * the format read from the sheet id (or `fallback`, the format on screen),
 * value poker's backlog item from it too. Null for a result that isn't a
 * Quick Vote round the page can keep (another tool's, Kano's).
 */
export function savedFromRound(
  result: RoundResult,
  fallback: PresetId,
  now: Date = new Date()
): SavedResult | null {
  const stored = normalizeRoundResult(result);
  if (!stored) return null;
  const sheetId = "questionnaireId" in stored ? stored.questionnaireId : stored.sheetId;
  const fromId = readSheetId(sheetId);
  const kind = resultKind(stored);
  const named =
    fromId.presetId && presetById(fromId.presetId)?.kind === kind ? fromId.presetId : null;
  const presetId: PresetId =
    named ??
    (isPresetId(fallback) && presetById(fallback)?.kind === kind ? fallback : presetForKind(kind));
  const saved: SavedResult = {
    id: `qvr-${nanoid(10)}`,
    presetId,
    savedAt: now.toISOString(),
    result: stored,
  };
  if (presetId === "value-poker" && fromId.backlogItemId)
    saved.backlogItemId = fromId.backlogItemId;
  return saved;
}

/**
 * A short headline for a result, as a sentence: "Average 3.4 of 5", "Most
 * picked: Cafe (4)". A fist of five with anyone under 3 leads with its
 * blocks and votes under 3: "1 block · 2 full support · average 3.3 of 5",
 * and a confidence vote with its votes under 3;
 * gradients of agreement with anyone below "I can live with it" with its
 * blocks and those votes: "1 block · most picked: Fully in favour (2)".
 */
export function resultHeadline(saved: SavedResult): string {
  const r = saved.result;
  switch (resultKind(r)) {
    case "scale": {
      const s = r as StoredScaleResult;
      const mean = scaleMean(s);
      const top = s.scale.points[s.scale.points.length - 1]?.value;
      if (mean === null) return "Too few answers to show";
      const average = `${Math.round(mean * 10) / 10} of ${top}`;
      const d = s.questions[0]?.distribution ?? [];
      const block = blockLine(saved.presetId, s.scale.points, d);
      return block ? `${block} · average ${average}` : `Average ${average}`;
    }
    case "choice": {
      const c = r as StoredChoiceResult;
      const { texts, total } = choiceLeaders(c);
      if (texts.length === 0) return "Nothing picked";
      const block = consentBlockLine(
        saved.presetId,
        c.options.map((o) => o.total)
      );
      const top =
        texts.length === 1
          ? `most picked: ${texts[0]} (${total})`
          : `tied: ${texts.join(", ")} (${total} each)`;
      return block ? `${block} · ${top}` : `${top[0].toUpperCase()}${top.slice(1)}`;
    }
    case "rank": {
      const leaders = rankLeaders(r as StoredRankResult);
      return `${leaders.length === 1 ? "First" : "Tied first"}: ${listAnd(leaders)}`;
    }
    case "number": {
      const n = r as StoredNumberResult;
      return `Median ${withUnit(n.median, n.unit)}`;
    }
    case "pair": {
      const line = pairRoundLine(r as StoredPairResult);
      // The sentence without its full stop: the title adds its own.
      return line ? line.replace(/\.$/, "") : "Too few answers to show";
    }
  }
}

/**
 * The question, then its headline as a second sentence: "Do we go ahead
 * with this? Most picked: Thumbs up (4)". A question without its own end
 * mark gets a full stop, never "this?: top:".
 */
export function resultTitle(saved: SavedResult): string {
  const q = saved.result.title.trim();
  return `${q}${/[?.!:]$/.test(q) ? "" : "."} ${resultHeadline(saved)}`;
}

/**
 * Formats whose answers are the options themselves, so a decision can weigh
 * them. Every other format asks how people feel about one question: "Fully
 * in favour" and "I block this" are answers to it, not things to choose
 * between.
 */
const WEIGHS_OPTIONS: ReadonlySet<PresetId> = new Set<PresetId>(["poll", "dots", "ranking"]);

/** Every answer given and how many gave it, "In favour (2); I block this (1)"; null when there is nothing to list. */
function answerTally(r: StoredRoundResult): string | null {
  const kind = resultKind(r);
  let answers: { text: string; n: number }[] = [];
  if (kind === "choice") {
    answers = (r as StoredChoiceResult).options.map((o) => ({ text: o.text, n: o.total }));
  } else if (kind === "scale") {
    const s = r as StoredScaleResult;
    const d = s.questions[0]?.distribution ?? [];
    answers = s.scale.points.map((p, i) => ({ text: p.label, n: d[i] ?? 0 }));
  }
  const given = answers.filter((a) => a.n > 0);
  return given.length > 0 ? given.map((a) => `${a.text} (${a.n})`).join("; ") : null;
}

/** People who blocked, in the two formats that let them: a fist in fist of five, the last gradient of agreement. */
function blockCount(saved: SavedResult): number {
  const r = saved.result;
  if (saved.presetId === "fist-of-five" && resultKind(r) === "scale") {
    const s = r as StoredScaleResult;
    const fist = s.scale.points.findIndex((p) => p.value === 0);
    return s.questions[0]?.distribution?.[fist] ?? 0;
  }
  if (saved.presetId === "consent" && resultKind(r) === "choice") {
    const { options } = r as StoredChoiceResult;
    return options[options.length - 1]?.total ?? 0;
  }
  return 0;
}

/**
 * The options a round weighed, best first, and what it recommends: the one
 * leader, with its count when a poll's leader has no majority. Nothing is
 * recommended on a tie.
 */
function weighedOptions(saved: SavedResult): HandoffSource["decision"] {
  const r = saved.result;
  if (!WEIGHS_OPTIONS.has(saved.presetId)) return undefined;
  if (resultKind(r) === "rank") {
    const k = r as StoredRankResult;
    const first = rankLeaders(k);
    return {
      options: k.options
        .slice()
        .sort((a, b) => b.points - a.points)
        .map((o) => o.text),
      ...(first.length === 1 && first[0] ? { recommendation: first[0] } : {}),
    };
  }
  if (resultKind(r) !== "choice") return undefined;
  const c = r as StoredChoiceResult;
  const { texts, total } = choiceLeaders(c);
  const short = c.mode !== "dots" && total * 2 <= c.ballots;
  return {
    options: c.options
      .slice()
      .sort((a, b) => b.total - a.total)
      .map((o) => o.text),
    ...(texts.length === 1 && texts[0]
      ? {
          recommendation: short
            ? `${texts[0]} (${total} of ${c.ballots} people, no majority)`
            : texts[0],
        }
      : {}),
  };
}

/**
 * What "Send to" hands over: the question with its headline as the title,
 * the summary as the description. A poll, dot vote or ranking adds its
 * options in order and its leader as the recommendation, for a decision
 * record. Any other round adds every answer's count instead, and says when
 * someone blocked: a proposal that was blocked isn't agreed, whatever most
 * people picked. A grid round sends no options: an order of its items means
 * nothing when one of its scales is a cost.
 */
export function resultHandoff(saved: SavedResult): HandoffSource {
  const decision = weighedOptions(saved);
  const tally = decision ? null : answerTally(saved.result);
  const blocks = blockCount(saved);
  return {
    title: resultTitle(saved),
    description: [
      `${presetById(saved.presetId)?.name ?? "Quick Vote"}. ${resultSummary(saved)}`,
      ...(tally ? [`All answers: ${tally}.`] : []),
      ...(blocks > 0
        ? [
            `Not agreed: ${blocks === 1 ? "1 person" : `${blocks} people`} blocked it. Change the proposal and ask again.`,
          ]
        : []),
    ].join(" "),
    tone: "question",
    sourceRef: { tool: "quick-vote", id: saved.id },
    ...(decision ? { decision } : {}),
  };
}

/**
 * A grid round as Markdown: the kit's grid tables, and the picture it was
 * pinned on. Its items' headings go a level down, under the round's own.
 */
function gridMarkdown(r: StoredPairResult): string {
  const layout = gridLayoutOf(r);
  const picture = layout === "picture" ? pinnedOnLine(readSheetId(r.sheetId).backdrop) : null;
  return pairGridMarkdown(r, layout, picture ? { picture } : {}).replace(/^## /gm, "### ");
}

/** A saved result as Markdown: the kit's table under a heading of its own, plus what was added. */
export function savedResultMarkdown(saved: SavedResult): string {
  const kit = asKitResult(saved.result);
  const body =
    "kind" in kit
      ? kit.kind === "choice"
        ? choiceRoundMarkdown(kit)
        : kit.kind === "rank"
          ? rankRoundMarkdown(kit)
          : kit.kind === "pair"
            ? gridMarkdown(saved.result as StoredPairResult)
            : numberRoundMarkdown(kit)
      : voteRoundMarkdown(kit);
  // The kit's "# title" becomes a section under the page's own heading.
  const lines = [
    body.replace(/^# /, `## ${presetById(saved.presetId)?.name ?? "Quick Vote"}: `).trimEnd(),
  ];
  const r = saved.result;
  if (resultKind(r) === "number" && saved.realAnswer !== undefined) {
    lines.push("", `Real answer: ${withUnit(saved.realAnswer, (r as StoredNumberResult).unit)}.`);
  }
  if (saved.valueSaved !== undefined) {
    lines.push("", `Business value saved to the backlog item: ${saved.valueSaved}.`);
  }
  return lines.join("\n");
}

// ── Lists from the workspace ─────────────────────────────────────────

/**
 * What the form can fill a list from: the backlog (the Prioritizer's items,
 * then stories not yet in a sprint), the current retro board's cards (not
 * its actions, nor cards grouped under another), and the items value poker
 * can save a value to. Example rows never count.
 */
export function composerSources(
  backlogItems: readonly BacklogItem[] | undefined,
  stories: readonly Story[] | undefined,
  boards: readonly RetroBoard[] | undefined
): ComposerSources {
  const items = (backlogItems ?? [])
    .filter((x) => !isExampleId(x.id) && x.name.trim())
    .map((x) => ({ id: x.id, name: x.name.trim() }));
  const backlogStories = (stories ?? [])
    .filter((s) => !isExampleId(s.id) && !s.sprintId && s.status !== "done" && s.title.trim())
    .map((s) => s.title.trim());
  const board = (boards ?? []).find((b) => b.id === RETRO_CURRENT_ID);
  const retro = (board?.cards ?? [])
    .filter((c) => !isExampleId(c.id) && !c.isActionItem && c.groupedWith === null && c.text.trim())
    .sort((a, b) => b.votes - a.votes)
    .map((c) => c.text.trim());
  const unique = (list: string[]) => {
    const seen = new Set<string>();
    return list.filter((t) => {
      const k = t.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  return {
    backlog: unique([...items.map((x) => x.name), ...backlogStories]),
    retro: unique(retro),
    items,
  };
}

// ── Counting hands for a choice round ────────────────────────────────

/** Typed counts: option id → the box's text; and the people box (multi and dots). */
export interface HandCounts {
  counts: Record<string, string>;
  people: string;
}

export type HandCountField = "counts" | "people";

const whole = (raw: string | undefined): number | undefined => {
  const t = (raw ?? "").trim();
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
};

/**
 * Hand counts for a choice round, checked as the room's reveal checks a
 * host's totals: whole numbers, at least `minN` people, and totals some set
 * of real answers could give (a single pick each adds up to the people;
 * several or dots stay between the people and their limit).
 */
export function validateHandCounts(
  sheet: ChoiceSheet,
  typed: HandCounts,
  minN: number
): Validation<{ totals: number[]; ballots: number }, HandCountField> {
  const totals: number[] = [];
  for (const o of sheet.options) {
    const n = whole(typed.counts[o.id]);
    if (n === undefined) {
      return { ok: false, errors: { counts: `Give a count for “${o.text}”, 0 if nobody.` } };
    }
    if (Number.isNaN(n)) {
      return { ok: false, errors: { counts: `“${o.text}” needs a whole number from 0.` } };
    }
    totals.push(n);
  }
  const sum = totals.reduce((a, b) => a + b, 0);
  const perOption = sheet.mode === "dots" ? sheet.limit : 1;
  let ballots = sum;
  if (sheet.mode !== "single") {
    const p = whole(typed.people);
    if (p === undefined) {
      return { ok: false, errors: { people: "Say how many people answered." } };
    }
    if (Number.isNaN(p)) return { ok: false, errors: { people: "People needs a whole number." } };
    ballots = p;
  }
  if (ballots < minN) {
    return {
      ok: false,
      errors: {
        [sheet.mode === "single" ? "counts" : "people"]:
          `Totals show from ${minN} people, so nobody's answer stands out.`,
      } as Partial<Record<HandCountField, string>>,
    };
  }
  if (totals.some((t) => t > ballots * perOption)) {
    return { ok: false, errors: { counts: "An option has more than everyone could give it." } };
  }
  if (sheet.mode !== "single" && (sum < ballots || sum > ballots * sheet.limit)) {
    return {
      ok: false,
      errors: {
        counts:
          sheet.mode === "dots"
            ? `${ballots} people with ${sheet.limit} dots each give between ${ballots} and ${ballots * sheet.limit} dots in all; these add up to ${sum}.`
            : `${ballots} people picking 1 to ${sheet.limit} each give between ${ballots} and ${ballots * sheet.limit} picks; these add up to ${sum}.`,
      },
    };
  }
  return { ok: true, values: { totals, ballots } };
}

/** Checked hand counts as the kit's choice result (counted by hand: no spread). */
export function handCountResult(
  sheet: ChoiceSheet,
  values: { totals: number[]; ballots: number },
  minN: number,
  now: Date = new Date()
): ChoiceRoundResult | null {
  return toChoiceResult(
    sheet,
    values.totals.map((total) => ({ total, backers: null })),
    {
      tool: "quick-vote",
      roundId: nanoid(12),
      closedAt: now.toISOString(),
      minN,
      ballots: values.ballots,
      source: "facilitator",
    }
  );
}
