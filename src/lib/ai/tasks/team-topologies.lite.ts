/**
 * Team Types' AI tasks, the lite half pages import (no zod; the defs, with
 * their schemas, are `team-topologies.ts` and load on first AI use): the
 * caps, the review's input builder, both fallbacks and one ref per task.
 *
 *   team-topologies.load    a saved load check's summary: the assessment
 *                           engine's summary task, whose answer without AI
 *                           reads a higher score as more load (the engine's
 *                           own fallback reads the lowest score as the one
 *                           to work on, which is the lightest load here)
 *   team-topologies.review  the map → notes to look at, per team
 *
 * The review's input holds the map only: each team's name, type, purpose,
 * size, areas and latest load (date, overall, band, heaviest dimensions),
 * and how teams work together. Never who is on a team, notes, contact
 * lines, "What we offer", round names or anything from a room
 * (TEAM_TYPES_AI_SENDS says so).
 */

import { lazyAiTask } from "../task-ref";
import {
  ASSESSMENT_SUMMARY_MAX,
  summaryInputProblem,
  type AssessmentSummaryDimension,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { LOAD_TOO_MUCH_LABEL, TEAM_MODE_INFO } from "@/lib/team-topologies/labels";
import {
  latestLoad,
  linksInOrder,
  loadReading,
  overdueKind,
  ruleGaps,
  teamSize,
  topologyGaps,
  type GapKind,
  type RuleLink,
  type RuleTeam,
  type TeamMap,
} from "@/lib/team-topologies/model";
import {
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_TYPES,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  type OrgAreaComplexity,
  type OrgTeamType,
  type OrgTeamWatch,
  type TeamInteractionMode,
  type TeamInteractionStatus,
} from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

/* ── team-topologies.load ───────────────────────────────────────────── */

const SUM = ASSESSMENT_SUMMARY_MAX;
const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => String(round2(n));
const cut = (s: string, max: number) => cutText(s.trim(), max);

/**
 * The load check's summary without AI, where a higher score means more
 * load: one sentence on the heaviest and the lightest dimension with their
 * scores and bands (and the biggest change, when compared); a focus line
 * for up to 3 of the heaviest dimensions, from their band's small next step
 * and tool; and questions of our own. Throws on an input outside the
 * summary's caps, or one where nothing scores.
 */
export function teamTopologiesLoadFallback(i: AssessmentSummaryInput): AssessmentSummaryOutput {
  const problem = summaryInputProblem(i);
  if (problem) throw new Error(problem);
  const of = `of ${fmt(i.scale.max)}`;
  const scored = i.dimensions.map((d, at) => ({ d, at })).filter(({ d }) => d.score !== null);
  const desc = (d: AssessmentSummaryDimension) =>
    `${d.label} at ${fmt(d.score as number)} ${of}${d.band ? ` (${d.band})` : ""}`;
  const heavy = [...scored].sort(
    (a, b) => (b.d.score as number) - (a.d.score as number) || a.at - b.at
  );
  const light = [...scored].sort(
    (a, b) => (a.d.score as number) - (b.d.score as number) || a.at - b.at
  );
  const sentences: string[] = [];
  if (scored.length === 1) {
    sentences.push(`${desc(scored[0].d)} is the only area with enough answers to read.`);
  } else {
    sentences.push(
      `The heaviest load is in ${desc(heavy[0].d)}; the lightest is in ${desc(light[0].d)}.`
    );
  }
  const moved = scored
    .filter(({ d }) => typeof d.delta === "number" && round2(d.delta) !== 0)
    .sort(
      (a, b) => Math.abs(b.d.delta as number) - Math.abs(a.d.delta as number) || a.at - b.at
    )[0];
  if (moved && i.compare) {
    const delta = moved.d.delta as number;
    sentences.push(
      `The biggest change from the round before is in ${moved.d.label}: ${delta > 0 ? "up" : "down"} ${fmt(Math.abs(delta))}, so ${delta > 0 ? "more" : "less"} load.`
    );
  }
  const count = scored.length === 1 ? 1 : Math.min(SUM.focusOut, scored.length - 1);
  const heaviest = heavy.slice(0, count).map(({ d }) => d);
  const focus = heaviest.map((d) => ({
    dimensionId: d.id,
    text: cut(
      d.next ?? `Agree one small change that takes some load off ${d.label}.`,
      SUM.focusText
    ),
    ...(d.toolId ? { toolId: d.toolId } : {}),
  }));
  const questions = heaviest.map((d) =>
    cut(`What would take some of the load off ${d.label} next sprint?`, SUM.questionText)
  );
  if (questions.length < SUM.questionsOut && scored.length > 1) {
    questions.push(
      cut(`What keeps ${light[0].d.label} light, and could it help elsewhere?`, SUM.questionText)
    );
  }
  return {
    summary: cut(sentences.join(" "), SUM.summaryOut),
    focus,
    questions: questions.slice(0, SUM.questionsOut),
  };
}

export const teamTopologiesLoadTask = lazyAiTask<AssessmentSummaryInput, AssessmentSummaryOutput>(
  { id: "team-topologies.load", toolId: "team-topologies", fallback: teamTopologiesLoadFallback },
  () => import("./team-topologies").then((m) => m.teamTopologiesLoadTask)
);

/* ── team-topologies.review ─────────────────────────────────────────── */

/** The review's caps (the schema and the fallback both hold to them). */
export const TEAM_REVIEW_MAX = {
  teams: 20,
  name: 60,
  purpose: 160,
  areas: 6,
  area: 60,
  band: 40,
  high: 4,
  /** A dimension id. */
  dimension: 24,
  links: 60,
  notes: 10,
  noteText: 240,
} as const;

/** A team's ref in the review: "t1" … "t20" (the page maps them back). */
export const TEAM_REF_RE = /^t\d{1,2}$/;

export const REVIEW_NOTE_KINDS = ["load", "interaction", "type", "size", "areas", "other"] as const;
export type ReviewNoteKind = (typeof REVIEW_NOTE_KINDS)[number];

export interface TeamReviewTeam {
  ref: string;
  name: string;
  type?: OrgTeamType;
  purpose?: string;
  size?: number;
  areas: { name: string; complexity?: OrgAreaComplexity }[];
  /** Its latest load check: the overall score (1–5), the day, the band and the heaviest dimensions' ids. */
  load?: { overall: number; date: string; band: string; high: string[] };
}

export interface TeamReviewLink {
  from: string;
  to: string;
  mode: TeamInteractionMode;
  status: TeamInteractionStatus;
  until?: string;
  /** Past its end day. */
  overdue?: boolean;
}

export interface TeamReviewInput {
  teams: TeamReviewTeam[];
  links: TeamReviewLink[];
}

export interface TeamReviewNote {
  team: string;
  text: string;
  kind: ReviewNoteKind;
}

export interface TeamReviewOutput {
  notes: TeamReviewNote[];
}

/** Said when there is no team to review. */
export const REVIEW_NEEDS_A_TEAM = "Add a team first.";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const within = (v: unknown, max: number, required = true) =>
  v === undefined
    ? !required
    : typeof v === "string" && v.length <= max && (!required || v.trim().length > 0);
const oneOf = (list: readonly string[], v: unknown) => typeof v === "string" && list.includes(v);

/**
 * Why `i` is outside the review input's caps, in one sentence, or null. The
 * schema checks the same; the fallback runs this so it throws on an input
 * the schema would refuse.
 */
export function reviewInputProblem(i: unknown): string | null {
  if (!i || typeof i !== "object") return REVIEW_NEEDS_A_TEAM;
  const x = i as Partial<TeamReviewInput>;
  if (!Array.isArray(x.teams) || x.teams.length < 1) return REVIEW_NEEDS_A_TEAM;
  if (x.teams.length > TEAM_REVIEW_MAX.teams) {
    return `The review reads ${TEAM_REVIEW_MAX.teams} teams at most.`;
  }
  const refs = new Set<string>();
  for (const t of x.teams) {
    if (!t || typeof t.ref !== "string" || !TEAM_REF_RE.test(t.ref) || refs.has(t.ref)) {
      return "Each team needs its own ref.";
    }
    refs.add(t.ref);
    if (!within(t.name, TEAM_REVIEW_MAX.name)) return "Each team needs a name.";
    if (t.type !== undefined && !oneOf(ORG_TEAM_TYPES, t.type)) return "A team's type is unknown.";
    if (!within(t.purpose, TEAM_REVIEW_MAX.purpose, false)) return "A team's purpose is too long.";
    if (
      t.size !== undefined &&
      !(Number.isInteger(t.size) && (t.size as number) >= 1 && (t.size as number) <= 99)
    ) {
      return "A team's size is off.";
    }
    if (!Array.isArray(t.areas) || t.areas.length > TEAM_REVIEW_MAX.areas) {
      return `A team sends ${TEAM_REVIEW_MAX.areas} areas at most.`;
    }
    for (const a of t.areas) {
      if (!a || !within(a.name, TEAM_REVIEW_MAX.area)) return "Each area needs a name.";
      if (a.complexity !== undefined && !oneOf(ORG_AREA_COMPLEXITY, a.complexity)) {
        return "An area's complexity is unknown.";
      }
    }
    if (t.load !== undefined) {
      const l = t.load;
      if (
        !l ||
        typeof l.overall !== "number" ||
        !(l.overall >= 1 && l.overall <= 5) ||
        typeof l.date !== "string" ||
        !DAY_RE.test(l.date) ||
        !within(l.band, TEAM_REVIEW_MAX.band) ||
        !Array.isArray(l.high) ||
        l.high.length > TEAM_REVIEW_MAX.high ||
        !l.high.every((h) => within(h, TEAM_REVIEW_MAX.dimension))
      ) {
        return "A team's load is malformed.";
      }
    }
  }
  if (!Array.isArray(x.links) || x.links.length > TEAM_REVIEW_MAX.links) {
    return `The review reads ${TEAM_REVIEW_MAX.links} links at most.`;
  }
  for (const l of x.links) {
    if (!l || !refs.has(l.from) || !refs.has(l.to) || l.from === l.to) {
      return "A link names a team that isn't sent.";
    }
    if (!oneOf(TEAM_INTERACTION_MODES, l.mode) || !oneOf(TEAM_INTERACTION_STATUSES, l.status)) {
      return "A link's mode or status is unknown.";
    }
    if (l.until !== undefined && (typeof l.until !== "string" || !DAY_RE.test(l.until))) {
      return "A link's end day is malformed.";
    }
    if (l.overdue !== undefined && typeof l.overdue !== "boolean") return "A link is malformed.";
  }
  return null;
}

const NOTE_KIND: Readonly<Record<GapKind, ReviewNoteKind>> = {
  type: "type",
  areas: "areas",
  size: "size",
  load: "load",
  interaction: "interaction",
};

/**
 * The review without AI: the same rules "What to look at" lists, read from
 * the input alone (a team's load reads "Too much" from its band), as notes
 * on the team each is about, at most 10, in the rules' order. Throws on an
 * input outside the caps.
 */
export function teamTopologiesReviewFallback(i: TeamReviewInput): TeamReviewOutput {
  const problem = reviewInputProblem(i);
  if (problem) throw new Error(problem);
  const teams: RuleTeam[] = i.teams.map((t) => ({
    id: t.ref,
    name: t.name,
    ...(t.type ? { type: t.type } : {}),
    size: t.size ?? null,
    areas: t.areas,
    tooMuch:
      t.load && t.load.band === LOAD_TOO_MUCH_LABEL
        ? { score: t.load.overall, band: t.load.band }
        : null,
  }));
  const links: RuleLink[] = i.links.map((l, n) => ({
    id: `l${n + 1}`,
    from: l.from,
    to: l.to,
    mode: l.mode,
    status: l.status,
    ...(l.until ? { until: l.until } : {}),
    overdue: l.overdue
      ? "past"
      : l.status === "active" && TEAM_MODE_INFO[l.mode].ends && !l.until
        ? "no-end"
        : null,
  }));
  const notes = ruleGaps(teams, links)
    .filter((g): g is typeof g & { teamId: string } => g.teamId !== null)
    .slice(0, TEAM_REVIEW_MAX.notes)
    .map((g) => ({
      team: g.teamId,
      text: cutText(g.text, TEAM_REVIEW_MAX.noteText),
      kind: NOTE_KIND[g.kind],
    }));
  return { notes };
}

export const teamTopologiesReviewTask = lazyAiTask<TeamReviewInput, TeamReviewOutput>(
  {
    id: "team-topologies.review",
    toolId: "team-topologies",
    fallback: teamTopologiesReviewFallback,
  },
  () => import("./team-topologies").then((m) => m.teamTopologiesReviewTask)
);

/** A team's purpose for the review: at most TEAM_REVIEW_MAX.purpose, cut with "…". */
function purposeFor(text: string | undefined): string | undefined {
  const t = text?.replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  return t.length <= TEAM_REVIEW_MAX.purpose
    ? t
    : `${cutText(t, TEAM_REVIEW_MAX.purpose - 1).trimEnd()}…`;
}

/** The review's input, and how to map its refs back to the map's teams. */
export interface TeamReviewRequest {
  input: TeamReviewInput;
  /** Ref → the team's id. */
  refs: Record<string, string>;
  /** More teams are on the map than the review reads ("Amr reads 20 teams at a time"). */
  more: boolean;
}

/**
 * The review's input from the map: the 20 teams with the most to look at
 * (ties in map order), each with its name, type, purpose (cut with "…"),
 * size, first 6 areas and latest load check on `inst` (none until it has
 * loaded): the overall score, the day, the band and up to 4 dimensions out
 * of the lightest band, heaviest first. Then up to 60 links between them,
 * overdue first. Nothing else: no members, notes, contact lines, "What we
 * offer", round names or room answers.
 */
export function reviewInputFor(
  map: TeamMap,
  rounds: readonly unknown[] | null | undefined,
  inst: AssessmentInstrument | null,
  today: string
): TeamReviewRequest {
  const gaps = topologyGaps(map, rounds, today, inst);
  const count = (id: string) => gaps.filter((g) => g.teamId === id).length;
  const picked = map.teams
    .map((t, i) => ({ t, i, n: count(t.id) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, TEAM_REVIEW_MAX.teams)
    .map(({ t }) => t);
  const refOf = new Map(picked.map((t, i) => [t.id, `t${i + 1}`]));
  const lightest = inst?.bands?.[0]?.label;
  const teams: TeamReviewTeam[] = picked.map((t) => {
    const size = teamSize(t);
    const purpose = purposeFor(t.purpose);
    const out: TeamReviewTeam = {
      ref: refOf.get(t.id) as string,
      name: cutText(t.name, TEAM_REVIEW_MAX.name),
      ...(t.type ? { type: t.type } : {}),
      ...(purpose ? { purpose } : {}),
      ...(size !== null ? { size } : {}),
      areas: (t.areas ?? []).slice(0, TEAM_REVIEW_MAX.areas).map((a) => ({
        name: cutText(a.name, TEAM_REVIEW_MAX.area),
        ...(a.complexity ? { complexity: a.complexity } : {}),
      })),
    };
    const latest = inst ? latestLoad(rounds, t.id) : null;
    if (inst && latest) {
      const read = loadReading(inst, latest);
      if (read.overall !== null && read.band) {
        out.load = {
          overall: round2(read.overall),
          date: latest.date,
          band: cutText(read.band.label, TEAM_REVIEW_MAX.band),
          high: read.heaviest
            .filter((d) => d.band?.label !== lightest)
            .slice(0, TEAM_REVIEW_MAX.high)
            .map((d) => d.id),
        };
      }
    }
    return out;
  });
  const links: TeamReviewLink[] = linksInOrder(map.links, today)
    .filter((l) => refOf.has(l.from) && refOf.has(l.to))
    .slice(0, TEAM_REVIEW_MAX.links)
    .map((l) => ({
      from: refOf.get(l.from) as string,
      to: refOf.get(l.to) as string,
      mode: l.mode,
      status: l.status,
      ...(l.until ? { until: l.until } : {}),
      ...(overdueKind(l, today) === "past" ? { overdue: true } : {}),
    }));
  return {
    input: { teams, links },
    refs: Object.fromEntries(Array.from(refOf, ([id, ref]) => [ref, id])),
    more: map.teams.length > TEAM_REVIEW_MAX.teams,
  };
}

/** A note mapped back to its team, for the suggestions list. */
export interface ReviewSuggestion {
  key: string;
  teamId: string;
  text: string;
  kind: ReviewNoteKind;
}

/**
 * An answer's notes on the map's teams: a note for a ref the input didn't
 * send (or a team since removed) is dropped, text is cut to its cap, a
 * repeated note on the same team (ignoring case) is kept once, and a note
 * the team already keeps to look at (`kept`, by team id; ignoring case, as
 * the page's add skips it) isn't suggested again, so a second review
 * offers only what's new.
 */
export function reviewSuggestions(
  output: TeamReviewOutput,
  refs: Readonly<Record<string, string>>,
  teamIds: ReadonlySet<string>,
  kept?: ReadonlyMap<string, readonly Pick<OrgTeamWatch, "text">[]>
): ReviewSuggestion[] {
  const out: ReviewSuggestion[] = [];
  const seen = new Set<string>();
  const keptKeys = new Set(
    Array.from(kept ?? []).flatMap(([id, notes]) => notes.map((w) => `${id}:${nameKey(w.text)}`))
  );
  for (const n of output.notes ?? []) {
    if (out.length >= TEAM_REVIEW_MAX.notes) break;
    const teamId = n && Object.hasOwn(refs, n.team) ? refs[n.team] : undefined;
    if (!teamId || !teamIds.has(teamId)) continue;
    const text = cutText((n.text ?? "").replace(/\s+/g, " ").trim(), TEAM_REVIEW_MAX.noteText);
    if (!text) continue;
    const key = `${teamId}:${text.toLowerCase()}`;
    if (seen.has(key) || keptKeys.has(`${teamId}:${nameKey(text)}`)) continue;
    seen.add(key);
    out.push({
      key,
      teamId,
      text,
      kind: (REVIEW_NOTE_KINDS as readonly string[]).includes(n.kind) ? n.kind : "other",
    });
  }
  return out;
}
