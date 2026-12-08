/**
 * Team Structure Game — tool-local actions.
 *
 * Category: Change Management (tools plan, phase 3)
 *
 * Agent surface: tool.meddlers.*
 * Backing CRUD : workspace.meddlers_game.* (create, list, update, delete):
 *                one MeddlersGame per game, under its own id
 *                ("meddlers_…"), kind MEDDLERS_GAME_KIND.
 *
 *   1. list_state     — every game with its people's labels, structures
 *                       (teams and who is in them), challenges, ratings,
 *                       each structure's mean and lowest score, what's
 *                       still open, the choice and whether its plan is
 *                       still there.
 *   2. start_game     — a new game with its people: typed labels, the team
 *                       by name or by role, or placeholders.
 *   3. add_structure  — a structure with its teams and who is in them.
 *   4. set_placements — people moved between a structure's teams.
 *   5. add_challenge  — a challenge, typed or drawn from the deck.
 *   6. rate           — how well a structure copes with a challenge, 1–5.
 *   7. choose         — the structure chosen.
 *   8. remove_game    — the game deleted.
 *
 * Every read goes through lib/meddlers/model's reader, as the page does;
 * every write stamps updatedAt. People are named by their labels, and a
 * label that is only the base of numbered ones ("Developer" when there are
 * "Developer 1" and "Developer 2") is refused with the candidates. Example
 * games are listed and marked, and every write to one is refused
 * ("example"). Plan the move and Put on the team map stay on the page:
 * they write into Reteaming and the team map, with one Undo. The live
 * rating round is the page's. Nothing here reaches other people.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverDeleteEntity,
  serverGetEntity,
  serverListEntities,
  serverUpsertEntity,
} from "../server-store";
import {
  MEDDLERS_GAME_KIND,
  MEDDLERS_MAX,
  ORG_TEAM_TYPES,
  RETEAMING_KIND,
  type MeddlersGame,
  type MeddlersPeopleSource,
  type MeddlersPerson,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { CHALLENGE_DECK, drawChallenge } from "@/lib/meddlers/deck";
import {
  NAME_MAX,
  blankGame,
  compareStructures,
  findPerson,
  fitsRow,
  labelKey,
  newGameId,
  normalizeGame,
  oneLine,
  peopleFromSource,
  readMeddlersGames,
  structureGaps,
  structureOf,
  unplacedIn,
  withChallenge,
  withChosen,
  withPlacement,
  withRating,
  withStructure,
} from "@/lib/meddlers/model";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_TEAM = "workspace:teamMember";

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (g: MeddlersGame) => Promise<void>;
  remove: (id: string) => Promise<void>;
  roster: () => Promise<TeamMember[]>;
  /** The reteamings' ids, to say whether a game's plan is still there. */
  reteamingIds: () => Promise<string[]>;
}

const ids = (rows: unknown): string[] =>
  Array.isArray(rows)
    ? rows.flatMap((r) =>
        r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string"
          ? [(r as { id: string }).id]
          : []
      )
    : [];

const browserStore: Store = {
  list: async () => ws().meddlersGames ?? [],
  get: async (id) => (ws().meddlersGames ?? []).find((g) => g.id === id) ?? null,
  put: async (g) => ws().upsertMeddlersGame(g),
  remove: async (id) => ws().removeMeddlersGame(id),
  roster: async () => ws().teamMembers ?? [],
  reteamingIds: async () => ids(ws().reteamings),
};

const serverStore = (userId: string): Store => ({
  list: () => serverListEntities<MeddlersGame>(userId, MEDDLERS_GAME_KIND),
  get: (id) => serverGetEntity<MeddlersGame>(userId, MEDDLERS_GAME_KIND, id),
  put: async (g) => {
    await serverUpsertEntity<MeddlersGame>(userId, MEDDLERS_GAME_KIND, g);
  },
  remove: (id) => serverDeleteEntity(userId, MEDDLERS_GAME_KIND, id),
  roster: () => serverListEntities<TeamMember>(userId, KIND_TEAM),
  reteamingIds: async () => ids(await serverListEntities(userId, RETEAMING_KIND)),
});

/** The game to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ game: MeddlersGame } | { reason: "not_found" | "example" }> {
  const g = normalizeGame(await store.get(id));
  if (!g) return { reason: "not_found" };
  if (isExampleId(g.id)) return { reason: "example" };
  return { game: g };
}

/** The game saved with updatedAt stamped, or "too_big" when the row would pass the cap. */
async function save(store: Store, g: MeddlersGame): Promise<"too_big" | null> {
  const next = { ...g, updatedAt: nowIso() };
  if (!fitsRow(next)) return "too_big";
  await store.put(next);
  return null;
}

const labelOf = (g: MeddlersGame, id: string) => g.people.find((p) => p.id === id)?.label ?? id;

/**
 * Each label as one of the game's people, or the first that isn't: unknown
 * (`unknown_person`) or only the base of numbered labels (`ambiguous_label`,
 * with its candidates).
 */
function peopleByLabel(
  g: MeddlersGame,
  labels: readonly string[]
):
  | { people: MeddlersPerson[] }
  | { reason: "unknown_person"; label: string }
  | { reason: "ambiguous_label"; label: string; candidates: string[] } {
  const out: MeddlersPerson[] = [];
  for (const label of labels) {
    const found = findPerson(g, label);
    if (!found) return { reason: "unknown_person", label };
    if ("ambiguous" in found) {
      return { reason: "ambiguous_label", label, candidates: found.ambiguous };
    }
    out.push(found.person);
  }
  return { people: out };
}

/* ──────── list_state ──────── */

async function listState(store: Store) {
  const games = readMeddlersGames(await store.list());
  const plans = new Set(await store.reteamingIds());
  return {
    total: games.filter((g) => !isExampleId(g.id)).length,
    games: games.map((g) => ({
      id: g.id,
      example: isExampleId(g.id),
      title: g.title,
      context: g.context ?? null,
      peopleFrom: g.peopleFrom ?? null,
      people: g.people.map((p) => p.label),
      structures: g.structures.map((s) => ({
        id: s.id,
        name: s.name,
        today: s.today === true,
        teams: s.teams.map((t) => ({
          id: t.id,
          name: t.name,
          type: t.type ?? null,
          people: t.people.map((id) => labelOf(g, id)),
        })),
        unplaced: unplacedIn(g, s).map((p) => p.label),
      })),
      challenges: g.challenges.map((c) => ({ id: c.id, text: c.text })),
      ratings: g.ratings.map((r) => ({
        structureId: r.structureId,
        challengeId: r.challengeId,
        score: r.score,
        source: r.source,
        answers: r.answers ?? null,
      })),
      compare: compareStructures(g),
      gaps: structureGaps(g),
      chosenId: g.chosenId ?? null,
      planned: Boolean(g.reteamingId && plans.has(g.reteamingId)),
    })),
  };
}

registry.register({
  id: "tool.meddlers.list_state",
  toolId: "tool.meddlers",
  name: "list_state",
  category: "read",
  description:
    "Summarise the Team Structure Games, newest change first: up to four ways to set up the teams, tried against challenges. Returns {total (examples left out), games: {id, example (true for an example from Load example; never written), title, context|null, peopleFrom ('names'|'roles'|'typed'|'placeholders'|null), people (labels), structures: {id, name, today (how it is today), teams: {id, name, type|null, people (labels)}[], unplaced (labels)}[], challenges: {id, text}[], ratings: {structureId, challengeId, score (1–5), source ('typed'|'room'), answers|null}[], compare: {structureId, name, mean|null, lowest|null, rated}[], gaps: {structureId, name, lines}[] (what's still open), chosenId|null, planned (the reteaming made from the choice is still there)}[]}. Plan the move and Put on the team map happen on the page.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ──────── start_game ──────── */

const Label = z.string().trim().min(1).max(MEDDLERS_MAX.label);

const StartParams = z.object({
  title: z.string().trim().min(1).max(MEDDLERS_MAX.title),
  context: z.string().trim().max(MEDDLERS_MAX.context).optional(),
  people: z
    .array(Label)
    .max(MEDDLERS_MAX.people)
    .optional()
    .describe("The people as typed: names or labels."),
  fromRoster: z
    .enum(["names", "roles"])
    .optional()
    .describe(
      "Take the team from the Team page: by name, or by role ('Developer 1', 'Developer 2'; no role: 'Person 1')."
    ),
  placeholders: z
    .number()
    .int()
    .min(1)
    .max(MEDDLERS_MAX.people)
    .optional()
    .describe("Make 'Person 1' … 'Person n' instead of names."),
});

async function startGame(store: Store, params: z.infer<typeof StartParams>) {
  let source: MeddlersPeopleSource;
  let people: MeddlersPerson[];
  if (params.people && params.people.length > 0) {
    source = "typed";
    people = peopleFromSource("typed", { typed: params.people });
  } else if (params.fromRoster) {
    source = params.fromRoster;
    people = peopleFromSource(source, { roster: await store.roster() });
  } else if (params.placeholders) {
    source = "placeholders";
    people = peopleFromSource("placeholders", { placeholders: params.placeholders });
  } else {
    return { created: false as const, reason: "no_people" as const };
  }
  if (people.length === 0) return { created: false as const, reason: "no_people" as const };
  const g = blankGame({
    id: newGameId(),
    values: {
      title: oneLine(params.title),
      ...(params.context ? { context: params.context } : {}),
      source,
      people,
    },
    now: nowIso(),
  });
  await store.put(g);
  return { created: true as const, gameId: g.id, people: people.map((p) => p.label) };
}

registry.register({
  id: "tool.meddlers.start_game",
  toolId: "tool.meddlers",
  name: "start_game",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a Team Structure Game with its people: typed names or labels (people), the team from the Team page by name or by role (fromRoster; example members left out), or placeholders. A role only one person has still names them: use placeholders when that would make people feel exposed. Returns {created: true, gameId, people (the labels)}, or {created: false, reason: 'no_people'}.",
  paramsSchema: StartParams,
  handler: (params) => startGame(browserStore, params),
  mcpHandler: (params, ctx) => startGame(serverStore(ctx.userId), params),
});

/* ──────── add_structure ──────── */

const AddStructureParams = z.object({
  gameId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1)
    .max(NAME_MAX)
    .describe("The structure's name, such as 'By customer journey'."),
  today: z
    .boolean()
    .optional()
    .describe("This is how the teams are set up today (one structure at most)."),
  teams: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(NAME_MAX),
        type: z.enum(ORG_TEAM_TYPES).optional(),
        people: z
          .array(Label)
          .max(MEDDLERS_MAX.people)
          .optional()
          .describe("Its people, by label."),
      })
    )
    .max(MEDDLERS_MAX.teams),
});

async function addStructure(store: Store, params: z.infer<typeof AddStructureParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { added: false as const, reason: found.reason };
  let g = found.game;
  if (g.structures.length >= MEDDLERS_MAX.structures) {
    return { added: false as const, reason: "full" as const };
  }
  if (params.today && g.structures.some((s) => s.today)) {
    return { added: false as const, reason: "today_taken" as const };
  }
  const placed = new Set<string>();
  const teams: { people: MeddlersPerson[] }[] = [];
  for (const t of params.teams) {
    const found = peopleByLabel(g, t.people ?? []);
    if (!("people" in found)) return { added: false as const, ...found };
    for (const p of found.people) {
      if (placed.has(p.id)) {
        return { added: false as const, reason: "placed_twice" as const, label: p.label };
      }
      placed.add(p.id);
    }
    teams.push({ people: found.people });
  }
  const made = withStructure(g, { name: params.name, today: params.today, teams: params.teams });
  if ("problem" in made)
    return { added: false as const, reason: "invalid" as const, problem: made.problem };
  g = made.game;
  const s = structureOf(g, made.structureId)!;
  s.teams.forEach((t, i) => {
    for (const p of teams[i]?.people ?? []) g = withPlacement(g, s.id, p.id, t.id);
  });
  const problem = await save(store, g);
  if (problem) return { added: false as const, reason: problem };
  const saved = structureOf(g, made.structureId)!;
  return {
    added: true as const,
    structureId: saved.id,
    unplaced: unplacedIn(g, saved).map((p) => p.label),
  };
}

registry.register({
  id: "tool.meddlers.add_structure",
  toolId: "tool.meddlers",
  name: "add_structure",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a structure (a way to set up the teams) to a game: its name, whether it's how it is today, and its teams (name, an optional type: 'stream-aligned', 'platform', 'enabling' or 'complicated-subsystem', and its people by label; each team named once, ignoring case, and each person in one team at most). Returns {added: true, structureId, unplaced (labels in no team)}, or {added: false, reason}: 'not_found', 'example', 'full' (four structures), 'today_taken', 'unknown_person' (with label), 'ambiguous_label' (with label and candidates: say which), 'placed_twice' (with label), 'invalid' (with problem: such as a team named twice), 'too_big'.",
  paramsSchema: AddStructureParams,
  handler: (params) => addStructure(browserStore, params),
  mcpHandler: (params, ctx) => addStructure(serverStore(ctx.userId), params),
});

/* ──────── set_placements ──────── */

const SetPlacementsParams = z.object({
  gameId: z.string().min(1),
  structureId: z.string().min(1),
  placements: z
    .array(
      z.object({
        label: Label,
        team: z
          .string()
          .trim()
          .max(NAME_MAX)
          .nullable()
          .describe("The team's name in this structure; null: not placed."),
      })
    )
    .min(1)
    .max(MEDDLERS_MAX.people),
});

async function setPlacements(store: Store, params: z.infer<typeof SetPlacementsParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { set: false as const, reason: found.reason };
  let g = found.game;
  const s = structureOf(g, params.structureId);
  if (!s) return { set: false as const, reason: "unknown_structure" as const };
  for (const place of params.placements) {
    const team = place.team ? s.teams.find((t) => labelKey(t.name) === labelKey(place.team)) : null;
    if (place.team && !team) {
      return { set: false as const, reason: "unknown_team" as const, team: place.team };
    }
    const who = peopleByLabel(g, [place.label]);
    if (!("people" in who)) return { set: false as const, ...who };
    g = withPlacement(g, s.id, who.people[0].id, team ? team.id : null);
  }
  const problem = await save(store, g);
  if (problem) return { set: false as const, reason: problem };
  return {
    set: true as const,
    unplaced: unplacedIn(g, structureOf(g, s.id)!).map((p) => p.label),
  };
}

registry.register({
  id: "tool.meddlers.set_placements",
  toolId: "tool.meddlers",
  name: "set_placements",
  category: "write",
  requiresConfirmation: false,
  description:
    "Place people in a structure's teams, by label and team name (null: not placed). Each person is in one team at most, so placing someone moves them. Returns {set: true, unplaced (labels in no team)}, or {set: false, reason}: 'not_found', 'example', 'unknown_structure', 'unknown_team' (with team), 'unknown_person' (with label), 'ambiguous_label' (with label and candidates), 'too_big'.",
  paramsSchema: SetPlacementsParams,
  handler: (params) => setPlacements(browserStore, params),
  mcpHandler: (params, ctx) => setPlacements(serverStore(ctx.userId), params),
});

/* ──────── add_challenge ──────── */

const AddChallengeParams = z.object({
  gameId: z.string().min(1),
  text: z
    .string()
    .trim()
    .min(1)
    .max(MEDDLERS_MAX.challenge)
    .optional()
    .describe("The challenge, one sentence. Absent: one is drawn from the built-in deck."),
});

async function addChallenge(store: Store, params: z.infer<typeof AddChallengeParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { added: false as const, reason: found.reason };
  const g = found.game;
  if (g.challenges.length >= MEDDLERS_MAX.challenges) {
    return { added: false as const, reason: "full" as const };
  }
  let line = params.text;
  let deckId: string | undefined;
  if (!line) {
    const card = drawChallenge(CHALLENGE_DECK, g);
    if (!card) return { added: false as const, reason: "deck_empty" as const };
    line = card.text;
    deckId = card.id;
  }
  const made = withChallenge(g, line, deckId);
  if ("problem" in made) return { added: false as const, reason: "already_there" as const };
  const problem = await save(store, made.game);
  if (problem) return { added: false as const, reason: problem };
  const challenge = made.game.challenges.find((c) => c.id === made.challengeId)!;
  return { added: true as const, challenge: { id: challenge.id, text: challenge.text } };
}

registry.register({
  id: "tool.meddlers.add_challenge",
  toolId: "tool.meddlers",
  name: "add_challenge",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a challenge to try the structures against: the text given, or one drawn from the built-in deck that isn't in the game yet. Returns {added: true, challenge: {id, text}}, or {added: false, reason}: 'not_found', 'example', 'full' (16 challenges), 'deck_empty', 'already_there', 'too_big'.",
  paramsSchema: AddChallengeParams,
  handler: (params) => addChallenge(browserStore, params),
  mcpHandler: (params, ctx) => addChallenge(serverStore(ctx.userId), params),
});

/* ──────── rate ──────── */

const RateParams = z.object({
  gameId: z.string().min(1),
  structureId: z.string().min(1),
  challengeId: z.string().min(1),
  score: z.number().int().min(1).max(5).describe("How well it copes: 1 badly … 5 very well."),
});

async function rate(store: Store, params: z.infer<typeof RateParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { set: false as const, reason: found.reason };
  const g = found.game;
  if (!structureOf(g, params.structureId)) {
    return { set: false as const, reason: "unknown_structure" as const };
  }
  if (!g.challenges.some((c) => c.id === params.challengeId)) {
    return { set: false as const, reason: "unknown_challenge" as const };
  }
  const problem = await save(
    store,
    withRating(g, {
      structureId: params.structureId,
      challengeId: params.challengeId,
      score: params.score,
      source: "typed",
    })
  );
  if (problem) return { set: false as const, reason: problem };
  return { set: true as const };
}

registry.register({
  id: "tool.meddlers.rate",
  toolId: "tool.meddlers",
  name: "rate",
  category: "write",
  requiresConfirmation: false,
  description:
    "Rate how well a structure copes with a challenge, 1 (badly) to 5 (very well), replacing any rating of that pair. Returns {set: true}, or {set: false, reason}: 'not_found', 'example', 'unknown_structure', 'unknown_challenge'.",
  paramsSchema: RateParams,
  handler: (params) => rate(browserStore, params),
  mcpHandler: (params, ctx) => rate(serverStore(ctx.userId), params),
});

/* ──────── choose ──────── */

const ChooseParams = z.object({ gameId: z.string().min(1), structureId: z.string().min(1) });

async function choose(store: Store, params: z.infer<typeof ChooseParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { chosen: false as const, reason: found.reason };
  if (!structureOf(found.game, params.structureId)) {
    return { chosen: false as const, reason: "unknown_structure" as const };
  }
  const problem = await save(store, withChosen(found.game, params.structureId));
  if (problem) return { chosen: false as const, reason: problem };
  return { chosen: true as const };
}

registry.register({
  id: "tool.meddlers.choose",
  toolId: "tool.meddlers",
  name: "choose",
  category: "write",
  requiresConfirmation: false,
  description:
    "Choose the structure the team will move to. Plan the move then turns it into a reteaming, on the page. Choosing another structure lets go of the plan made from the old choice (its reteaming stays in Reteaming), so list_state's planned turns false. Returns {chosen: true}, or {chosen: false, reason}: 'not_found', 'example', 'unknown_structure'.",
  paramsSchema: ChooseParams,
  handler: (params) => choose(browserStore, params),
  mcpHandler: (params, ctx) => choose(serverStore(ctx.userId), params),
});

/* ──────── remove_game ──────── */

const RemoveParams = z.object({ gameId: z.string().min(1) });

async function removeGame(store: Store, params: z.infer<typeof RemoveParams>) {
  const found = await writable(store, params.gameId);
  if (!("game" in found)) return { removed: false as const, reason: found.reason };
  await store.remove(found.game.id);
  return { removed: true as const };
}

registry.register({
  id: "tool.meddlers.remove_game",
  toolId: "tool.meddlers",
  name: "remove_game",
  category: "write",
  requiresConfirmation: true,
  confirmLabel: "Delete this game",
  description:
    "Delete a Team Structure Game. A reteaming or teams on the map it made stay. Returns {removed: true}, or {removed: false, reason}: 'not_found', 'example'.",
  paramsSchema: RemoveParams,
  handler: (params) => removeGame(browserStore, params),
  mcpHandler: (params, ctx) => removeGame(serverStore(ctx.userId), params),
});
