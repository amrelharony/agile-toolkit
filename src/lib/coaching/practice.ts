/**
 * Coaching Studio's practice plans as the Practise tab uses them: the
 * setup form's check, a new plan, the writes (each returns the next row;
 * the page stamps `updatedAt`), the takeaways kept from a debrief or typed
 * as notes, the Hint's sentences over the shared line checks, and what a
 * practice sends to Amr's AI (built the way Talk it through builds its
 * input: names swapped, emails and phone numbers out, each text cut to its
 * cap). A plan never holds the talk itself.
 *
 * Pure: no React, no store. Only the Practise tab loads it.
 */

import { nanoid } from "nanoid";
import {
  PRACTICE_TALK_MAX,
  type DebriefInput,
  type PracticeMood,
  type ReplyInput,
} from "@/lib/ai/tasks/coaching-practice.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { lineChecks, type LineCue } from "@/lib/conversation/line-checks";
import {
  COACHING_MAX,
  PRACTICE_PUSH,
  PRACTICE_STANCES,
  type PracticePlan,
  type PracticePush,
  type PracticeStance,
  type PracticeTakeaway,
  type TakeawayKind,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { sendable, type NameMap, type Roster } from "./ai-input";
import { OWN_SCENE, SCENE_IDS, sceneById } from "./scenes";

export const newTakeawayId = (): string => `take_${nanoid(8)}`;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/* ── The setup form ───────────────────────────────────────────────── */

export interface PracticeDraft {
  /** A scene id, `own`, or "" until picked. */
  scene: string;
  who: string;
  about: string;
  want: string;
  worry: string;
  stance: PracticeStance;
  push: PracticePush;
}

export type PracticeField = keyof PracticeDraft;

export interface PracticeValues {
  scene: string;
  who: string;
  about: string;
  want: string;
  worry?: string;
  stance: PracticeStance;
  push: PracticePush;
}

export const EMPTY_PRACTICE: PracticeDraft = {
  scene: "",
  who: "",
  about: "",
  want: "",
  worry: "",
  stance: "calm",
  push: "realistic",
};

/** The setup a scene starts from (who, what it's about, what you want); "My own talk" starts empty. */
export function sceneSetup(scene: string): Pick<PracticeDraft, "who" | "about" | "want"> {
  const s = sceneById(scene);
  return s ? { who: s.who, about: s.about, want: s.want } : { who: "", about: "", want: "" };
}

/**
 * The draft with another scene picked: a field still holding the last
 * scene's words (or nothing) takes the new scene's; one the person changed
 * stays as they wrote it.
 */
export function withScene(draft: PracticeDraft, scene: string): PracticeDraft {
  const was = sceneSetup(draft.scene);
  const next = sceneSetup(scene);
  const keep = (field: "who" | "about" | "want") =>
    draft[field].trim() === "" || draft[field] === was[field] ? next[field] : draft[field];
  return { ...draft, scene, who: keep("who"), about: keep("about"), want: keep("want") };
}

/** The setup checked: a scene, who they are, what it's about and what you want, each within its cap. */
export function validatePractice(draft: PracticeDraft): Validation<PracticeValues, PracticeField> {
  const errors: Partial<Record<PracticeField, string>> = {};
  const who = oneLine(draft.who);
  const about = draft.about.trim();
  const want = draft.want.trim();
  const worry = draft.worry.trim();
  if (!SCENE_IDS.includes(draft.scene)) errors.scene = "Pick a scene, or My own talk.";
  if (!who) errors.who = "Say who you'll talk to, by their role.";
  else if (who.length > COACHING_MAX.sceneWho) {
    errors.who = `Keep this to ${COACHING_MAX.sceneWho} characters.`;
  }
  if (!about) errors.about = "Say what the talk is about.";
  else if (about.length > COACHING_MAX.sceneAbout) {
    errors.about = `Keep this to ${COACHING_MAX.sceneAbout} characters.`;
  }
  if (!want) errors.want = "Say what you want from it.";
  else if (want.length > COACHING_MAX.sceneWant) {
    errors.want = `Keep this to ${COACHING_MAX.sceneWant} characters.`;
  }
  if (worry.length > COACHING_MAX.sceneWorry) {
    errors.worry = `Keep this to ${COACHING_MAX.sceneWorry} characters.`;
  }
  if (!(PRACTICE_STANCES as readonly string[]).includes(draft.stance)) {
    errors.stance = "Pick how they may react.";
  }
  if (!(PRACTICE_PUSH as readonly string[]).includes(draft.push)) {
    errors.push = "Pick how hard they push.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      scene: draft.scene,
      who,
      about,
      want,
      ...(worry ? { worry } : {}),
      stance: draft.stance,
      push: draft.push,
    },
  };
}

/** A new plan from the checked setup, never practised yet. */
export function blankPlan(input: {
  id: string;
  values: PracticeValues;
  now: string;
}): PracticePlan {
  const v = input.values;
  return {
    id: input.id,
    scene: SCENE_IDS.includes(v.scene) ? v.scene : OWN_SCENE,
    who: cutText(oneLine(v.who), COACHING_MAX.sceneWho),
    about: cutText(v.about.trim(), COACHING_MAX.sceneAbout),
    want: cutText(v.want.trim(), COACHING_MAX.sceneWant),
    ...(v.worry?.trim() ? { worry: cutText(v.worry.trim(), COACHING_MAX.sceneWorry) } : {}),
    stance: v.stance,
    push: v.push,
    takeaways: [],
    practices: 0,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/* ── Plan writes ──────────────────────────────────────────────────── */

/** One more practice counted, now. */
export const withPractised = (p: PracticePlan, now: string): PracticePlan => ({
  ...p,
  practices: p.practices + 1,
  lastPractisedAt: now,
  updatedAt: now,
});

/** Takeaways' text for comparing: case and spaces don't count. */
const takeawayKey = (kind: TakeawayKind, text: string) =>
  `${kind}\u0000${oneLine(text).toLowerCase()}`;

/** Why no more takeaways fit. */
export const TAKEAWAYS_FULL = `A practice keeps ${COACHING_MAX.takeaways} takeaways. Remove one first.`;

/**
 * Takeaways added at the end (ids from `makeId`): each one line within its
 * cap, a takeaway the plan already holds left out (`held` counts those,
 * and a repeat within `items`), and none past COACHING_MAX.takeaways
 * (`skipped` counts those). Null `plan` when none went in.
 */
export function addTakeaways(
  p: PracticePlan,
  items: readonly { kind: TakeawayKind; text: string }[],
  now: string,
  makeId: () => string = newTakeawayId
): { plan: PracticePlan | null; added: string[]; skipped: number; held: number } {
  const takeaways = [...p.takeaways];
  const seen = new Set(takeaways.map((t) => takeawayKey(t.kind, t.text)));
  const added: string[] = [];
  let skipped = 0;
  let held = 0;
  for (const item of items) {
    const text = cutText(oneLine(item.text), COACHING_MAX.takeaway);
    const key = takeawayKey(item.kind, text);
    if (!text) continue;
    if (seen.has(key)) {
      held++;
      continue;
    }
    if (takeaways.length >= COACHING_MAX.takeaways) {
      skipped++;
      continue;
    }
    seen.add(key);
    const id = makeId();
    takeaways.push({ id, kind: item.kind, text });
    added.push(id);
  }
  return {
    plan: added.length > 0 ? { ...p, takeaways, updatedAt: now } : null,
    added,
    skipped,
    held,
  };
}

/** The plan without these takeaways (the Undo of an add, or a delete). */
export function withoutTakeaways(
  p: PracticePlan,
  ids: readonly string[],
  now: string
): PracticePlan | null {
  const drop = new Set(ids);
  if (!p.takeaways.some((t) => drop.has(t.id))) return null;
  return { ...p, takeaways: p.takeaways.filter((t) => !drop.has(t.id)), updatedAt: now };
}

/** A takeaway put back where it was (the Undo of a delete). */
export function withTakeawayBack(
  p: PracticePlan,
  t: PracticeTakeaway,
  at: number,
  now: string
): PracticePlan | null {
  if (p.takeaways.some((x) => x.id === t.id) || p.takeaways.length >= COACHING_MAX.takeaways) {
    return null;
  }
  const takeaways = [...p.takeaways];
  takeaways.splice(Math.min(at, takeaways.length), 0, t);
  return { ...p, takeaways, updatedAt: now };
}

/** What each kind of takeaway is called. */
export const TAKEAWAY_LABELS: Readonly<Record<TakeawayKind, string>> = {
  "went-well": "Went well",
  "try-next": "Try next",
  opener: "An opener",
  ask: "A question to ask",
  note: "My note",
};

/* ── The talk ─────────────────────────────────────────────────────── */

/** One turn of a practice: your line, or theirs (from Amr or the guide). */
export interface PracticeTurn {
  role: "me" | "them";
  text: string;
  /** How they feel after their line. */
  mood?: PracticeMood;
  /** Their line's source: Amr's AI or the guide's scripted lines. */
  source?: AiSource;
}

/** What each mood is called. */
export const MOOD_LABELS: Readonly<Record<PracticeMood, string>> = {
  calm: "Calm",
  guarded: "Guarded",
  upset: "Upset",
  open: "Open",
  closed: "Closed",
};

/** How many lines you've said. */
export const linesSaid = (turns: readonly Pick<PracticeTurn, "role">[]): number =>
  turns.filter((t) => t.role === "me").length;

/** Where a practice's replies came from, for its history: all Amr's, all the guide's, or both. */
export function runSource(
  turns: readonly Pick<PracticeTurn, "role" | "source">[]
): "ai" | "fallback" | "mixed" {
  const sources = new Set(
    turns.filter((t) => t.role === "them").map((t) => t.source ?? "fallback")
  );
  if (sources.size > 1) return "mixed";
  return sources.has("ai") ? "ai" : "fallback";
}

/** A plan's setup as the tasks read it, cleaned like the talk. */
function sceneFields(p: PracticePlan) {
  return [
    { text: p.who, max: PRACTICE_TALK_MAX.who },
    { text: p.about, max: PRACTICE_TALK_MAX.about },
    { text: p.want, max: PRACTICE_TALK_MAX.want },
    { text: p.worry ?? "", max: PRACTICE_TALK_MAX.worry },
  ];
}

function practiceFields(
  p: PracticePlan,
  turns: readonly PracticeTurn[],
  roster: Roster
): { input: DebriefInput; map: NameMap } {
  const { texts, map } = sendable(
    [...sceneFields(p), ...turns.map((t) => ({ text: t.text, max: PRACTICE_TALK_MAX.turn }))],
    roster
  );
  const [who, about, want, worry] = texts;
  return {
    input: {
      scene: {
        kind: SCENE_IDS.includes(p.scene) ? p.scene : OWN_SCENE,
        who,
        about,
        want,
        ...(worry ? { worry } : {}),
        stance: p.stance,
        push: p.push,
      },
      turns: turns
        .map((t, i) => ({ role: t.role, text: texts[i + 4] }))
        .filter((t) => t.text !== ""),
    },
    map,
  };
}

/** A reply's input: the setup and the talk with your new line last. */
export function practiceInputFor(
  p: PracticePlan,
  turns: readonly PracticeTurn[],
  line: string,
  roster: Roster
): { input: ReplyInput; map: NameMap } {
  const said: PracticeTurn[] = [
    ...turns.slice(-(PRACTICE_TALK_MAX.replyTurns - 1)),
    { role: "me", text: line },
  ];
  return practiceFields(p, said, roster);
}

/** The debrief's input: the setup and the whole talk. */
export function practiceDebriefInputFor(
  p: PracticePlan,
  turns: readonly PracticeTurn[],
  roster: Roster
): { input: DebriefInput; map: NameMap } {
  return practiceFields(p, turns.slice(-PRACTICE_TALK_MAX.turns), roster);
}

/* ── Hint ─────────────────────────────────────────────────────────── */

const quoted = (cue: LineCue) => `“${cutText(oneLine(cue.match), 60)}”`;

/** What each cue means in a line you're about to say: our own sentences. */
const HELP_HINTS: Partial<Record<LineCue["id"], (cue: LineCue) => string>> = {
  question: () => "You ask a question.",
  "their-view": () => "You ask how they see it.",
  specific: (c) => `You name something specific: ${quoted(c)}.`,
  "own-view": () => "You speak for yourself.",
  "next-step": () => "You suggest a next step.",
  thanks: () => "You thank them.",
};

const WATCH_HINTS: Partial<Record<LineCue["id"], (cue: LineCue) => string>> = {
  absolute: (c) => `${quoted(c)} can sound like blame. Name one time instead.`,
  telling: (c) => `${quoted(c)} tells them what to do. Try asking.`,
  "you-are": (c) => `${quoted(c)} is about them, not what happened.`,
  judgement: (c) => `${quoted(c)} is a judgement. Say what happened instead.`,
  "but-after-praise": () => "A “but” after praise can cancel it. Try “and”.",
};

/**
 * The Hint for a line before you say it, with no AI: what helps, and what
 * to watch (a line over PRACTICE_TALK_MAX.words words included). English
 * only.
 */
export function lineHints(text: string): { helps: string[]; watch: string[] } {
  const { helps, watch, words } = lineChecks(text);
  const say = (
    cues: readonly LineCue[],
    hints: Partial<Record<LineCue["id"], (cue: LineCue) => string>>
  ) => cues.flatMap((c) => (hints[c.id] ? [hints[c.id]!(c)] : []));
  const watched = say(watch, WATCH_HINTS);
  if (words > PRACTICE_TALK_MAX.words) {
    watched.push(`That's ${words} words. Try one thing at a time.`);
  }
  return { helps: say(helps, HELP_HINTS), watch: watched };
}
