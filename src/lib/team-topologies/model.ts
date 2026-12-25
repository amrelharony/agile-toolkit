/**
 * Team Types' model: the team map read once (teams and how they work
 * together, through the base's `readOrgTeams` and `readInteractions`), each
 * team's size and areas, its load checks (the assessment engine's rounds,
 * `subject` = the team's id), the rules "What to look at" lists without AI,
 * the cards the type board shows, the map's layout, and the checks the
 * page's forms and Amr's verbs share.
 *
 * Pure and server-safe: no React, zod, store or "use client" import. The
 * load check's instrument is passed in (pages load it on first use), so
 * nothing here pulls a check into a page.
 */

import { nanoid } from "nanoid";
import { dateWords, detailLine, quotedWords, type DetailField } from "@/lib/actions/confirm-words";
import { roundsFor } from "@/lib/assessments/rounds";
import { scoreRound, type RoundScore } from "@/lib/assessments/score";
import type { AssessmentBand, AssessmentInstrument } from "@/lib/assessments/types";
import {
  TEAM_LOAD_INSTRUMENT_ID,
  orgTeamProblems,
  readInteractions,
  readOrgTeams,
} from "@/lib/org/teams";
import {
  ENTITY_ROW_MAX_BYTES,
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_TYPES,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  TEAM_TOPOLOGY_MAX,
  type AssessmentRound,
  type BoardCard,
  type OrgAreaComplexity,
  type OrgTeam,
  type OrgTeamArea,
  type OrgTeamType,
  type OrgTeamWatch,
  type TeamInteraction,
  type TeamInteractionMode,
  type TeamInteractionStatus,
} from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  NO_TYPE_LABEL,
  TEAM_MODE_INFO,
  TEAM_STATUS_LABEL,
  TEAM_TOPOLOGIES_TOOL,
  TEAM_TYPE_INFO,
} from "./labels";

export { TEAM_LOAD_INSTRUMENT_ID };

/** "Nine is a common upper limit for one team" (our own rule of thumb, D16). */
export const TEAM_SIZE_HIGH = 9;
/** Below this, a team is thin for a team of its own. */
export const TEAM_SIZE_LOW = 3;
/** A team in this many active collaborations at once is doing a lot of close work. */
export const COLLABORATIONS_HIGH = 3;
/** No load check in this many days, once there are two real teams, is a gap. */
export const LOAD_STALE_DAYS = 90;

export const newTeamId = () => `orgteam_${nanoid(8)}`;
export const newLinkId = () => `tint_${nanoid(8)}`;
export const newAreaId = () => `area_${nanoid(8)}`;
export const newWatchId = () => `watch_${nanoid(8)}`;

/* ── Reading ─────────────────────────────────────────────────────────── */

export interface TeamMap {
  teams: OrgTeam[];
  links: TeamInteraction[];
}

/** The map as every reader sees it: the teams, then only the links between them. */
export function readTeamMap(rawTeams: unknown, rawLinks: unknown): TeamMap {
  const teams = readOrgTeams(rawTeams);
  return {
    teams,
    links: readInteractions(
      rawLinks,
      teams.map((t) => t.id)
    ),
  };
}

/** How many people a team has: its members, else its size; null when neither is known. */
export function teamSize(team: Pick<OrgTeam, "members" | "size">): number | null {
  const n = team.members?.length ?? 0;
  if (n > 0) return n;
  return typeof team.size === "number" ? team.size : null;
}

/** "1 person", "3 people". */
export function peopleText(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** "12 Dec 2026": British, read in UTC so a day never shifts. */
export function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The day `n` days before `day` (YYYY-MM-DD). */
export function daysBefore(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t)) return day;
  return new Date(t - n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Too many hard areas for one team: more than one complex area, or more
 * than three complicated ones (our wording of a rule of thumb from the
 * book, under its credit). Null when the areas are fine.
 */
export function areaLoad(
  areas: readonly Pick<OrgTeamArea, "complexity">[] | undefined
): { complex: number; complicated: number } | null {
  let complex = 0;
  let complicated = 0;
  for (const a of areas ?? []) {
    if (a.complexity === "complex") complex += 1;
    else if (a.complexity === "complicated") complicated += 1;
  }
  return complex > 1 || complicated > 3 ? { complex, complicated } : null;
}

/** "2 complex areas" or "4 complicated areas", whichever trips the rule. */
export function areaLoadText(load: { complex: number; complicated: number }): string {
  return load.complex > 1
    ? `${load.complex} complex areas`
    : `${load.complicated} complicated areas`;
}

/* ── Load checks ─────────────────────────────────────────────────────── */

/** Every load check, read and floored by the engine, oldest first. */
export function loadRounds(rounds: readonly unknown[] | null | undefined): AssessmentRound[] {
  return roundsFor(rounds, TEAM_TOPOLOGIES_TOOL, TEAM_LOAD_INSTRUMENT_ID);
}

/** One team's load checks, oldest first. */
export function teamLoadRounds(
  rounds: readonly unknown[] | null | undefined,
  teamId: string
): AssessmentRound[] {
  return loadRounds(rounds).filter((r) => r.subject === teamId);
}

/** A team's newest load check, or null. */
export function latestLoad(
  rounds: readonly unknown[] | null | undefined,
  teamId: string
): AssessmentRound | null {
  const own = teamLoadRounds(rounds, teamId);
  return own[own.length - 1] ?? null;
}

/** A load check read on its instrument: the overall score and band, and the dimensions heaviest first. */
export interface LoadReading {
  score: RoundScore;
  overall: number | null;
  band: AssessmentBand | null;
  /** The scored dimensions, heaviest first (ties in the check's order). */
  heaviest: { id: string; label: string; score: number; band: AssessmentBand | null }[];
  /** The overall score is in the check's heaviest band ("Too much"). */
  tooMuch: boolean;
}

export function loadReading(inst: AssessmentInstrument, round: AssessmentRound): LoadReading {
  const score = scoreRound(inst, round);
  const heaviestBand = inst.bands?.[inst.bands.length - 1] ?? null;
  const band = score.overall?.band ?? null;
  const heaviest = score.dimensions
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => d.score !== null)
    .sort((a, b) => (b.d.score as number) - (a.d.score as number) || a.i - b.i)
    .map(({ d }) => ({ id: d.id, label: d.label, score: d.score as number, band: d.band }));
  return {
    score,
    overall: score.overall?.score ?? null,
    band,
    heaviest,
    tooMuch: band !== null && heaviestBand !== null && band.label === heaviestBand.label,
  };
}

/** A score for display: at most 2 decimal places. */
export const scoreText = (n: number) => String(Math.round(n * 100) / 100);

/* ── How teams work together ─────────────────────────────────────────── */

/** Whether an active collaboration or facilitation has no end day ("no-end") or is past it ("past"). */
export function overdueKind(
  link: Pick<TeamInteraction, "mode" | "status" | "until">,
  today: string
): "no-end" | "past" | null {
  if (link.status !== "active" || !TEAM_MODE_INFO[link.mode].ends) return null;
  if (!link.until) return "no-end";
  if (today && link.until < today) return "past";
  return null;
}

/** The links worth looking at first: overdue ones, then active, planned and ended, each in map order. */
export function linksInOrder(links: readonly TeamInteraction[], today: string): TeamInteraction[] {
  const rank = (l: TeamInteraction) =>
    overdueKind(l, today) ? 0 : l.status === "active" ? 1 : l.status === "planned" ? 2 : 3;
  return links
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i)
    .map(({ l }) => l);
}

/**
 * How a team works with the other team of a link, from the team's side:
 * "Uses Cloud Platform as a service", "Collaborating with Data until 12 Dec
 * 2026", "Facilitating Checkout". A planned link reads "Planned: …".
 */
export function linkChipText(
  link: Pick<TeamInteraction, "from" | "to" | "mode" | "status" | "until">,
  teamId: string,
  nameOf: (id: string) => string
): string {
  const offers = link.from === teamId;
  const other = nameOf(offers ? link.to : link.from);
  const until = link.until && TEAM_MODE_INFO[link.mode].ends ? ` until ${dayText(link.until)}` : "";
  let text: string;
  if (link.mode === "x-as-a-service") {
    text = offers ? `Serves ${other}` : `Uses ${other} as a service`;
  } else if (link.mode === "collaboration") {
    text = `Collaborating with ${other}${until}`;
  } else {
    text = offers ? `Facilitating ${other}${until}` : `Helped by ${other}${until}`;
  }
  return link.status === "planned" ? `Planned: ${text}` : text;
}

/** The link in one line, from the offering team: "Cloud Platform → Checkout, as a service". */
export function linkText(
  link: Pick<TeamInteraction, "from" | "to" | "mode">,
  nameOf: (id: string) => string
): string {
  const mode = TEAM_MODE_INFO[link.mode].label.toLowerCase();
  return link.mode === "collaboration"
    ? `${nameOf(link.from)} and ${nameOf(link.to)}, collaborating`
    : `${nameOf(link.from)} → ${nameOf(link.to)}, ${mode}`;
}

/**
 * A link on a confirm card (Amr's set_interaction, the workspace CRUD's
 * create and update), in the page's words: the two teams by name, quoted,
 * as the list says the link ("“Platform” → “Payments”, facilitating"); then
 * only what the call sends of the rest: the end day (when the mode keeps
 * one), where it stands, what it's for, the note. `link` is the link as it
 * will be saved, `sent` the fields the call gives, and `was` the stored link
 * it changes (none for a new one), named too when its teams or mode change.
 * Null when a team isn't on the map: the card never shows an id.
 */
export function linkConfirmLine(
  link: Pick<TeamInteraction, "from" | "to" | "mode" | "status" | "until" | "purpose" | "note">,
  sent: Readonly<Record<string, unknown>>,
  teams: readonly Pick<OrgTeam, "id" | "name">[],
  was?: Pick<TeamInteraction, "from" | "to" | "mode" | "purpose">
): string | null {
  const name = (id: string) => teams.find((t) => t.id === id)?.name;
  const quoted = (id: string) => quotedWords(name(id) ?? "") || "a team with no name";
  if (name(link.from) === undefined || name(link.to) === undefined) return null;
  const fields: DetailField[] = [["", linkText(link, quoted)]];
  if (
    was &&
    (was.from !== link.from || was.to !== link.to || was.mode !== link.mode) &&
    name(was.from) !== undefined &&
    name(was.to) !== undefined
  ) {
    fields.push(["Was", linkText(was, quoted)]);
  }
  if (sent.until !== undefined && link.until && TEAM_MODE_INFO[link.mode].ends) {
    fields.push(["Until", dateWords(link.until) ?? ""]);
  }
  if (sent.status !== undefined) fields.push(["Where it stands", TEAM_STATUS_LABEL[link.status]]);
  if (sent.purpose !== undefined && link.purpose) {
    fields.push(["What it's for", quotedWords(link.purpose)]);
  } else if (sent.purpose !== undefined && was?.purpose) {
    fields.push(["Clears what it's for", ""]);
  }
  if (sent.note !== undefined && link.note) fields.push(["Note", quotedWords(link.note)]);
  return detailLine(fields);
}

/* ── What to look at ─────────────────────────────────────────────────── */

export type GapKind = "type" | "areas" | "size" | "load" | "interaction";

/** One thing to look at, always shown and needing no AI. */
export interface TopologyGap {
  /** Stable while the data is the same: for keys and links. */
  id: string;
  kind: GapKind;
  /** The team it is about (the first team of a link), or null for the whole map. */
  teamId: string | null;
  /** The link it is about. */
  linkId: string | null;
  text: string;
}

/** A team as the rules read it (the page's teams, or the review task's input). */
export interface RuleTeam {
  id: string;
  name: string;
  type?: OrgTeamType;
  size: number | null;
  areas: readonly Pick<OrgTeamArea, "complexity">[];
  /** Its latest load check, when that reads in the check's heaviest band. */
  tooMuch: { score: number; band: string } | null;
}

/** A link as the rules read it. */
export interface RuleLink {
  id: string;
  from: string;
  to: string;
  mode: TeamInteractionMode;
  status: TeamInteractionStatus;
  until?: string;
  overdue: "no-end" | "past" | null;
}

/** The rules in three parts, each in map order: the teams, their load, and how they work together. */
export interface GapSections {
  teams: TopologyGap[];
  load: TopologyGap[];
  work: TopologyGap[];
}

/**
 * The rules over teams and links (see `topologyGaps`), in sections. Links
 * whose teams aren't among `teams` are left out.
 */
export function ruleGapSections(
  teams: readonly RuleTeam[],
  links: readonly RuleLink[]
): GapSections {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const name = (id: string) => byId.get(id)?.name ?? "";
  const known = links.filter((l) => byId.has(l.from) && byId.has(l.to) && l.from !== l.to);
  const out: GapSections = { teams: [], load: [], work: [] };

  for (const t of teams) {
    const gap = (kind: GapKind, n: number, text: string): TopologyGap => ({
      id: `${kind}:${t.id}:${n}`,
      kind,
      teamId: t.id,
      linkId: null,
      text,
    });
    if (!t.type) {
      out.teams.push(gap("type", 0, `${t.name} has no type yet. Place it with Move to….`));
    } else if (t.type === "stream-aligned" && t.areas.length === 0) {
      out.teams.push(
        gap(
          "areas",
          0,
          `${t.name} is stream-aligned but owns no areas yet. Add the parts of the product it looks after.`
        )
      );
    }
    if (t.size !== null && t.size > TEAM_SIZE_HIGH) {
      out.teams.push(
        gap(
          "size",
          0,
          `${t.name} has ${peopleText(t.size)}: nine is a common upper limit for one team.`
        )
      );
    } else if (t.size !== null && t.size < TEAM_SIZE_LOW) {
      out.teams.push(
        gap("size", 0, `${t.name} has ${peopleText(t.size)}: fewer than three is thin for a team.`)
      );
    }
    const heavy = areaLoad(t.areas);
    if (heavy) {
      out.teams.push(
        gap(
          "areas",
          1,
          `${t.name} owns ${areaLoadText(heavy)}. More than one complex area, or more than three complicated ones, is a lot for one team.`
        )
      );
    }
    if (t.tooMuch) {
      out.load.push(
        gap(
          "load",
          0,
          `${t.name}'s latest load check reads ${t.tooMuch.band} (${scoreText(t.tooMuch.score)} of 5).`
        )
      );
    }
  }

  for (const l of known) {
    if (!l.overdue) continue;
    const a = name(l.from);
    const b = name(l.to);
    const collab = l.mode === "collaboration";
    const text =
      l.overdue === "no-end"
        ? collab
          ? `${a} and ${b} are collaborating with no end day. Agree when it should end.`
          : `${a} is facilitating ${b} with no end day. Agree when it should end.`
        : collab
          ? `${a} and ${b} were meant to stop collaborating on ${dayText(l.until ?? "")}.`
          : `${a} was meant to stop facilitating ${b} on ${dayText(l.until ?? "")}.`;
    out.work.push({
      id: `interaction:${l.id}`,
      kind: "interaction",
      teamId: l.from,
      linkId: l.id,
      text,
    });
  }

  for (const t of teams) {
    const gap = (n: number, text: string): TopologyGap => ({
      id: `interaction:${t.id}:${n}`,
      kind: "interaction",
      teamId: t.id,
      linkId: null,
      text,
    });
    const own = known.filter((l) => l.from === t.id || l.to === t.id);
    const live = own.filter((l) => l.status !== "ended");
    const collaborations = live.filter(
      (l) => l.mode === "collaboration" && l.status === "active"
    ).length;
    if (collaborations >= COLLABORATIONS_HIGH) {
      out.work.push(
        gap(
          0,
          `${t.name} is collaborating closely with ${collaborations} teams at once. That's a lot for one team.`
        )
      );
    }
    if (own.length === 0) {
      if (teams.length > 1) {
        out.work.push(
          gap(1, `${t.name} doesn't work with any other team on the map yet. Add how it does.`)
        );
      }
      continue;
    }
    if (t.type === "platform" || t.type === "complicated-subsystem") {
      const used = live.some(
        (l) => l.from === t.id || (l.mode === "collaboration" && l.to === t.id)
      );
      if (!used) out.work.push(gap(2, `No team uses ${t.name} yet. Add who works with it.`));
    }
    if (t.type === "enabling") {
      const helps = live.some((l) => l.from === t.id && l.mode === "facilitating");
      if (!helps) {
        out.work.push(gap(3, `${t.name} isn't facilitating any team yet. Add the team it helps.`));
      }
    }
  }
  return out;
}

/** The rules as one list, in section order. */
export function ruleGaps(teams: readonly RuleTeam[], links: readonly RuleLink[]): TopologyGap[] {
  const s = ruleGapSections(teams, links);
  return [...s.teams, ...s.load, ...s.work];
}

/** The teams as the rules read them, with each one's latest load read on `inst` (none without it). */
export function ruleTeamsOf(
  teams: readonly OrgTeam[],
  rounds: readonly unknown[] | null | undefined,
  inst: AssessmentInstrument | null
): RuleTeam[] {
  const read = inst ? loadRounds(rounds) : [];
  return teams.map((t) => {
    let tooMuch: RuleTeam["tooMuch"] = null;
    if (inst) {
      const own = read.filter((r) => r.subject === t.id);
      const latest = own[own.length - 1];
      if (latest) {
        const r = loadReading(inst, latest);
        if (r.tooMuch && r.overall !== null && r.band)
          tooMuch = { score: r.overall, band: r.band.label };
      }
    }
    return {
      id: t.id,
      name: t.name,
      ...(t.type ? { type: t.type } : {}),
      size: teamSize(t),
      areas: t.areas ?? [],
      tooMuch,
    };
  });
}

/**
 * What to look at on the map, always shown and needing no AI, in order:
 *   - teams: no type; stream-aligned with no areas; more than nine people
 *     or fewer than three; too many hard areas (`areaLoad`);
 *   - load: a latest check overall in "Too much" (read on `inst`, so none
 *     until it has loaded); no check in 90 days once there are two real
 *     teams;
 *   - how teams work together: an active collaboration or facilitation
 *     with no end day, or past it; a team in three or more active
 *     collaborations; a platform or complicated-subsystem team nobody
 *     uses; an enabling team that facilitates nobody; a team with no links
 *     at all (when there are others).
 * Empty without `today` (while prerendering), so nothing from "today"
 * renders before the browser has its own day.
 */
export function topologyGaps(
  map: TeamMap,
  rounds: readonly unknown[] | null | undefined,
  today: string,
  inst: AssessmentInstrument | null
): TopologyGap[] {
  if (!today) return [];
  const sections = ruleGapSections(
    ruleTeamsOf(map.teams, rounds, inst),
    map.links.map((l) => ({ ...l, overdue: overdueKind(l, today) }))
  );
  const stale = staleLoadGap(map.teams, rounds, today);
  if (stale) sections.load.push(stale);
  return [...sections.teams, ...sections.load, ...sections.work];
}

/** "No load check in 90 days", once there are two real teams; null otherwise. */
export function staleLoadGap(
  teams: readonly OrgTeam[],
  rounds: readonly unknown[] | null | undefined,
  today: string
): TopologyGap | null {
  const real = teams.filter((t) => !isExampleId(t.id));
  if (real.length < 2 || !today) return null;
  const ids = new Set(real.map((t) => t.id));
  const own = loadRounds(rounds).filter(
    (r) => !isExampleId(r.id) && r.subject !== undefined && ids.has(r.subject)
  );
  const since = daysBefore(today, LOAD_STALE_DAYS);
  if (own.some((r) => r.date >= since)) return null;
  return {
    id: "load:stale",
    kind: "load",
    teamId: null,
    linkId: null,
    text:
      own.length === 0
        ? "None of your teams' load has been checked yet."
        : "No team's load has been checked in the last 90 days.",
  };
}

/* ── The type board ──────────────────────────────────────────────────── */

/**
 * The teams as cards on the type board, in map order: a team's card is in
 * its type's column, or the tray ("No type yet"). Nothing stores these
 * cards. `hint` (a card's order from the board's last move) keeps a moved
 * card where the board put it; other cards follow map order.
 */
export function teamCards(
  teams: readonly OrgTeam[],
  hint?: ReadonlyMap<string, number>
): BoardCard[] {
  const groups = new Map<string, { t: OrgTeam; i: number }[]>();
  teams.forEach((t, i) => {
    const key = t.type ?? "";
    const list = groups.get(key);
    if (list) list.push({ t, i });
    else groups.set(key, [{ t, i }]);
  });
  const order = new Map<string, number>();
  for (const list of Array.from(groups.values())) {
    list
      .sort(
        (a, b) => (hint?.get(a.t.id) ?? Infinity) - (hint?.get(b.t.id) ?? Infinity) || a.i - b.i
      )
      .forEach(({ t }, n) => order.set(t.id, n));
  }
  return teams.map((t) => ({
    id: t.id,
    text: t.name,
    col: t.type ?? null,
    order: order.get(t.id) ?? 0,
  }));
}

/** A type from a board column, or undefined for the tray. */
export function typeOfColumn(col: string | null): OrgTeamType | undefined {
  return (ORG_TEAM_TYPES as readonly string[]).includes(col ?? "")
    ? (col as OrgTeamType)
    : undefined;
}

/** A type's label, or "No type yet". */
export function typeLabel(type: OrgTeamType | undefined): string {
  return type ? TEAM_TYPE_INFO[type].label : NO_TYPE_LABEL;
}

/* ── The map ─────────────────────────────────────────────────────────── */

export interface TopologyNode {
  id: string;
  name: string;
  lane: string;
  x: number;
  y: number;
}

export interface TopologyEdge {
  id: string;
  mode: TeamInteractionMode;
  status: TeamInteractionStatus;
  /** The line's points, from edge to edge: two, or more when it goes round other teams' boxes. */
  points: [number, number][];
}

export interface TopologyLayout {
  width: number;
  height: number;
  nodeW: number;
  nodeH: number;
  lanes: { id: string; label: string; y: number; height: number }[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

const MAP = {
  pad: 12,
  nodeW: 140,
  nodeH: 40,
  gapX: 16,
  /** Between the columns once lines go down there: room to tell one from the next. */
  gapLines: 36,
  perRow: 4,
  label: 26,
  rowGap: 12,
  laneGap: 14,
};

/** Teams a row on a phone: the map is then about 320 units wide, so its text keeps near its own size. */
export const MAP_PER_ROW_NARROW = 2;

/**
 * The map's places: one lane per type that has teams (the four types, then
 * "No type yet"), its teams in rows of `perRow` (four by default; the page
 * passes MAP_PER_ROW_NARROW on a phone, so the picture isn't scaled down
 * to unreadable text), and a line per link that hasn't ended, from box
 * edge to box edge (an "as a service" line runs from the team that offers
 * to the team that uses). A line goes round the other teams' boxes: behind
 * one, it would read as two links with that team. The columns move apart
 * for it. Pure numbers in the SVG's own units: the SVG scales them through
 * its viewBox.
 */
export function layoutTopology(
  teams: readonly OrgTeam[],
  links: readonly TeamInteraction[],
  opts: { perRow?: number } = {}
): TopologyLayout {
  const perRow = Math.max(1, Math.floor(opts.perRow ?? MAP.perRow));
  const layout = layoutWith(teams, links, perRow, MAP.gapX);
  return layout.edges.some((e) => e.points.length > 2)
    ? layoutWith(teams, links, perRow, MAP.gapLines)
    : layout;
}

function layoutWith(
  teams: readonly OrgTeam[],
  links: readonly TeamInteraction[],
  perRow: number,
  gapX: number
): TopologyLayout {
  const width = MAP.pad * 2 + perRow * MAP.nodeW + (perRow - 1) * gapX;
  const lanes: TopologyLayout["lanes"] = [];
  const nodes: TopologyNode[] = [];
  let y = MAP.pad;
  const laneIds = [...ORG_TEAM_TYPES, ""] as const;
  for (const id of laneIds) {
    const own = teams.filter((t) => (t.type ?? "") === id);
    if (own.length === 0) continue;
    const rows = Math.ceil(own.length / perRow);
    const height = MAP.label + rows * MAP.nodeH + (rows - 1) * MAP.rowGap;
    lanes.push({ id: id || "none", label: typeLabel(id || undefined), y, height });
    own.forEach((t, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      nodes.push({
        id: t.id,
        name: t.name,
        lane: id || "none",
        x: MAP.pad + col * (MAP.nodeW + gapX),
        y: y + MAP.label + row * (MAP.nodeH + MAP.rowGap),
      });
    });
    y += height + MAP.laneGap;
  }
  const at = new Map(nodes.map((n) => [n.id, n]));
  const edges: TopologyEdge[] = [];
  const inGap = new Map<string, number>();
  for (const l of links) {
    if (l.status === "ended") continue;
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b || a === b) continue;
    const from = edgePoint(a, b);
    const to = edgePoint(b, a);
    const behind = nodes.some((n) => n !== a && n !== b && crossesBox(from, to, n));
    const points = behind ? wayRound(a, b, gapX, inGap) : [from, to];
    edges.push({ id: l.id, mode: l.mode, status: l.status, points });
  }
  return {
    width,
    height: Math.max(y - MAP.laneGap + MAP.pad, MAP.pad * 2 + MAP.nodeH),
    nodeW: MAP.nodeW,
    nodeH: MAP.nodeH,
    lanes,
    nodes,
    edges,
  };
}

/** Where the line from `a`'s centre towards `b`'s centre leaves `a`'s box. */
function edgePoint(a: TopologyNode, b: TopologyNode): [number, number] {
  const cx = a.x + MAP.nodeW / 2;
  const cy = a.y + MAP.nodeH / 2;
  const dx = b.x + MAP.nodeW / 2 - cx;
  const dy = b.y + MAP.nodeH / 2 - cy;
  if (dx === 0 && dy === 0) return [cx, cy];
  const t = Math.min(
    dx === 0 ? Infinity : MAP.nodeW / 2 / Math.abs(dx),
    dy === 0 ? Infinity : MAP.nodeH / 2 / Math.abs(dy)
  );
  return [Math.round((cx + dx * t) * 10) / 10, Math.round((cy + dy * t) * 10) / 10];
}

/** Whether the line from `p` to `q` passes over a team's box. */
function crossesBox(p: [number, number], q: [number, number], n: TopologyNode): boolean {
  let start = 0;
  let end = 1;
  const sides: [number, number, number, number][] = [
    [p[0], q[0], n.x, n.x + MAP.nodeW],
    [p[1], q[1], n.y, n.y + MAP.nodeH],
  ];
  for (const [at, to, low, high] of sides) {
    const run = to - at;
    if (run === 0) {
      if (at <= low || at >= high) return false;
      continue;
    }
    start = Math.max(start, Math.min((low - at) / run, (high - at) / run));
    end = Math.min(end, Math.max((low - at) / run, (high - at) / run));
  }
  return start < end;
}

/** How far each next line down a gap sits from its middle: within one column, or between two. */
const WITHIN_STEPS = [6, 10, 14];
const BETWEEN_STEPS = [0, 3, -3];

/**
 * A line from `a` to `b` that passes no box: out of `a`'s side, along the
 * gap beside its column, then into `b`'s side when that is on the same gap,
 * else along the free strip by `b`'s row and in from above or below. In the
 * gap a line within one column keeps by that column, so it doesn't seem to
 * reach the team across; `inGap` counts the lines there, so they don't lie
 * on each other.
 */
function wayRound(
  a: TopologyNode,
  b: TopologyNode,
  gapX: number,
  inGap: Map<string, number>
): [number, number][] {
  const step = MAP.nodeW + gapX;
  const right = b.x > a.x || (b.x === a.x && a.x === MAP.pad);
  const middle = right ? a.x + MAP.nodeW + gapX / 2 : a.x - gapX / 2;
  // Which side of the gap the line's one column is on; 0 between two columns.
  const side = a.x !== b.x ? 0 : right ? -1 : 1;
  const key = `${middle} ${side}`;
  const nth = (inGap.get(key) ?? 0) % WITHIN_STEPS.length;
  inGap.set(key, nth + 1);
  const gap = middle + (side ? side * WITHIN_STEPS[nth] : BETWEEN_STEPS[nth]);
  const [ay, by] = [a.y + MAP.nodeH / 2, b.y + MAP.nodeH / 2];
  const out: [number, number][] = [
    [right ? a.x + MAP.nodeW : a.x, ay],
    [gap, ay],
  ];
  if (Math.abs(b.x - a.x) <= step) {
    return [...out, [gap, by], [b.x < middle ? b.x + MAP.nodeW : b.x, by]];
  }
  const below = b.y < a.y;
  const strip = below ? b.y + MAP.nodeH + MAP.rowGap / 2 : b.y - MAP.rowGap / 2;
  const bx = b.x + MAP.nodeW / 2;
  return [...out, [gap, strip], [bx, strip], [bx, below ? b.y + MAP.nodeH : b.y]];
}

/* ── The forms' checks (the page's and the verbs') ───────────────────── */

/** A team as its form holds it. */
export interface TeamDraft {
  name: string;
  type: OrgTeamType | "";
  purpose: string;
  members: string[];
  /** Typed, so "" is none. */
  size: string;
  areas: { id: string; name: string; complexity: OrgAreaComplexity | "" }[];
  offers: string;
  contact: string;
  ours: boolean;
}

export type TeamField =
  | "name"
  | "purpose"
  | "members"
  | "size"
  | "areas"
  | "offers"
  | "contact"
  | "ours";

export const EMPTY_TEAM_DRAFT: TeamDraft = {
  name: "",
  type: "",
  purpose: "",
  members: [],
  size: "",
  areas: [],
  offers: "",
  contact: "",
  ours: false,
};

/** A team's form, filled from the team. */
export function teamDraftOf(team: OrgTeam): TeamDraft {
  return {
    name: team.name,
    type: team.type ?? "",
    purpose: team.purpose ?? "",
    members: [...(team.members ?? [])],
    size: team.size !== undefined ? String(team.size) : "",
    areas: (team.areas ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      complexity: a.complexity ?? "",
    })),
    offers: team.offers ?? "",
    contact: team.contact ?? "",
    ours: team.ours === true,
  };
}

/**
 * Which field an `orgTeamProblems` sentence is about, read from the
 * sentence's own fixed wording (its whole text, or its ending after a
 * name), never from a part a team's, person's or area's name can fill.
 */
function fieldOf(problem: string): TeamField {
  if (/ is already on the team map\. Give this team another name\.$/.test(problem)) return "name";
  if (/ is already marked as your team\. Only one team can be\.$/.test(problem)) return "ours";
  if (/^A team lists \d+ people at most\.$/.test(problem)) return "members";
  if (/ is in the team twice\.$/.test(problem)) return "members";
  if (/^The area .+ is listed twice\.$/.test(problem)) return "areas";
  if (/^A team's size is a whole number from 1 to 99\.$/.test(problem)) return "size";
  return "name";
}

/** A text field's own cap, as the CRUD refuses it. */
const tooLong = (v: string, max: number, what: string) =>
  v.length > max ? `${what} is ${max} characters at most.` : null;

/**
 * A team form checked, and the team it saves: the form's own fields,
 * stamped (keeping `current`'s first stamp). Its "To look at" notes aren't
 * the form's, so they're left out: the page keeps the stored row's own when
 * it saves, and a note accepted or removed while the form was open stays
 * that way. Built on the base's `orgTeamProblems` (a name once on the map,
 * ignoring case; one team marked as yours; members once each; areas once
 * each; a size of 1–99), plus the caps the CRUD holds to. `others` are the
 * map's teams.
 */
export function validateOrgTeam(
  draft: TeamDraft,
  ctx: { id: string; others: readonly OrgTeam[]; at: string; current?: OrgTeam }
): Validation<OrgTeam, TeamField> {
  const errors: Partial<Record<TeamField, string>> = {};
  const name = draft.name.trim();
  const purpose = draft.purpose.trim();
  const offers = draft.offers.trim();
  const contact = draft.contact.trim();
  const members = draft.members.map((m) => m.trim()).filter(Boolean);
  const sizeText = draft.size.trim();
  const size = sizeText === "" ? undefined : Number(sizeText);
  const purposeErr = tooLong(purpose, TEAM_TOPOLOGY_MAX.purpose, "The purpose");
  if (purposeErr) errors.purpose = purposeErr;
  const offersErr = tooLong(offers, TEAM_TOPOLOGY_MAX.offers, "What you offer");
  if (offersErr) errors.offers = offersErr;
  const contactErr = tooLong(contact, TEAM_TOPOLOGY_MAX.contact, "How to reach you");
  if (contactErr) errors.contact = contactErr;
  const longMember = members.find((m) => m.length > TEAM_TOPOLOGY_MAX.member);
  if (longMember) {
    errors.members = `A name is ${TEAM_TOPOLOGY_MAX.member} characters at most.`;
  }
  if (draft.areas.length > TEAM_TOPOLOGY_MAX.areas) {
    errors.areas = `A team owns ${TEAM_TOPOLOGY_MAX.areas} areas at most.`;
  } else if (draft.areas.some((a) => !a.name.trim())) {
    errors.areas = "Give each area a name, or remove it.";
  } else if (draft.areas.some((a) => a.name.trim().length > TEAM_TOPOLOGY_MAX.area)) {
    errors.areas = `An area's name is ${TEAM_TOPOLOGY_MAX.area} characters at most.`;
  }
  // Listed people are the size: the Size field locks then, and isn't saved, so it isn't checked.
  if (
    members.length === 0 &&
    size !== undefined &&
    !(Number.isInteger(size) && size >= 1 && size <= 99)
  ) {
    errors.size = "A team's size is a whole number from 1 to 99.";
  }
  const team: OrgTeam = {
    id: ctx.id,
    name,
    ...(draft.type ? { type: draft.type } : {}),
    ...(purpose ? { purpose } : {}),
    ...(members.length > 0 ? { members } : {}),
    ...(members.length === 0 && size !== undefined && !errors.size ? { size } : {}),
    ...(draft.areas.length > 0
      ? {
          areas: draft.areas.map((a) => ({
            id: a.id,
            name: a.name.trim(),
            ...(a.complexity ? { complexity: a.complexity } : {}),
          })),
        }
      : {}),
    ...(offers ? { offers } : {}),
    ...(contact ? { contact } : {}),
    ...(draft.ours ? { ours: true as const } : {}),
    createdAt: ctx.current?.createdAt ?? ctx.at,
    updatedAt: ctx.at,
  };
  for (const p of orgTeamProblems(team, ctx.others)) {
    const f = fieldOf(p);
    if (!errors[f]) errors[f] = p;
  }
  if (!ctx.current && ctx.others.filter((t) => t.id !== ctx.id).length >= TEAM_TOPOLOGY_MAX.teams) {
    errors.name ??= `The team map keeps ${TEAM_TOPOLOGY_MAX.teams} teams at most. Remove one first.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: team };
}

/** A link as its form holds it. */
export interface LinkDraft {
  from: string;
  to: string;
  mode: TeamInteractionMode;
  status: TeamInteractionStatus;
  purpose: string;
  until: string;
}

export type LinkField = "from" | "to" | "mode" | "status" | "purpose" | "until";

export const EMPTY_LINK_DRAFT: LinkDraft = {
  from: "",
  to: "",
  mode: "x-as-a-service",
  status: "active",
  purpose: "",
  until: "",
};

export function linkDraftOf(link: TeamInteraction): LinkDraft {
  return {
    from: link.from,
    to: link.to,
    mode: link.mode,
    status: link.status,
    purpose: link.purpose ?? "",
    until: link.until ?? "",
  };
}

const isDay = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/** The link that already joins the same two teams in the same way and hasn't ended (collaboration either way round). */
export function sameLink(
  links: readonly TeamInteraction[],
  l: Pick<TeamInteraction, "id" | "from" | "to" | "mode">
): TeamInteraction | undefined {
  return links.find(
    (x) =>
      x.id !== l.id &&
      x.status !== "ended" &&
      x.mode === l.mode &&
      ((x.from === l.from && x.to === l.to) ||
        (l.mode === "collaboration" && x.from === l.to && x.to === l.from))
  );
}

/** Said when a link would join an example team and one of the person's own. */
export const EXAMPLE_LINK_REFUSED = "Example teams can't be linked to your own teams.";

/**
 * A link form checked, and the link it saves (keeping `current`'s note and
 * when it was made): two different teams on the map, never an example team
 * with one of the person's own (Clear example would leave it pointing at
 * nothing, and Amr's `set_interaction` refuses it too), a known mode and
 * status, the purpose's cap, an end day that is a real day, and no second
 * live link of the same kind between the same teams. The map keeps
 * TEAM_TOPOLOGY_MAX.interactions links.
 */
export function validateInteraction(
  draft: LinkDraft,
  ctx: {
    id: string;
    teams: readonly OrgTeam[];
    links: readonly TeamInteraction[];
    at: string;
    current?: TeamInteraction;
  }
): Validation<TeamInteraction, LinkField> {
  const errors: Partial<Record<LinkField, string>> = {};
  const ids = new Set(ctx.teams.map((t) => t.id));
  if (!draft.from || !ids.has(draft.from)) errors.from = "Pick the team that offers or helps.";
  if (!draft.to || !ids.has(draft.to)) errors.to = "Pick the team that uses it or is helped.";
  else if (draft.to === draft.from) errors.to = "Pick two different teams.";
  else if (!errors.from && isExampleId(draft.from) !== isExampleId(draft.to)) {
    errors.to = EXAMPLE_LINK_REFUSED;
  }
  if (!(TEAM_INTERACTION_MODES as readonly string[]).includes(draft.mode)) {
    errors.mode = "Pick how they work together.";
  }
  if (!(TEAM_INTERACTION_STATUSES as readonly string[]).includes(draft.status)) {
    errors.status = "Pick where it stands.";
  }
  const purpose = draft.purpose.trim();
  const purposeErr = tooLong(purpose, TEAM_TOPOLOGY_MAX.interactionPurpose, "What it's for");
  if (purposeErr) errors.purpose = purposeErr;
  const until = draft.until.trim();
  if (until && !isDay(until)) errors.until = "Pick a day.";
  const { note, createdAt } = ctx.current ?? {};
  const link: TeamInteraction = {
    id: ctx.id,
    from: draft.from,
    to: draft.to,
    mode: draft.mode,
    status: draft.status,
    ...(purpose ? { purpose } : {}),
    ...(until && TEAM_MODE_INFO[draft.mode]?.ends ? { until } : {}),
    ...(note ? { note } : {}),
    createdAt: createdAt ?? ctx.at,
    updatedAt: ctx.at,
  };
  if (!errors.from && !errors.to && link.status !== "ended") {
    const twin = sameLink(ctx.links, link);
    if (twin) errors.to = "These two teams already work together this way. Edit that link instead.";
  }
  if (
    !ctx.current &&
    ctx.links.filter((l) => l.id !== ctx.id).length >= TEAM_TOPOLOGY_MAX.interactions
  ) {
    errors.from ??= `The team map keeps ${TEAM_TOPOLOGY_MAX.interactions} links at most. Remove one first.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: link };
}

/* ── Notes to look at, and removal ───────────────────────────────────── */

/**
 * `team` with notes added to its "To look at" list: a note it already has
 * (ignoring case) is skipped, and the list keeps TEAM_TOPOLOGY_MAX.watch
 * notes, so `left` counts the notes that didn't fit.
 */
export function withWatch(
  team: OrgTeam,
  notes: readonly { text: string; from: OrgTeamWatch["from"] }[],
  at: string,
  makeId: () => string = newWatchId
): { team: OrgTeam; added: number; skipped: number; left: number } {
  const watch = [...(team.watch ?? [])];
  const seen = new Set(watch.map((w) => nameKey(w.text)));
  let added = 0;
  let skipped = 0;
  let left = 0;
  for (const n of notes) {
    const text = cutText(n.text.trim(), TEAM_TOPOLOGY_MAX.watchText);
    if (!text || seen.has(nameKey(text))) {
      skipped += 1;
      continue;
    }
    if (watch.length >= TEAM_TOPOLOGY_MAX.watch) {
      left += 1;
      continue;
    }
    seen.add(nameKey(text));
    watch.push({ id: makeId(), text, addedAt: at, from: n.from });
    added += 1;
  }
  return {
    team: added > 0 ? { ...team, watch, updatedAt: at } : team,
    added,
    skipped,
    left,
  };
}

/** Whether a row still fits a synced row (`ENTITY_ROW_MAX_BYTES`). */
export const fitsRow = (row: unknown) => jsonBytes(row) <= ENTITY_ROW_MAX_BYTES;

/** What removing a team takes with it: its links and its load checks (stored rows, as they are). */
export function teamRemoval(
  teamId: string,
  links: readonly TeamInteraction[],
  rawRounds: readonly AssessmentRound[] | null | undefined
): { links: TeamInteraction[]; rounds: AssessmentRound[] } {
  return {
    links: links.filter((l) => l.from === teamId || l.to === teamId),
    rounds: (rawRounds ?? []).filter(
      (r) => r && r.toolId === TEAM_TOPOLOGIES_TOOL && r.subject === teamId
    ),
  };
}

/** A load check's name: "Payments load check", cut to the round's cap. */
export function loadRoundName(teamName: string): string {
  return cutText(`${teamName.trim()} load check`, 80);
}

/** Every ORG_AREA_COMPLEXITY, for the form's choices. */
export const AREA_COMPLEXITIES = ORG_AREA_COMPLEXITY;
