/**
 * Example Mapping — tool-local actions.
 *
 * Category: Spec Quality (tools plan, phase 2)
 *
 * Agent surface: tool.example_mapping.*
 * Backing CRUD : workspace.example_map.* (create, list, update, delete): one
 *                ExampleMap per story, under its own id ("exmap_…"), kind
 *                EXAMPLE_MAP_KIND.
 *
 *   1. list_state      — every map with its counts, what the map says (the
 *                        page's signals), its verdict, and which rules were
 *                        split into stories of their own. Example maps are
 *                        listed and marked.
 *   2. add_rule        — a rule the story must follow.
 *   3. add_example     — a concrete example under a rule, optionally as
 *                        Given/When/Then (all three or none).
 *   4. add_question    — a question nobody can answer yet, with an owner.
 *   5. answer_question — answer it (or drop it).
 *   6. set_verdict     — ready, split or not yet (null clears).
 *   7. send_to_story   — the rules into the linked story's acceptance
 *                        criteria and the structured examples into its
 *                        Given/When/Then, each once.
 *
 * Every write goes through lib/example-mapping/model, so the caps are the
 * page's and the CRUD's (a map grown past one synced row is refused with
 * reason 'too_big', as the CRUD refuses it), and stamps updatedAt as the
 * page does. The page
 * logs history, not these verbs. Nothing here reaches other people: every
 * verb is the visitor's own data.
 */

import { nanoid } from "nanoid";
import { z } from "zod";
import { registry } from "../registry";
import { countWords, detailLine, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  EXAMPLE_MAP_KIND,
  EXAMPLE_MAP_VERDICTS,
  type ExampleMap,
  type HandoffLink,
  type Story,
} from "@/lib/stores/workspace-types";
import { stampStoryWrite } from "@/lib/sprints/story-status";
import { cleanStoryFields } from "@/lib/stories/fields";
import { isExampleId } from "@/lib/utils/example-id";
import {
  ANSWER_MAX,
  CARD_ID_PREFIX,
  CARD_TEXT_MAX,
  GWT_MAX,
  MAP_TOO_BIG,
  VERDICT_LABEL,
  examplesOf,
  exampleRoomProblem,
  mapCounts,
  mapSignals,
  newestFirst,
  questionRoomProblem,
  readMap,
  ruleOf,
  readMaps,
  rowTooBig,
  ruleRoomProblem,
  storyLink,
  storyWritePlan,
  touched,
  withExample,
  withQuestion,
  withQuestionPatch,
  withRule,
  withVerdict,
  type LinkIsLive,
} from "@/lib/example-mapping/model";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_STORY = "workspace:story";

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  maps: () => Promise<ExampleMap[]>;
  map: (id: string) => Promise<ExampleMap | null>;
  putMap: (m: ExampleMap) => Promise<void>;
  stories: () => Promise<Story[]>;
  story: (id: string) => Promise<Story | null>;
  putStory: (s: Story) => Promise<void>;
}

const browserStore: Store = {
  maps: async () => ws().exampleMaps ?? [],
  map: async (id) => (ws().exampleMaps ?? []).find((m) => m.id === id) ?? null,
  putMap: async (m) => ws().upsertExampleMap(m),
  stories: async () => ws().stories ?? [],
  story: async (id) => (ws().stories ?? []).find((s) => s.id === id) ?? null,
  // The store stamps and cleans every story write itself.
  putStory: async (s) => ws().upsertStory(s),
};

const serverStore = (userId: string): Store => ({
  maps: () => serverListEntities<ExampleMap>(userId, EXAMPLE_MAP_KIND),
  map: (id) => serverGetEntity<ExampleMap>(userId, EXAMPLE_MAP_KIND, id),
  putMap: async (m) => {
    await serverUpsertEntity<ExampleMap>(userId, EXAMPLE_MAP_KIND, m);
  },
  stories: () => serverListEntities<Story>(userId, KIND_STORY),
  story: (id) => serverGetEntity<Story>(userId, KIND_STORY, id),
  putStory: async (s) => {
    // Stamped and cleaned as workspace.story.* does on the server.
    const current = await serverGetEntity<Story>(userId, KIND_STORY, s.id);
    await serverUpsertEntity<Story>(
      userId,
      KIND_STORY,
      stampStoryWrite(cleanStoryFields(s), current ?? undefined)
    );
  },
});

/** A link to a backlog story is live while the story is there. */
const liveIn = (stories: readonly Story[]): LinkIsLive => {
  const ids = new Set(stories.map((s) => s.id));
  return (l: HandoffLink) => l.route === "backlog-story" && ids.has(l.targetId);
};

async function load(store: Store, id: string): Promise<ExampleMap | null> {
  const raw = await store.map(id);
  return raw ? readMap(raw) : null;
}

const NOT_FOUND = { reason: "not_found" as const, message: "No example map has that id." };

/** A change that would take the map past one synced row, refused as the CRUD and the page refuse it. */
const TOO_BIG = { reason: "too_big" as const, message: MAP_TOO_BIG };

/** A new card's id, as the page makes one. */
const newCardId = (kind: keyof typeof CARD_ID_PREFIX) => `${CARD_ID_PREFIX[kind]}${nanoid(8)}`;

/** The map a confirm card reads: this browser's, read as the verbs read it. */
const browserMap = (id: string) => load(browserStore, id);

/** The map as a confirm card names it, by its title. */
const mapField = (map: ExampleMap): DetailField => ["Map", quotedWords(map.title)];

/* ── list_state ──────────────────────────────────────────────────────── */

async function listState(store: Store) {
  const [rows, stories] = await Promise.all([store.maps(), store.stories()]);
  const isLive = liveIn(stories);
  const byId = new Map(stories.map((s) => [s.id, s]));
  const maps = newestFirst(readMaps(rows));
  return {
    total: maps.filter((m) => !isExampleId(m.id)).length,
    maps: maps.map((m) => {
      const story = m.storyId ? byId.get(m.storyId) : undefined;
      return {
        id: m.id,
        example: isExampleId(m.id),
        title: m.title,
        storyId: m.storyId ?? null,
        storyTitle: story?.title ?? null,
        verdict: m.verdict ?? null,
        timeboxMinutes: m.timeboxMinutes ?? null,
        sentAt: m.sentAt ?? null,
        counts: mapCounts(m),
        signals: mapSignals(m).map((s) => s.text),
        rules: m.rules.map((r) => ({
          id: r.id,
          text: r.text,
          splitInto: storyLink(r.sentTo, isLive)?.targetId ?? null,
          examples: examplesOf(m, r.id).map((e) => ({
            id: e.id,
            text: e.text,
            ...(e.given ? { given: e.given, when: e.when, then: e.then } : {}),
          })),
        })),
        questions: m.questions.map((q) => ({
          id: q.id,
          text: q.text,
          ruleId: q.ruleId ?? null,
          owner: q.owner ?? null,
          status: q.status,
          answer: q.answer ?? null,
        })),
        updatedAt: m.updatedAt,
      };
    }),
  };
}

// ──────── tool.example_mapping.list_state ────────
registry.register({
  id: "tool.example_mapping.list_state",
  toolId: "tool.example_mapping",
  name: "list_state",
  category: "read",
  description:
    "Summarise the example maps, newest change first. Returns {total (example maps left out), maps:{id, example (true for one from Load example), title, storyId|null (the backlog story it maps), storyTitle|null, verdict ('ready'|'split'|'not-yet')|null, timeboxMinutes|null, sentAt|null (when its rules and examples last went to the story), counts:{rules, examples, structured, open, answered, dropped}, signals:string[] (what the map says, as the page shows it), rules:{id, text, splitInto|null (the story 'Split by rule' made), examples:{id, text, given?, when?, then?}[]}[], questions:{id, text, ruleId|null, owner|null, status, answer|null}[], updatedAt}[]}. Create, rename or delete a map with workspace.example_map.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_p, ctx) => listState(serverStore(ctx.userId)),
});

/* ── add_rule ────────────────────────────────────────────────────────── */

const MapId = z.string().min(1).describe("The map's id (see list_state).");
const CardText = (what: string) => z.string().trim().min(1).max(CARD_TEXT_MAX).describe(what);

const AddRuleParams = z.object({
  mapId: MapId,
  text: CardText("The rule, one short sentence a tester could check."),
});

/**
 * The map add_rule writes, or why not: no such map, no room (or a blank
 * rule), or a map grown past one row. Shared with its confirm line.
 */
function planAddRule(map: ExampleMap | null, p: z.infer<typeof AddRuleParams>, id: string) {
  if (!map) return NOT_FOUND;
  const next = withRule(map, p.text, id, nowIso());
  if (!next) return { reason: "full" as const, message: ruleRoomProblem(map) ?? "" };
  if (rowTooBig(next, map)) return TOO_BIG;
  return { map, next };
}

async function addRule(store: Store, p: z.infer<typeof AddRuleParams>) {
  const id = newCardId("rule");
  const plan = planAddRule(await load(store, p.mapId), p, id);
  if ("reason" in plan) return { added: false as const, ...plan };
  await store.putMap(plan.next);
  return { added: true as const, ruleId: id, rules: plan.next.rules.length };
}

/**
 * add_rule's confirm card line: the map by its title and the rule, quoted
 * ("Map: “Checkout coupons” · Rule: “A coupon expires”"). Null, for the
 * arguments read one by one, when add_rule would refuse.
 */
async function addRuleDetail(p: z.infer<typeof AddRuleParams>): Promise<string | null> {
  const plan = planAddRule(await browserMap(p.mapId), p, newCardId("rule"));
  if ("reason" in plan) return null;
  return detailLine([mapField(plan.map), ["Rule", quotedWords(p.text)]]);
}

registry.register({
  id: "tool.example_mapping.add_rule",
  toolId: "tool.example_mapping",
  name: "add_rule",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a rule (a business rule or acceptance criterion) to an example map. Returns {added: true, ruleId, rules}, or {added: false, reason: 'not_found' | 'full' | 'too_big', message} (12 rules at most: more is several stories; too_big: the map would pass one saved row).",
  paramsSchema: AddRuleParams,
  confirmDetail: addRuleDetail,
  handler: (p) => addRule(browserStore, p),
  mcpHandler: (p, ctx) => addRule(serverStore(ctx.userId), p),
});

/* ── add_example ─────────────────────────────────────────────────────── */

const GwtPart = z.string().trim().min(1).max(GWT_MAX);

const AddExampleParams = z
  .object({
    mapId: MapId,
    ruleId: z.string().min(1).describe("The rule it illustrates (see list_state)."),
    text: CardText("The example in one line, with real names and numbers."),
    given: GwtPart.optional(),
    when: GwtPart.optional(),
    then: GwtPart.optional(),
  })
  .refine(
    (p) =>
      [p.given, p.when, p.then].every((v) => v === undefined) ||
      [p.given, p.when, p.then].every((v) => v !== undefined),
    { message: "Give Given, When and Then all three, or none." }
  );

/**
 * The map add_example writes, or why not: no such map, no such rule or no
 * room under it, nothing to add, or a map grown past one row. Shared with
 * its confirm line.
 */
function planAddExample(map: ExampleMap | null, p: z.infer<typeof AddExampleParams>, id: string) {
  if (!map) return NOT_FOUND;
  const problem = exampleRoomProblem(map, p.ruleId);
  if (problem) return { reason: "refused" as const, message: problem };
  const next = withExample(map, p, id, nowIso());
  if (!next) return { reason: "refused" as const, message: "Nothing to add." };
  if (rowTooBig(next, map)) return TOO_BIG;
  return { map, next };
}

async function addExample(store: Store, p: z.infer<typeof AddExampleParams>) {
  const id = newCardId("example");
  const plan = planAddExample(await load(store, p.mapId), p, id);
  if ("reason" in plan) return { added: false as const, ...plan };
  await store.putMap(plan.next);
  return { added: true as const, exampleId: id, examples: plan.next.examples.length };
}

/**
 * add_example's confirm card line: the map by its title, the rule it goes
 * under by its text, and the example, quoted. Null, for the arguments read
 * one by one, when add_example would refuse.
 */
async function addExampleDetail(p: z.infer<typeof AddExampleParams>): Promise<string | null> {
  const plan = planAddExample(await browserMap(p.mapId), p, newCardId("example"));
  if ("reason" in plan) return null;
  return detailLine([
    mapField(plan.map),
    ["Rule", quotedWords(ruleOf(plan.map, p.ruleId)?.text ?? "")],
    ["Example", quotedWords(p.text)],
  ]);
}

registry.register({
  id: "tool.example_mapping.add_example",
  toolId: "tool.example_mapping",
  name: "add_example",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a concrete example under one rule of an example map, optionally written as Given/When/Then (all three or none). Returns {added: true, exampleId, examples}, or {added: false, reason: 'not_found' | 'refused' | 'too_big', message} (10 examples a rule, 60 a map; too_big: the map would pass one saved row).",
  paramsSchema: AddExampleParams,
  confirmDetail: addExampleDetail,
  handler: (p) => addExample(browserStore, p),
  mcpHandler: (p, ctx) => addExample(serverStore(ctx.userId), p),
});

/* ── add_question ────────────────────────────────────────────────────── */

const AddQuestionParams = z.object({
  mapId: MapId,
  text: CardText("The question nobody in the room can answer yet."),
  ruleId: z.string().min(1).optional().describe("The rule it is about, when it is about one."),
  owner: z
    .string()
    .trim()
    .max(CARD_TEXT_MAX)
    .optional()
    .describe("Who will find the answer: a name from the team, spelled as on the Team page."),
});

/**
 * The map add_question writes, and the question as it is saved, or why
 * not: no such map, a rule not on it, no room, or a map grown past one row.
 * Shared with its confirm line.
 */
function planAddQuestion(map: ExampleMap | null, p: z.infer<typeof AddQuestionParams>, id: string) {
  if (!map) return NOT_FOUND;
  if (p.ruleId && !map.rules.some((r) => r.id === p.ruleId)) {
    return { reason: "refused" as const, message: "That rule isn't on the map." };
  }
  const next = withQuestion(map, p, id, nowIso());
  const question = next?.questions.find((q) => q.id === id);
  if (!next || !question) {
    return { reason: "full" as const, message: questionRoomProblem(map) ?? "" };
  }
  if (rowTooBig(next, map)) return TOO_BIG;
  return { map, next, question };
}

async function addQuestion(store: Store, p: z.infer<typeof AddQuestionParams>) {
  const id = newCardId("question");
  const plan = planAddQuestion(await load(store, p.mapId), p, id);
  if ("reason" in plan) return { added: false as const, ...plan };
  await store.putMap(plan.next);
  return { added: true as const, questionId: id, open: mapCounts(plan.next).open };
}

/**
 * add_question's confirm card line: the map by its title and the question,
 * quoted, then as the question's card says it: who finds out, and the rule
 * it is about by its text. Null, for the arguments read one by one, when
 * add_question would refuse.
 */
async function addQuestionDetail(p: z.infer<typeof AddQuestionParams>): Promise<string | null> {
  const plan = planAddQuestion(await browserMap(p.mapId), p, newCardId("question"));
  if ("reason" in plan) return null;
  const { map, question } = plan;
  const fields: DetailField[] = [mapField(map), ["Question", quotedWords(question.text)]];
  if (question.owner) fields.push(["", `${question.owner} finds out`]);
  const rule = question.ruleId ? ruleOf(map, question.ruleId) : undefined;
  if (rule) fields.push(["About", quotedWords(rule.text)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.example_mapping.add_question",
  toolId: "tool.example_mapping",
  name: "add_question",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add an open question to an example map, optionally about one rule and with the owner who will find the answer. Returns {added: true, questionId, open}, or {added: false, reason: 'not_found' | 'refused' | 'full' | 'too_big', message} (20 questions at most; too_big: the map would pass one saved row).",
  paramsSchema: AddQuestionParams,
  confirmDetail: addQuestionDetail,
  handler: (p) => addQuestion(browserStore, p),
  mcpHandler: (p, ctx) => addQuestion(serverStore(ctx.userId), p),
});

/* ── answer_question ─────────────────────────────────────────────────── */

const AnswerParams = z.object({
  mapId: MapId,
  questionId: z.string().min(1).describe("The question's id (see list_state)."),
  answer: z
    .string()
    .trim()
    .max(ANSWER_MAX)
    .optional()
    .describe("The answer. Needed to mark it answered."),
  status: z
    .enum(["answered", "dropped", "open"])
    .optional()
    .describe("answered (default with an answer), dropped (no longer matters), or open again."),
});

type AnswerInput = z.infer<typeof AnswerParams>;

/** The status answer_question sets: the one given, else answered with an answer, else none. */
const answerStatus = (p: AnswerInput) => p.status ?? (p.answer?.trim() ? "answered" : undefined);

const NO_QUESTION = { reason: "not_found" as const, message: "No such question." };

/**
 * The map answer_question writes, the question, the status and the answer
 * it writes (undefined: the answer stays; "": cleared), or why not: no such
 * map or question, no answer or status, an answered question with no
 * answer, or a map grown past one row. Shared with its confirm line.
 */
function planAnswer(map: ExampleMap | null, p: AnswerInput) {
  if (!map) return NOT_FOUND;
  const q = map.questions.find((x) => x.id === p.questionId);
  if (!q) return NO_QUESTION;
  const answer = p.answer?.trim();
  const status = answerStatus(p);
  if (!status) return { reason: "refused" as const, message: "Give an answer or a status." };
  if (status === "answered" && !(answer || q.answer)) {
    return { reason: "refused" as const, message: "An answered question needs its answer." };
  }
  // A blank answer clears it, except on an answered question, which keeps
  // the one it has: an answered question always has its answer.
  const writesAnswer = answer !== undefined && (answer !== "" || status !== "answered");
  const next = withQuestionPatch(
    map,
    p.questionId,
    { status, ...(writesAnswer ? { answer } : {}) },
    nowIso()
  );
  if (!next) return NO_QUESTION;
  if (rowTooBig(next, map)) return TOO_BIG;
  return { map, next, question: q, status, answer: writesAnswer ? answer : undefined };
}

async function answerQuestion(store: Store, p: AnswerInput) {
  const plan = planAnswer(await load(store, p.mapId), p);
  if ("reason" in plan) return { updated: false as const, ...plan };
  await store.putMap(plan.next);
  return { updated: true as const, status: plan.status, open: mapCounts(plan.next).open };
}

/**
 * answer_question's confirm card line: the map by its title, the question
 * by its words, and the answer it writes, quoted, or "Clears the answer"
 * (the verb, set by confirmLabel, says whether it answers, drops or opens
 * it again). Null, for the arguments read one by one, when answer_question
 * would refuse.
 */
async function answerDetail(p: AnswerInput): Promise<string | null> {
  const plan = planAnswer(await browserMap(p.mapId), p);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [mapField(plan.map), ["Question", quotedWords(plan.question.text)]];
  if (plan.answer !== undefined) {
    fields.push(plan.answer ? ["Answer", quotedWords(plan.answer)] : ["Clears the answer", ""]);
  }
  return detailLine(fields);
}

registry.register({
  id: "tool.example_mapping.answer_question",
  toolId: "tool.example_mapping",
  name: "answer_question",
  category: "write",
  requiresConfirmation: false,
  description:
    "Answer an example map's question (status answered, the default when an answer is given), drop it, or open it again. Returns {updated: true, status, open}, or {updated: false, reason: 'not_found' | 'refused' | 'too_big', message}.",
  paramsSchema: AnswerParams,
  // One verb three ways: the button says which will happen.
  confirmLabel: (p) => {
    const status = answerStatus(p);
    return status === "dropped"
      ? "Drop this question"
      : status === "open"
        ? "Open this question again"
        : "Answer this question";
  },
  confirmDetail: answerDetail,
  handler: (p) => answerQuestion(browserStore, p),
  mcpHandler: (p, ctx) => answerQuestion(serverStore(ctx.userId), p),
});

/* ── set_verdict ─────────────────────────────────────────────────────── */

const VerdictParams = z.object({
  mapId: MapId,
  verdict: z
    .enum(EXAMPLE_MAP_VERDICTS)
    .nullable()
    .describe(
      "ready (to build), split (by rule: too big), not-yet (waiting on answers); null clears."
    ),
});

/** The map set_verdict writes, or why not: no such map, or one grown past one row. */
function planVerdict(map: ExampleMap | null, p: z.infer<typeof VerdictParams>) {
  if (!map) return NOT_FOUND;
  const next = withVerdict(map, p.verdict, nowIso());
  if (rowTooBig(next, map)) return TOO_BIG;
  return { map, next };
}

async function setVerdict(store: Store, p: z.infer<typeof VerdictParams>) {
  const plan = planVerdict(await load(store, p.mapId), p);
  if ("reason" in plan) return { updated: false as const, ...plan };
  await store.putMap(plan.next);
  return { updated: true as const, verdict: p.verdict };
}

/**
 * set_verdict's confirm card line: the map by its title and the verdict as
 * the page's toggle says it, or "Clears the verdict" for null. Null, for
 * the arguments read one by one, when set_verdict would refuse.
 */
async function verdictDetail(p: z.infer<typeof VerdictParams>): Promise<string | null> {
  const plan = planVerdict(await browserMap(p.mapId), p);
  if ("reason" in plan) return null;
  return detailLine([
    mapField(plan.map),
    p.verdict ? ["Verdict", VERDICT_LABEL[p.verdict]] : ["Clears the verdict", ""],
  ]);
}

registry.register({
  id: "tool.example_mapping.set_verdict",
  toolId: "tool.example_mapping",
  name: "set_verdict",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set what the team decided about an example map's story: ready, split or not-yet (null clears). Splitting into stories is done on the page. Returns {updated: true, verdict} or {updated: false, reason: 'not_found' | 'too_big', message}.",
  paramsSchema: VerdictParams,
  confirmDetail: verdictDetail,
  handler: (p) => setVerdict(browserStore, p),
  mcpHandler: (p, ctx) => setVerdict(serverStore(ctx.userId), p),
});

/* ── send_to_story ───────────────────────────────────────────────────── */

const SendParams = z.object({ mapId: MapId });

/**
 * What send_to_story writes: the map, its story, the story's write plan and
 * the map stamped; or why not: no such map, an example map, no story linked
 * (or one gone), criteria that would run too long, or a map grown past one
 * row. Shared with its confirm line.
 */
async function planSend(store: Store, p: z.infer<typeof SendParams>) {
  const map = await load(store, p.mapId);
  if (!map) return NOT_FOUND;
  if (isExampleId(map.id)) {
    return { reason: "example" as const, message: "Example maps aren't sent." };
  }
  if (!map.storyId) {
    return {
      reason: "no_story" as const,
      message: "The map isn't linked to a backlog story. Add it to the backlog on the page first.",
    };
  }
  const story = await store.story(map.storyId);
  if (!story) {
    return { reason: "no_story" as const, message: "Its story is no longer in the workspace." };
  }
  const write = storyWritePlan(story, map);
  if (!write.ok) return { reason: "too_long" as const, message: write.problem };
  const stamped = touched(map, { sentAt: nowIso() }, nowIso());
  // Checked before the story is written, so a refusal changes nothing.
  if (rowTooBig(stamped, map)) return TOO_BIG;
  return { map, story, write, stamped };
}

async function sendToStory(store: Store, p: z.infer<typeof SendParams>) {
  const plan = await planSend(store, p);
  if ("reason" in plan) return { sent: false as const, ...plan };
  const { story, write, stamped } = plan;
  if (!write.unchanged) await store.putStory(write.next);
  await store.putMap(stamped);
  return {
    sent: true as const,
    storyId: story.id,
    rules: write.rules,
    examples: write.examples,
    notSent: write.notSent.length,
  };
}

/**
 * send_to_story's confirm card line: the map and its story by their titles,
 * and what goes, as the page's toast counts it ("2 rules and 1 example"), or
 * that the story already has them. Null, for the arguments read one by one,
 * when send_to_story would refuse.
 */
async function sendDetail(p: z.infer<typeof SendParams>): Promise<string | null> {
  const plan = await planSend(browserStore, p);
  if ("reason" in plan) return null;
  const { map, story, write } = plan;
  return detailLine([
    mapField(map),
    ["Story", quotedWords(story.title)],
    write.unchanged
      ? ["Already has these rules and examples", ""]
      : [
          "Sends",
          `${countWords(write.rules, "rule")} and ${countWords(write.examples, "example")}`,
        ],
  ]);
}

registry.register({
  id: "tool.example_mapping.send_to_story",
  toolId: "tool.example_mapping",
  name: "send_to_story",
  category: "write",
  requiresConfirmation: false,
  description:
    "Write an example map's rules into its linked story's acceptance criteria (as '- rule' lines, each once) and its Given/When/Then examples into the story's scenarios (each once, 20 at most). Returns {sent: true, storyId, rules, examples, notSent} or {sent: false, reason: 'not_found' | 'example' | 'no_story' | 'too_long' | 'too_big', message}. Refused when no story is linked or the criteria would pass 2,000 characters.",
  paramsSchema: SendParams,
  confirmDetail: sendDetail,
  handler: (p) => sendToStory(browserStore, p),
  mcpHandler: (p, ctx) => sendToStory(serverStore(ctx.userId), p),
});
