/**
 * A Quick Vote round being set up (the "draft"), and the one check that
 * turns it into a round the vote kit can run.
 *
 * The draft is what the page's form edits and what Amr's `start_round`
 * writes: the format, the question and the text typed for options, labels
 * or a range. `validateRoundDraft` checks it against the kit's own caps
 * (VOTE_LIMITS) and gives either a `RoundSetup` or one plain message per
 * field, never a silent default: a blank question, one option, a range
 * the wrong way round are errors.
 *
 * A 2×2 and XY plot (`xy`) and a pin on a picture (`pin`) are the kit's
 * pair rounds: the same answers for a question across and a question up,
 * asked about each item, so each person's answer is one spot on a grid.
 *
 * Pure and server-safe (Amr's actions import it): the kit's protocol limits
 * only, no React, no store.
 */

import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import type { Validation } from "@/lib/utils/form";
import { DEFAULT_BACKDROP, isPinBackdrop, type PinBackdrop } from "./backdrop-ids";
import {
  QUICK_VOTE_MODES,
  feelingCore,
  feelingsOptions,
  presetById,
  type PresetId,
  type PresetOption,
  type PresetPoint,
  type QuickVoteMode,
  type QuickVotePreset,
} from "./presets";

/** The kit's minimum answers before a round shows its totals. */
export const DEFAULT_MIN_N = VOTE_LIMITS.minNFloor;

export const QUESTION_MAX = VOTE_LIMITS.maxTitleChars;
export const OPTION_MAX = VOTE_LIMITS.maxOptionChars;
export const LABEL_MAX = VOTE_LIMITS.maxPointLabelChars;
export const UNIT_MAX = VOTE_LIMITS.maxNumberUnitChars;
/** The most characters an options or labels box keeps (12 options of 120, with line breaks). */
export const LIST_TEXT_MAX = 2_000;
/** A 2×2 or XY plot's question across or up. */
export const AXIS_MAX = VOTE_LIMITS.maxPairPromptChars;
/** An item placed on a grid (or a question pinned on a picture). */
export const ITEM_MAX = VOTE_LIMITS.maxQuestionChars;
/** The most characters the items box keeps (12 items of 200, with line breaks). */
export const ITEMS_TEXT_MAX = 2_600;
/** The id a backlog item may have to be carried on a round. */
const ITEM_ID_MAX = 64;

export interface RoundDraft {
  presetId: PresetId;
  /** The saved format this draft started from, if any (for the picker). */
  customId: string | null;
  question: string;
  /** Poll, ranking, dot voting: the options, one per line. */
  optionsText: string;
  /** Custom scale: the labels, lowest first, one per line. */
  labelsText: string;
  /** Poll: one option or several. Dot voting is always "dots". */
  mode: QuickVoteMode;
  /** Poll with several: the most picks. Dot voting: the dots each. As typed. */
  limit: string;
  /** Guess the number: the range and unit, as typed. */
  min: string;
  max: string;
  decimals: 0 | 1 | 2;
  unit: string;
  /** Value poker: the backlog item it values (optional: a round can value anything). */
  backlogItemId: string | null;
  /** Feelings wheel: null for the core feelings, else the core whose finer words to ask. */
  feelingsCore: string | null;
  /** 2×2 and XY plot: the question across, as typed. */
  acrossText: string;
  /** 2×2 and XY plot: the question up, as typed. */
  upText: string;
  /** 2×2 and XY plot: the answers on each scale, lowest first, one per line. */
  pointsText: string;
  /** 2×2 and XY plot: the items to place; pin: the questions to pin. One per line. */
  itemsText: string;
  /** Pin: the picture (a drawing's id, or "own"); "" for every other format. */
  backdrop: PinBackdrop | "";
}

/** The fields a draft's check can fail on. */
export type DraftField =
  | "question"
  | "options"
  | "labels"
  | "limit"
  | "min"
  | "max"
  | "unit"
  | "axes"
  | "points"
  | "items";

/** A checked round, ready for ./sheets.ts. */
export type RoundSetup =
  | {
      kind: "scale";
      presetId: PresetId;
      title: string;
      points: PresetPoint[];
      minN: number;
    }
  | {
      kind: "choice";
      presetId: PresetId;
      title: string;
      mode: QuickVoteMode;
      /** single: 1. multi: the most picks. dots: the dots each. */
      limit: number;
      options: PresetOption[];
      minN: number;
      /** Value poker: the item being valued. */
      backlogItemId: string | null;
    }
  | {
      kind: "rank";
      presetId: PresetId;
      title: string;
      options: PresetOption[];
      minN: number;
    }
  | {
      kind: "number";
      presetId: PresetId;
      title: string;
      min: number;
      max: number;
      decimals: 0 | 1 | 2;
      unit: string;
      minN: number;
    }
  | {
      kind: "pair";
      presetId: PresetId;
      title: string;
      /** The question across (`first`) and up (`second`). */
      prompts: { first: string; second: string };
      /** The answers on each scale, lowest first. */
      answers: string[];
      /** The items placed (pin: the questions pinned), in order. */
      items: string[];
      minN: number;
      /** Pin: the picture. */
      backdrop?: PinBackdrop;
    };

// ── Text ─────────────────────────────────────────────────────────────

const HIDDEN = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g;

/** One line of plain text: hidden characters gone, spaces collapsed, cut to `max`. */
export function cleanLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const flat = raw.replace(/\s+/g, " ").replace(HIDDEN, "").trim();
  return Array.from(flat).slice(0, max).join("").trim();
}

/** Text from a store or a form, kept as typed (line breaks too), capped, or "". */
export function keepText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(HIDDEN, (c) => (c === "\n" ? c : ""))
    .slice(0, max);
}

/**
 * The items in a pasted list, one per line: bullets ("- ", "* ", "• ") and
 * numbering ("1.", "2)") dropped, blank lines skipped, each line cleaned.
 * Lines longer than `max` are cut, never split.
 */
export function parseLines(text: string, max: number): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]+|\d{1,3}[.)])\s+/, ""))
    .map((line) => cleanLine(line, max))
    .filter((line) => line.length > 0);
}

/**
 * Whether a typed number has a comma that isn't a thousands separator
 * ("2,5", "14,5"): a decimal comma, refused rather than read as 25 or 145.
 * "1,500" and "12,000.5" are thousands, and fine.
 */
export function hasDecimalComma(raw: string): boolean {
  const t = raw.trim();
  return t.includes(",") && !/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(t);
}

/** A number typed in a box: undefined when blank, NaN when it isn't one (a decimal comma too). */
export function typedNumber(raw: string): number | undefined {
  const t = raw.trim();
  if (t === "") return undefined;
  if (hasDecimalComma(t)) return NaN;
  return Number(t.replace(/,/g, ""));
}

function hasDecimals(v: number, decimals: number): boolean {
  const scaled = v * 10 ** decimals;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

// ── Drafts ───────────────────────────────────────────────────────────

/** The format a new page starts on, before anything is set up. */
export const DEFAULT_PRESET_ID: PresetId = "fist-of-five";

/** A fresh draft for a format: its question, answers and range. */
export function draftFromPreset(preset: QuickVotePreset): RoundDraft {
  return {
    presetId: preset.id,
    customId: null,
    question: preset.question,
    optionsText: "",
    labelsText:
      preset.editable === "labels" ? (preset.points ?? []).map((p) => p.label).join("\n") : "",
    mode: preset.mode ?? "single",
    limit: preset.limit !== undefined ? String(preset.limit) : preset.mode === "multi" ? "2" : "",
    min: preset.range ? String(preset.range.min) : "",
    max: preset.range ? String(preset.range.max) : "",
    decimals: preset.range?.decimals ?? 0,
    unit: preset.range?.unit ?? "",
    backlogItemId: null,
    feelingsCore: null,
    acrossText: preset.editable === "axes" ? (preset.grid?.across ?? "") : "",
    upText: preset.editable === "axes" ? (preset.grid?.up ?? "") : "",
    pointsText: preset.editable === "axes" ? (preset.grid?.points ?? []).join("\n") : "",
    itemsText: (preset.grid?.items ?? []).join("\n"),
    backdrop: preset.editable === "picture" ? DEFAULT_BACKDROP : "",
  };
}

const EDITABLE_FIELDS = [
  "question",
  "optionsText",
  "labelsText",
  "mode",
  "limit",
  "min",
  "max",
  "decimals",
  "unit",
  "backlogItemId",
  "feelingsCore",
  "acrossText",
  "upText",
  "pointsText",
  "itemsText",
  "backdrop",
] as const satisfies readonly (keyof RoundDraft)[];

/**
 * Whether the host changed `draft` from `base`, the draft its format (or
 * saved format) starts with: then replacing it loses typing, so it gets
 * Undo. Spaces at the ends don't count.
 */
export function draftEdited(draft: RoundDraft, base: RoundDraft): boolean {
  const same = (v: unknown) => (typeof v === "string" ? v.trim() : v);
  return EDITABLE_FIELDS.some((k) => same(draft[k]) !== same(base[k]));
}

/** A draft read back from storage or an agent, or null when it can't be one. */
export function normalizeDraft(raw: unknown): RoundDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const preset = presetById(r.presetId);
  if (!preset) return null;
  const base = draftFromPreset(preset);
  const mode =
    typeof r.mode === "string" && (QUICK_VOTE_MODES as readonly string[]).includes(r.mode)
      ? (r.mode as QuickVoteMode)
      : base.mode;
  const decimals = r.decimals === 1 || r.decimals === 2 ? r.decimals : 0;
  const item =
    typeof r.backlogItemId === "string" && r.backlogItemId.length <= ITEM_ID_MAX
      ? r.backlogItemId
      : null;
  // Fields a draft stored before the grid formats came lack: the format's own.
  const kept = (v: unknown, max: number, fallback: string) =>
    typeof v === "string" ? keepText(v, max) : fallback;
  const axes = preset.editable === "axes";
  return {
    presetId: preset.id,
    customId: typeof r.customId === "string" && r.customId.length <= 80 ? r.customId : null,
    question: keepText(r.question, QUESTION_MAX * 2),
    optionsText: keepText(r.optionsText, LIST_TEXT_MAX),
    labelsText: keepText(r.labelsText, LIST_TEXT_MAX),
    // Dot voting is always dots; a poll is never.
    mode: preset.id === "dots" ? "dots" : mode === "dots" ? base.mode : mode,
    limit: keepText(r.limit, 12),
    min: keepText(r.min, 24),
    max: keepText(r.max, 24),
    decimals,
    unit: keepText(r.unit, UNIT_MAX * 2),
    backlogItemId: preset.id === "value-poker" ? item : null,
    feelingsCore:
      preset.id === "feelings" && typeof r.feelingsCore === "string"
        ? (feelingCore(r.feelingsCore)?.core ?? null)
        : null,
    acrossText: axes ? kept(r.acrossText, AXIS_MAX * 2, base.acrossText) : "",
    upText: axes ? kept(r.upText, AXIS_MAX * 2, base.upText) : "",
    pointsText: axes ? kept(r.pointsText, LIST_TEXT_MAX, base.pointsText) : "",
    itemsText: preset.grid ? kept(r.itemsText, ITEMS_TEXT_MAX, base.itemsText) : "",
    backdrop:
      preset.editable === "picture" ? (isPinBackdrop(r.backdrop) ? r.backdrop : base.backdrop) : "",
  };
}

/**
 * The round set up now, as the page shows it: the stored draft, or a fresh
 * fist of five when none is stored (so Amr and the page agree).
 */
export function currentDraft(raw: unknown): RoundDraft {
  return normalizeDraft(raw) ?? draftFromPreset(presetById(DEFAULT_PRESET_ID) as QuickVotePreset);
}

/** The options a draft's round offers: its own list, or the format's. */
export function draftOptions(draft: RoundDraft, preset: QuickVotePreset): PresetOption[] {
  if (preset.id === "feelings") return feelingsOptions(draft.feelingsCore);
  if (preset.editable === "options") {
    return parseLines(draft.optionsText, OPTION_MAX).map((text) => ({ text }));
  }
  return (preset.options ?? []).map((o) => ({ ...o }));
}

/** The answers a draft's scale offers: the custom labels, or the format's scale. */
export function draftPoints(draft: RoundDraft, preset: QuickVotePreset): PresetPoint[] {
  if (preset.editable === "labels") {
    return parseLines(draft.labelsText, LABEL_MAX).map((label, i) => ({ value: i + 1, label }));
  }
  return (preset.points ?? []).map((p) => ({ ...p }));
}

/** The items a grid format's draft places (pin: the questions it pins), one per line. */
export function draftItems(draft: RoundDraft): string[] {
  return parseLines(draft.itemsText, ITEM_MAX);
}

/** The answers on each scale of a grid format's draft: the typed ones, or the picture's steps. */
export function draftGridPoints(draft: RoundDraft, preset: QuickVotePreset): string[] {
  if (preset.editable === "axes") return parseLines(draft.pointsText, LABEL_MAX);
  return [...(preset.grid?.points ?? [])];
}

/** Answers needed before the format's results show. */
export function presetMinN(preset: QuickVotePreset): number {
  return preset.minN ?? DEFAULT_MIN_N;
}

function duplicate(texts: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const t of texts) {
    const k = t.toLowerCase();
    if (seen.has(k)) return t;
    seen.add(k);
  }
  return null;
}

/**
 * Check a draft. On success the round as the kit's checks will take it:
 * the question and every answer on one line within the caps, 2 to 12
 * options (10 to rank), 2 to 11 scale labels, a range low to high with no
 * more decimals than allowed.
 */
export function validateRoundDraft(draft: RoundDraft): Validation<RoundSetup, DraftField> {
  const preset = presetById(draft.presetId);
  const errors: Partial<Record<DraftField, string>> = {};
  if (!preset) return { ok: false, errors: { question: "Pick a format first." } };
  const title = cleanLine(draft.question, QUESTION_MAX);
  if (!title) errors.question = "Type the question people answer.";
  const minN = presetMinN(preset);

  if (preset.kind === "pair") return checkGrid(draft, preset, title, minN, errors);

  if (preset.kind === "scale") {
    const pts = draftPoints(draft, preset);
    if (preset.editable === "labels") {
      if (pts.length < VOTE_LIMITS.minPoints) {
        errors.labels = `Give at least ${VOTE_LIMITS.minPoints} answers, one per line, lowest first.`;
      } else if (pts.length > VOTE_LIMITS.maxPoints) {
        errors.labels = `A scale can have at most ${VOTE_LIMITS.maxPoints} answers.`;
      } else {
        const same = duplicate(pts.map((p) => p.label));
        if (same) errors.labels = `“${same}” is on the scale twice.`;
      }
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, values: { kind: "scale", presetId: preset.id, title, points: pts, minN } };
  }

  if (preset.kind === "number") {
    const min = typedNumber(draft.min);
    const max = typedNumber(draft.max);
    const decimals = draft.decimals;
    const lim = VOTE_LIMITS.maxNumberAbs;
    const check = (v: number | undefined, label: string, raw: string): string | null => {
      if (v === undefined) return `Give the ${label} answer people can give.`;
      if (hasDecimalComma(raw)) return `Use a point for decimals in the ${label} answer, like 2.5.`;
      if (!Number.isFinite(v) || Math.abs(v) > lim) {
        return `The ${label} answer needs to be a number from −${lim.toLocaleString("en-US")} to ${lim.toLocaleString("en-US")}.`;
      }
      if (!hasDecimals(v, decimals)) {
        return decimals === 0
          ? `The ${label} answer needs to be a whole number, or allow decimals.`
          : `The ${label} answer can have at most ${decimals} decimal places.`;
      }
      return null;
    };
    const minProblem = check(min, "lowest", draft.min);
    const maxProblem = check(max, "highest", draft.max);
    if (minProblem) errors.min = minProblem;
    if (maxProblem) errors.max = maxProblem;
    if (!minProblem && !maxProblem && min !== undefined && max !== undefined) {
      if (min >= max) errors.max = "The highest answer needs to be above the lowest.";
      else if (Math.round((max - min) * 10 ** decimals) > VOTE_LIMITS.maxNumberSteps) {
        errors.max =
          "The range is too wide for its decimal places. Narrow it, or use fewer decimals.";
      }
    }
    const unit = cleanLine(draft.unit, 64);
    if (unit.length > UNIT_MAX) {
      errors.unit = `Keep the unit to ${UNIT_MAX} characters, like % or days.`;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    const scale = 10 ** decimals;
    return {
      ok: true,
      values: {
        kind: "number",
        presetId: preset.id,
        title,
        min: Math.round((min as number) * scale) / scale,
        max: Math.round((max as number) * scale) / scale,
        decimals,
        unit,
        minN,
      },
    };
  }

  // Choice and rank rounds.
  const options = draftOptions(draft, preset);
  const most = preset.kind === "rank" ? VOTE_LIMITS.maxRankOptions : VOTE_LIMITS.maxChoiceOptions;
  if (options.length < 2) {
    errors.options =
      preset.editable === "options"
        ? "Give at least 2 options, one per line."
        : "This format needs at least 2 options.";
  } else if (options.length > most) {
    errors.options = `A live round takes at most ${most} options: you have ${options.length}.`;
  } else {
    const same = duplicate(options.map((o) => o.text));
    if (same) errors.options = `“${same}” is in the list twice.`;
  }

  if (preset.kind === "rank") {
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, values: { kind: "rank", presetId: preset.id, title, options, minN } };
  }

  const mode: QuickVoteMode =
    preset.id === "dots" ? "dots" : preset.editable === "options" ? draft.mode : "single";
  let limit = 1;
  if (mode !== "single") {
    const typed = typedNumber(draft.limit);
    const top = mode === "dots" ? VOTE_LIMITS.maxDots : Math.max(1, options.length);
    if (typed === undefined) {
      errors.limit =
        mode === "dots"
          ? "Say how many dots each person gets."
          : "Say how many options one person may pick.";
    } else if (!Number.isInteger(typed) || typed < 1 || typed > top) {
      errors.limit =
        mode === "dots"
          ? `Each person's dots need to be a whole number from 1 to ${top}.`
          : `The most picks need to be a whole number from 1 to ${top}.`;
    } else {
      limit = typed;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const item =
    preset.id === "value-poker" && draft.backlogItemId && draft.backlogItemId.length <= ITEM_ID_MAX
      ? draft.backlogItemId
      : null;
  return {
    ok: true,
    values: {
      kind: "choice",
      presetId: preset.id,
      title,
      mode,
      limit,
      options,
      minN,
      backlogItemId: item,
    },
  };
}

/**
 * Which of a 2×2 and XY plot's two question boxes its `axes` error is
 * about, so the form shows it there: the one left blank, or both (both
 * blank, or the same question twice).
 */
export function axesErrorOn(
  draft: Pick<RoundDraft, "acrossText" | "upText">
): "across" | "up" | "both" {
  const first = cleanLine(draft.acrossText, AXIS_MAX);
  const second = cleanLine(draft.upText, AXIS_MAX);
  if (!first && second) return "across";
  if (first && !second) return "up";
  return "both";
}

/**
 * A 2×2 and XY plot's or a picture's round: the two questions (a
 * picture's are its own, "Across" and "Up"), 2 to 5 answers on each scale
 * (a picture's are its five steps) and the items, each checked.
 */
function checkGrid(
  draft: RoundDraft,
  preset: QuickVotePreset,
  title: string,
  minN: number,
  errors: Partial<Record<DraftField, string>>
): Validation<RoundSetup, DraftField> {
  const grid = preset.grid;
  if (!grid) return { ok: false, errors: { ...errors, items: "This format has no grid." } };
  const picture = preset.editable === "picture";

  let prompts = { first: grid.across, second: grid.up };
  if (!picture) {
    const first = cleanLine(draft.acrossText, AXIS_MAX);
    const second = cleanLine(draft.upText, AXIS_MAX);
    if (!first && !second) errors.axes = "Type the two questions: one across, one up.";
    else if (!first) errors.axes = "Type the question across.";
    else if (!second) errors.axes = "Type the question up.";
    else if (first.toLowerCase() === second.toLowerCase()) {
      errors.axes = "Ask two different questions, one across and one up.";
    }
    prompts = { first, second };
  }

  const answers = draftGridPoints(draft, preset);
  if (!picture) {
    if (answers.length < VOTE_LIMITS.minPairPoints) {
      errors.points = `Give at least ${VOTE_LIMITS.minPairPoints} answers, one per line, lowest first.`;
    } else if (answers.length > VOTE_LIMITS.maxPairPoints) {
      errors.points = `Each scale can have at most ${VOTE_LIMITS.maxPairPoints} answers.`;
    } else {
      const same = duplicate(answers);
      if (same) errors.points = `“${same}” is on the scale twice.`;
    }
  }

  const items = draftItems(draft);
  const most = Math.min(grid.maxItems, VOTE_LIMITS.maxPairItems);
  if (items.length < 1) {
    errors.items = picture
      ? "Give at least 1 question to pin an answer to."
      : "Give at least 1 item to place, one per line.";
  } else if (items.length > most) {
    errors.items = picture
      ? `A round asks at most ${most} questions: you have ${items.length}.`
      : `A round places at most ${most} items: you have ${items.length}.`;
  } else {
    const same = duplicate(items);
    if (same) errors.items = `“${same}” is in the list twice.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      kind: "pair",
      presetId: preset.id,
      title,
      prompts,
      answers,
      items,
      minN,
      ...(picture
        ? { backdrop: isPinBackdrop(draft.backdrop) ? draft.backdrop : DEFAULT_BACKDROP }
        : {}),
    },
  };
}
