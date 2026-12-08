/**
 * Coaching Studio's practice tasks, the lite half the Practise tab imports
 * (no zod; the defs, with their schemas, are `coaching-practice.ts` and
 * load on first AI use): the caps, the two fallbacks and one ref per task.
 * The task ids are Coaching Studio's (`coaching-studio.reply`,
 * `coaching-studio.debrief`); they are a trio of their own so Talk it
 * through never loads the practice's scripted lines.
 *
 * Without AI, the other person answers from the scripted lines
 * (lib/coaching/scene-lines), picked by what your last line did (the line
 * checks), how hard they push and how many lines you've said; the debrief
 * reads the same checks over your lines.
 */

import { lazyAiTask } from "../task-ref";
import { lineChecks, type LineCue, type LineCueId } from "@/lib/conversation/line-checks";
import { SCENE_IDS, sceneById } from "@/lib/coaching/scenes";
import { scriptedLines, type ScenePhase } from "@/lib/coaching/scene-lines";
import { mayNeedSupport } from "@/lib/coaching/support";
import {
  COACHING_MAX,
  PRACTICE_PUSH,
  PRACTICE_STANCES,
  type PracticeStance,
} from "@/lib/stores/workspace-types";
import type { DebriefInput, DebriefOutput, ReplyInput, ReplyOutput } from "./coaching-practice";
export type { DebriefInput, DebriefOutput, ReplyInput, ReplyOutput } from "./coaching-practice";

/** The practice's caps (the defs' schemas hold the same numbers). */
export const PRACTICE_TALK_MAX = {
  who: COACHING_MAX.sceneWho,
  about: COACHING_MAX.sceneAbout,
  want: COACHING_MAX.sceneWant,
  worry: COACHING_MAX.sceneWorry,
  /** One line of the talk, yours or theirs. */
  turn: 500,
  /** Your lines in one practice. */
  lines: 12,
  /** Turns a reply reads: your 12 lines and their 11 replies. */
  replyTurns: 23,
  /** Turns a debrief reads: your 12 lines and their 12 replies. */
  turns: 24,
  /** Their reply. */
  reply: 400,
  /** One went-well or try-next point. */
  point: 200,
  /** Points of each kind. */
  points: 3,
  opener: 300,
  ask: 200,
  /** A line longer than this many words is one to watch. */
  words: 60,
} as const;

/** How the other person feels after a reply. */
export const PRACTICE_MOODS = ["calm", "guarded", "upset", "open", "closed"] as const;
export type PracticeMood = (typeof PRACTICE_MOODS)[number];

/** After this many of your lines, the scripted talk closes. */
const CLOSE_AFTER = 10;
/** An agreement after this many of your lines ends the scripted talk. */
const AGREE_ENDS_AFTER = 6;
/** A tough partner pushes back for this many of your lines. */
const TOUGH_HOLDS = 3;

/* ── Shared helpers ─────────────────────────────────────────────────── */

const keyOf = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Text cut to `max` characters, ending in "…" when it was longer. */
function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Throw on input the schema would refuse, so a fallback never answers it. */
function practiceProblem(
  input: { scene?: unknown; turns?: unknown },
  maxTurns: number
): asserts input is ReplyInput {
  const s = input.scene as Partial<ReplyInput["scene"]> | undefined;
  if (
    !s ||
    !SCENE_IDS.includes(s.kind as string) ||
    !(PRACTICE_STANCES as readonly unknown[]).includes(s.stance) ||
    !(PRACTICE_PUSH as readonly unknown[]).includes(s.push)
  ) {
    throw new Error("The practice needs its setup.");
  }
  for (const field of [s.who, s.about, s.want]) {
    if (typeof field !== "string" || !field.trim())
      throw new Error("The practice needs its setup.");
  }
  if (!Array.isArray(input.turns) || input.turns.length === 0 || input.turns.length > maxTurns) {
    throw new Error("The practice's lines don't read.");
  }
  for (const t of input.turns as { role?: unknown; text?: unknown }[]) {
    if ((t?.role !== "me" && t?.role !== "them") || typeof t.text !== "string" || !t.text.trim()) {
      throw new Error("The practice's lines don't read.");
    }
  }
}

/** Your lines, in order. */
const myLines = (turns: ReplyInput["turns"]): string[] =>
  turns.filter((t) => t.role === "me").map((t) => t.text);

/* ── coaching-studio.reply ──────────────────────────────────────────── */

/** How the other person feels in each phase, by how they tend to react. */
const MOOD: Readonly<Record<ScenePhase, Readonly<Record<PracticeStance, PracticeMood>>>> = {
  open: { calm: "calm", defensive: "guarded", upset: "upset", quiet: "closed", busy: "guarded" },
  push: { calm: "guarded", defensive: "guarded", upset: "upset", quiet: "closed", busy: "guarded" },
  soften: { calm: "open", defensive: "open", upset: "open", quiet: "open", busy: "open" },
  agree: { calm: "open", defensive: "open", upset: "open", quiet: "open", busy: "open" },
  close: { calm: "calm", defensive: "calm", upset: "calm", quiet: "calm", busy: "calm" },
};

const has = (cues: readonly LineCue[], ...ids: LineCueId[]) => cues.some((c) => ids.includes(c.id));

/**
 * Where the scripted talk goes after your last line: they open on your
 * first; close after 10 lines or a thank-you; agree when you propose a
 * next step; push back on "always", "never", "you should" and the other
 * watch cues; soften when you ask or name something specific; otherwise
 * they hold their ground. A gentle partner never pushes back; a tough one
 * pushes back for your first 3 lines unless you are specific and ask.
 */
export function replyPhase(mine: readonly string[], push: ReplyInput["scene"]["push"]): ScenePhase {
  const n = mine.length;
  if (n <= 1) return "open";
  const { helps, watch } = lineChecks(mine[n - 1]);
  let phase: ScenePhase;
  if (n >= CLOSE_AFTER || has(helps, "thanks")) phase = "close";
  else if (has(helps, "next-step")) phase = "agree";
  else if (watch.length > 0) phase = "push";
  else if (has(helps, "question", "their-view", "specific")) phase = "soften";
  else phase = "push";
  if (push === "gentle" && phase === "push") return "soften";
  if (push === "tough" && n <= TOUGH_HOLDS && !(has(helps, "question") && has(helps, "specific"))) {
    return "push";
  }
  return phase;
}

/** Their next line without AI: the scripted line for the phase, each once while there are new ones. */
export function replyFallback(input: ReplyInput): ReplyOutput {
  practiceProblem(input, PRACTICE_TALK_MAX.replyTurns);
  const { scene, turns } = input;
  if (turns[turns.length - 1].role !== "me") throw new Error("Say your line first.");
  const mine = myLines(turns);
  const phase = replyPhase(mine, scene.push);
  const lines = scriptedLines(scene.kind, scene.stance, phase);
  const said = new Set(turns.filter((t) => t.role === "them").map((t) => keyOf(t.text)));
  const line = lines.find((l) => !said.has(keyOf(l))) ?? lines[mine.length % lines.length];
  return {
    line,
    mood: MOOD[phase][scene.stance],
    ended: phase === "close" || (phase === "agree" && mine.length >= AGREE_ENDS_AFTER),
    concern: mayNeedSupport(mine[mine.length - 1]),
  };
}

export const practiceReplyTask = lazyAiTask<ReplyInput, ReplyOutput>(
  { id: "coaching-studio.reply", toolId: "coaching-studio", fallback: replyFallback },
  () => import("./coaching-practice").then((m) => m.practiceReplyTask)
);

/* ── coaching-studio.debrief ────────────────────────────────────────── */

/** Words quoted, cut at a word to at most 80 characters. */
function quote(text: string): string {
  const t = oneLine(text);
  if (t.length <= 80) return `“${t}”`;
  const head = t.slice(0, 79);
  const space = head.lastIndexOf(" ");
  return `“${(space > 40 ? head.slice(0, space) : head).trimEnd()}…”`;
}

/** A point about one of your lines: the cue it tripped and the line itself. */
type Point = (cue: LineCue, line: string) => string;

/** What helped, in the order the debrief names it, each in our words. */
const WENT_WELL: readonly [LineCueId, Point][] = [
  ["next-step", (_c, line) => `You proposed a way forward: ${quote(line)}.`],
  ["question", (c) => `You asked ${quote(c.match)}, which invited their side.`],
  ["their-view", (_c, line) => `You asked for their view: ${quote(line)}.`],
  ["specific", (c) => `You were specific (${quote(c.match)}), so it was about what happened.`],
  ["thanks", (_c, line) => `You thanked them: ${quote(line)}.`],
  ["team-or-work", (_c, line) => `You kept it about the work: ${quote(line)}.`],
];

/** What to try differently, in the order the debrief names it. */
const TRY_NEXT: readonly [LineCueId, Point][] = [
  ["telling", (c) => `${quote(c.match)} tells them what to do. Ask what they think first.`],
  ["absolute", (c) => `${quote(c.match)} can sound like blame. Name one time it happened instead.`],
  ["you-are", (c) => `${quote(c.match)} is about them, not what happened. Say what you saw.`],
  ["judgement", (c) => `${quote(c.match)} is a judgement. Describe what happened instead.`],
  ["but-after-praise", () => "A “but” after praise can cancel it. Try “and”, or a pause."],
];

/** "Agree that…" → "agree that…", leaving "I", "Teammate A" and a word in capitals ("PO") as they are. */
function lowerFirst(text: string): string {
  const first = text.split(/\s/)[0] ?? "";
  if (first === "I" || /^I['’]/.test(first) || first === "Teammate" || first.length < 2)
    return text;
  if (first !== first[0] + first.slice(1).toLowerCase()) return text;
  return text[0].toLowerCase() + text.slice(1);
}

/** Text ending in a full stop, unless it already ends in one of . ! ? … */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** A better first line, in their voice, from what it's about and what they want. */
export function openerFor(about: string, want: string): string {
  const a = sentence(cut(oneLine(about).replace(/[.!?]+$/, ""), 110));
  const w = sentence(cut(lowerFirst(oneLine(want).replace(/[.!?]+$/, "")), 90));
  return cut(
    `I'd like to talk about this: ${a} I want us to ${w} Can I say what I've noticed, then hear how you see it?`,
    PRACTICE_TALK_MAX.opener
  );
}

/** The scene's question worth asking, or a general one. */
export const askFor = (kind: string): string =>
  sceneById(kind)?.ask ?? "What would make this easier for you?";

/**
 * A debrief without AI: the line checks over your lines. What went well
 * names the helpful cues (a next step, a question, their view, something
 * specific, thanks, the work), each from one of your lines; what to try
 * next names the cues to watch and a line over 60 words. Then a better
 * opener from the setup, and the scene's question.
 */
export function debriefFallback(input: DebriefInput): DebriefOutput {
  practiceProblem(input, PRACTICE_TALK_MAX.turns);
  if (input.turns.length < 2) throw new Error("Say at least one line first.");
  const mine = myLines(input.turns);
  if (mine.length === 0) throw new Error("Say at least one line first.");
  const checks = mine.map((m) => lineChecks(m));
  const pick = (list: readonly [LineCueId, Point][], group: "helps" | "watch"): string[] => {
    const out: string[] = [];
    for (const [id, say] of list) {
      const at = checks.findIndex((c) => c[group].some((cue) => cue.id === id));
      if (at >= 0) {
        const cue = checks[at][group].find((c) => c.id === id) as LineCue;
        out.push(cut(say(cue, mine[at]), PRACTICE_TALK_MAX.point));
      }
      if (out.length >= PRACTICE_TALK_MAX.points) break;
    }
    return out;
  };
  const wentWell = pick(WENT_WELL, "helps");
  const tryNext = pick(TRY_NEXT, "watch");
  if (
    tryNext.length < PRACTICE_TALK_MAX.points &&
    checks.some((c) => c.words > PRACTICE_TALK_MAX.words)
  ) {
    tryNext.push(`One line ran over ${PRACTICE_TALK_MAX.words} words. Say one thing at a time.`);
  }
  return {
    wentWell: wentWell.length > 0 ? wentWell : ["You raised it, which is often the hardest part."],
    tryNext:
      tryNext.length > 0 ? tryNext : ["Ask one more question before you suggest a way forward."],
    opener: openerFor(input.scene.about, input.scene.want),
    ask: cut(askFor(input.scene.kind), PRACTICE_TALK_MAX.ask),
  };
}

export const practiceDebriefTask = lazyAiTask<DebriefInput, DebriefOutput>(
  { id: "coaching-studio.debrief", toolId: "coaching-studio", fallback: debriefFallback },
  () => import("./coaching-practice").then((m) => m.practiceDebriefTask)
);
