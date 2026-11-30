/**
 * Know Each Other's fill-in links: the link that carries the questions out
 * to each person, and the reply code that carries their answers back.
 *
 * There is no room and no server. The facilitator's page packs the prompt
 * lists into a link (`/know-each-other/fill#ask=…`, a fragment, so browsers
 * never send it to a server); the person's fill-in page reads it, keeps
 * their draft in that tab, and makes a reply code; they send the code to
 * the facilitator however they like, who pastes it in (or opens the
 * `/know-each-other#reply=…` link it came in).
 *
 * - **Ask** (the link): base64url JSON `{v:1, h?, p, f, m?, b?, g?, w?}`, at
 *   most KNOW_PACK_MAX_CHARS. `h` is the facilitator's name, `p` the parts
 *   asked for ("m" user manual, "b" personal map, "f" game facts, "w" own
 *   Johari words, in that order), `f` how many facts (0 when "f" isn't
 *   asked), `m` and `b` the prompts and branches as `[id, label, question]`,
 *   `g` the first three fact prompts' questions as ideas, `w` the word set.
 *   `m`, `b` and `g` are left out when they are the starter lists, so a link
 *   on the starter lists fits a QR code; the reader then uses the starters.
 * - **Reply** (the code): "KE1." + base64url JSON `{v:1, i, t, n, m?, b?, g?,
 *   w?}`, at most KNOW_REPLY_MAX_CHARS a code. `i` is the reply's id, `t` how
 *   many codes it came in, `n` the person's name, `m` the answers as
 *   `[promptId or "", label, answer]`, `b` the branches as `[branchId or "",
 *   label, things[]]`, `g` the facts and `w` the own words `{s: set, p: word
 *   ids}`. A reply that doesn't fit one code is split into one code per
 *   part (user manual; personal map; facts with own words), each with the
 *   same `i`, `n` and `t`. At every cap each part fits, even in a script of 3
 *   bytes a character.
 * - **Every read is hostile**: size first, then a strict shape (no unknown
 *   keys), text through `wellFormed` and `cleanText` / `cleanName` and
 *   refused over its cap (never cut), prompt and branch ids of the sectioned
 *   kit's shape, and words from the set only.
 *
 * Both are packed, not sealed: anyone holding a link or a code can read it,
 * which the pages say. Packing goes through the base's `packJson` /
 * `unpackJson` (src/lib/utils/hash-pack.ts), which make every string
 * well-formed and refuse bad base64url, bytes and JSON.
 *
 * Pure and server-safe (Amr's `get_fill_link` uses it): no store, no React.
 */

import { nanoid } from "nanoid";
import { cleanName, cleanText, shareableText } from "@/lib/realtime/sanitize";
import { SECTION_ID_PATTERN, hasPlaceholder, lineKey } from "@/lib/sectioned/model";
import {
  KNOW_MAX,
  KNOW_PARTS,
  KNOW_WORD_SET_IDS,
  type KnowPart,
  type KnowWordSetId,
} from "@/lib/stores/workspace-types";
import { packJson, unpackJson } from "@/lib/utils/hash-pack";
import { wellFormed } from "@/lib/utils/well-formed";
import { starterPrompts, promptLine, type KnowPromptLine } from "./prompts";
import { DEFAULT_FACTS_ASKED, type KnowSettings } from "./state";
import { DEFAULT_WORD_SET, wordSet } from "./words";

/** The fill-in page. */
export const KNOW_FILL_PATH = "/know-each-other/fill";
/** The facilitator's page, where a reply link opens. */
export const KNOW_PAGE_PATH = "/know-each-other";
/** The longest ask a link carries, in base64url characters (Poker's cap). */
export const KNOW_PACK_MAX_CHARS = 6000;
/** Every reply code starts with this. */
export const KNOW_REPLY_PREFIX = "KE1.";
/** The longest reply code, the prefix included. */
export const KNOW_REPLY_MAX_CHARS = 14_000;
/** The longest reply code a "Copy link" carries (Poker's link length). */
export const KNOW_REPLY_LINK_MAX = 6000;
/** Text pasted into Paste replies: more than this is never a few replies. */
export const KNOW_PASTE_MAX_CHARS = 200_000;
/** The most replies one paste brings in. */
export const KNOW_REPLIES_MAX = 20;
/** The most fact prompts a link carries as ideas. */
export const KNOW_FACT_IDEAS = 3;

/** Why a link can't be made. */
export const KNOW_LINK_TOO_LONG =
  "Too long for one link: ask for fewer parts, or shorten some prompts.";
export const KNOW_LINK_NOTHING = "Pick at least one part to ask for.";
/** Why a reply can't be made: one part alone is over a code's cap. */
export const KNOW_PART_TOO_LONG = "Shorten some answers: this part is too long to send.";

/** Each part's letter in a link. */
const PART_LETTER: Record<KnowPart, string> = { manual: "m", map: "b", facts: "f", words: "w" };
const PARTS_RE = /^m?b?f?w?$/;
const CODE_CHARS_RE = /^[A-Za-z0-9_-]+$/;
const REPLY_ID_RE = /^[A-Za-z0-9_-]{8}$/;
const REPLY_CODE_RE = /KE1\.[A-Za-z0-9_-]+/g;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).every((k) => keys.includes(k));

const isCount = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Read from a link or a code: refused over `max`, never cut; null when blank or holding hidden characters. */
function strictLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string" || raw.length > max) return null;
  return cleanText(wellFormed(raw), max);
}

function strictName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > KNOW_MAX.name) return null;
  return cleanName(wellFormed(raw), KNOW_MAX.name);
}

/* ── The ask (the link) ─────────────────────────────────────────────── */

/** What a fill-in link asks for, read clean. */
export interface FillAsk {
  /** The facilitator's name, or null ("the facilitator"). */
  host: string | null;
  /** The parts asked for, in KNOW_PARTS order; never empty. */
  parts: KnowPart[];
  /** The user manual prompts ([] when not asked). */
  manual: KnowPromptLine[];
  /** The personal map's branches ([] when not asked). */
  map: KnowPromptLine[];
  /** The first fact prompts' questions, as ideas ([] when facts aren't asked). */
  factIdeas: string[];
  /** How many facts: 1 to 3 when facts are asked, else 0. */
  facts: number;
  /** The word set own words come from. */
  wordSetId: KnowWordSetId;
}

const starterLines = (part: "manual" | "map") => starterPrompts(part).map(promptLine);
const starterIdeas = () =>
  starterPrompts("facts")
    .slice(0, KNOW_FACT_IDEAS)
    .map((p) => p.text);

/** What the fill-in page asks when its address has no `#ask=`: the starter lists, every part. */
export function defaultFillAsk(): FillAsk {
  return {
    host: null,
    parts: [...KNOW_PARTS],
    manual: starterLines("manual"),
    map: starterLines("map"),
    factIdeas: starterIdeas(),
    facts: DEFAULT_FACTS_ASKED,
    wordSetId: DEFAULT_WORD_SET,
  };
}

/**
 * Text a person typed on their own page (the facilitator's name for a link,
 * a writer's answers): one line, hidden direction and control characters
 * stripped rather than refused (pasted text often holds one the person
 * can't see), cut to `max`. "" when nothing is left. What a link or a code
 * carries in is still read strictly.
 */
export function typedText(raw: string, max: number): string {
  return shareableText(wellFormed(raw), max);
}

/** The facilitator's own name for a link: one line, at most 80; null when blank. */
function hostName(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  return typedText(raw, KNOW_MAX.name) || null;
}

/**
 * A prompt list as a link carries it: each line's hidden characters
 * stripped (the strict reader would refuse the whole link over one), a
 * line left blank by that dropped, and so is a label the list then holds
 * twice.
 */
function linkLines(list: readonly KnowPromptLine[]): KnowPromptLine[] {
  const out: KnowPromptLine[] = [];
  const labels = new Set<string>();
  for (const l of list) {
    const label = typedText(l.label, KNOW_MAX.promptLabel);
    const text = typedText(l.text, KNOW_MAX.promptText);
    if (!label || !text || labels.has(lineKey(label))) continue;
    labels.add(lineKey(label));
    out.push({ id: l.id, label, text });
  }
  return out;
}

/**
 * What a link made from these settings asks: `parts` (the settings' link
 * parts when left out), each only when it has something to ask (a list
 * with prompts, at least one fact), and the facilitator's name if given.
 * Null when nothing is left to ask.
 */
export function fillAskFor(
  settings: Pick<
    KnowSettings,
    "manualPrompts" | "mapBranches" | "factPrompts" | "factsAsked" | "wordSetId" | "linkParts"
  >,
  opts: { parts?: readonly KnowPart[]; host?: string } = {}
): FillAsk | null {
  const wanted = new Set<KnowPart>(opts.parts ?? settings.linkParts);
  const manual = linkLines(settings.manualPrompts);
  const map = linkLines(settings.mapBranches);
  const parts = KNOW_PARTS.filter(
    (p) =>
      wanted.has(p) &&
      (p !== "manual" || manual.length > 0) &&
      (p !== "map" || map.length > 0) &&
      (p !== "facts" || settings.factsAsked > 0)
  );
  if (parts.length === 0) return null;
  const has = (p: KnowPart) => parts.includes(p);
  return {
    host: hostName(opts.host),
    parts,
    manual: has("manual") ? manual : [],
    map: has("map") ? map : [],
    factIdeas: has("facts")
      ? settings.factPrompts
          .slice(0, KNOW_FACT_IDEAS)
          .map((p) => typedText(p.text, KNOW_MAX.promptText))
          .filter(Boolean)
      : [],
    facts: has("facts") ? Math.min(settings.factsAsked, KNOW_MAX.facts) : 0,
    wordSetId: settings.wordSetId,
  };
}

const sameLines = (a: readonly KnowPromptLine[], b: readonly KnowPromptLine[]) =>
  a.length === b.length &&
  a.every((x, i) => x.id === b[i].id && x.label === b[i].label && x.text === b[i].text);

const sameTexts = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export type PackedAsk = { ok: true; code: string } | { ok: false; reason: "too_long" };

/** The ask as a link's code, the starter lists left out; refused over KNOW_PACK_MAX_CHARS. */
export function packFillAsk(ask: FillAsk): PackedAsk {
  const has = (p: KnowPart) => ask.parts.includes(p);
  const body: Record<string, unknown> = { v: 1 };
  if (ask.host) body.h = ask.host;
  body.p = ask.parts.map((p) => PART_LETTER[p]).join("");
  body.f = has("facts") ? ask.facts : 0;
  if (has("manual") && !sameLines(ask.manual, starterLines("manual"))) {
    body.m = ask.manual.map((l) => [l.id, l.label, l.text]);
  }
  if (has("map") && !sameLines(ask.map, starterLines("map"))) {
    body.b = ask.map.map((l) => [l.id, l.label, l.text]);
  }
  if (has("facts") && !sameTexts(ask.factIdeas, starterIdeas())) body.g = ask.factIdeas;
  if (has("words")) body.w = ask.wordSetId;
  const code = packJson(body, KNOW_PACK_MAX_CHARS);
  return code ? { ok: true, code } : { ok: false, reason: "too_long" };
}

/** The fill-in page's address for a link code: a path, or a full address with `origin`. */
export function fillLink(code: string, origin = ""): string {
  return `${origin}${KNOW_FILL_PATH}#ask=${code}`;
}

export type FillLinkResult =
  | { ok: true; ask: FillAsk; code: string; path: string }
  | { ok: false; reason: "too_long" | "nothing_to_ask" };

/** The link for these settings, or why there is none. */
export function makeFillLink(
  settings: Parameters<typeof fillAskFor>[0],
  opts: { parts?: readonly KnowPart[]; host?: string } = {}
): FillLinkResult {
  const ask = fillAskFor(settings, opts);
  if (!ask) return { ok: false, reason: "nothing_to_ask" };
  const packed = packFillAsk(ask);
  if (!packed.ok) return packed;
  return { ok: true, ask, code: packed.code, path: fillLink(packed.code) };
}

/** A list of `[id, label, question]` from a link: unique ids and labels, 1 to `max`. */
function readLines(raw: unknown, max: number): KnowPromptLine[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) return null;
  const out: KnowPromptLine[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [id, rawLabel, rawText] = entry as unknown[];
    if (typeof id !== "string" || !SECTION_ID_PATTERN.test(id) || ids.has(id)) return null;
    const label = strictLine(rawLabel, KNOW_MAX.promptLabel);
    const text = strictLine(rawText, KNOW_MAX.promptText);
    if (!label || !text || labels.has(lineKey(label))) return null;
    ids.add(id);
    labels.add(lineKey(label));
    out.push({ id, label, text });
  }
  return out;
}

const ASK_KEYS = ["v", "h", "p", "f", "m", "b", "g", "w"] as const;

/** A link's code read clean; null for anything else. */
export function readFillAsk(code: unknown): FillAsk | null {
  if (typeof code !== "string" || code.length > KNOW_PACK_MAX_CHARS) return null;
  if (!CODE_CHARS_RE.test(code)) return null;
  const raw = unpackJson(code, KNOW_PACK_MAX_CHARS);
  if (!isRecord(raw) || !onlyKeys(raw, ASK_KEYS) || raw.v !== 1) return null;
  if (typeof raw.p !== "string" || !raw.p || !PARTS_RE.test(raw.p)) return null;
  const letters = raw.p;
  const parts = KNOW_PARTS.filter((p) => letters.includes(PART_LETTER[p]));
  const has = (p: KnowPart) => parts.includes(p);
  let host: string | null = null;
  if (raw.h !== undefined) {
    host = strictName(raw.h);
    if (!host) return null;
  }
  // "f" is asked exactly when there is at least one fact to ask for.
  if (!isCount(raw.f, 0, KNOW_MAX.facts) || has("facts") !== raw.f > 0) return null;
  const ask: FillAsk = {
    host,
    parts,
    manual: [],
    map: [],
    factIdeas: [],
    facts: raw.f,
    wordSetId: DEFAULT_WORD_SET,
  };
  if (raw.m !== undefined) {
    const lines = has("manual") ? readLines(raw.m, KNOW_MAX.prompts) : null;
    if (!lines) return null;
    ask.manual = lines;
  } else if (has("manual")) {
    ask.manual = starterLines("manual");
  }
  if (raw.b !== undefined) {
    const lines = has("map") ? readLines(raw.b, KNOW_MAX.branches) : null;
    if (!lines) return null;
    ask.map = lines;
  } else if (has("map")) {
    ask.map = starterLines("map");
  }
  if (raw.g !== undefined) {
    if (!has("facts") || !Array.isArray(raw.g) || raw.g.length > KNOW_FACT_IDEAS) return null;
    for (const g of raw.g) {
      const idea = strictLine(g, KNOW_MAX.promptText);
      if (!idea) return null;
      ask.factIdeas.push(idea);
    }
  } else if (has("facts")) {
    ask.factIdeas = starterIdeas();
  }
  if (raw.w !== undefined) {
    if (!has("words") || !(KNOW_WORD_SET_IDS as readonly unknown[]).includes(raw.w)) return null;
    ask.wordSetId = raw.w as KnowWordSetId;
  }
  return ask;
}

/**
 * What a fill-in page's address asks: with no `#ask=` at all, the starter
 * lists and every part; an `#ask=` that can't be read (cut by a chat app,
 * edited, too long) gives null.
 */
export function fillAskFromHash(hash: string): FillAsk | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.startsWith("ask=")) return defaultFillAsk();
  return readFillAsk(h.slice("ask=".length));
}

/* ── The reply (the code) ───────────────────────────────────────────── */

/** An answer to a manual prompt: the prompt's id ("" for none), its label and the answer. */
export interface KnowReplyAnswer {
  headId: string;
  label: string;
  text: string;
}

/** A personal map branch: its id ("" for none), its label and the things on it. */
export interface KnowReplyBranch {
  headId: string;
  label: string;
  items: string[];
}

/** Own words: the set and the word ids picked (1 to 4). */
export interface KnowReplyWords {
  setId: KnowWordSetId;
  picks: string[];
}

/** What a person sent back: their name and the parts they filled in. */
export interface KnowReply {
  /** The reply's id, the same on every code it came in. */
  id: string;
  name: string;
  manual?: KnowReplyAnswer[];
  map?: KnowReplyBranch[];
  facts?: string[];
  words?: KnowReplyWords;
}

/** A new reply id: 8 characters of [A-Za-z0-9_-]. */
export function newKnowReplyId(): string {
  return nanoid(8);
}

/** The groups a reply splits into when it doesn't fit one code. */
type ReplyPart = Pick<KnowReply, "manual" | "map" | "facts" | "words">;

function splitParts(reply: KnowReply): ReplyPart[] {
  const out: ReplyPart[] = [];
  if (reply.manual?.length) out.push({ manual: reply.manual });
  if (reply.map?.length) out.push({ map: reply.map });
  const facts = reply.facts?.length ? reply.facts : undefined;
  const words = reply.words?.picks.length ? reply.words : undefined;
  if (facts || words) out.push({ ...(facts ? { facts } : {}), ...(words ? { words } : {}) });
  return out;
}

function encodeReply(reply: KnowReply, total: number, part: ReplyPart): string | null {
  const body: Record<string, unknown> = { v: 1, i: reply.id, t: total, n: reply.name };
  if (part.manual?.length) body.m = part.manual.map((a) => [a.headId, a.label, a.text]);
  if (part.map?.length) body.b = part.map.map((b) => [b.headId, b.label, b.items]);
  if (part.facts?.length) body.g = part.facts;
  if (part.words?.picks.length) body.w = { s: part.words.setId, p: part.words.picks };
  const packed = packJson(body, KNOW_REPLY_MAX_CHARS - KNOW_REPLY_PREFIX.length);
  return packed ? `${KNOW_REPLY_PREFIX}${packed}` : null;
}

export type ReplyCodes = { ok: true; codes: string[] } | { ok: false; problem: string };

/**
 * A reply as its code: one code when it fits, else one code per part
 * (user manual; personal map; facts with own words), each with the reply's
 * id, name and how many codes there are. A part that doesn't fit a code on
 * its own is refused (KNOW_PART_TOO_LONG).
 */
export function replyCodes(reply: KnowReply): ReplyCodes {
  const parts = splitParts(reply);
  if (parts.length === 0) return { ok: false, problem: "There's nothing in this reply to send." };
  const whole = encodeReply(
    reply,
    1,
    parts.reduce<ReplyPart>((all, p) => ({ ...all, ...p }), {})
  );
  if (whole) return { ok: true, codes: [whole] };
  const codes: string[] = [];
  for (const part of parts) {
    const code = encodeReply(reply, parts.length, part);
    if (!code) return { ok: false, problem: KNOW_PART_TOO_LONG };
    codes.push(code);
  }
  return { ok: true, codes };
}

/** The facilitator's page address for a reply code: a path, or a full address with `origin`. */
export function replyLink(code: string, origin = ""): string {
  return `${origin}${KNOW_PAGE_PATH}#reply=${code}`;
}

/** A reply code, read: the reply's id, how many codes it came in, and what this code holds. */
export interface KnowReplyCode {
  id: string;
  total: number;
  reply: KnowReply;
}

const REPLY_KEYS = ["v", "i", "t", "n", "m", "b", "g", "w"] as const;

/** A head id from a code: a prompt's or branch's id, or "" for one the link didn't name. */
const isHeadId = (v: unknown): v is string =>
  typeof v === "string" && (v === "" || SECTION_ID_PATTERN.test(v));

/** Heads with no repeated id (other than "") and no repeated label. */
function uniqueHeads(entries: readonly { headId: string; label: string }[]): boolean {
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const e of entries) {
    if (e.headId && ids.has(e.headId)) return false;
    if (labels.has(lineKey(e.label))) return false;
    if (e.headId) ids.add(e.headId);
    labels.add(lineKey(e.label));
  }
  return true;
}

function readAnswers(raw: unknown): KnowReplyAnswer[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > KNOW_MAX.prompts) return null;
  const out: KnowReplyAnswer[] = [];
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [headId, rawLabel, rawText] = entry as unknown[];
    if (!isHeadId(headId)) return null;
    const label = strictLine(rawLabel, KNOW_MAX.promptLabel);
    const text = strictLine(rawText, KNOW_MAX.answer);
    if (!label || !text) return null;
    out.push({ headId, label, text });
  }
  return uniqueHeads(out) ? out : null;
}

function readBranches(raw: unknown): KnowReplyBranch[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > KNOW_MAX.branches) return null;
  const out: KnowReplyBranch[] = [];
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [headId, rawLabel, rawItems] = entry as unknown[];
    if (!isHeadId(headId)) return null;
    const label = strictLine(rawLabel, KNOW_MAX.promptLabel);
    if (!label || !Array.isArray(rawItems)) return null;
    if (rawItems.length < 1 || rawItems.length > KNOW_MAX.branchItems) return null;
    const items: string[] = [];
    for (const i of rawItems) {
      const item = strictLine(i, KNOW_MAX.mapItem);
      if (!item) return null;
      items.push(item);
    }
    out.push({ headId, label, items });
  }
  return uniqueHeads(out) ? out : null;
}

function readFacts(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > KNOW_MAX.facts) return null;
  const out: string[] = [];
  for (const f of raw) {
    const fact = strictLine(f, KNOW_MAX.fact);
    // A "[placeholder]" can't be played: the fill-in page refuses one.
    if (!fact || hasPlaceholder(fact)) return null;
    out.push(fact);
  }
  return out;
}

function readWords(raw: unknown): KnowReplyWords | null {
  if (!isRecord(raw) || !onlyKeys(raw, ["s", "p"])) return null;
  if (!(KNOW_WORD_SET_IDS as readonly unknown[]).includes(raw.s)) return null;
  const setId = raw.s as KnowWordSetId;
  const words = new Set(wordSet(setId).words.map((w) => w.id));
  if (!Array.isArray(raw.p) || raw.p.length < 1 || raw.p.length > KNOW_MAX.picks) return null;
  const picks: string[] = [];
  for (const p of raw.p) {
    if (typeof p !== "string" || !words.has(p) || picks.includes(p)) return null;
    picks.push(p);
  }
  return { setId, picks };
}

/** A reply code read clean; null for anything else. */
export function readReplyCode(code: unknown): KnowReplyCode | null {
  if (typeof code !== "string" || code.length > KNOW_REPLY_MAX_CHARS) return null;
  if (!code.startsWith(KNOW_REPLY_PREFIX)) return null;
  const text = code.slice(KNOW_REPLY_PREFIX.length);
  if (!CODE_CHARS_RE.test(text)) return null;
  const raw = unpackJson(text, KNOW_REPLY_MAX_CHARS);
  if (!isRecord(raw) || !onlyKeys(raw, REPLY_KEYS) || raw.v !== 1) return null;
  if (typeof raw.i !== "string" || !REPLY_ID_RE.test(raw.i)) return null;
  if (!isCount(raw.t, 1, 3)) return null;
  const name = strictName(raw.n);
  if (!name) return null;
  const reply: KnowReply = { id: raw.i, name };
  if (raw.m !== undefined) {
    const manual = readAnswers(raw.m);
    if (!manual) return null;
    reply.manual = manual;
  }
  if (raw.b !== undefined) {
    const map = readBranches(raw.b);
    if (!map) return null;
    reply.map = map;
  }
  if (raw.g !== undefined) {
    const facts = readFacts(raw.g);
    if (!facts) return null;
    reply.facts = facts;
  }
  if (raw.w !== undefined) {
    const words = readWords(raw.w);
    if (!words) return null;
    reply.words = words;
  }
  if (!reply.manual && !reply.map && !reply.facts && !reply.words) return null;
  return { id: raw.i, total: raw.t, reply };
}

/* ── Pasted replies ─────────────────────────────────────────────────── */

/** One person's reply as pasted so far: the codes that came, and what they hold together. */
export interface KnowReplyGroup {
  id: string;
  name: string;
  /** How many codes the reply came in. */
  total: number;
  /** The codes read, each once. */
  codes: string[];
  reply: KnowReply;
}

/** How many of a reply's codes haven't been pasted yet. */
export function missingCodes(group: KnowReplyGroup): number {
  return Math.max(0, group.total - group.codes.length);
}

/** The reply codes in pasted text (codes, or the links they came in), each once. */
export function findKnowReplyCodes(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(REPLY_CODE_RE), (m) => m[0])));
}

export interface PastedReplies {
  /** The replies so far: the earlier ones with this paste's codes joined in, then new ones. */
  groups: KnowReplyGroup[];
  /** Codes found in this paste. */
  found: number;
  /** Codes that couldn't be read, or that don't match the rest of their reply. */
  unreadable: number;
  /** Replies left out because KNOW_REPLIES_MAX were in already. */
  overflow: number;
  /** The paste was over KNOW_PASTE_MAX_CHARS, so nothing was read. */
  tooMuch: boolean;
}

const PART_KEYS = ["manual", "map", "facts", "words"] as const;

/**
 * Read pasted text into replies, joining codes of one reply (by its id) to
 * the replies already read: a code whose name or count differs from its
 * reply's, or that holds a part the reply already has, can't be read. At
 * most KNOW_REPLIES_MAX replies; over KNOW_PASTE_MAX_CHARS, nothing.
 */
export function readPastedReplies(
  text: string,
  current: readonly KnowReplyGroup[] = []
): PastedReplies {
  const groups = current.map((g) => ({ ...g, codes: [...g.codes], reply: { ...g.reply } }));
  if (text.length > KNOW_PASTE_MAX_CHARS) {
    return { groups, found: 0, unreadable: 0, overflow: 0, tooMuch: true };
  }
  const codes = findKnowReplyCodes(text);
  let unreadable = 0;
  let overflow = 0;
  for (const code of codes) {
    const read = readReplyCode(code);
    if (!read) {
      unreadable++;
      continue;
    }
    const group = groups.find((g) => g.id === read.id);
    if (!group) {
      if (groups.length >= KNOW_REPLIES_MAX) {
        overflow++;
        continue;
      }
      groups.push({
        id: read.id,
        name: read.reply.name,
        total: read.total,
        codes: [code],
        reply: read.reply,
      });
      continue;
    }
    if (group.codes.includes(code)) continue;
    const clash =
      group.name !== read.reply.name ||
      group.total !== read.total ||
      PART_KEYS.some((k) => read.reply[k] !== undefined && group.reply[k] !== undefined);
    if (clash) {
      unreadable++;
      continue;
    }
    group.codes.push(code);
    group.reply = {
      ...group.reply,
      ...(read.reply.manual ? { manual: read.reply.manual } : {}),
      ...(read.reply.map ? { map: read.reply.map } : {}),
      ...(read.reply.facts ? { facts: read.reply.facts } : {}),
      ...(read.reply.words ? { words: read.reply.words } : {}),
    };
  }
  return { groups, found: codes.length, unreadable, overflow, tooMuch: false };
}
