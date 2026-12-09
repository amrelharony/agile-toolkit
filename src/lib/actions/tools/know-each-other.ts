/**
 * Know Each Other — tool-local actions.
 *
 * Category: Team Health & Maturity (tools plan, phase 3)
 *
 * Agent surface: tool.know_each_other.*
 * Backing data: one `KnowProfile` row per person (KNOW_PROFILE_KIND), with
 *               no CRUD on purpose: people's own words (manuals, maps, game
 *               facts, Johari words) are never read by an agent. The
 *               prompt lists are the tool store `agile-toolkit:know-each-
 *               other`, written over MCP with serverPatchUserStateBlob (the
 *               key is on SERVER_WRITABLE_BLOB_KEYS).
 *
 *   1. list_state    — who has entries and how much each has filled in, as
 *                      names and counts only, plus the prompt lists.
 *   2. get_fill_link — the fill-in link (/know-each-other/fill#ask=…) that
 *                      asks people to write their own entries; nothing is
 *                      saved, and nothing anyone writes comes back here.
 *   3. add_person    — a person with no entries yet (the Team page's
 *                      spelling and id when the name is on it).
 *   4. set_prompts   — add prompts to a list, or replace it.
 *   5. remove_person — everything saved about one person (always asks).
 *
 * Rows are read through lib/know-each-other/model's reader everywhere.
 * No verb ever returns an answer, a map item, a fact or a Johari word.
 * Example rows are listed and marked, left out of the totals, and never
 * removed here (Clear example does that on the page). The live game on
 * everyone's phones is the room verbs' (tool.quiz.*); while it is live in
 * this tab, remove_person refuses anyone its deck holds. The page logs
 * history, not these verbs. Nothing here reaches other people.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  detailLine,
  quotedList,
  quotedWords,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverDeleteEntity,
  serverGetEntity,
  serverGetUserStateBlob,
  serverListEntities,
  serverPatchUserStateBlob,
  serverUpsertEntity,
} from "../server-store";
import {
  KNOW_MAX,
  KNOW_PARTS,
  KNOW_PROFILE_KIND,
  type KnowPart,
  type KnowProfile,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import { KNOW_PART_HEADINGS } from "@/lib/know-each-other/credit";
import { newKnowHeadId, newKnowProfileId } from "@/lib/know-each-other/ids";
import { inLiveGame } from "@/lib/know-each-other/live";
import {
  checkPerson,
  factProgress,
  isOnTeam,
  manualProgress,
  mapProgress,
  newKnowProfile,
  notStarted,
  partsHeld,
  peopleWhoLeft,
  readKnowProfiles,
} from "@/lib/know-each-other/model";
import { makeFillLink } from "@/lib/know-each-other/pack";
import { KNOW_PROMPT_PARTS, type KnowPromptPart } from "@/lib/know-each-other/prompts";
import {
  KNOW_STORE_KEY,
  addPrompts,
  normalizeKnowSettings,
  promptListMax,
  promptsOf,
  withPrompts,
  type KnowSettings,
} from "@/lib/know-each-other/state";
import { hydrateKnowSettings, knowSettings, updateKnowSettings } from "@/lib/know-each-other/store";
import { KNOW_WORD_SETS, wordSet } from "@/lib/know-each-other/words";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_TEAM = "workspace:teamMember";

/** What set_prompts' description says about an open page (BUG-S14). */
const DIRTY_TAB =
  "Over MCP it writes the user's synced data; a page open with a change not yet saved keeps its own copy.";

/** Where the verbs read and write: the browser's stores, or the user's rows on the server. */
interface Store {
  profiles: () => Promise<unknown[]>;
  put: (p: KnowProfile) => Promise<void>;
  remove: (id: string) => Promise<void>;
  roster: () => Promise<TeamMember[]>;
  settings: () => Promise<KnowSettings>;
  /** Run a plan on the stored settings and write what it returns (null: nothing). */
  writeSettings: (plan: (s: KnowSettings) => KnowSettings | null) => Promise<boolean>;
  /** The Working Agreement's rule ids, as its hand-off route reads them. */
  ruleIds: () => Promise<string[]>;
  /** Whether a live game in this tab holds the person (never over MCP). */
  inRoom: (profileId: string) => boolean;
}

/** The agreement's rule ids (none when there is none). */
const ruleIdsOf = (raw: unknown): string[] =>
  raw ? normalizeAgreement(raw).rules.map((r) => r.id) : [];

const browserStore: Store = {
  profiles: async () => ws().knowProfiles ?? [],
  put: async (p) => ws().upsertKnowProfile(p),
  remove: async (id) => ws().removeKnowProfile(id),
  roster: async () => ws().teamMembers ?? [],
  settings: async () => {
    await hydrateKnowSettings();
    return knowSettings();
  },
  writeSettings: async (plan) => {
    await hydrateKnowSettings();
    return updateKnowSettings(plan);
  },
  ruleIds: async () => ruleIdsOf((ws().workingAgreements ?? []).find((d) => d.id === WA_ID)),
  inRoom: (profileId) => inLiveGame(profileId),
};

const serverStore = (userId: string): Store => ({
  profiles: () => serverListEntities<KnowProfile>(userId, KNOW_PROFILE_KIND),
  put: async (p) => {
    await serverUpsertEntity<KnowProfile>(userId, KNOW_PROFILE_KIND, p);
  },
  remove: (id) => serverDeleteEntity(userId, KNOW_PROFILE_KIND, id),
  roster: () => serverListEntities<TeamMember>(userId, KIND_TEAM),
  settings: async () => normalizeKnowSettings(await serverGetUserStateBlob(userId, KNOW_STORE_KEY)),
  writeSettings: async (plan) => {
    const r = await serverPatchUserStateBlob(userId, KNOW_STORE_KEY, (current) => {
      const next = plan(normalizeKnowSettings(current));
      return next ? normalizeKnowSettings(next) : null;
    });
    return r.written;
  },
  ruleIds: async () => ruleIdsOf(await serverGetEntity(userId, WA_KIND, WA_ID)),
  inRoom: () => false,
});

/* ── list_state ──────────────────────────────────────────────────────── */

/** How many of a person's answers were proposed as rules that are still in the Working Agreement. */
function sentToAgreement(p: KnowProfile, rules: ReadonlySet<string>): number {
  let n = 0;
  for (const items of Object.values(p.manual?.answers ?? {})) {
    for (const item of items) {
      if ((item.sentTo ?? []).some((l) => l.route === "agreement-rule" && rules.has(l.targetId))) {
        n++;
      }
    }
  }
  return n;
}

async function listState(store: Store) {
  const profiles = readKnowProfiles(await store.profiles());
  const roster = await store.roster();
  const settings = await store.settings();
  const rules = new Set(await store.ruleIds());
  const real = profiles.filter((p) => !isExampleId(p.id));
  const held = real.map(partsHeld);
  return {
    people: real.length,
    withManual: held.filter((h) => h.manual).length,
    withMap: held.filter((h) => h.map).length,
    withFacts: held.filter((h) => h.facts).length,
    factsToPlay: real.reduce((n, p) => n + (p.facts ?? []).filter((f) => !f.playedAt).length, 0),
    windows: real.reduce((n, p) => n + (p.windows ?? []).length, 0),
    leftTheTeam: peopleWhoLeft(real, roster).map((p) => ({ profileId: p.id, name: p.name })),
    notStarted: notStarted(real, roster).map((m) => m.name),
    prompts: {
      manual: settings.manualPrompts,
      map: settings.mapBranches,
      facts: settings.factPrompts,
      factsAsked: settings.factsAsked,
      wordSet: { id: settings.wordSetId, name: wordSet(settings.wordSetId).name },
    },
    wordSets: KNOW_WORD_SETS.map((s) => ({ id: s.id, name: s.name })),
    profiles: profiles.map((p) => {
      const facts = factProgress(p);
      return {
        id: p.id,
        example: isExampleId(p.id),
        name: p.name,
        onTeam: isOnTeam(p, roster),
        manual: manualProgress(p, settings.manualPrompts),
        map: mapProgress(p),
        facts: { count: facts.count, inGame: facts.played },
        johari: (p.windows ?? []).map((w) => ({
          set: w.setId,
          ownWords: (w.self ?? []).length,
          people: w.peers?.people ?? null,
        })),
        sentToAgreement: sentToAgreement(p, rules),
        repliedAt: p.repliedAt ?? null,
        updatedAt: p.updatedAt,
      };
    }),
  };
}

// ──────── tool.know_each_other.list_state ────────
registry.register({
  id: "tool.know_each_other.list_state",
  toolId: "tool.know_each_other",
  name: "list_state",
  category: "read",
  description:
    "Summarise Know Each Other: who has entries and how much each person has filled in, as names and counts only. It never returns what anyone wrote: no answer, map item, game fact or Johari word. Returns {people, withManual, withMap, withFacts, factsToPlay (facts not in a game yet), windows, leftTheTeam: {profileId, name}[] (entries of people no longer on the Team page), notStarted (Team page names with no entries yet), prompts: {manual, map, facts: {id, label, text}[] (the prompt lists), factsAsked, wordSet: {id, name}}, wordSets: {id, name}[], profiles: {id, example, name, onTeam, manual: {answered, of}, map: {branches, items}, facts: {count, inGame}, johari: {set, ownWords (how many), people (how many picked, or null)}[], sentToAgreement (answers proposed as rules still in the Working Agreement), repliedAt|null, updatedAt}[]}. Example people (from Load example) are listed and marked, but left out of the totals.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── get_fill_link ───────────────────────────────────────────────────── */

const GetFillLinkParams = z.object({
  parts: z
    .array(z.enum(KNOW_PARTS))
    .min(1)
    .max(KNOW_PARTS.length)
    .optional()
    .describe(
      "Which parts the link asks for: 'manual' (user manual), 'map' (personal map), 'facts' (game facts) and 'words' (their own Johari words). Left out, the page's own choice."
    ),
  host: z
    .string()
    .trim()
    .max(KNOW_MAX.name)
    .optional()
    .describe("The facilitator's name, shown at the top of the fill-in page."),
});

type GetFillLinkResult =
  | { ok: true; path: string; chars: number }
  | { ok: false; reason: "too_long" | "nothing_to_ask" };

async function getFillLink(
  store: Store,
  params: z.infer<typeof GetFillLinkParams>
): Promise<GetFillLinkResult> {
  const made = makeFillLink(await store.settings(), { parts: params.parts, host: params.host });
  if (!made.ok) return { ok: false, reason: made.reason };
  return { ok: true, path: made.path, chars: made.path.length };
}

// ──────── tool.know_each_other.get_fill_link ────────
registry.register({
  id: "tool.know_each_other.get_fill_link",
  toolId: "tool.know_each_other",
  name: "get_fill_link",
  category: "read",
  description:
    "Make the fill-in link that asks people to write their own Know Each Other entries on their own device. It carries the prompt lists (left out when they are the starter lists), how many game facts to ask for, the Johari word set and the facilitator's name if given, all after the #, which browsers never send to a server. Nothing is saved, and nothing anyone writes comes back to Amr: each person sends their reply code to the facilitator, who pastes it on the page. Returns {ok: true, path: '/know-each-other/fill#ask=…' (put the site's address in front), chars (the path's length)}, or {ok: false, reason: 'too_long' (ask for fewer parts, or shorten some prompts) | 'nothing_to_ask' (no part asked for has anything to ask)}.",
  paramsSchema: GetFillLinkParams,
  handler: (params) => getFillLink(browserStore, params),
  mcpHandler: (params, ctx) => getFillLink(serverStore(ctx.userId), params),
});

/* ── add_person ──────────────────────────────────────────────────────── */

const AddPersonParams = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(KNOW_MAX.name)
    .describe("The person's name; the Team page's spelling is used when it's there."),
});

async function addPerson(store: Store, params: z.infer<typeof AddPersonParams>) {
  const profiles = readKnowProfiles(await store.profiles());
  const roster = await store.roster();
  const checked = checkPerson(params.name, profiles, roster);
  if (!checked.ok) {
    const reason =
      checked.code === "exists" || checked.code === "full" ? checked.code : "invalid_name";
    return { created: false as const, reason };
  }
  const now = nowIso();
  const p = newKnowProfile(checked.values, newKnowProfileId(), now);
  await store.put(p);
  return { created: true as const, profileId: p.id, onTeam: Boolean(checked.values.memberId) };
}

// ──────── tool.know_each_other.add_person ────────
registry.register({
  id: "tool.know_each_other.add_person",
  toolId: "tool.know_each_other",
  name: "add_person",
  category: "write",
  requiresConfirmation: false,
  description: `Add a person to Know Each Other, with no entries yet; they fill in their own on the page or from a fill-in link. A name on the Team page takes its spelling and is marked on the team. Returns {created: true, profileId, onTeam}, or {created: false, reason: 'exists' (they already have entries here) | 'full' (${KNOW_MAX.profiles} people at most) | 'invalid_name'}.`,
  paramsSchema: AddPersonParams,
  handler: (params) => addPerson(browserStore, params),
  mcpHandler: (params, ctx) => addPerson(serverStore(ctx.userId), params),
});

/* ── set_prompts ─────────────────────────────────────────────────────── */

const SetPromptsParams = z.object({
  part: z
    .enum(KNOW_PROMPT_PARTS)
    .describe(
      "'manual' (user manual prompts, 10 at most), 'map' (personal map branches, 8 at most) or 'facts' (fact prompts for the guessing game, 10 at most)."
    ),
  items: z
    .array(
      z.object({
        label: z
          .string()
          .trim()
          .min(1)
          .max(KNOW_MAX.promptLabel)
          .describe("A short name: 'How I like feedback'."),
        text: z
          .string()
          .trim()
          .min(1)
          .max(KNOW_MAX.promptText)
          .describe("The question people answer."),
      })
    )
    .min(1)
    .max(KNOW_MAX.prompts),
  replace: z
    .boolean()
    .optional()
    .describe("Replace the whole list with these, instead of adding them at the end."),
});

type SetPromptsResult =
  | { set: true; count: number; skipped: number }
  | { set: false; reason: "full" | "nothing_new" | "not_saved" };

/** What set_prompts would make of a part's list, or why it refuses: shared by the handler and its card. */
function planPrompts(s: KnowSettings, params: z.infer<typeof SetPromptsParams>) {
  const part: KnowPromptPart = params.part;
  const before = promptsOf(s, part);
  const current = params.replace ? [] : before;
  const { list, added, skipped } = addPrompts(current, params.items, part, newKnowHeadId);
  if (added.length === 0) {
    const full = !params.replace && current.length >= promptListMax(part);
    return { reason: full ? ("full" as const) : ("nothing_new" as const) };
  }
  return { before, list, added, skipped };
}

/** Each part's list as its tab heads it: the User manual's Prompts, the Personal map's Branches, Game facts' Fact prompts. */
const PROMPT_LIST_WORDS: Readonly<Record<KnowPromptPart, string>> = {
  manual: `${KNOW_PART_HEADINGS.manual} prompts`,
  map: `${KNOW_PART_HEADINGS.map} branches`,
  facts: "Fact prompts",
};

/** One or more of a part's lines, as the page counts them ("1 branch", "3 prompts"). */
const lineWords = (n: number, part: KnowPromptPart) =>
  part === "map" ? `${n} ${n === 1 ? "branch" : "branches"}` : countWords(n, "prompt");

/** "User manual prompts: “Focus”, “Feedback” · In place of: “Best ways to reach me”, “What I need” and 8 more · 1 prompt skipped". */
async function setPromptsDetail(params: z.infer<typeof SetPromptsParams>) {
  const plan = planPrompts(await browserStore.settings(), params);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [
    [PROMPT_LIST_WORDS[params.part], quotedList(plan.added.map((l) => l.label))],
  ];
  if (params.replace && plan.before.length > 0) {
    fields.push(["In place of", quotedList(plan.before.map((l) => l.label))]);
  }
  if (plan.skipped > 0) fields.push(["", `${lineWords(plan.skipped, params.part)} skipped`]);
  return detailLine(fields);
}

async function setPrompts(
  store: Store,
  params: z.infer<typeof SetPromptsParams>
): Promise<SetPromptsResult> {
  // What the plan decided, read after the write (it may run more than once over MCP).
  const out: { result: SetPromptsResult } = { result: { set: false, reason: "nothing_new" } };
  const written = await store.writeSettings((s) => {
    const plan = planPrompts(s, params);
    if (plan.reason) {
      out.result = { set: false, reason: plan.reason };
      return null;
    }
    out.result = { set: true, count: plan.list.length, skipped: plan.skipped };
    return withPrompts(s, params.part, plan.list);
  });
  if (out.result.set && !written) return { set: false, reason: "not_saved" };
  return out.result;
}

// ──────── tool.know_each_other.set_prompts ────────
registry.register({
  id: "tool.know_each_other.set_prompts",
  toolId: "tool.know_each_other",
  name: "set_prompts",
  category: "write",
  requiresConfirmation: false,
  description: `Add prompts to one of Know Each Other's lists, or replace the list (replace: true). A prompt whose label or question the list already has is skipped (case and spaces ignored), and so is anything past the list's cap. Nobody's answers change: answers to a prompt that leaves the list stay with their person, under its old label. Returns {set: true, count (the list's size now), skipped}, or {set: false, reason: 'full' | 'nothing_new' | 'not_saved' (this browser couldn't save its settings)}. ${DIRTY_TAB}`,
  paramsSchema: SetPromptsParams,
  confirmDetail: setPromptsDetail,
  handler: (params) => setPrompts(browserStore, params),
  mcpHandler: (params, ctx) => setPrompts(serverStore(ctx.userId), params),
});

/* ── remove_person ───────────────────────────────────────────────────── */

const RemovePersonParams = z.object({
  profileId: z.string().min(1).max(64).describe("The person's profile id (see list_state)."),
});

type RemovePersonInput = z.infer<typeof RemovePersonParams>;

/** The person remove_person removes, or why not; shared with its confirm line. */
async function removable(store: Store, params: RemovePersonInput) {
  const p = readKnowProfiles(await store.profiles()).find((x) => x.id === params.profileId);
  if (!p) return { removed: false as const, reason: "not_found" as const };
  if (isExampleId(p.id)) return { removed: false as const, reason: "example" as const };
  if (store.inRoom(p.id)) return { removed: false as const, reason: "in_room" as const };
  return { person: p };
}

async function removePerson(store: Store, params: RemovePersonInput) {
  const found = await removable(store, params);
  if ("reason" in found) return found;
  await store.remove(found.person.id);
  return { removed: true as const, name: found.person.name };
}

/** Each part as the page's removal note names it ("their manual, map, game facts and Johari words"). */
const PART_WORDS: Readonly<Record<KnowPart, string>> = {
  manual: "manual",
  map: "map",
  facts: "game facts",
  words: "Johari words",
};

/**
 * remove_person's confirm card line: the person by their name, then what of
 * theirs goes, in the page's removal note's words ("Person: “Ana” · Removes
 * their manual, map and game facts"), or "Nothing filled in yet". Never an
 * answer, a fact or a word. Null, for the arguments read one by one, when
 * remove_person would refuse.
 */
async function removePersonDetail(params: RemovePersonInput): Promise<string | null> {
  const found = await removable(browserStore, params);
  if ("reason" in found) return null;
  const held = partsHeld(found.person);
  const parts = KNOW_PARTS.filter((part) => held[part]).map((part) => PART_WORDS[part]);
  const last = parts.pop();
  const what = last
    ? `Removes their ${parts.length > 0 ? `${parts.join(", ")} and ` : ""}${last}`
    : "";
  return detailLine([
    ["Person", quotedWords(found.person.name)],
    [what || "Nothing filled in yet", ""],
  ]);
}

// ──────── tool.know_each_other.remove_person ────────
registry.register({
  id: "tool.know_each_other.remove_person",
  toolId: "tool.know_each_other",
  name: "remove_person",
  category: "write",
  requiresConfirmation: true,
  confirmLabel: "Remove this person's entries",
  description:
    "Remove everything saved in Know Each Other about one person: their user manual, personal map, game facts and Johari words. Rules already proposed to the Working Agreement stay there. Returns {removed: true, name}, or {removed: false, reason: 'not_found' | 'example' (example people go with Clear example on the page) | 'in_room' (a game on everyone's phones holds them: end it first)}.",
  paramsSchema: RemovePersonParams,
  confirmDetail: removePersonDetail,
  handler: (params) => removePerson(browserStore, params),
  mcpHandler: (params, ctx) => removePerson(serverStore(ctx.userId), params),
});
