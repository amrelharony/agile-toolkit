/**
 * User interviews: tagged quotes, and the themes they add up to.
 *
 * A theme is counted per participant, not per quote: one person who tags
 * "pricing" on five quotes is one voice, and four people who mention it
 * once are four. A participant is matched by name across interviews
 * (ignoring case and spacing), so two sessions with the same person count
 * once. Anonymising gives each participant a stable pseudonym for the
 * export ("Participant 1" … by their first interview, oldest logged
 * first, so logging another interview never renumbers anyone) and runs the
 * context and the quotes through redactPii and withoutName (the
 * participant's own name typed in them becomes the pseudonym), and every
 * tag through redactPii and any participant's name (anonymiseLog).
 * Renaming a participant can carry the new name into that interview's
 * context and quotes and into the tags that hold the old one, in any
 * interview (renameInLog), so the old name is never left behind where the
 * anonymiser no longer looks for it. A quote can be raised as an
 * opportunity on the Opportunity Tree (the "opportunity" hand-off), with
 * its redacted text and the participant's name in it read as "the
 * participant" (withoutName: a surname alone or another name stays).
 *
 * Shared by the User Interviews page (its exports, markdown and AI
 * prompt), tool.user_interviews and the next steps. Pure and server-safe:
 * nothing here imports a "use client" module, React or the store.
 */

import type { Interview, InterviewQuote, TreeNode } from "@/lib/stores/workspace-types";
import type { HandoffSource } from "@/lib/handoffs/types";
import { redactPii } from "@/lib/utils/redact-pii";
import { latinCommas } from "@/lib/utils/typed-list";
import { isDay } from "@/lib/hypotheses/model";

/** The log's one document id: the page, tool.user_interviews and the hand-off's back-link use it. */
export const UI_ID = "userInterviewLog:current";

/** A participant's name or label. */
export const PARTICIPANT_MAX = 200;
/** An interview's context notes. */
export const CONTEXT_MAX = 2000;
/** One quote. */
export const QUOTE_TEXT_MAX = 4000;

/** A tag as it is counted: trimmed and lower-case ("UX " and "ux" are one theme). */
export function normTag(tag: string): string {
  return tag.trim().toLowerCase();
}

/** Tags as stored: normalised, blanks dropped, each once, in the order typed. */
export function normTags(tags: readonly string[]): string[] {
  return Array.from(new Set(tags.map(normTag).filter(Boolean)));
}

/**
 * Who an interview was with, as a key: the name ignoring case and spacing.
 * An interview with no name is its own participant ("#" + its id), so two
 * unnamed sessions never merge into one voice.
 */
export function participantKey(i: Pick<Interview, "id" | "participant">): string {
  const name = (i.participant ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return name || `#${i.id}`;
}

export interface ThemeCount {
  tag: string;
  /** How many participants raised it (in any of their interviews). */
  participants: number;
  /** How many quotes carry it. */
  quotes: number;
}

/**
 * Every theme with how many participants and quotes carry it: most
 * participants first, then most quotes, then by name. A quote that lists
 * a tag twice counts once.
 */
export function themeCounts(interviews: readonly Interview[]): ThemeCount[] {
  const people = new Map<string, Set<string>>();
  const quotes = new Map<string, number>();
  for (const i of interviews) {
    const who = participantKey(i);
    for (const q of i.quotes ?? []) {
      for (const tag of normTags(q.tags ?? [])) {
        if (!people.has(tag)) people.set(tag, new Set());
        people.get(tag)!.add(who);
        quotes.set(tag, (quotes.get(tag) ?? 0) + 1);
      }
    }
  }
  return Array.from(people.entries())
    .map(([tag, who]) => ({ tag, participants: who.size, quotes: quotes.get(tag) ?? 0 }))
    .sort(
      (a, b) =>
        b.participants - a.participants ||
        b.quotes - a.quotes ||
        (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0)
    );
}

/** The distinct participants across the interviews. */
export function participantCount(interviews: readonly Interview[]): number {
  return new Set(interviews.map(participantKey)).size;
}

/** The quotes carrying `tag` (normalised), with their interview, in the log's order. */
export function quotesTagged(
  interviews: readonly Interview[],
  tag: string
): { interview: Interview; quote: InterviewQuote }[] {
  const want = normTag(tag);
  if (!want) return [];
  return interviews.flatMap((interview) =>
    (interview.quotes ?? [])
      .filter((quote) => (quote.tags ?? []).some((t) => normTag(t) === want))
      .map((quote) => ({ interview, quote }))
  );
}

/* ── The participant's name in the text ──────────────────────────────── */

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Any of `names` standing on its own: no letter, digit or underscore
 * either side ("Ana", not "Banana"), its words apart by any spacing. In a
 * tag (`inTags`) a "_", "-" or "." joins words too, as in "nora_orbit" or
 * "nora-orbit", so there a "_" is no part of a word. Each name is a
 * capture group, in the order given.
 */
function nameRegExp(names: readonly string[], inTags = false): RegExp {
  const edge = inTags ? "[\\p{L}\\p{N}]" : "[\\p{L}\\p{N}_]";
  const gap = inTags ? "[\\s_.-]+" : "\\s+";
  const each = names.map((n) => `(${n.split(" ").map(escapeRegExp).join(gap)})`);
  return new RegExp(`(?<!${edge})(?:${each.join("|")})(?!${edge})`, "giu");
}

/** Whether `offset` in `text` begins a sentence (the text's start, or after . ! ? or a line break). */
const opensSentence = (text: string, offset: number) =>
  /(?:^|[.!?]\s|\n)\s*$/.test(text.slice(0, offset));

/**
 * Whether a part of a participant label reads as a role, not a name: it
 * starts in lower case ("engineering manager") or is one word in capitals
 * ("PM", "CTO").
 */
const readsAsRole = (part: string) =>
  new RegExp("^\\p{Ll}", "u").test(part) || new RegExp("^[\\p{Lu}\\p{N}]+$", "u").test(part);

/**
 * The ways a participant label names someone in text (see withoutName):
 * the whole label, the label without its punctuation, its name and, for a
 * name of more than one word with no digit, its first word. Null for a
 * label under 2 characters.
 */
interface NameForms {
  label: string;
  bare: string;
  name: string;
  first: string | null;
}

function nameForms(participant: string | undefined): NameForms | null {
  const label = (participant ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;\u060C\u061B]+|[\s,;\u060C\u061B]+$/g, "");
  if (label.length < 2) return null;
  // The label itself stays as typed: an Arabic comma in it is one in the text too.
  const plain = latinCommas(label);
  const bare = plain
    .split(/[\s,;()]+/)
    .filter(Boolean)
    .join(" ");
  const parts = plain
    .split(/[,;()]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const name = parts.find((p) => !readsAsRole(p)) ?? parts[0] ?? "";
  const first = name.split(" ")[0];
  return {
    label,
    bare,
    name,
    first: first !== name && first.length >= 2 && !/\d/.test(name) ? first : null,
  };
}

const formList = (f: NameForms) => [f.label, f.bare, f.name, ...(f.first ? [f.first] : [])];

/** A name as typed in text, and what it becomes (null: it stays as typed). */
interface NameSwap {
  from: string;
  to: string | null;
}

/** An email address, as redactPii finds one. */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Replaces each swap's `from` (standing on its own, in any case and
 * spacing; in a tag, `inTags`, joined by "_", "-" or "." too) with its
 * `to`, in one pass, so a replacement is never matched again. The longest
 * name wins where two start at one place ("Sam" never breaks up "Sam,
 * engineering manager"); of two swaps for one name, the first given wins.
 * A `to` that opens a sentence is capitalised. A name inside an email
 * address stays as typed ("nora@example.com" is never "Customer
 * 3@example.com"): redactPii takes the whole address out of every
 * anonymised copy, and runs before any name is looked for there. Also
 * says how many mentions changed.
 */
function nameSwapper(
  swaps: readonly NameSwap[],
  { inTags = false }: { inTags?: boolean } = {}
): (text: string) => { text: string; changed: number } {
  const seen = new Set<string>();
  const list = swaps
    .filter((s) => {
      const key = s.from.toLowerCase();
      if (s.from.length < 2 || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.from.length - a.from.length);
  if (list.length === 0) return (text) => ({ text, changed: 0 });
  const re = nameRegExp(
    list.map((s) => s.from),
    inTags
  );
  return (text) => {
    let changed = 0;
    const emails = Array.from(text.matchAll(EMAIL), (m) => {
      const from = m.index ?? 0;
      return { from, to: from + m[0].length };
    });
    const inEmail = (at: number) => emails.some((e) => at >= e.from && at < e.to);
    const out = text.replace(re, (match: string, ...groups: unknown[]) => {
      const swap = list[groups.findIndex((g, at) => at < list.length && g !== undefined)];
      const offset = groups[list.length] as number;
      if (!swap || swap.to === null || inEmail(offset)) return match;
      const to = opensSentence(text, offset)
        ? swap.to.charAt(0).toUpperCase() + swap.to.slice(1)
        : swap.to;
      if (to !== match) changed += 1;
      return to;
    });
    return { text: out, changed };
  };
}

/**
 * `text` with the participant's own name replaced by `replacement`. The
 * participant may be typed as a label ("Dana Lee, PM", "PM (Sam)"), so
 * each of these goes, in any case and spacing ("Dana  LEE"): the whole
 * label (a comma or semicolon left at either end aside: "Sam," reads as
 * "Sam"), the label without its commas, semicolons and brackets, its name
 * (the first part between those that doesn't read as a role, readsAsRole,
 * else the first part: "Dana Lee", "Sam") and, for a name of more than
 * one word, its first word ("Dana said"), except when the name holds a
 * digit (a label like "Customer 3" names no one, and its first word is an
 * ordinary word). A replacement that opens a sentence is capitalised.
 * Best effort, like redactPii: a surname alone, a nickname or someone
 * else's name stays as typed. Names under 2 characters are left alone.
 */
export function withoutName(
  text: string,
  participant: string | undefined,
  replacement: string
): string {
  const forms = nameForms(participant);
  if (!forms) return text;
  return nameSwapper(formList(forms).map((from) => ({ from, to: replacement })))(text).text;
}

/** A new label's forms. A one-letter label is never matched in text, but it still replaces the old name. */
function newNameForms(participant: string | undefined): NameForms | null {
  const typed = (participant ?? "").replace(/\s+/g, " ").trim();
  if (!typed) return null;
  return nameForms(typed) ?? { label: typed, bare: typed, name: typed, first: null };
}

/**
 * What a rename from `old` to `now` writes over: the old label (or its
 * bare form) becomes the new label (or its bare form), the old name the
 * new name, and the old name's first word the new name's first word, else
 * the new name. The new name's own forms stay as typed.
 */
function renameSwaps(old: NameForms, now: NameForms): NameSwap[] {
  return [
    ...formList(now).map((from) => ({ from, to: null })),
    { from: old.label, to: now.label },
    { from: old.bare, to: now.bare },
    { from: old.name, to: now.name },
    ...(old.first ? [{ from: old.first, to: now.first ?? now.name }] : []),
  ];
}

/** A tag a rename changes, what it reads afterwards, and on how many quotes. */
export interface TagRename {
  from: string;
  to: string;
  quotes: number;
}

/** Which mentions of the old name a rename replaces: both, unless set false. */
export interface RenameChoice {
  /** In the renamed interview's context and quotes. */
  text?: boolean;
  /** In the tags that hold it, in any interview. */
  tags?: boolean;
}

/** The log after a rename, and what the rename changed. */
export interface Renamed {
  interviews: Interview[];
  /** Mentions replaced in the renamed interview's context and quotes. */
  text: number;
  /** Each tag renamed, in the order the log first has it. */
  tags: TagRename[];
  /** The interviews whose tags changed, by id, in the log's order. */
  tagged: string[];
}

/**
 * The log with interview `id`, already carrying its new participant
 * label, renamed from `from` everywhere the anonymiser would stop finding
 * the old name, matched as withoutName and the anonymised tags match it,
 * in any case (see renameSwaps): that interview's context and quotes
 * ("nora asked", renamed to "Customer 3", reads "Customer 3 asked"), and
 * the tags of every interview, since the anonymised copy reads any
 * participant's name in any tag (anonymiseLog): a tag "nora" reads
 * "customer 3", stored as add_quote stores tags (normTags). In another
 * interview's tags, a form someone else in the log still goes by stays as
 * typed: the anonymiser still finds it, as theirs. `choice` keeps the
 * context and quotes, or the tags, as typed. What already reads as the
 * new name stays as typed, so a change of case or a longer name changes
 * nothing. An ordinary word that is also the old name changes too ("we
 * may ship", renaming May; a tag "summer sale", renaming Summer Lee), so
 * the page says how many mentions and which tags before it saves, and
 * offers Undo after. The old label is kept nowhere.
 */
export function renameInLog(
  interviews: readonly Interview[],
  id: string,
  from: string | undefined,
  { text = true, tags = true }: RenameChoice = {}
): Renamed {
  const at = interviews.findIndex((i) => i.id === id);
  const old = nameForms(from);
  const now = at < 0 ? null : newNameForms(interviews[at].participant);
  if (!old || !now) return { interviews: [...interviews], text: 0, tags: [], tagged: [] };
  const swaps = renameSwaps(old, now);
  const theirs = new Set(
    interviews.flatMap((i, n) => {
      const forms = n === at ? null : nameForms(i.participant);
      return forms ? formList(forms).map((f) => f.toLowerCase()) : [];
    })
  );
  const inText = nameSwapper(swaps);
  const inOwnTags = nameSwapper(swaps, { inTags: true });
  const inOtherTags = nameSwapper(
    swaps.filter((s) => s.to === null || !theirs.has(s.from.toLowerCase())),
    { inTags: true }
  );
  let replaced = 0;
  const renamed = new Map<string, TagRename>();
  const tagged: string[] = [];
  const write = (said: string) => {
    const r = inText(said);
    replaced += r.changed;
    return r.changed > 0 ? r.text : said;
  };
  /** `q`'s tags through `swap`, noting each one that changed; null when none did. */
  const retag = (q: InterviewQuote, swap: ReturnType<typeof nameSwapper>) => {
    let hit = false;
    const read = (q.tags ?? []).map((t) => {
      const r = swap(t);
      if (r.changed === 0) return t;
      hit = true;
      const from = normTag(t);
      const to = normTag(r.text);
      const seen = renamed.get(`${from}\n${to}`) ?? { from, to, quotes: 0 };
      seen.quotes += 1;
      renamed.set(`${from}\n${to}`, seen);
      return r.text;
    });
    return hit ? normTags(read) : null;
  };
  const out = interviews.map((i, n) => {
    const own = n === at;
    let touched = false;
    let retagged = false;
    const quotes = (i.quotes ?? []).map((q) => {
      let next = q;
      if (own && text) {
        const said = write(q.text ?? "");
        if (said !== (q.text ?? "")) next = { ...next, text: said };
      }
      const read = tags ? retag(q, own ? inOwnTags : inOtherTags) : null;
      if (read) {
        next = { ...next, tags: read };
        retagged = true;
      }
      if (next !== q) touched = true;
      return next;
    });
    if (retagged) tagged.push(i.id);
    let context = i.context;
    if (own && text && context !== undefined) {
      context = write(context);
      if (context !== i.context) touched = true;
    }
    if (!touched) return i;
    return { ...i, quotes, ...(context === undefined ? {} : { context }) };
  });
  return { interviews: out, text: replaced, tags: Array.from(renamed.values()), tagged };
}

/**
 * The interview `i`, already carrying its new participant label, renamed
 * from `from` in its context, quotes and tags (renameInLog, with no one
 * else in the log). Also says how many mentions changed.
 */
export function renameMentions(
  i: Interview,
  from: string | undefined
): { interview: Interview; changed: number } {
  const r = renameInLog([i], i.id, from);
  const retagged = r.tags.reduce((n, t) => n + t.quotes, 0);
  return { interview: r.interviews[0], changed: r.text + retagged };
}

/**
 * `next`, the interviews as a write sets them, with each interview whose
 * participant differs from the one stored under its id in `before`
 * renamed as the page renames one (renameInLog, notes, quotes and tags),
 * one after another. For a write that sets the labels directly: the
 * generic workspace update.
 */
export function renameChangedParticipants(
  next: readonly Interview[],
  before: readonly Interview[]
): Interview[] {
  const was = new Map(before.map((i) => [i.id, i.participant]));
  let interviews = [...next];
  for (const i of next) {
    if (!was.has(i.id) || was.get(i.id) === i.participant) continue;
    interviews = renameInLog(interviews, i.id, was.get(i.id)).interviews;
  }
  return interviews;
}

/**
 * The order interviews were logged in, oldest first: by day, and on one
 * day the later in `interviews` first. The log keeps the newest logged at
 * the front (the page's add and tool.user_interviews.add_interview both
 * put a new interview there), and sorting it by day with a stable sort
 * keeps that order among the interviews of one day.
 */
function loggedOrder(interviews: readonly Interview[]): Interview[] {
  const day = (i: Interview) => (i.date ?? "").slice(0, 10);
  return interviews
    .map((i, at) => ({ i, at, day: day(i) }))
    .sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : y.at - x.at))
    .map((x) => x.i);
}

/** The interviews anonymised, and how a tag reads in the same copy. */
export interface AnonymisedLog {
  interviews: Interview[];
  /**
   * A tag (or a theme's name) as the anonymised copy shows it: through
   * redactPii, then with any participant's name in it (any interview's
   * label, matched as withoutName matches it, its words joined by a space,
   * "_", "-" or ".") as that participant's pseudonym, trimmed and
   * lower-case. Themes are counted from the tags as
   * stored before this, so two tags that read alike here still count apart.
   */
  tag: (tag: string) => string;
}

/**
 * The interviews as an anonymised export or AI prompt shows them, in the
 * given order: each participant becomes "Participant N", numbered by
 * their first interview in the order they were logged, oldest first
 * (loggedOrder), so logging another interview, even on the same day,
 * never renumbers anyone. The same person keeps one number, so themes
 * still count per participant. The context and every quote go through
 * redactPii, then withoutName (the participant's own name typed in them
 * becomes the same pseudonym); other people's names in them are not
 * caught. Every tag goes through `tag` (see AnonymisedLog).
 */
export function anonymiseLog(interviews: readonly Interview[]): AnonymisedLog {
  const numbers = new Map<string, number>();
  for (const i of loggedOrder(interviews)) {
    const key = participantKey(i);
    if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
  }
  const pseudonymOf = (i: Interview) => `Participant ${numbers.get(participantKey(i))}`;
  // Every participant's whole labels first, then their names, then first
  // words, so a tag that is one person's name never reads as another's
  // first name.
  const people = interviews.flatMap((i) => {
    const forms = nameForms(i.participant);
    return forms ? [{ forms, to: pseudonymOf(i) }] : [];
  });
  const swap = nameSwapper(
    (["label", "bare", "name", "first"] as const).flatMap((kind) =>
      people.flatMap(({ forms, to }) => {
        const from = forms[kind];
        return from ? [{ from, to }] : [];
      })
    ),
    { inTags: true }
  );
  const tag = (t: string) => normTag(swap(redactPii(t)).text);
  return {
    tag,
    interviews: interviews.map((i) => {
      const pseudonym = pseudonymOf(i);
      const clean = (text: string) => withoutName(redactPii(text), i.participant, pseudonym);
      const out: Interview = {
        ...i,
        participant: pseudonym,
        quotes: (i.quotes ?? []).map((q) => ({
          ...q,
          text: clean(q.text ?? ""),
          tags: normTags((q.tags ?? []).map(tag)),
        })),
      };
      if (i.context !== undefined) out.context = clean(i.context);
      return out;
    }),
  };
}

/** The interviews of anonymiseLog, without the tag reader. */
export function anonymiseInterviews(interviews: readonly Interview[]): Interview[] {
  return anonymiseLog(interviews).interviews;
}

/**
 * The opportunity a quote was raised as, while it is still on the tree
 * (`nodes`, the tree's nodes). A link whose node was deleted reads as
 * never sent, so the quote can be sent again, as the hand-off's liveLink
 * reads it in the browser.
 */
export function sentOpportunity(
  q: Pick<InterviewQuote, "sentTo">,
  nodes: readonly TreeNode[]
): TreeNode | undefined {
  const link = (q.sentTo ?? []).find((l) => l.route === "opportunity");
  return link ? nodes.find((n) => n.id === link.targetId) : undefined;
}

/**
 * What raising a quote as an opportunity hands over: its redacted text,
 * with the participant's name typed in it read as "the participant" (as
 * withoutName finds it: the whole label, its name and the name's first
 * word; a surname alone or anyone else's name stays as typed), the
 * interview's day as the evidence, the node to go under, and where it
 * came from.
 */
export function quoteOpportunitySource(
  q: InterviewQuote,
  i: Pick<Interview, "id" | "date"> & Partial<Pick<Interview, "participant">>,
  parentId?: string
): HandoffSource {
  const day = (i.date ?? "").slice(0, 10);
  return {
    title: withoutName(redactPii(q.text ?? ""), i.participant, "the participant").trim(),
    description: isDay(day) ? `From an interview on ${day}` : "From an interview",
    ...(parentId ? { parentId } : {}),
    sourceRef: { tool: "user-interviews", id: q.id, doc: i.id },
  };
}
