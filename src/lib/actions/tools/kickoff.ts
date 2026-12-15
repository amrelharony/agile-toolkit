/**
 * Kickoff — tool-local actions.
 *
 * Category: Strategic Planning (tools plan, phase 2)
 *
 * Agent surface: tool.kickoff.*
 * Backing CRUD : workspace.kickoff.* (create, list, update, delete): one
 *                Kickoff per team or piece of work, under its own id
 *                ("kickoff_…"), kind KICKOFF_KIND.
 *
 *   1. list_state  — every kickoff with its format, sections, sliders and
 *                    what's still open, newest change first, plus the
 *                    team's purpose (the newest agreed Team Canvas).
 *                    Example kickoffs are listed and marked, but left out of
 *                    the totals and the purpose, as the page does.
 *   2. start       — a new kickoff in one of the six formats: a Team Canvas
 *                    starts with the team's people, an Inception deck or
 *                    Trade-offs with the default sliders.
 *   3. add_items   — lines in one section, within its room.
 *   4. set_sliders — the trade-offs' order, holds firm first.
 *   5. set_status  — agree it, or put it back to draft.
 *
 * Every write reads the row through lib/kickoff/model and stamps updatedAt
 * as the page does. Writes to example kickoffs are refused ("example").
 * Sending lines on (risks, rules, scope) stays on the page. A line's sentTo
 * lists only the routes whose target is still there, as the page's
 * liveLink reads them: one deleted there can be sent again. Nothing here
 * reaches other people: every verb is the visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  VALUE_MAX,
  dateWords,
  detailLine,
  quotedWords,
  shownList,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { browserRiskStore, serverRiskStore } from "./risk-register";
import {
  KICKOFF_BRIEF_MAX,
  KICKOFF_FORMATS,
  KICKOFF_ITEM_MAX,
  KICKOFF_KIND,
  KICKOFF_SLIDER_LABEL_MAX,
  KICKOFF_STATUSES,
  OPPORTUNITY_TREE_ID,
  ROOT_CAUSE_ANALYSIS_KIND,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffRouteId,
  type Kickoff,
  type KickoffItem,
  type OpportunityTree,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { treeNodes } from "@/lib/opportunity-tree/model";
import { readAnalyses } from "@/lib/root-cause/model";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import {
  KICKOFF_FORMAT_DEFS,
  PEOPLE_SECTION,
  kickoffSection,
  type KickoffSectionDef,
} from "@/lib/kickoff/formats";
import {
  answerOf,
  blankKickoff,
  changedSinceAgreed,
  coveredWorry,
  coveringItems,
  cutLine,
  fitsRow,
  formatOf,
  isRated,
  itemsOf,
  kickoffGaps,
  newKickoffId,
  newKickoffItemId,
  normalizeKickoff,
  oneLine,
  orderedSliders,
  readKickoffs,
  sliderOrderText,
  statementFrom,
  teamPurpose,
  withSectionItems,
  withSliderOrder,
  withStatus,
} from "@/lib/kickoff/model";
import { lineKey, roomLeft } from "@/lib/sectioned/model";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_TEAM = "workspace:teamMember";

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (k: Kickoff) => Promise<void>;
  roster: () => Promise<TeamMember[]>;
  /** The ids a route's targets have now, where its hand-off route finds them. */
  targetIds: (route: HandoffRouteId) => Promise<string[]>;
}

const KIND_STORY = "workspace:story";
const KIND_HT = "workspace:hypothesisTracker";
const KIND_OT = "workspace:opportunityTree";

const isRow = (r: unknown): r is { id: string } =>
  typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string";

/** The ids of a list's rows (a malformed row has none). */
const rowIds = (rows: unknown): string[] =>
  Array.isArray(rows) ? rows.filter(isRow).map((r) => r.id) : [];

/** The agreement's rule ids, read as its route reads them (none when there is none). */
const ruleIds = (raw: unknown): string[] =>
  raw ? normalizeAgreement(raw).rules.map((r) => r.id) : [];

const hypothesesOf = (doc: unknown): unknown =>
  doc && typeof doc === "object" ? (doc as { hypotheses?: unknown }).hypotheses : undefined;

const browserStore: Store = {
  list: async () => ws().kickoffs ?? [],
  get: async (id) => (ws().kickoffs ?? []).find((k) => k.id === id) ?? null,
  put: async (k) => ws().upsertKickoff(k),
  roster: async () => ws().teamMembers ?? [],
  targetIds: async (route) => {
    const w = ws();
    switch (route) {
      case "risk":
        return (await browserRiskStore.list()).records.map((r) => r.id);
      case "agreement-rule":
        return ruleIds((w.workingAgreements ?? []).find((d) => d.id === WA_ID));
      case "hypothesis":
        return rowIds(
          hypothesesOf((w.hypothesisTrackers ?? []).find((d) => d.id === HYPOTHESIS_TRACKER_ID))
        );
      case "backlog-story":
        return rowIds(w.stories);
      case "opportunity":
        return rowIds(treeNodes(w.opportunityTrees));
      case "root-cause":
        return readAnalyses(w.rootCauseAnalyses).map((a) => a.id);
      default:
        return [];
    }
  },
};

const serverStore = (userId: string): Store => ({
  list: () => serverListEntities<Kickoff>(userId, KICKOFF_KIND),
  get: (id) => serverGetEntity<Kickoff>(userId, KICKOFF_KIND, id),
  put: async (k) => {
    await serverUpsertEntity<Kickoff>(userId, KICKOFF_KIND, k);
  },
  roster: () => serverListEntities<TeamMember>(userId, KIND_TEAM),
  targetIds: async (route) => {
    switch (route) {
      case "risk":
        return (await serverRiskStore(userId).list()).records.map((r) => r.id);
      case "agreement-rule":
        return ruleIds(await serverGetEntity(userId, WA_KIND, WA_ID));
      case "hypothesis":
        return rowIds(hypothesesOf(await serverGetEntity(userId, KIND_HT, HYPOTHESIS_TRACKER_ID)));
      case "backlog-story":
        return rowIds(await serverListEntities(userId, KIND_STORY));
      case "opportunity": {
        const tree = await serverGetEntity<OpportunityTree>(userId, KIND_OT, OPPORTUNITY_TREE_ID);
        return rowIds(tree?.nodes);
      }
      case "root-cause":
        return readAnalyses(await serverListEntities(userId, ROOT_CAUSE_ANALYSIS_KIND)).map(
          (a) => a.id
        );
      default:
        return [];
    }
  },
});

/**
 * Which of a line's links still reach their target, as the page's liveLink
 * reads them: a line whose target was deleted can be sent again, so it
 * doesn't count as sent. Each route's targets are read once, and only when
 * a line was sent on it.
 */
async function liveLinks(
  store: Store,
  kickoffs: readonly Kickoff[]
): Promise<(item: KickoffItem) => HandoffRouteId[]> {
  const routes = new Set<HandoffRouteId>();
  for (const k of kickoffs) {
    for (const def of formatOf(k).sections) {
      for (const item of itemsOf(k, def.id)) for (const l of item.sentTo ?? []) routes.add(l.route);
    }
  }
  const ids = new Map(
    await Promise.all(
      Array.from(routes, async (r) => [r, new Set(await store.targetIds(r))] as const)
    )
  );
  return (item) =>
    (item.sentTo ?? []).filter((l) => ids.get(l.route)?.has(l.targetId)).map((l) => l.route);
}

async function listState(store: Store) {
  const kickoffs = readKickoffs(await store.list());
  return summarize(kickoffs, await liveLinks(store, kickoffs));
}

/** The kickoff to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ kickoff: Kickoff } | { reason: "not_found" | "example" }> {
  const k = normalizeKickoff(await store.get(id));
  if (!k) return { reason: "not_found" };
  if (isExampleId(k.id)) return { reason: "example" };
  return { kickoff: k };
}

/** A kickoff on a confirm card: its name, quoted. */
const kickoffField = (k: Pick<Kickoff, "title">): DetailField => ["Kickoff", quotedWords(k.title)];

/** The kickoff a confirm card reads: the browser's row, if it may be written. */
const browserWritable = (id: string) => writable(browserStore, id);

function summarize(kickoffs: readonly Kickoff[], sentOn: (item: KickoffItem) => HandoffRouteId[]) {
  const real = kickoffs.filter((k) => !isExampleId(k.id));
  const byFormat = Object.fromEntries(KICKOFF_FORMATS.map((f) => [f, 0])) as Record<
    (typeof KICKOFF_FORMATS)[number],
    number
  >;
  for (const k of real) byFormat[k.format]++;
  return {
    total: real.length,
    byFormat,
    teamPurpose: teamPurpose(real),
    kickoffs: kickoffs.map((k) => {
      const format = formatOf(k);
      return {
        id: k.id,
        example: isExampleId(k.id),
        title: k.title,
        format: k.format,
        formatName: format.name,
        status: k.status,
        agreedAt: k.agreedAt ?? null,
        date: k.date ?? null,
        participants: k.participants ?? [],
        brief: k.brief ?? null,
        sections: format.sections.map((def) => {
          const items = itemsOf(k, def.id);
          return {
            id: def.id,
            label: def.label,
            kind: def.kind,
            count: items.length,
            max: def.kind === "list" ? def.max : 1,
            items: items.map((item) => ({
              id: item.id,
              text: item.text,
              owner: item.owner ?? null,
              ...(def.ratings
                ? {
                    likelihood: item.likelihood ?? null,
                    impact: item.impact ?? null,
                    rated: isRated(item),
                  }
                : {}),
              ...(def.coverTarget ? { covered: coveringItems(k, item.id).length > 0 } : {}),
              // A worry that isn't there (deleted, maybe coming back with Undo) reads as none.
              ...(def.covers ? { covers: coveredWorry(k, item)?.item.id ?? null } : {}),
              sentTo: sentOn(item),
            })),
          };
        }),
        sliders: format.hasSliders
          ? orderedSliders(k).map((s) => ({
              label: s.label,
              position: s.position,
              note: s.note ?? null,
            }))
          : null,
        slidersSet: Boolean(k.slidersSetAt),
        gaps: kickoffGaps(k).map((g) => g.text),
        statement:
          k.format === "problem-framing" ? answerOf(k, "statement") || statementFrom(k) : null,
        updatedAt: k.updatedAt,
      };
    }),
  };
}

// ──────── tool.kickoff.list_state ────────
registry.register({
  id: "tool.kickoff.list_state",
  toolId: "tool.kickoff",
  name: "list_state",
  category: "read",
  description:
    "Summarise the kickoffs, newest change first. Each is one of six formats: 'alignment-map' (Team Alignment Map), 'project-poster' (Project Poster), 'team-canvas' (Team Canvas), 'inception' (Inception deck), 'trade-offs' (trade-off sliders) or 'problem-framing' (problem framing). Returns {total, byFormat, teamPurpose: {kickoffId, text}|null (the newest agreed Team Canvas's purpose) (total, byFormat and teamPurpose leave example kickoffs out), kickoffs:{id, example (true for an example from Load example), title, format, formatName, status ('draft'|'agreed'), agreedAt|null, date|null, participants, brief|null, sections:{id, label, kind, count, max, items:{id, text, owner|null, likelihood|null and impact|null and rated (worries and weaknesses), covered (worries), covers|null (the worry id a commitment, resource or need answers), sentTo (the routes it was sent on whose target is still there; a line whose target was deleted can be sent again)}[]}[], sliders:{label, position (1 holds firm), note|null}[]|null, slidersSet, gaps (what's still open, as sentences), statement|null (problem framing), updatedAt}[]}. Create, edit or delete a kickoff with workspace.kickoff.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

const StartParams = z.object({
  format: z
    .enum(KICKOFF_FORMATS)
    .describe(
      "'alignment-map' (who does what), 'project-poster' (the problem and how you'll know it worked), 'team-canvas' (a new team), 'inception' (a big piece of work), 'trade-offs' (what gives first) or 'problem-framing' (a problem in one line)."
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(TOOL_TEXT_MAX.short)
    .describe("The team or the work it starts."),
  brief: z
    .string()
    .trim()
    .max(KICKOFF_BRIEF_MAX)
    .optional()
    .describe("What this is and why now, in a sentence or two."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("When the kickoff is, YYYY-MM-DD."),
});

async function start(store: Store, params: z.infer<typeof StartParams>) {
  const roster =
    params.format === "team-canvas" ? (await store.roster()).filter((m) => !isExampleId(m.id)) : [];
  const now = nowIso();
  const k = blankKickoff({
    id: newKickoffId(),
    format: params.format,
    title: params.title,
    ...(params.brief ? { brief: params.brief } : {}),
    ...(params.date ? { date: params.date } : {}),
    roster,
    now,
  });
  await store.put(k);
  return { created: true as const, kickoffId: k.id };
}

/**
 * start's confirm card line, in the words of the page's start form: the
 * format by its name ("Team Alignment Map", never "alignment-map"), then
 * the name, the brief and the day. start never refuses.
 */
function startDetail(params: z.infer<typeof StartParams>): string {
  const fields: DetailField[] = [
    ["Format", KICKOFF_FORMAT_DEFS[params.format].name],
    ["Name", quotedWords(params.title)],
  ];
  if (params.brief) fields.push(["Brief", quotedWords(params.brief)]);
  if (params.date) fields.push(["Date", dateWords(params.date) ?? params.date]);
  return detailLine(fields, fields.length);
}

// ──────── tool.kickoff.start ────────
registry.register({
  id: "tool.kickoff.start",
  toolId: "tool.kickoff",
  name: "start",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a kickoff in one of the six formats, as a draft. A Team Canvas starts with the team's people (from the Team page, each with their role); an Inception deck or trade-off sliders start with Scope, Date, Cost and Quality. Returns {created: true, kickoffId}. Fill it in with add_items.",
  paramsSchema: StartParams,
  confirmDetail: startDetail,
  handler: (params) => start(browserStore, params),
  mcpHandler: (params, ctx) => start(serverStore(ctx.userId), params),
});

const AddItemsParams = z.object({
  kickoffId: z.string().min(1).describe("The kickoff's id (see list_state)."),
  section: z
    .string()
    .min(1)
    .max(32)
    .describe("The section's id in the kickoff's format (list_state lists them)."),
  items: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .max(KICKOFF_ITEM_MAX)
          .describe("The line. For the team's people, their role (may be empty with an owner)."),
        owner: z
          .string()
          .trim()
          .max(TOOL_TEXT_MAX.short)
          .optional()
          .describe("Who owns it, for sections with an owner; for the team's people, the person."),
      })
    )
    .min(1)
    .max(10),
  replace: z
    .boolean()
    .optional()
    .describe("For a section that holds one answer: replace the answer that is there."),
});

type AddReason =
  | "not_found"
  | "example"
  | "unknown_section"
  | "full"
  | "single_filled"
  | "too_large";

/** What add_items does to a kickoff it may write. */
interface AddPlan {
  /** The section, when the kickoff's format has it. */
  def?: KickoffSectionDef;
  /** The lines it adds, as they are stored; none when it adds nothing. */
  added: KickoffItem[];
  /** The kickoff with them, stamped; only when it adds any. */
  written?: Kickoff;
  /** It changes the answer a one-answer section holds. */
  replaces?: boolean;
  /** Why some or all of the lines aren't added. */
  reason?: AddReason;
}

/**
 * add_items' plan, shared by the write and its confirm card so the card
 * names only what is written: each line as one line, its owner kept only
 * where the section has one (a line left with no words is dropped); a line
 * the section holds already skipped; the room left; a one-answer section's
 * replace; and the row's size. It stores nothing.
 */
function planAddItems(k: Kickoff, params: z.infer<typeof AddItemsParams>, now: string): AddPlan {
  const def = kickoffSection(formatOf(k), params.section);
  if (!def) return { added: [], reason: "unknown_section" };
  const current = itemsOf(k, def.id);
  const fresh = params.items
    .map((i) => ({
      text: cutText(oneLine(i.text), KICKOFF_ITEM_MAX),
      owner: def.owner ? cutLine(i.owner ?? "", TOOL_TEXT_MAX.short) : "",
    }))
    .filter((i) => i.text || i.owner);
  const added: KickoffItem[] = [];
  let reason: AddReason | undefined;
  if (def.kind !== "list") {
    if (current.length > 0 && !params.replace) return { def, added, reason: "single_filled" };
    const first = fresh[0];
    // A new answer: where the old one was sent doesn't carry over.
    if (first) added.push({ id: newKickoffItemId(), text: first.text });
  } else {
    const seen = new Set(current.map((i) => `${lineKey(i.text)}\u0000${lineKey(i.owner ?? "")}`));
    let room = roomLeft(def, current);
    for (const i of fresh) {
      const key = `${lineKey(i.text)}\u0000${lineKey(i.owner)}`;
      if (seen.has(key)) continue;
      if (room <= 0) {
        reason = "full";
        break;
      }
      seen.add(key);
      added.push({ id: newKickoffItemId(), text: i.text, ...(i.owner ? { owner: i.owner } : {}) });
      room--;
    }
    if (added.length === 0 && !reason && roomLeft(def, current) === 0) reason = "full";
  }
  if (added.length === 0) return { def, added, ...(reason ? { reason } : {}) };
  const next = def.kind === "list" ? [...current, ...added] : added;
  const written = withSectionItems(k, def.id, next, now);
  if (!fitsRow(written)) return { def, added: [], reason: "too_large" };
  return {
    def,
    added,
    written,
    replaces: def.kind !== "list" && current.length > 0,
    ...(reason ? { reason } : {}),
  };
}

async function addItems(store: Store, params: z.infer<typeof AddItemsParams>) {
  const found = await writable(store, params.kickoffId);
  if (!("kickoff" in found)) {
    return { added: 0, skipped: params.items.length, reason: found.reason as AddReason };
  }
  const plan = planAddItems(found.kickoff, params, nowIso());
  const why = plan.reason ? { reason: plan.reason } : {};
  if (!plan.written) return { added: 0, skipped: params.items.length, ...why };
  await store.put(plan.written);
  const added = plan.added.length;
  return { added, skipped: params.items.length - added, ...why };
}

/**
 * A line on the card as the page writes it (kickoff/markdown's itemLine), so
 * the visitor sees who as well as what: the team's people as "“Ana:
 * Designer”", the person first so a long role can't cut the name off; an
 * owned line as "“Build the API” (Ana)", the owner outside the quote so a
 * long line can't cut it off. The owner counts only where the section has
 * one, as add_items keeps it. "" when the line has no words.
 */
function lineWords(def: KickoffSectionDef, item: { text: string; owner?: string }): string {
  const text = oneLine(item.text);
  const owner = def.owner ? oneLine(item.owner ?? "") : "";
  if (def.id === PEOPLE_SECTION)
    return quotedWords(owner && text ? `${owner}: ${text}` : owner || text);
  if (!owner) return quotedWords(text);
  if (!text) return quotedWords(owner);
  return `${quotedWords(text)} (${cutLine(owner, VALUE_MAX)})`;
}

/**
 * add_items' confirm card line: the kickoff by its name, the section by its
 * label in the kickoff's format (KICKOFF_FORMAT_DEFS), never its id, and the
 * first lines it adds as the page writes them (lineWords: "Kickoff:
 * “Payments liftoff” · Section: Who carries which part · Lines: “Ship the
 * API” (Ana), “Move the cards” (Ben)"). It reads add_items'
 * own plan, so a line already there, or one past the room left, isn't
 * named. A section that holds one answer says when it replaces the answer
 * there. Null, for the arguments read one by one, when the add writes
 * nothing: no such kickoff or section, an example, a full section, no new
 * line with words, a filled answer with no replace, or a row too large.
 */
function addItemsConfirmDetail(params: z.infer<typeof AddItemsParams>): string | null {
  const k = normalizeKickoff((ws().kickoffs ?? []).find((r) => r.id === params.kickoffId));
  if (!k || isExampleId(k.id)) return null;
  const { def, added, written, replaces } = planAddItems(k, params, nowIso());
  if (!def || !written) return null;
  const lines = added.map((i) => lineWords(def, i));
  if (def.kind === "list") {
    return detailLine([
      kickoffField(k),
      ["Section", def.label],
      [lines.length === 1 ? "Line" : "Lines", shownList(lines)],
    ]);
  }
  const fields: DetailField[] = [kickoffField(k), ["Section", def.label], ["Line", lines[0]]];
  if (replaces) fields.push(["Replaces the answer there", ""]);
  return detailLine(fields, fields.length);
}

// ──────── tool.kickoff.add_items ────────
registry.register({
  id: "tool.kickoff.add_items",
  toolId: "tool.kickoff",
  name: "add_items",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add lines to one section of a kickoff, up to the room it has left; a line it already holds is skipped. For a section that holds one answer, pass replace: true to change the answer there. Owners go only where the section has an owner; for a Team Canvas's 'people', the owner is the person and the text their role. Returns {added, skipped, reason?}: reason 'not_found', 'example' (example kickoffs aren't changed), 'unknown_section', 'full' (some or all didn't fit), 'single_filled' or 'too_large'.",
  paramsSchema: AddItemsParams,
  confirmDetail: addItemsConfirmDetail,
  handler: (params) => addItems(browserStore, params),
  mcpHandler: (params, ctx) => addItems(serverStore(ctx.userId), params),
});

const SetSlidersParams = z.object({
  kickoffId: z.string().min(1).describe("The kickoff's id (see list_state)."),
  order: z
    .array(z.string().trim().min(1).max(KICKOFF_SLIDER_LABEL_MAX))
    .min(2)
    .max(TOOL_LIST_MAX.kickoffSliders)
    .describe(
      "Trade-off labels from what holds firm to what gives first, matched with case ignored. A new label is added if there is room; labels left out keep their order after these."
    ),
});

/** The kickoff and its trade-offs in the order set_sliders sets, or why not; its confirm card reads it too. */
function planSliders(
  found: Awaited<ReturnType<typeof writable>>,
  params: z.infer<typeof SetSlidersParams>
) {
  if (!("kickoff" in found)) return { refused: { set: false as const, reason: found.reason } };
  const k = found.kickoff;
  if (!KICKOFF_FORMAT_DEFS[k.format].hasSliders) {
    return { refused: { set: false as const, reason: "no_sliders" as const } };
  }
  const result = withSliderOrder(orderedSliders(k), params.order);
  if (!result.ok) return { refused: { set: false as const, reason: result.reason } };
  return { kickoff: k, sliders: result.sliders };
}

async function setSliders(store: Store, params: z.infer<typeof SetSlidersParams>) {
  const plan = planSliders(await writable(store, params.kickoffId), params);
  if ("refused" in plan) return plan.refused;
  const { kickoff: k, sliders } = plan;
  const now = nowIso();
  await store.put({ ...k, sliders, slidersSetAt: now, updatedAt: now });
  return { set: true as const, order: sliders.map((s) => s.label) };
}

/**
 * set_sliders' confirm card line: the kickoff by its name and its
 * trade-offs by their labels, holds firm first, as the page lists them
 * ("Trade-offs, holds firm first: Date, then Easy to use, then Scope, then
 * Cost"), the ones left out after those named. Null, for the arguments
 * read one by one, when the order would be refused (no such kickoff, an
 * example, a format without sliders, a repeat, too many).
 */
async function slidersDetail(params: z.infer<typeof SetSlidersParams>): Promise<string | null> {
  const plan = planSliders(await browserWritable(params.kickoffId), params);
  if ("refused" in plan) return null;
  return detailLine([
    kickoffField(plan.kickoff),
    ["Trade-offs, holds firm first", sliderOrderText({ sliders: plan.sliders })],
  ]);
}

// ──────── tool.kickoff.set_sliders ────────
registry.register({
  id: "tool.kickoff.set_sliders",
  toolId: "tool.kickoff",
  name: "set_sliders",
  category: "write",
  requiresConfirmation: false,
  description:
    "Put an Inception deck's or trade-off sliders' trade-offs in order, from what holds firm to what gives first, and mark the order as set. Returns {set: true, order}, or {set: false, reason: 'not_found' | 'example' | 'no_sliders' (the format has none) | 'duplicate' | 'too_many'} (8 at most).",
  paramsSchema: SetSlidersParams,
  confirmDetail: slidersDetail,
  handler: (params) => setSliders(browserStore, params),
  mcpHandler: (params, ctx) => setSliders(serverStore(ctx.userId), params),
});

const SetStatusParams = z.object({
  kickoffId: z.string().min(1).describe("The kickoff's id (see list_state)."),
  status: z.enum(KICKOFF_STATUSES).describe("'agreed' once the team agrees it, or 'draft'."),
});

async function setStatus(store: Store, params: z.infer<typeof SetStatusParams>) {
  const found = await writable(store, params.kickoffId);
  if (!("kickoff" in found)) return { updated: false as const, reason: found.reason };
  const k = found.kickoff;
  // Nothing to do only when nothing would change: an agreed kickoff whose
  // words changed since is agreed again, as the page's Agree again does.
  const same = k.status === params.status && (params.status === "draft" || !changedSinceAgreed(k));
  if (same) return { updated: true as const, status: k.status };
  await store.put(withStatus(k, params.status, nowIso()));
  return { updated: true as const, status: params.status };
}

/**
 * set_status' confirm card line: the kickoff by its name, and when Agree
 * changes nothing (already agreed, words unchanged since) or Back to draft
 * nothing (a draft already), that it is so; an agreed kickoff whose words
 * changed since is agreed again, as the page's "Agree again" does. Null,
 * for the arguments read one by one, when the write would be refused (no
 * such kickoff, or an example).
 */
async function statusDetail(params: z.infer<typeof SetStatusParams>): Promise<string | null> {
  const found = await browserWritable(params.kickoffId);
  if (!("kickoff" in found)) return null;
  const k = found.kickoff;
  const fields: DetailField[] = [kickoffField(k)];
  if (params.status === "agreed" && changedSinceAgreed(k)) {
    fields.push(["Agreed again: its words changed since", ""]);
  } else if (k.status === params.status) {
    fields.push([params.status === "agreed" ? "Agreed already" : "A draft already", ""]);
  }
  return detailLine(fields);
}

// ──────── tool.kickoff.set_status ────────
registry.register({
  id: "tool.kickoff.set_status",
  toolId: "tool.kickoff",
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  description:
    "Mark a kickoff agreed (the team agrees it), or put it back to draft. An agreed kickoff whose words changed since is agreed again (its agreed day moves to now). Returns {updated: true, status}, or {updated: false, reason: 'not_found' | 'example'}.",
  paramsSchema: SetStatusParams,
  // One verb either way: the button says which, as the page's Agree it and Back to draft do.
  confirmLabel: ({ status }) =>
    status === "agreed" ? "Agree this kickoff" : "Put this kickoff back to draft",
  confirmDetail: statusDetail,
  handler: (params) => setStatus(browserStore, params),
  mcpHandler: (params, ctx) => setStatus(serverStore(ctx.userId), params),
});
